import type { Asset } from '../model/schema';
import { req } from './api';

export type WaveformData = { peaks: number[]; duration: number };

/** One request per URL for the whole session: a failure stays stored as null (no new request until the page reloads). */
const cache = new Map<string, Promise<WaveformData | null>>();

export function waveformUrl(dir: string, asset: Asset): string {
  return `/api/waveform?dir=${encodeURIComponent(dir)}&asset=${encodeURIComponent(asset.id)}&h=${asset.hash}`;
}

export function loadWaveform(url: string, get: (url: string) => Promise<WaveformData> = (u) => req<WaveformData>(u)): Promise<WaveformData | null> {
  let hit = cache.get(url);
  if (!hit) {
    hit = get(url).then((w) => (w && Array.isArray(w.peaks) && w.duration > 0 ? w : null), () => null);
    cache.set(url, hit);
  }
  return hit;
}
