/**
 * Editor preview performance (never the export): quality while playing/scrubbing and a real-fps meter.
 * - auto: full resolution until a frame takes longer than the frame budget, then 0.5× (and 0.35× if still slow)
 *   while playing or scrubbing; full resolution again as soon as it stops;
 * - draft: 0.5× while playing or scrubbing;
 * - full: always full resolution (frames are dropped when the scene is heavy — the clock never slows down).
 */
import { useSyncExternalStore } from 'react';

export type PreviewQuality = 'auto' | 'full' | 'draft';
export const QUALITY_LABELS: Record<PreviewQuality, string> = { auto: 'Auto', full: 'Completa', draft: 'Rascunho' };

const KEY = 'motionlabs.previewQuality';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function load(): PreviewQuality {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'full' || v === 'draft' || v === 'auto' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

const state = {
  quality: load() as PreviewQuality,
  /** preview frames drawn in the last second while playing (null when stopped) */
  fps: null as number | null,
  /** pixel scale the last interactive frame used (1 = full) */
  scale: 1,
};
let snapshot = { ...state };
const update = (patch: Partial<typeof state>) => {
  Object.assign(state, patch);
  snapshot = { ...state };
  emit();
};

export function setPreviewQuality(q: PreviewQuality) {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    /* private mode: the choice lasts for the session */
  }
  update({ quality: q });
}

export function usePreviewPerf() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => snapshot,
  );
}

// ---------- adaptive scale ----------
const SCALES = [1, 0.5, 0.35];
let level = 0;
let slowFrames = 0;
let fastFrames = 0;

/**
 * Pixel-scale multiplier for the next frame. `interactive` = playing or scrubbing; `budgetMs` = 1000 / project fps.
 */
export function previewScale(interactive: boolean): number {
  if (!interactive || state.quality === 'full') return 1;
  if (state.quality === 'draft') return 0.5;
  return SCALES[level];
}

/** Feeds the adaptive (auto) scale with how long the last interactive frame took to draw. */
export function reportRenderTime(ms: number, budgetMs: number) {
  if (state.quality !== 'auto') return;
  // a frame over ~80% of the budget leaves no room for the rest of the UI: step down after 2 slow frames,
  // step back up after 30 comfortably fast ones (hysteresis, so it does not flicker)
  if (ms > budgetMs * 0.8) {
    fastFrames = 0;
    if (++slowFrames >= 2 && level < SCALES.length - 1) {
      level++;
      slowFrames = 0;
    }
  } else if (ms < budgetMs * 0.35) {
    slowFrames = 0;
    if (++fastFrames >= 30 && level > 0) {
      level--;
      fastFrames = 0;
    }
  }
}

// ---------- fps meter ----------
let stamps: number[] = [];
let fpsTimer: ReturnType<typeof setInterval> | null = null;

/** Call once per preview frame drawn during playback. */
export function markFrame(now: number, scale: number) {
  stamps.push(now);
  if (scale !== state.scale) update({ scale });
  if (!fpsTimer) {
    fpsTimer = setInterval(() => {
      const t = performance.now();
      stamps = stamps.filter((s) => t - s <= 1000);
      update({ fps: stamps.length });
    }, 500);
  }
}

/** Playback stopped: hide the meter. */
export function stopMeter() {
  if (fpsTimer) clearInterval(fpsTimer);
  fpsTimer = null;
  stamps = [];
  if (state.fps !== null || state.scale !== 1) update({ fps: null, scale: 1 });
}
