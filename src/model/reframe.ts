/**
 * Automatic reframe (16:9 ↔ 9:16 ↔ 1:1 ↔ 4:5): a first pass that keeps every scene readable in the new format.
 * Per scene: full-frame layers (backgrounds, wipes) are stretched/covered to the new frame; every other top-level layer
 * goes under a new null "Reenquadro" that fits the content's bounding box (at rest) into the new safe area with a
 * uniform scale — so keyframes, motion paths, parenting and animators keep working, only relative to the group.
 * Pure (no DOM): text width is estimated (0.58 em per character), like the lint without fonts.
 */
import type { Layer, Project, Scene } from './schema';
import { translateLayer, uid } from './project';
import { evaluatedLayer } from './interpolate';
import { vectorBounds } from '../render/vector';

export interface ReframeOptions {
  /** fraction of the new frame the content may use (default 0.9 = 5% margin each side) */
  safe?: number;
  /** cap for growing the content (16:9 → 9:16 shrinks; 9:16 → 16:9 would grow) — default 1.25 */
  maxScale?: number;
}

export interface ReframeReport {
  scenes: { scene: string; scale: number; backgrounds: number; grouped: number }[];
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/**
 * Box of a layer at rest (frame coordinates, no rotation), or null when it has no size to speak of. "At rest" = its
 * pose in the middle of its life (entrances done, exit not started): a product that slides in from below is measured
 * where it lands, not where its base x/y says.
 */
function restBox(base: Layer): Box | null {
  let l = base;
  if (Object.keys(base.keyframes ?? {}).length) {
    try {
      l = evaluatedLayer(base, Math.min(base.duration * 0.5, 2.5));
    } catch {
      l = base;
    }
  }
  const p = (l as unknown as { props: Record<string, unknown> }).props ?? {};
  // invisible at rest (a portal/wipe that only grows at the cut, a faded-out piece): not part of the layout
  if (num(l.opacity, 1) < 0.05 || Math.abs(num(l.scale, 1)) < 0.02) return null;
  let w = num(p.width);
  let h = num(p.height);
  if (l.type === 'text') {
    const lines = String(p.content ?? '').split('\n');
    const fs = num(p.fontSize, 48);
    w = Math.max(...lines.map((s) => s.length)) * fs * 0.58 + Math.max(0, num(p.letterSpacing)) * Math.max(...lines.map((s) => s.length));
    h = lines.length * fs * num(p.lineHeight, 1.2);
  }
  if (l.type === 'null' || l.type === 'camera' || l.type === 'cursor') return null;
  if (l.type === 'vector') {
    // vector items are drawn around the layer's position (local coordinates): their bounds, scaled by the layer
    const vb = vectorBounds((p as { items: never }).items ?? [], Math.min(base.duration * 0.5, 2.5));
    if (!vb || !(vb.width > 0 && vb.height > 0)) return null;
    const k = num(l.scale, 1);
    const kx = k * num(l.scaleX, 1);
    const ky = k * num(l.scaleY, 1);
    const xa = l.x + vb.x * kx, xb = l.x + (vb.x + vb.width) * kx;
    const ya = l.y + vb.y * ky, yb = l.y + (vb.y + vb.height) * ky;
    return { x0: Math.min(xa, xb), y0: Math.min(ya, yb), x1: Math.max(xa, xb), y1: Math.max(ya, yb) };
  }
  if (!(w > 0 && h > 0)) return null;
  const sx = num(l.scale, 1) * num(l.scaleX, 1);
  const sy = num(l.scale, 1) * num(l.scaleY, 1);
  w *= Math.abs(sx);
  h *= Math.abs(sy);
  const x0 = l.x - num(l.anchorX, 0.5) * w;
  const y0 = l.y - num(l.anchorY, 0.5) * h;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/** A layer that covers (almost) the whole old frame: background, full-frame texture, a wipe. */
function isFullFrame(l: Layer, W: number, H: number): boolean {
  const b = restBox(l);
  if (!b) return false;
  const w = Math.min(W, b.x1) - Math.max(0, b.x0);
  const h = Math.min(H, b.y1) - Math.max(0, b.y0);
  return w > 0 && h > 0 && w * h >= 0.9 * W * H;
}

/** Stretches a full-frame layer to the new frame (images/videos cover, keeping their aspect). */
function coverLayer(l: Layer, oldW: number, oldH: number, W: number, H: number) {
  const p = (l as unknown as { props: Record<string, unknown> }).props;
  const fx = W / oldW;
  const fy = H / oldH;
  // position: same relative place
  const dx = l.x * fx - l.x;
  const dy = l.y * fy - l.y;
  translateLayer(l, dx, dy);
  if (l.type === 'image' || l.type === 'video') {
    const k = Math.max(fx, fy);
    p.width = num(p.width) * k;
    p.height = num(p.height) * k;
  } else {
    p.width = num(p.width) * fx;
    p.height = num(p.height) * fy;
  }
  for (const key of ['props.width', 'props.height'] as const) {
    const f = key === 'props.width' ? fx : fy;
    for (const k of l.keyframes[key] ?? []) if (typeof k.value === 'number') k.value *= f;
  }
}

/**
 * Box of a top-level layer including what hangs from it (a null that groups cards, a push-in group): children's boxes
 * are relative to the parent's position and scaled by it. Clipped to the old frame — parts waiting off-screen (an
 * entrance from outside, a marquee) must not inflate the content.
 */
function treeBox(l: Layer, all: Layer[], W: number, H: number, depth = 0): Box | null {
  let b = restBox(l);
  if (depth < 4)
    for (const c of all.filter((x) => x.parent === l.id)) {
      const cb = treeBox(c, all, Infinity, Infinity, depth + 1);
      if (!cb) continue;
      const k = num(l.scale, 1);
      const m: Box = { x0: l.x + cb.x0 * k, y0: l.y + cb.y0 * k, x1: l.x + cb.x1 * k, y1: l.y + cb.y1 * k };
      b = b ? { x0: Math.min(b.x0, m.x0), y0: Math.min(b.y0, m.y0), x1: Math.max(b.x1, m.x1), y1: Math.max(b.y1, m.y1) } : m;
    }
  if (!b) return null;
  if (!Number.isFinite(W)) return b;
  const c = { x0: Math.max(0, b.x0), y0: Math.max(0, b.y0), x1: Math.min(W, b.x1), y1: Math.min(H, b.y1) };
  return c.x1 > c.x0 && c.y1 > c.y0 ? c : null;
}

const union = (bs: Box[]): Box => bs.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));

