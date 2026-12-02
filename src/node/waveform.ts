import fs from 'node:fs';
import path from 'node:path';
import { waveformPeaks, waveformPointCount } from '../audio/analyze';
import { ANALYSIS_RATE, decodeAudio } from '../audio/decode';
import type { Asset } from '../model/schema';
import { assetFile } from './assetPath';
import { writeFileAtomic } from './fsRetry';

/** Peaks of an audio asset for the timeline: at most 2000 points, computed once and kept in `.motionlabs/cache/`. */
export interface Waveform {
  version: 1;
  /** seconds */
  duration: number;
  /** 0..1 per slice of the file */
  peaks: number[];
}

/** `<dir>/.motionlabs/cache/waveform-<hash[0..24]>.json` (the hash comes from a project file: hex only, or it throws). */
export function waveformCachePath(dir: string, asset: Pick<Asset, 'hash'>): string {
  if (!/^[a-f0-9]{16,128}$/.test(asset.hash)) throw new Error('hash de asset inválido');
  return path.join(dir, '.motionlabs', 'cache', `waveform-${asset.hash.slice(0, 24)}.json`);
}

function readCache(file: string): Waveform | null {
  try {
    const w = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Waveform>;
    return w.version === 1 && typeof w.duration === 'number' && Array.isArray(w.peaks) ? (w as Waveform) : null;
  } catch {
    return null; // missing or corrupt: computed again
  }
}

export function readOrBuildWaveform(dir: string, asset: Asset, decode: (file: string) => Float32Array = (f) => decodeAudio(f)): Waveform {
  if (asset.type !== 'audio') throw new Error(`o asset ${asset.id} não é de áudio`);
  const cache = waveformCachePath(dir, asset);
  const hit = readCache(cache);
  if (hit) return hit;
  const samples = decode(assetFile(dir, asset.relativePath));
  const duration = samples.length / ANALYSIS_RATE;
  const wave: Waveform = { version: 1, duration, peaks: waveformPeaks(samples, waveformPointCount(duration)) };
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  writeFileAtomic(cache, JSON.stringify(wave));
  return wave;
}
