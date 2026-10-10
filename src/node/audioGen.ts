/**
 * Built-in music and sound effects as project assets: generates the WAV (src/audio/gen — pure, deterministic),
 * imports it into `<dir>/assets/` and, unless told otherwise, puts it in the project:
 *   - music: replaces the previous generated soundtrack clip, sets settings.beat (exact grid), turns on the export
 *     loudness normalization (−14 LUFS, if the project has none) and adds "drop"/"final"
 *     markers;
 *   - sfx: adds an `sfx` clip with alignPeak at `at` (its loudest moment lands on that second).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encodeWavStereo } from '../audio/analyze';
import { generateMusic, musicPlan, MUSIC_STYLES, STYLE_INFO, type MusicOptions, type MusicPlan, type MusicResult, type MusicStyle } from '../audio/gen/music';
import { generateSfx, SFX_DURATIONS, SFX_KINDS, type SfxKind, type SfxOptions, type SfxResult } from '../audio/gen/sfx';
import { applyBeatCuts, planBeatCuts, planTransitionSfx, type AutoSfxOptions, type AutoSfxPlan, type BeatCutOptions, type BeatCutPlan } from '../audio/sync';
import { uid } from '../model/project';
import type { Asset, AudioClip, Project } from '../model/schema';
import { audioTrack } from '../sdk/audio';
import { importAssets, readProject, resolveProjectDir, writeProject } from './io';

export { generateMusic, generateSfx, musicPlan, MUSIC_STYLES, SFX_KINDS, STYLE_INFO, SFX_DURATIONS };
export type { MusicOptions, MusicPlan, MusicResult, MusicStyle, SfxKind, SfxOptions, SfxResult };

/** generated soundtrack files are named `trilha-…wav`: a new one replaces the clips of the previous ones */
const MUSIC_PREFIX = 'trilha-';