/** Puts `layers` under a new null that fits their box into `region` (uniform scale, centered). */
function groupInto(sc: Scene, layers: Layer[], box: Box, region: Box, o: Required<ReframeOptions>, name: string): number {
  const bw = Math.max(1, box.x1 - box.x0);
  const bh = Math.max(1, box.y1 - box.y0);
  const rw = region.x1 - region.x0;
  const rh = region.y1 - region.y0;
  const scale = Math.round(Math.min(o.maxScale, (o.safe * rw) / bw, (o.safe * rh) / bh) * 1000) / 1000;
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const group = {
    id: uid('ly'), name, type: 'null', visible: true, locked: false, start: 0, duration: sc.duration,
    x: (region.x0 + region.x1) / 2, y: (region.y0 + region.y1) / 2, anchorX: 0.5, anchorY: 0.5, scale, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
    keyframes: {}, props: { size: 40 },
  } as unknown as Layer;
  for (const l of layers) {
    translateLayer(l, -cx, -cy);
    l.parent = group.id;
  }
  const first = sc.layers.findIndex((l) => layers.includes(l));
  sc.layers.splice(Math.max(0, first), 0, group);
  return scale;
}

/**
 * Two blocks side by side (product | text, title | grid) going to a portrait frame → one above the other (and two
 * stacked blocks going to a landscape frame → side by side). Split at the widest clear gap along the old layout axis.
 */
function splitBlocks(items: { l: Layer; b: Box }[], axis: 'x' | 'y', extent: number): [typeof items, typeof items] | null {
  if (items.length < 2) return null;
  // by CENTERS, not by a clear gap: a wide glow/halo behind the product must not glue the two blocks together
  const c = (x: { b: Box }) => (axis === 'x' ? (x.b.x0 + x.b.x1) / 2 : (x.b.y0 + x.b.y1) / 2);
  const sorted = [...items].sort((a, b) => c(a) - c(b));
  let best = -1;
  let bestGap = 0;
  for (let i = 1; i < sorted.length; i++) {
    const gap = c(sorted[i]) - c(sorted[i - 1]);
    if (gap > bestGap) [best, bestGap] = [i, gap];
  }
  if (best < 0 || bestGap < 0.2 * extent) return null;
  return [sorted.slice(0, best), sorted.slice(best)];
}

