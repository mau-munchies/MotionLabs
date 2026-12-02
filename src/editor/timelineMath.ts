/**
 * Pure timeline math (seconds): magnet snapping (clip edges, scene edges, playhead, beats), "select by playhead"
 * helpers and zoom-to-selection. No React, no store: Timeline.tsx feeds it the context.
 */
import { EPS, findLayer, sceneIndexAt } from '../model/project';
import type { Project, Scene } from '../model/schema';
import { timelineQuery } from '../model/timelineQuery';

export interface SnapContext {
  fps: number;
  /** pixels per second of the timeline */
  pps: number;
  magnet: boolean;
  beatOn: boolean;
  beat?: { bpm: number; offset: number; beatsPerBar: number };
  /** film-time targets (edges of other layers, scene edges, playhead) */
  targets: number[];
  /** snap radius in screen pixels (default 8) */
  px?: number;
}

/** closest snap target to `abs` (film time) within the radius, or null (magnet off / nothing near) */
export function nearestTarget(abs: number, c: SnapContext): number | null {
  if (!c.magnet) return null;
  const candidates = c.targets.slice();
  if (c.beatOn && c.beat && c.beat.bpm > 0) {
    const step = 60 / c.beat.bpm;
    candidates.push(c.beat.offset + Math.round((abs - c.beat.offset) / step) * step);
  }
  const radius = (c.px ?? 8) / c.pps;
  let best: number | null = null;
  let bestD = Infinity;
  for (const t of candidates) {
    const d = Math.abs(t - abs);
    if (d <= radius && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** snaps a time local to a scene (`base` = film time of the scene start) to a target, else to the frame grid */
export function snapTimeline(t: number, base: number, c: SnapContext): number {
  const hit = nearestTarget(base + t, c);
  return hit !== null ? hit - base : Math.round(t * c.fps) / c.fps;
}

/** new start for a bar being moved: snaps its start or its end, whichever is closer to a target */
export function snapMove(start: number, duration: number, base: number, c: SnapContext): number {
  const a = nearestTarget(base + start, c);
  const b = nearestTarget(base + start + duration, c);
  const da = a === null ? Infinity : Math.abs(a - (base + start));
  const db = b === null ? Infinity : Math.abs(b - (base + start + duration));
  if (a !== null && da <= db) return a - base;
  if (b !== null) return b - base - duration;
  return Math.round(start * c.fps) / c.fps;
}

/** film-time edges to snap to: other layers' start/end, the scene's start/end and the playhead; sorted, unique */
export function edgeTargets(scene: Scene, o: { exclude?: string; playhead?: number }): number[] {
  const all = [scene.start, scene.start + scene.duration];
  for (const l of scene.layers) if (l.id !== o.exclude) all.push(scene.start + l.start, scene.start + l.start + l.duration);
  if (o.playhead !== undefined) all.push(o.playhead);
  all.sort((x, y) => x - y);
  return all.filter((t, i) => i === 0 || t - all[i - 1] > EPS);
}

const selectable = (l: Scene['layers'][number]) => l.type !== 'camera' && !l.locked;

/** ids of the layers (not camera / locked) that end at or before `localT` */
export function layersEndingBefore(scene: Scene, localT: number): string[] {
  return scene.layers.filter((l) => selectable(l) && l.start + l.duration <= localT + EPS).map((l) => l.id);
}

/** ids of the layers (not camera / locked) that start at or after `localT` */
export function layersStartingAfter(scene: Scene, localT: number): string[] {
  return scene.layers.filter((l) => selectable(l) && l.start >= localT - EPS).map((l) => l.id);
}

/** a seam: media layer `a` ends where media layer `b` starts; `t` = end of `a`, local to the scene */
export interface Seam {
  aId: string;
  bId: string;
  t: number;
}

/**
 * Seams between media layers (video / image) of a scene: `b` starts after `a` (never together) within one frame of
 * where `a` ends — the `nextClip` rule of the SDK. A layer that fills the whole scene (a background) never forms one.
 * Sorted by `t`.
 */
export function findSeams(scene: Scene, fps: number): Seam[] {
  const media = scene.layers.filter((l) => (l.type === 'video' || l.type === 'image') && !(l.start <= EPS && l.start + l.duration >= scene.duration - EPS));
  const seams: Seam[] = [];
  for (const a of media) {
    const t = a.start + a.duration;
    for (const b of media) {
      if (b !== a && b.start > a.start + EPS && Math.abs(b.start - t) <= 1 / fps + EPS) seams.push({ aId: a.id, bId: b.id, t });
    }
  }
  return seams.sort((x, y) => x.t - y.t);
}

/** film-time extent of the selected layers, or null when none is found */
export function selectionSpan(project: Project, ids: string[]): { from: number; to: number } | null {
  let from = Infinity;
  let to = -Infinity;
  for (const id of ids) {
    const f = findLayer(project, id);
    if (!f) continue;
    from = Math.min(from, f.scene.start + f.layer.start);
    to = Math.max(to, f.scene.start + f.layer.start + f.layer.duration);
  }
  return from <= to ? { from, to } : null;
}

/** zoom + scroll that fit [from, to] in `avail` px (the Timeline adds its left padding to scrollLeft) */
export function zoomToRange(from: number, to: number, avail: number): { pps: number; scrollLeft: number } {
  const span = Math.max(to - from, 0.1);
  const pps = Math.min(600, Math.max(10, (avail * 0.9) / span));
  return { pps, scrollLeft: Math.max(0, from * pps - 0.05 * avail) };
}

/**
 * How many waveform columns a bar `widthPx` wide gets: one per 2 px, but never more than the peaks its `len` seconds
 * cover (a column narrower than a peak shows nothing new) — so a very wide bar at high zoom stays at ≤ 2000 columns.
 */
export function waveformColumns(widthPx: number, peakCount: number, duration: number, len: number): number {
  const inRange = duration > 0 ? Math.ceil((len / duration) * peakCount) : 0;
  return Math.max(1, Math.min(Math.floor(widthPx / 2), inRange));
}

/**
 * Waveform columns for the part of a file shown by a bar: per column the largest peak in its slice of
 * `[offset, offset + len)` seconds (the peaks spread evenly over `duration`); past the end of the file it is 0.
 */
export function peakSlice(peaks: number[], duration: number, offset: number, len: number, columns: number): number[] {
  const n = peaks.length;
  return Array.from({ length: columns }, (_, c) => {
    const ts = offset + (c * len) / columns;
    const te = offset + ((c + 1) * len) / columns;
    const i0 = Math.floor((ts / duration) * n);
    const i1 = Math.min(n, Math.max(i0 + 1, Math.ceil((te / duration) * n)));
    let max = 0;
    for (let i = Math.max(0, i0); i < i1; i++) if (peaks[i] > max) max = peaks[i];
    return max;
  });
}

/** thumbnails that fit a bar `widthPx` wide: tiles as wide as the clip's aspect makes them at `heightPx` (at least 16 px) */
export function thumbSlots(widthPx: number, heightPx: number, aspect: number, maxSlots = 60): { count: number; tileW: number } {
  const tileW = Math.max(16, Math.round(heightPx * aspect));
  return { count: Math.min(maxSlots, Math.max(1, Math.ceil(widthPx / tileW))), tileW };
}

/**
 * Frame-cache indices shown by the thumbnails of a video bar: the middle of each of the `count` slices of the clip,
 * read at its playback rate from `trimIn` (wrapping inside the asset when it loops, clamped to its last frame).
 * Time remap (`props.time`) is ignored: the strip shows the clip without remapping.
 */
export function videoThumbIndices(
  v: { duration: number; trimIn: number; rate: number; loop: boolean; assetDuration: number; fps: number },
  count: number,
): number[] {
  const last = Math.max(0, Math.floor(v.assetDuration * v.fps) - 1);
  return Array.from({ length: count }, (_, i) => {
    let src = v.trimIn + ((i + 0.5) / count) * v.duration * v.rate;
    if (v.loop && v.assetDuration > 0) src %= v.assetDuration;
    return Math.max(0, Math.min(last, Math.floor(src * v.fps + 1e-6)));
  });
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** film-time range of a ruler drag from `t0` to `t1`: ordered, clipped to `[0, total]`, 3 places; null under 2 frames (a tap) */
export function rangeFromDrag(t0: number, t1: number, total: number, fps: number): { from: number; to: number } | null {
  const from = Math.max(0, Math.min(t0, t1));
  const to = Math.min(total, Math.max(t0, t1));
  return to - from + EPS < 2 / fps ? null : { from: r3(from), to: r3(to) };
}

/**
 * Fields of a "range" request for film seconds `[from, to]`: `time` is the middle (the frame the PNG shows), `layerIds` the
 * layers visible anywhere inside (unique, in the order of the hits), the scene is the one at the middle.
 */
export function rangeRequestFields(project: Project, from: number, to: number): { from: number; to: number; time: number; layerIds: string[]; sceneId?: string; sceneName?: string } {
  const time = r3((from + to) / 2);
  const hits = timelineQuery(project, { from: from + 0.001, to: Math.max(from + 0.001, to - 0.001) });
  const scene = project.scenes[sceneIndexAt(project, time)];
  return { from, to, time, layerIds: [...new Set(hits.map((h) => h.layerId))], sceneId: scene?.id, sceneName: scene?.name };
}
