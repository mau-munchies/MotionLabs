/**
 * ffmpeg arguments that mix the project's soundtrack (project.audio) into the export. Pure: file lengths come from
 * an injected `probe` (and sfx peaks from an injected `peak`) so it can be tested without ffmpeg. Returns null when
 * there is nothing to mix, so the export command stays exactly as before for projects without audio.
 *
 * Animated volume and ducking become a sampled gain envelope per clip (src/audio/envelope.ts): a raw float file the
 * exporter writes next to the output, multiplied in with `amultiply` — deterministic, sample-accurate, and clips
 * without either keep the plain `volume=` filter (the same command as before).
 */
import path from 'node:path';
import { assetFile } from '../node/assetPath';
import type { Asset, AudioClip, Project } from '../model/schema';
import { alignedTiming, duckingOf, ENVELOPE_RATE, gainEnvelope, needsEnvelope, triggerSpan, triggersDucking, type Span } from './envelope';
import { atempoChain, videoAudioClips, videoAudioSkipped, type VideoAudioClip } from './videoAudio';

export interface AudioMix {
  /** extra ffmpeg inputs, in order (input 0 is the video pipe): the audio files, then the gain envelopes */
  inputs: string[];
  /** the audio files among the inputs (for checks and error messages) */
  files: string[];
  /** -filter_complex value producing [aout] */
  filter: string;
  /** clips actually mixed (after dropping muted/out-of-range ones); video layers' audio has a `rate` */
  clips: (AudioClip | VideoAudioClip)[];
  /** gain envelopes the exporter writes before running ffmpeg: raw float32 LE, mono, ENVELOPE_RATE per second */
  envelopes: { file: string; data: Float32Array }[];
}

export interface MixOptions {
  /** loudest moment of an audio file at or after `from`, in seconds of the file (for `alignPeak`); null when it cannot tell */
  peak?: (file: string, asset: Asset, from: number) => number | null;
  /** folder for the gain envelope files (default: <project>/.cache/mix) */
  envDir?: string;
  /**
   * where a voice/sfx file actually sounds (seconds of the file, from its analysis), so ducking follows the sound
   * and not the whole clip; null = silent; absent = the whole clip
   */
  activeRegion?: (file: string, asset: Asset) => [number, number] | null;
}

const n3 = (x: number) => String(Math.round(x * 1000) / 1000);

type Clip = AudioClip & { rate?: number; loopSpan?: number };
interface Resolved {
  clip: Clip;
  asset: Asset;
  file: string;
  start: number;
  offset: number;
  dur: number;
  soundtrack: boolean;
}

/**
 * `warn` receives one message per requested track that cannot be heard (missing/wrong asset, path outside the
 * project, starts after the end, offset past the file) and a final "nenhuma trilha audível" when the project asked
 * for a soundtrack but nothing is left — muted/volume-0 tracks are deliberate and only count for that last one.
 */
