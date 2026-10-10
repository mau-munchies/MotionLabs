/**
 * The stage's view: pure math, no DOM. World = project pixels (0,0 = top-left of the frame); screen = CSS pixels
 * relative to the top-left of the stage area (the `.preview` element). screen = world * zoom + pan.
 * Used by Preview (hit-testing, handles), the rulers, the guides, the grid and — in B3b — snapping.
 */
export interface View {
  zoom: number;
  panX: number;
  panY: number;
  /** "Ajustar": the view follows the size of the stage area; zoom/pan are ignored until the user zooms or pans */
  fit: boolean;
}
export type Pt = [number, number];
export interface Size { w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Pad { l: number; t: number; r: number; b: number }

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;
/** rulers are this thick, in CSS px */
export const RULER = 20;

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(z) ? z : 1));

export const FIT_VIEW: View = { zoom: 1, panX: 0, panY: 0, fit: true };

const padOf = (p: number | Pad): Pad => (typeof p === 'number' ? { l: p, t: p, r: p, b: p } : p);

/** the zoom that makes `world` fit inside `size` (minus padding), centered. Not clamped: "Ajustar" may go below 10 % on tiny areas. */
export function fitView(size: Size, world: Size, pad: number | Pad = 40): View {
  const p = padOf(pad);
  const aw = Math.max(1, size.w - p.l - p.r);
  const ah = Math.max(1, size.h - p.t - p.b);
  const zoom = Math.max(0.01, Math.min(aw / world.w, ah / world.h));
  return { zoom, panX: p.l + (aw - world.w * zoom) / 2, panY: p.t + (ah - world.h * zoom) / 2, fit: true };
}

/** zoom/pan that frame `rect` (world px) in the area, never beyond the zoom limits */
export function rectView(size: Size, rect: Rect, pad: number | Pad = 60): View {
  const p = padOf(pad);
  const aw = Math.max(1, size.w - p.l - p.r);
  const ah = Math.max(1, size.h - p.t - p.b);
  const zoom = clampZoom(Math.min(aw / Math.max(1, rect.w), ah / Math.max(1, rect.h)));
  return {
    zoom,
    panX: p.l + (aw - rect.w * zoom) / 2 - rect.x * zoom,
    panY: p.t + (ah - rect.h * zoom) / 2 - rect.y * zoom,
    fit: false,
  };
}

/** the view to use for drawing/hit-testing: the fitted one while `fit` is on */
export const resolveView = (v: View, size: Size, world: Size, pad: number | Pad = 40): View => (v.fit ? fitView(size, world, pad) : v);

export const worldToScreen = (v: View, [x, y]: Pt): Pt => [x * v.zoom + v.panX, y * v.zoom + v.panY];
export const screenToWorld = (v: View, [x, y]: Pt): Pt => [(x - v.panX) / v.zoom, (y - v.panY) / v.zoom];

/** zoom by `factor` keeping the world point under `point` (screen) fixed; the result is clamped to the limits */
export function zoomAt(v: View, point: Pt, factor: number): View {
  return zoomTo(v, point, v.zoom * factor);
}

/** same, to an absolute zoom */
export function zoomTo(v: View, point: Pt, zoom: number): View {
  const z = clampZoom(zoom);
  const f = z / v.zoom;
  return { zoom: z, panX: point[0] - (point[0] - v.panX) * f, panY: point[1] - (point[1] - v.panY) * f, fit: false };
}

export const panBy = (v: View, dx: number, dy: number): View => ({ ...v, panX: v.panX + dx, panY: v.panY + dy, fit: false });

/** wheel notches / pixels → zoom factor (Ctrl+wheel and trackpad pinch, which browsers deliver as Ctrl+wheel) */
export const wheelFactor = (deltaY: number, deltaMode = 0): number => {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 100 : deltaY;
  return Math.exp(-Math.max(-100, Math.min(100, px)) * 0.0025);
};

/**
 * Backing-store scale for the canvas: css px × devicePixelRatio × preview quality, but never more pixels than `maxPixels`
 * (zoom 800 % of a 4K frame would otherwise ask for gigabytes).
 */
export function backingScale(zoom: number, dpr: number, quality: number, world: Size, maxPixels = 8.4e6): number {
  const want = zoom * dpr * quality;
  const cap = Math.sqrt(maxPixels / Math.max(1, world.w * world.h));
  return Math.max(0.01, Math.min(want, cap));
}

// ---- rulers ----

const STEPS = [10, 50, 100, 500, 1000, 5000, 10000];
/** adaptive ruler marks: `major` carries a number, `minor` is a plain tick; both in world px */
export function rulerSteps(zoom: number): { major: number; minor: number } {
  const major = STEPS.find((s) => s * zoom >= 48) ?? STEPS[STEPS.length - 1];
  return { major, minor: major / 5 };
}

export interface Tick { pos: number; world: number; major: boolean }
/** ticks of one ruler axis: `from..to` = visible screen range on that axis, `pan` = screen position of world 0 */
export function rulerTicks(zoom: number, pan: number, from: number, to: number): Tick[] {
  const { major, minor } = rulerSteps(zoom);
  const out: Tick[] = [];
  const w0 = Math.floor((from - pan) / zoom / minor) * minor;
  const w1 = Math.ceil((to - pan) / zoom / minor) * minor;
  for (let w = w0; w <= w1; w += minor) out.push({ pos: w * zoom + pan, world: w, major: Math.abs(w % major) < 1e-6 });
  return out;
}

// ---- grid ----

export type GridStep = 'auto' | 40 | 80;
/** grid spacing in world px: 8 % of the shorter side by default; doubled while it would be too dense to read (< 8 css px) */
export function gridSpacing(step: GridStep, world: Size, zoom: number): number {
  let s = step === 'auto' ? Math.max(1, Math.round((Math.min(world.w, world.h) * 0.08) / 2) * 2) : step;
  while (s * zoom < 8 && s < 1e5) s *= 2;
  return s;
}

// ---- safe areas (world px) ----

export interface SafeArea { action: Rect; title: Rect; ui: Rect[] }
const inset = (world: Size, f: number): Rect => ({ x: (world.w * (1 - f)) / 2, y: (world.h * (1 - f)) / 2, w: world.w * f, h: world.h * f });
/** action-safe 90 %, title-safe 80 %; in 9:16 also the Reels/TikTok interface zones (top ~14 %, bottom ~20 %, right ~12 %) */
export function safeAreas(world: Size): SafeArea {
  const vertical = Math.abs(world.w / world.h - 9 / 16) < 0.02;
  const ui: Rect[] = vertical
    ? [
        { x: 0, y: 0, w: world.w, h: world.h * 0.14 },
        { x: 0, y: world.h * 0.8, w: world.w, h: world.h * 0.2 },
        { x: world.w * 0.88, y: world.h * 0.14, w: world.w * 0.12, h: world.h * 0.66 },
      ]
    : [];
  return { action: inset(world, 0.9), title: inset(world, 0.8), ui };
}

// ---- guides ----

export interface Guides { x: number[]; y: number[] }
export const EMPTY_GUIDES: Guides = { x: [], y: [] };
export const sanitizeGuides = (g: unknown): Guides => {
  const nums = (a: unknown) => (Array.isArray(a) ? a.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).slice(0, 200) : []);
  const o = (g && typeof g === 'object' ? g : {}) as Partial<Guides>;
  return { x: nums(o.x), y: nums(o.y) };
};
