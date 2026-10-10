/** Shared vocabulary of the library: palette, curves, timing and a few geometric estimates. */
import { z } from 'zod';
import type { Easing, Keyframe, Layer } from '../model/schema';
import { vectorBounds } from '../render/vector';
import { textWidthEm } from '../render/textMetrics';
import { ease, kf, layer as sdkLayer, type LayerSpec } from '../sdk';
import { uid } from '../model/project';

/** Default palette: warm paper on deep ink, one hot accent and a cool second accent. */
export const PALETTE = {
  ink: '#111318',
  ink2: '#1D2129',
  paper: '#F5F1E8',
  muted: '#A7ADB8',
  accent: '#FF5A36',
  accent2: '#3A5FA8',
  gold: '#F2C14E',
  mint: '#2BB673',
};

/** Curves (principles: no linear motion; entrances expoOut 0.4–0.7 s; exits expoIn 0.25–0.4 s; ≤2% overshoot unless "bouncy"). */
export const E = {
  out: ease.expoOut,
  in: ease.expoIn,
  inOut: { type: 'cubicBezier', x1: 0.65, y1: 0, x2: 0.35, y2: 1 } as Easing,
  /** calm spring, no visible overshoot (~1%) */
  soft: ease.spring(170, 23),
  /** explicit bounce (~16%) — only in recipes tagged "bouncy" */
  bouncy: ease.spring(200, 14),
  hold: ease.hold,
};

// ---------- params ----------
export const color = (def: string, what: string) => z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'cor hex (#RRGGBB)').default(def).describe(what);
export const num = (def: number, min: number, max: number, what: string) => z.number().min(min).max(max).default(def).describe(what);
export const text = (def: string, what: string) => z.string().min(1).max(200).default(def).describe(what);
export const at = (def: number, what = 'início (s)') => num(def, 0, 30, what);

// ---------- keyframe shorthands ----------
/** two-key move: from → to over [t, t+d] with `e` */
export const move = (t: number, d: number, from: number | string, to: number | string, e: Easing = E.out): Keyframe[] => [kf(t, from, e), kf(t + d, to)];

/**
 * Slow push-in kept until the end of the scene (pacing: in Reels something must keep moving after the entrance):
 * scale `from`× → `from` × (1 + amount) between t0 and t1. Merge it with the layer's own scale keys.
 */
export const push = (t0: number, t1: number, amount = 0.05, from = 1): Keyframe[] =>
  t1 - t0 > 0.3 ? [kf(t0, from, E.inOut), kf(t1, from * (1 + amount))] : [];

/** The font a text is set in, for measuring it (a bundled family: real advance widths; anything else: the estimate). */
export interface TextFont {
  family: string;
  weight?: number;
}

/** what recipes set their headlines in (the lint measures the same font, so a fitted title passes it) */
const RECIPE_FONT: TextFont = { family: 'Inter', weight: 800 };

/**
 * Advance of a line in em, measured from the font's real advance widths (default: Inter 800, the recipes' headline
 * font) — display fonts differ up to ~2× (Bebas Neue vs Unbounded). A family that is not bundled falls back to an
 * Inter-shaped estimate: lowercase ≈ 0.55, capitals ≈ 0.7, spaces ≈ 0.26, a little wider in bold. A fixed
 * `charWidth` (e.g. 0.6 for Courier New) overrides both.
 */
