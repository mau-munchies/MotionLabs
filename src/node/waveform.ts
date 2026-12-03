import fs from 'node:fs';
import path from 'node:path';
import { waveformPeaks, waveformPointCount } from '../audio/analyze';
import { ANALYSIS_RATE, decodeAudio, waveformOfFileAsync } from '../audio/decode';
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

function buildWaveform(samples: Float32Array): Waveform {
  const duration = samples.length / ANALYSIS_RATE;
  return { version: 1, duration, peaks: waveformPeaks(samples, waveformPointCount(duration)) };
}

function storeWaveform(cache: string, wave: Waveform): void {
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  writeFileAtomic(cache, JSON.stringify(wave));
}

function audioFileOf(dir: string, asset: Asset): string {
  if (asset.type !== 'audio') throw new Error(`o asset ${asset.id} não é de áudio`);
  return assetFile(dir, asset.relativePath);
}

export function readOrBuildWaveform(dir: string, asset: Asset, decode: (file: string) => Float32Array = (f) => decodeAudio(f)): Waveform {
  const file = audioFileOf(dir, asset);
  const cache = waveformCachePath(dir, asset);
  const hit = readCache(cache);
  if (hit) return hit;
  const wave = buildWaveform(decode(file));
  storeWaveform(cache, wave);
  return wave;
}

/**
 * Same as readOrBuildWaveform with the decoding off the event loop and streamed (only the peaks are kept, never the whole
 * track); the cache is looked up first, and concurrent requests share one decode.
 */
const building = new Map<string, Promise<Waveform>>();
export function readOrBuildWaveformAsync(
  dir: string,
  asset: Asset,
  decode: (file: string) => Promise<{ duration: number; peaks: number[] }> = (f) => waveformOfFileAsync(f),
): Promise<Waveform> {
  try {
    const file = audioFileOf(dir, asset);
    const cache = waveformCachePath(dir, asset);
    const hit = readCache(cache);
    if (hit) return Promise.resolve(hit);
    let job = building.get(cache);
    if (!job) {
      job = decode(file)
        .then(({ duration, peaks }) => {
          const wave: Waveform = { version: 1, duration, peaks };
          storeWaveform(cache, wave);
          return wave;
        })
        .finally(() => building.delete(cache));
      building.set(cache, job);
    }
    return job;
  } catch (e) {
    return Promise.reject(e);
  }
}