function reframeScene(sc: Scene, oldW: number, oldH: number, W: number, H: number, o: Required<ReframeOptions>) {
  const top = sc.layers.filter((l) => !l.parent);
  const full = new Set(top.filter((l) => isFullFrame(l, oldW, oldH)).map((l) => l.id));
  for (const l of top) if (full.has(l.id)) coverLayer(l, oldW, oldH, W, H);
  const content = top.filter((l) => !full.has(l.id) && l.type !== 'camera');
  const items = content.map((l) => ({ l, b: treeBox(l, sc.layers, oldW, oldH) })).filter((x): x is { l: Layer; b: Box } => !!x.b);
  const toPortrait = oldW > oldH && H > W;
  const toLandscape = oldH > oldW && W > H;
  const split = toPortrait ? splitBlocks(items, 'x', oldW) : toLandscape ? splitBlocks(items, 'y', oldH) : null;
  if (split) {
    const [a, b] = split;
    // layers without a box (cursor, nulls with nothing under them) follow the first block
    const loose = content.filter((l) => !items.some((x) => x.l === l));
    const regions: [Box, Box] = toPortrait
      ? [{ x0: 0, y0: H * 0.06, x1: W, y1: H * 0.5 }, { x0: 0, y0: H * 0.5, x1: W, y1: H * 0.94 }]
      : [{ x0: W * 0.04, y0: 0, x1: W * 0.5, y1: H }, { x0: W * 0.5, y0: 0, x1: W * 0.96, y1: H }];
    const s1 = groupInto(sc, [...a.map((x) => x.l), ...loose], union(a.map((x) => x.b)), regions[0], o, 'Reenquadro A');
    const s2 = groupInto(sc, b.map((x) => x.l), union(b.map((x) => x.b)), regions[1], o, 'Reenquadro B');
    return { scale: Math.min(s1, s2), backgrounds: full.size, grouped: content.length };
  }
  const boxes = items.map((x) => x.b);
  if (!content.length) return { scale: 1, backgrounds: full.size, grouped: 0 };
  const bb = boxes.length
    ? boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }))
    : { x0: 0, y0: 0, x1: oldW, y1: oldH };
  const bw = Math.max(1, bb.x1 - bb.x0);
  const bh = Math.max(1, bb.y1 - bb.y0);
  const scale = Math.min(o.maxScale, (o.safe * W) / bw, (o.safe * H) / bh);
  const cx = (bb.x0 + bb.x1) / 2;
  const cy = (bb.y0 + bb.y1) / 2;
  const group: Layer = {
    id: uid('ly'), name: 'Reenquadro', type: 'null', visible: true, locked: false, start: 0, duration: sc.duration,
    x: W / 2, y: H / 2, anchorX: 0.5, anchorY: 0.5, scale: Math.round(scale * 1000) / 1000, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
    keyframes: {}, props: { size: 40 },
  } as unknown as Layer;
  for (const l of content) {
    translateLayer(l, -cx, -cy);
    l.parent = group.id;
  }
  // the group goes right above the backgrounds, so the stacking of the scene does not change
  const firstContent = sc.layers.findIndex((l) => content.includes(l));
  sc.layers.splice(Math.max(0, firstContent), 0, group);
  return { scale: group.scale, backgrounds: full.size, grouped: content.length };
}

/** Reframes a project to width × height in place (see the module comment). */
export function reframeProject(p: Project, width: number, height: number, opts: ReframeOptions = {}): ReframeReport {
  const o = { safe: opts.safe ?? 0.9, maxScale: opts.maxScale ?? 1.25 };
  const oldW = p.settings.width;
  const oldH = p.settings.height;
  p.settings.width = width;
  p.settings.height = height;
  const scenes = p.scenes.map((sc) => ({ scene: sc.name, ...reframeScene(sc, oldW, oldH, width, height, o) }));
  return { scenes };
}