function lineEm(line: string, charWidth?: number, font: TextFont = RECIPE_FONT): number {
  if (charWidth) return line.length * charWidth;
  const measured = textWidthEm(line, font.family, font.weight ?? 700);
  if (measured !== null) return measured;
  let em = 0;
  for (const ch of line) em += ch === ' ' ? 0.26 : /[A-ZÀ-Ý0-9]/.test(ch) ? 0.7 : /[mwMW]/.test(ch) ? 0.85 : /[iljtfr.,:;!'|]/.test(ch) ? 0.32 : 0.56;
  return em * 1.04; // bold headroom
}

export function textSize(content: string, size: number, lineHeight = 1.1, charWidth?: number, font?: TextFont): { width: number; height: number } {
  const lines = content.split('\n');
  return { width: Math.max(...lines.map((l) => lineEm(l, charWidth, font))) * size, height: lines.length * size * lineHeight };
}

/** shrinks a font size so `content` fits in `maxWidth` (measured with `font` when it is a bundled family, else estimated) */
export function fitSize(content: string, size: number, maxWidth: number, charWidth?: number, font?: TextFont): number {
  const w = textSize(content, size, 1, charWidth, font).width;
  return w > maxWidth ? Math.floor((size * maxWidth) / w) : size;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The scene's content riding one slow push: a null at (x, y) scales `amount` from `from` to `to` and the layers
 * (those without a parent of their own) hang from it — positions and x/y keyframes become relative to it, so nothing
 * moves at rest. Pacing weighs a push by the area it carries: a push on one title that a long text shrank is too
 * small, the whole group is not (wave 4).
 */
export function pushGroup(layers: LayerSpec[], o: { x: number; y: number; from: number; to: number; amount?: number; name?: string }): LayerSpec[] {
  const id = uid('ly');
  const shift = (kfs: Keyframe[] | undefined, d: number) => kfs?.map((k) => (typeof k.value === 'number' ? { ...k, value: k.value - d } : k));
  const kids = layers.map((l) => {
    if (l.parent) return l;
    const keys = l.keyframes ?? {};
    return {
      ...l, parent: id, x: l.x - o.x, y: l.y - o.y,
      keyframes: { ...keys, ...(keys.x ? { x: shift(keys.x, o.x)! } : {}), ...(keys.y ? { y: shift(keys.y, o.y)! } : {}) },
    } as LayerSpec;
  });
  return [sdkLayer.null({ id, name: o.name ?? 'Grupo', x: o.x, y: o.y, keys: { scale: push(o.from, o.to, o.amount ?? 0.04) } }), ...kids];
}

/** The layer's content box in its local space ((0,0) = layer position): center and size. Text is estimated. */
export function localBox(layer: Layer): { cx: number; cy: number; w: number; h: number } {
  let w = 200;
  let h = 200;
  switch (layer.type) {
    case 'text': {
      const s = textSize(layer.props.content, layer.props.fontSize, layer.props.lineHeight);
      // generous width: the estimate is rough and a clipped glyph is worse than a wide mask
      w = s.width * 1.25 + layer.props.fontSize;
      h = s.height;
      break;
    }
    case 'shape':
    case 'image':
    case 'video':
    case 'comp':
    case 'component':
    case 'procedural':
      w = layer.props.width;
      h = layer.props.height;
      break;
    case 'vector': {
      const b = vectorBounds(layer.props.items, 0);
      if (b) return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height };
      break;
    }
    case 'null':
    case 'cursor':
      w = h = layer.props.size;
  }
  return { cx: (0.5 - layer.anchorX) * w, cy: (0.5 - layer.anchorY) * h, w, h };
}

/** Seconds the layer stays on screen inside its scene. */
export const onScreen = (layer: Layer, sceneDuration: number) => Math.max(0, Math.min(layer.duration, sceneDuration - layer.start));

/** #rgb / #rgba / #rrggbbaa → #rrggbb (to append an alpha) */
export function hex6(c: string): string {
  const h = c.replace('#', '');
  const full = h.length <= 4 ? h.slice(0, 3).split('').map((x) => x + x).join('') : h.slice(0, 6);
  return `#${full}`;
}

/**
 * Width a main block (panel, card, prompt box, CTA, headline) uses in this frame: ~84% of a tall frame, ~76% of a
 * square, ~65% of a wide one. Sized by the short side, blocks look shrunk in 9:16 (v1.1 review).
 */
export const blockWidth = (ctx: { width: number; height: number }) => {
  const r = ctx.width / ctx.height;
  return Math.round(ctx.width * (r < 0.85 ? 0.84 : r > 1.2 ? 0.65 : 0.76));
};

/** smallest headline size: 8% of the frame height (a title under it reads as a caption in Reels) */
export const titleMin = (ctx: { width: number; height: number }) => Math.round(ctx.height * 0.08);

/**
 * A text recipe's size: an explicit px size as given; 0 = automatic — the recipe's design size (px for a 1080 frame)
 * scaled to the frame, never under the title size (154 px in 9:16; a fixed 96 px read as a caption there). `floor`
 * replaces the title size for text that is not a title (a caption).
 */
export function autoSize(ctx: { width: number; height: number }, size: number, design: number, floor = titleMin(ctx)): number {
  if (size > 0) return size;
  return Math.max(Math.round((design * Math.min(ctx.width, ctx.height)) / 1080), floor);
}

/**
 * A headline that keeps its size: in a tall frame it breaks into 2–3 balanced lines before it shrinks (one long line
 * shrunk to fit a 9:16 width read as small print); elsewhere — or when the author wrote their own "\n" — it only
 * shrinks to fit. No line is a lone word while the others have several (no widow). `charWidth` for monospace fonts.
 */
export function wrapHeadline(content: string, size: number, maxWidth: number, tall: boolean, font?: TextFont, charWidth?: number): { text: string; size: number } {
  const w = (s: string) => textSize(s, size, 1, charWidth, font).width;
  const words = content.trim().split(/\s+/);
  // the author's own breaks stay — unless, in a tall frame, they would shrink the headline (breaks chosen for a wide frame)
  const own = content.includes('\n') && (!tall || w(content) <= maxWidth);
  if (!tall || own || words.length < 2) return { text: content, size: fitSize(content, size, maxWidth, charWidth, font) };
  const n = words.length;
  const line = (a: number, b: number) => words.slice(a, b).join(' ');
  // fewest lines that keep ≥ 92% of the size: "menos esforço, / mais motion" a little smaller reads better than
  // "menos / esforço, / mais motion" at full size
  const options: { lines: string[]; width: number }[] = [];
  for (let L = 1; L <= Math.min(3, n); L++) {
    // every way to cut n words into L lines (n is small: a headline)
    const cuts: number[][] = L === 1 ? [[]] : L === 2 ? words.slice(1).map((_, i) => [i + 1]) : [];
    if (L === 3) for (let i = 1; i < n - 1; i++) for (let j = i + 1; j < n; j++) cuts.push([i, j]);
    let pick: { lines: string[]; width: number } | null = null;
    for (const c of cuts) {
      const bounds = [0, ...c, n];
      const counts = bounds.slice(1).map((b, k) => b - bounds[k]);
      // no lone word on a line when there are words enough for two per line
      if (L > 1 && n >= 2 * L && counts.some((k) => k < 2)) continue;
      const lines = bounds.slice(1).map((b, k) => line(bounds[k], b));
      const width = Math.max(...lines.map(w));
      if (!pick || width < pick.width - 1e-6) pick = { lines, width };
    }
    if (pick) options.push(pick);
  }
  const keep = (o: { width: number }) => Math.min(1, maxWidth / o.width);
  const chosen = options.find((o) => keep(o) >= 0.92) ?? options.reduce((a, o) => (keep(o) > keep(a) ? o : a), options[0]);
  const text = (chosen?.lines ?? [content]).join('\n');
  return { text, size: fitSize(text, size, maxWidth, charWidth, font) };
}

/** smallest readable text for the frame (the lint's tiny-text rule: 3% of the height in portrait, 2.5% otherwise, plus margin) */
export const minText = (ctx: { width: number; height: number }) => Math.ceil((ctx.height > ctx.width ? 0.031 : 0.026) * ctx.height);

/** Text and size that fit `maxWidth`: shrinks down to `min`, then breaks into two lines at the space nearest the middle. */
export function fitText(content: string, size: number, maxWidth: number, min: number, font?: TextFont): { text: string; size: number } {
  const one = content.replace(/\n/g, ' ');
  const s = fitSize(one, size, maxWidth, undefined, font);
  if (s >= min || !one.includes(' ')) return { text: one, size: Math.max(s, Math.min(size, min)) };
  const mid = one.length / 2;
  let cut = -1;
  for (let i = 0; i < one.length; i++) if (one[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
  const two = `${one.slice(0, cut)}\n${one.slice(cut + 1)}`;
  return { text: two, size: Math.max(min, fitSize(two, size, maxWidth, undefined, font)) };
}

/**
 * A headline at `want` px: one line while it fits at ≥ `floor` (default 85% of `want`), else two lines; never wider
 * than `maxWidth` (a single long word shrinks instead of overflowing).
 */
export function fitHeadline(content: string, want: number, maxWidth: number, font?: TextFont, floor = Math.round(want * 0.85)): { text: string; size: number } {
  const f = fitText(content, want, maxWidth, Math.min(want, floor), font);
  return { text: f.text, size: Math.min(f.size, fitSize(f.text, f.size, maxWidth, undefined, font)) };
}

/**
 * `n` well-spread points in [0,1]² (a jittered grid, then shuffled), seeded — scattered layouts never clump.
 * `rand(seed, i)` must be a pure [0,1) generator.
 */
export function scatter(n: number, seed: number, rand: (seed: number, i: number) => number): [number, number][] {
  const cols = Math.ceil(Math.sqrt(n * 0.6));
  const rows = Math.ceil(n / cols);
  const cells = Array.from({ length: cols * rows }, (_, i) => i);
  // seeded shuffle so partial grids are not always the top rows
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rand(seed, 1000 + i) * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells.slice(0, n).map((c, i) => [((c % cols) + 0.15 + rand(seed, i * 2) * 0.7) / cols, (Math.floor(c / cols) + 0.15 + rand(seed, i * 2 + 1) * 0.7) / rows]);
}