export function audioMix(
  project: Project,
  dir: string,
  probe: (file: string) => number | null,
  warn: (message: string) => void = () => undefined,
  o: MixOptions = {},
): AudioMix | null {
  const D = project.settings.durationSec;
  const soundtrack = project.audio ?? [];
  // video layers whose audio cannot be mixed (time remap, inside a comp): never silently
  for (const s of videoAudioSkipped(project)) warn(s.message);
  // 1. what plays when: the soundtrack, then the audio of video layers (see videoAudio.ts)
  const all = [...soundtrack, ...videoAudioClips(project)] as Clip[];
  const resolved: Resolved[] = [];
  for (const [i, clip] of all.entries()) {
    const label = i < soundtrack.length ? `trilha audio[${i}] (${clip.assetId})` : `áudio do vídeo ${clip.id}`;
    if (clip.muted || (clip.volume <= 0 && !clip.keyframes?.volume?.length)) continue;
    const rate = clip.rate ?? 1;
    const asset = project.assets.find((a) => a.id === clip.assetId && (a.type === 'audio' || (a.type === 'video' && a.hasAudio)));
    if (!asset) {
      warn(`${label}: asset inexistente ou sem áudio: ficou de fora`);
      continue;
    }
    let file: string;
    try {
      file = assetFile(dir, asset.relativePath);
    } catch (e) {
      warn(`${label}: ${(e as Error).message}: ficou de fora`); // never hand ffmpeg a path outside the project
      continue;
    }
    // alignPeak: the sound starts earlier so its loudest moment lands on `start`
    let { start, offset } = clip;
    if (clip.alignPeak) {
      const peak = o.peak?.(file, asset, clip.offset) ?? null;
      if (peak === null) warn(`${label}: alignPeak sem análise do áudio (rode motionlabs audio analyze): tocou sem alinhar`);
      else ({ start, offset } = alignedTiming(clip, peak));
    }
    if (start >= D) {
      warn(`${label} começa em ${n3(start)}s, depois do fim do vídeo (${n3(D)}s): ficou de fora`);
      continue;
    }
    const fileLen = asset.duration ?? probe(file);
    let dur = D - start;
    if (clip.duration !== undefined) dur = Math.min(dur, clip.duration);
    // a looping video layer repeats its stretch: only that stretch must fit in the file
    if (fileLen !== null && fileLen !== undefined && !clip.loopSpan) dur = Math.min(dur, (fileLen - offset) / rate);
    if (!(dur > 0.001)) {
      warn(`${label}: offset ${n3(offset)}s passa do fim do arquivo${fileLen ? ` (${n3(fileLen)}s)` : ''} ou duração 0: ficou de fora`);
      continue;
    }
    resolved.push({ clip, asset, file, start, offset, dur, soundtrack: i < soundtrack.length });
  }
  if (!resolved.length) {
    if (soundtrack.length) warn('nenhuma trilha audível (mudas, com volume 0 ou deixadas de fora): o MP4 sai sem áudio');
    return null;
  }

  // 2. ducking: the stretches where voice/sfx play
  const ducking = duckingOf(project);
  // (only where the voice/sfx is actually heard, when its analysis says so: a silent tail does not hold the music down)
  const spans: Span[] = ducking
    ? resolved
        .filter((r) => r.soundtrack && triggersDucking(r.clip))
        .map((r) => triggerSpan({ ...r, rate: r.clip.rate }, o.activeRegion ? o.activeRegion(r.file, r.asset) : undefined))
        .filter((s): s is Span => s !== null)
    : [];

  // 3. one chain per clip; envelope inputs come after all the audio files
  const inputs: string[] = [];
  const envInputs: string[] = [];
  const chains: string[] = [];
  const envelopes: AudioMix['envelopes'] = [];
  const envDir = o.envDir ?? path.join(dir, '.cache', 'mix');
  for (const [k, r] of resolved.entries()) {
    const { clip, dur } = r;
    const rate = clip.rate ?? 1;
    inputs.push('-i', r.file);
    const env = r.soundtrack && needsEnvelope(clip, r.start, dur, spans, ducking);
    const fadeIn = Math.min(clip.fadeIn, dur);
    const fadeOut = Math.min(clip.fadeOut, dur);
    const parts = [
      // dur is in output seconds: the source span is dur × rate, then atempo brings it back to dur
      `atrim=start=${n3(r.offset)}:duration=${n3((clip.loopSpan ?? dur) * rate)}`,
      'asetpts=PTS-STARTPTS',
      ...(rate !== 1 ? atempoChain(rate) : []),
      'aformat=sample_rates=48000:channel_layouts=stereo',
      // loop: repeat the stretch (in 48 kHz samples) and cut to the layer's length
      ...(clip.loopSpan ? [`aloop=loop=-1:size=${Math.round(clip.loopSpan * 48000)}`, `atrim=duration=${n3(dur)}`, 'asetpts=PTS-STARTPTS'] : []),
      // a gain envelope carries the volume (keyframes × ducking); otherwise the static volume
      ...(env ? [] : [`volume=${n3(clip.volume)}`]),
      ...(fadeIn > 0 ? [`afade=t=in:st=0:d=${n3(fadeIn)}`] : []),
      ...(fadeOut > 0 ? [`afade=t=out:st=${n3(dur - fadeOut)}:d=${n3(fadeOut)}`] : []),
    ];
    const delay = r.start > 0 ? `adelay=${Math.round(r.start * 1000)}:all=1` : '';
    if (env) {
      const j = envelopes.length;
      const file = path.join(envDir, `env-${k}.f32`);
      envelopes.push({ file, data: gainEnvelope(clip, r.start, dur, spans, ducking) });
      envInputs.push('-f', 'f32le', '-ar', String(ENVELOPE_RATE), '-ac', '1', '-i', file);
      const idx = resolved.length + 1 + j;
      chains.push(`[${k + 1}:a]${parts.join(',')}[c${k}]`);
      // the 1 kHz envelope → 48 kHz stereo (pan copies it, no −3 dB mono upmix), then sample × gain
      chains.push(`[${idx}:a]aresample=48000,pan=stereo|c0=c0|c1=c0[e${k}]`);
      chains.push(`[c${k}][e${k}]amultiply${delay ? `,${delay}` : ''}[a${k}]`);
    } else chains.push(`[${k + 1}:a]${[...parts, ...(delay ? [delay] : [])].join(',')}[a${k}]`);
  }
  const labels = resolved.map((_, i) => `[a${i}]`).join('');
  // apad: silence after the last sound, so the audio track lasts as long as the video (-t cuts both)
  const mix = resolved.length === 1 ? `${labels}apad[aout]` : `${labels}amix=inputs=${resolved.length}:duration=longest:normalize=0,apad[aout]`;
  return {
    inputs: [...inputs, ...envInputs],
    files: resolved.map((r) => r.file),
    filter: [...chains, mix].join(';'),
    clips: resolved.map((r) => r.clip),
    envelopes,
  };
}