function importWav(dir: string, name: string, wav: Uint8Array): Asset {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-audio-'));
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, wav);
  try {
    return importAssets(dir, [file])[0];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** a moment of the project: seconds, or `'scene:<id>'` (also the scene's name or 1-based number) = that scene's start */
export type MomentRef = number | string;

/** seconds of a MomentRef in this project (a scene that does not exist is an error, with the list of ids) */
export function momentTime(project: Project, ref: MomentRef | string, what = 'tempo'): number {
  if (typeof ref === 'number') return ref;
  const m = /^\s*scene:(.+)$/.exec(ref);
  if (!m) {
    const n = Number(ref);
    if (ref.trim() !== '' && Number.isFinite(n)) return n;
    throw new Error(`${what}: use segundos ou 'scene:<id>' (veio "${ref}")`);
  }
  const k = m[1].trim();
  const scenes = project.scenes;
  const i = [scenes.findIndex((s) => s.id === k), scenes.findIndex((s) => s.name === k), /^\d+$/.test(k) ? Number(k) - 1 : -1].find((x) => x >= 0 && x < scenes.length);
  if (i === undefined) throw new Error(`${what}: cena "${k}" não existe (ids: ${scenes.map((s) => s.id).join(', ')}; ou o nome, ou o número 1–${scenes.length})`);
  return scenes[i].start;
}

export interface MusicAssetOptions extends Omit<Partial<MusicOptions>, 'dropAt' | 'resolveAt'> {
  /** where the drop lands (crash + full groove): seconds or `'scene:<id>'` — the product reveal */
  dropAt?: MomentRef;
  /** where the final chord hits: seconds or `'scene:<id>'` — the CTA scene */
  resolveAt?: MomentRef;
  /** put it in the project (soundtrack clip + settings.beat + markers); default true */
  add?: boolean;
  /** clip volume (default 1) */
  volume?: number;
}

export interface MusicAssetResult {
  asset: Asset;
  clip: AudioClip | null;
  music: Omit<MusicResult, 'left' | 'right'>;
}

/**
 * Generates a soundtrack for the project (default: its duration, style "tech") and imports it. With `add` (default),
 * the previous generated soundtrack clips are replaced, `settings.beat` gets the exact grid and markers "drop" and
 * "final" are set (both replaced on each call). `dropAt: 'scene:reveal'` / `resolveAt: 'scene:cta'` put the drop and
 * the final chord on those scene starts (grid shifted, tempo fitted in the style's range).
 */
export function musicAsset(dirOrFile: string, o: MusicAssetOptions = {}): MusicAssetResult {
  const dir = resolveProjectDir(dirOrFile);
  const before = readProject(dir);
  const style = o.style ?? 'tech';
  const duration = o.duration ?? before.settings.durationSec;
  const dropAt = o.dropAt === undefined ? undefined : momentTime(before, o.dropAt, 'dropAt');
  const resolveAt = o.resolveAt === undefined ? undefined : momentTime(before, o.resolveAt, 'resolveAt');
  const m = generateMusic({ style, duration, bpm: o.bpm, key: o.key, seed: o.seed, lufs: o.lufs, dropAt, resolveAt });
  const name = `${MUSIC_PREFIX}${style}-${round(m.bpm)}bpm-${String(round(duration)).replace('.', '_')}s-s${m.seed}.wav`;
  const asset = importWav(dir, name, encodeWavStereo(m.left, m.right, m.sampleRate));
  const { left: _l, right: _r, ...music } = m;
  if (o.add === false) return { asset, clip: null, music };
  const p = readProject(dir);
  const generated = new Set(p.assets.filter((a) => a.type === 'audio' && a.originalName.startsWith(MUSIC_PREFIX)).map((a) => a.id));
  p.audio = (p.audio ?? []).filter((c) => !(generated.has(c.assetId) && (!c.role || c.role === 'music')));
  const clip = audioTrack(asset, { role: 'music', volume: o.volume ?? 1 });
  p.audio.unshift(clip);
  p.settings.beat = { bpm: m.bpm, offset: m.offset, beatsPerBar: 4 };
  // music + sound effects sum louder than the −14 LUFS track alone: normalize the exported mix (unless the
  // project already chose a target, or turned it off with null)
  if (p.settings.loudness === undefined) p.settings.loudness = -14;
  p.markers = (p.markers ?? []).filter((mk) => mk.label !== 'drop' && mk.label !== 'final');
  if (m.drop > 0) p.markers.push({ id: uid('mk'), time: m.drop, label: 'drop' });
  p.markers.push({ id: uid('mk'), time: m.resolveAt, label: 'final' });
  p.markers.sort((a, b) => a.time - b.time);
  writeProject(dir, p);
  return { asset, clip, music };
}

export interface SfxAssetOptions extends SfxOptions {
  /** project second where the sound lands (its loudest moment, via alignPeak); omit to only import the asset */
  at?: number;
  /** clip volume (default 0.8) */
  volume?: number;
}

export interface SfxAssetResult {
  asset: Asset;
  clip: AudioClip | null;
  sfx: Omit<SfxResult, 'left' | 'right'>;
}

/** Generates a sound effect and imports it; with `at`, adds an `sfx` clip whose loudest moment lands on `at`. */
export function sfxAsset(dirOrFile: string, kind: SfxKind, o: SfxAssetOptions = {}): SfxAssetResult {
  const dir = resolveProjectDir(dirOrFile);
  if (o.at !== undefined) {
    // QA R-19: a sound placed after the end never plays — refuse before importing anything
    if (!(o.at >= 0)) throw new Error(`sfx: "at" precisa ser ≥ 0 (veio ${o.at})`);
    const D = readProject(dir).settings.durationSec;
    if (o.at > D + 1e-6) throw new Error(`sfx: "at" ${o.at} s passa do fim do vídeo (${D} s) — o som nunca tocaria`);
  }
  const s = generateSfx(kind, o);
  const name = `sfx-${kind}-${String(round(s.duration)).replace('.', '_')}s-b${Math.round((o.brightness ?? 0.5) * 100)}${o.pitch ? `-p${o.pitch}` : ''}-s${o.seed ?? 1}.wav`;
  const asset = importWav(dir, name, encodeWavStereo(s.left, s.right, s.sampleRate));
  const { left: _l, right: _r, ...sfx } = s;
  if (o.at === undefined) return { asset, clip: null, sfx };
  const p = readProject(dir);
  // the clip starts at `at`; alignPeak shifts the playback so the loudest moment lands there
  const clip = audioTrack(asset, { role: 'sfx', start: o.at, volume: o.volume ?? 0.8, alignPeak: true });
  p.audio = [...(p.audio ?? []), clip];
  writeProject(dir, p);
  return { asset, clip, sfx };
}

export interface TransitionSfxOptions extends Omit<AutoSfxOptions, 'reveal'> {
  /** only plan (nothing is generated or written) */
  dryRun?: boolean;
  /** the product reveal — seconds or `'scene:<id>'`: a soft impact there (or a riser into it, `revealStyle: 'riser-hit'`) */
  reveal?: MomentRef;
  revealStyle?: 'hit' | 'riser-hit';
}

export interface TransitionSfxResult extends AutoSfxPlan {
  /** the clips added (same order as `add`); empty on a dry run */
  clips: AudioClip[];
}

/**
 * Sound for the picture: a whoosh/swoosh on every cover transition and a click on every cursor click, as `sfx` clips
 * with alignPeak and a low volume; with `reveal`, a soft impact (or riser → impact) on the product reveal. Idempotent: times that already have an sfx clip are skipped (a second run adds
 * nothing; an author's own whoosh is kept).
 */
export function sfxForTransitions(dirOrFile: string, o: TransitionSfxOptions = {}): TransitionSfxResult {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const { reveal, revealStyle, ...rest } = o;
  const plan = planTransitionSfx(project, { ...rest, reveal: reveal === undefined ? undefined : { at: momentTime(project, reveal, 'reveal'), style: revealStyle } });
  if (o.dryRun) return { ...plan, clips: [] };
  const clips: AudioClip[] = [];
  for (const s of plan.add) {
    // a seed from the time: every whoosh a little different, the same on every run
    const r = sfxAsset(dir, s.kind, { at: s.at, duration: s.duration, volume: s.volume, brightness: s.kind === 'click' ? 0.6 : s.kind === 'impact' ? 0.4 : 0.5, seed: 1 + Math.round(s.at * 100) });
    if (r.clip) clips.push(r.clip);
  }
  return { ...plan, clips };
}

export interface BeatCutsResult extends BeatCutPlan {
  applied: boolean;
}

/** Proposes moving the scene cuts onto settings.beat; changes the project only with `apply`. */
export function beatCuts(dirOrFile: string, o: BeatCutOptions & { apply?: boolean } = {}): BeatCutsResult {
  const dir = resolveProjectDir(dirOrFile);
  const p = readProject(dir);
  const plan = planBeatCuts(p, o);
  if (!o.apply || !plan.cuts.length) return { ...plan, applied: false };
  applyBeatCuts(p, plan);
  writeProject(dir, p);
  return { ...plan, applied: true };
}

const round = (v: number) => Math.round(v * 100) / 100;
