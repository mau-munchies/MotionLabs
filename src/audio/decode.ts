// Node side of audio: decode any file ffmpeg reads into mono PCM, analyze it, and keep the analysis next to the asset.
import { spawn, spawnSync } from 'node:child_process';
import { assetFile } from '../node/assetPath';
import fs from 'node:fs';
import path from 'node:path';
import type { Asset } from '../model/schema';
import { analyzeSamples, PeakAccumulator, waveformPointCount, type AnalyzeOptions, type AudioAnalysis } from './analyze';

export const ANALYSIS_RATE = 22050;

/** Decodes an audio file to mono float samples at `sampleRate` (ffmpeg on PATH). */
export function decodeAudio(file: string, sampleRate = ANALYSIS_RATE): Float32Array {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1'], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (r.error) throw new Error(`não consegui rodar o ffmpeg para ler o áudio (${r.error.message}). Instale o ffmpeg e deixe-o no PATH.`);
  if (r.status !== 0) throw new Error(`ffmpeg não conseguiu ler "${path.basename(file)}": ${String(r.stderr).trim().split('\n').pop() ?? 'erro'}`);
  const buf: Buffer = r.stdout;
  // copy into an aligned buffer (Buffer offsets are not always 4-byte aligned)
  const out = new Float32Array(Math.floor(buf.length / 4));
  new Uint8Array(out.buffer).set(buf.subarray(0, out.length * 4));
  return out;
}

/**
 * The timeline waveform of a file without blocking the event loop and without buffering the track: ffmpeg streams the
 * samples and only the peaks are kept (PeakAccumulator), so a one-hour file does not cost hundreds of MB in the Studio.
 */
export function waveformOfFileAsync(file: string, sampleRate = ANALYSIS_RATE): Promise<{ duration: number; peaks: number[] }> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const acc = new PeakAccumulator();
    let rest: Buffer = Buffer.alloc(0); // bytes of a sample cut between two chunks
    let err = '';
    p.stdout.on('data', (c: Buffer) => {
      const buf = rest.length ? Buffer.concat([rest, c]) : c;
      const whole = buf.length - (buf.length % 4);
      // copy into an aligned buffer (Buffer offsets are not always 4-byte aligned)
      const samples = new Float32Array(whole / 4);
      new Uint8Array(samples.buffer).set(buf.subarray(0, whole));
      acc.push(samples);
      rest = Buffer.from(buf.subarray(whole));
    });
    p.stderr.on('data', (c: Buffer) => {
      err = (err + String(c)).slice(-4000);
    });
    p.on('error', (e) => reject(new Error(`não consegui rodar o ffmpeg para ler o áudio (${e.message}). Instale o ffmpeg e deixe-o no PATH.`)));
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg não conseguiu ler "${path.basename(file)}": ${err.trim().split('\n').pop() ?? 'erro'}`));
      const duration = acc.total / sampleRate;
      resolve({ duration, peaks: acc.peaks(waveformPointCount(duration)) });
    });
  });
}

/**
 * Why `file` is not usable audio (e.g. a text file renamed .mp3), or null when ffprobe finds an audio stream —
 * or when ffprobe is not installed (then nothing can be checked and the import stays best effort).
 */
export function audioFileProblem(file: string): string | null {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  if (r.error) return null;
  if (r.status !== 0) {
    const last = String(r.stderr ?? '').trim().split('\n').pop()?.replace(`${file}: `, '').trim();
    return `"${path.basename(file)}" não é um arquivo de áudio legível (${last || 'ffprobe falhou'})`;
  }
  if (!String(r.stdout ?? '').includes('audio')) return `"${path.basename(file)}" não tem faixa de áudio`;
  return null;
}

/** Duration in seconds via ffprobe (null when it cannot tell). */
export function probeDuration(file: string): number | null {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' });
  const d = parseFloat(String(r.stdout ?? '').trim());
  return r.status === 0 && Number.isFinite(d) ? Math.round(d * 1000) / 1000 : null;
}

export function analyzeFile(file: string, o: AnalyzeOptions = {}): AudioAnalysis {
  return analyzeSamples(decodeAudio(file), ANALYSIS_RATE, o);
}

/** Where the analysis of an asset lives: next to the file, "<file>.analysis.json". */
export function analysisPath(projectDir: string, asset: Pick<Asset, 'relativePath'>): string {
  return `${assetFile(projectDir, asset.relativePath)}.analysis.json`;
}

/** Analyzes an audio asset and writes the JSON next to it. Returns the analysis and the file path. */
export function analyzeAsset(projectDir: string, asset: Asset, o: AnalyzeOptions = {}): { analysis: AudioAnalysis; file: string } {
  if (asset.type !== 'audio') throw new Error(`o asset ${asset.id} não é de áudio (é ${asset.type})`);
  const analysis = analyzeFile(assetFile(projectDir, asset.relativePath), o);
  const file = analysisPath(projectDir, asset);
  fs.writeFileSync(file, JSON.stringify(analysis));
  return { analysis, file };
}

/** The saved analysis of an asset, or null when it was never analyzed. */
export function readAnalysis(projectDir: string, asset: Pick<Asset, 'relativePath'>): AudioAnalysis | null {
  const f = analysisPath(projectDir, asset);
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as AudioAnalysis) : null;
}