/** Output options that go with an AudioMix (map video + mixed audio, AAC, cut to the project length — the mix is padded with silence up to it). */
export function audioOutputArgs(durationSec: number, codec: 'aac' | 'opus' | 'pcm' = 'aac'): string[] {
  // aac for MP4, opus for WebM, uncompressed PCM for ProRes MOV (what editing software expects)
  const c = codec === 'opus' ? ['-c:a', 'libopus', '-b:a', '160k'] : codec === 'pcm' ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'aac', '-b:a', '192k'];
  return ['-map', '0:v', '-map', '[aout]', ...c, '-t', n3(durationSec)];
}

// ---------- loudness (two-pass loudnorm) ----------
/** true peak ceiling and loudness range used with the integrated target */
export const LOUDNORM_TP = -1.5;
export const LOUDNORM_LRA = 11;

export interface LoudnessMeasure {
  input_i: number;
  input_tp: number;
  input_lra: number;
  input_thresh: number;
  target_offset: number;
}

/** ffmpeg args of the measuring pass: the mix alone through loudnorm (print_format=json), no output file. */
export function loudnessMeasureArgs(mix: AudioMix, durationSec: number, target: number): string[] {
  const filter = `${mix.filter};[aout]atrim=duration=${n3(durationSec)},loudnorm=I=${target}:TP=${LOUDNORM_TP}:LRA=${LOUDNORM_LRA}:print_format=json[lm]`;
  // input 0 is the video pipe in the export: a silent stand-in keeps the mix's input numbers
  return ['-hide_banner', '-nostats', '-f', 'lavfi', '-t', '0.1', '-i', 'anullsrc=r=48000:cl=stereo', ...mix.inputs, '-filter_complex', filter, '-map', '[lm]', '-f', 'null', '-'];
}

/** The JSON block loudnorm prints at the end of a pass (numbers parsed), or null. */
export function parseLoudnorm(stderr: string): LoudnessMeasure | null {
  const start = stderr.lastIndexOf('{');
  const end = stderr.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try {
    const j = JSON.parse(stderr.slice(start, end + 1)) as Record<string, string>;
    const m = { input_i: +j.input_i, input_tp: +j.input_tp, input_lra: +j.input_lra, input_thresh: +j.input_thresh, target_offset: +j.target_offset };
    return Object.values(m).every(Number.isFinite) ? m : null;
  } catch {
    return null;
  }
}

/** The mix with the second loudnorm pass (linear, from the measured values) before the padding: same [aout]. */
export function withLoudnorm(mix: AudioMix, target: number, m: LoudnessMeasure): AudioMix {
  const ln =
    `loudnorm=I=${target}:TP=${LOUDNORM_TP}:LRA=${LOUDNORM_LRA}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:` +
    `measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;
  // "…apad[aout]" at the end → "…[amixed];[amixed]loudnorm…,apad[aout]"
  const filter = mix.filter.replace(/apad\[aout\]$/, `anull[amixed];[amixed]${ln},apad[aout]`);
  return { ...mix, filter };
}
