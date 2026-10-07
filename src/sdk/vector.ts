/**
 * Vector layer builders (`v.*`) — AE-style shape layers for `layer.vector(items, opts)`.
 *
 *   layer.vector([
 *     v.ring(120, { width: 14, color: '#FBC751', draw: { at: 0.2, duration: 0.8 } }),
 *     v.group('badge', [v.star(5, 60), v.fill('#2F4C34')], { y: -10 }),
 *   ], { x: 540, y: 960 })
 *
 * Rules (same as the schema): items run top to bottom inside each group; geometry adds paths;
 * operators (trim, roundCorners, …) change the paths ABOVE them in the same group; a paint
 * (fill/stroke) paints the paths above it, and a later paint is drawn on top; repeater copies
 * everything above it. Coordinates are local to the layer: (0,0) is the layer position.
 *
 * Names: items are addressed by `name` in keyframe paths ("props.items.badge.items.fill.color").
 * Give a name to anything you will animate; omitted names are filled in (rect, rect2, …).
 * Animations attached with `v.animate` (and by helpers like `v.lineDraw`) are turned into layer
 * keyframes with the right path by `layer.vector`.
 */
import { uid } from '../model/project';
import type { BezierPathData, Easing, Gradient, Keyframe, PathKey, VectorItem } from '../model/schema';
import { ellipse as ellipsePath, fromPoints, polystar as polystarPath, rect as rectPath, type BezierPath, type Vec2 } from '../vector';

export type { VectorItem, Gradient, BezierPathData };
export type { BezierPath, Vec2 };

type Item<T extends VectorItem['type']> = Extract<VectorItem, { type: T }>;
/** Keyframes by path RELATIVE to an item (e.g. "end", "width", "items.dot.x"). */
export type ItemKeys = Record<string, Keyframe[]>;

interface Named {
  /** unique within its group; no dots */
  name?: string;
  hidden?: boolean;
}

const AUTO = new WeakSet<object>();
const ANIM = new WeakMap<object, ItemKeys>();

function make<T extends VectorItem>(fields: Omit<T, 'name' | 'hidden'>, o: Named, auto: string): T {
  const item = { ...fields, name: o.name ?? auto, ...(o.hidden ? { hidden: true } : {}) } as T;
  if (o.name === undefined) AUTO.add(item);
  return item;
}

const EXPO_OUT: Easing = { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 };
const key = (time: number, value: number, easing: Easing = { type: 'linear' }): Keyframe => ({ id: uid('kf'), time, value, easing });

// ---------- geometry input ----------
/** Anything that can become path geometry: v.* geometry items, bezier paths or a list of [x,y] points. */
export type Geometry = VectorItem | VectorItem[] | BezierPath | BezierPath[] | Vec2[];

const isBezier = (x: unknown): x is BezierPath => !!x && typeof x === 'object' && Array.isArray((x as BezierPath).vertices);
const isPoint = (x: unknown): x is Vec2 => Array.isArray(x) && x.length === 2 && typeof x[0] === 'number' && typeof x[1] === 'number';

const toData = (p: BezierPath): BezierPathData => ({
  vertices: p.vertices.map((q) => [q[0], q[1]]),
  inTangents: p.inTangents.map((q) => [q[0], q[1]]),
  outTangents: p.outTangents.map((q) => [q[0], q[1]]),
  closed: p.closed,
});

function toPaths(shape: BezierPath | BezierPath[] | Vec2[], o: { closed?: boolean; smooth?: number }): BezierPathData[] {
  if (isBezier(shape)) return [toData(shape)];
  if (shape.length && shape.every(isPoint)) return [toData(fromPoints(shape as Vec2[], { closed: o.closed, smooth: o.smooth }))];
  return (shape as BezierPath[]).map(toData);
}

function toGeometry(g: Geometry): VectorItem[] {
  if (isBezier(g)) return [v.path(g)];
  if (Array.isArray(g)) {
    if (g.length && (g as unknown[]).every(isPoint)) return [v.path(g as Vec2[])];
    if (g.length && (g as unknown[]).every(isBezier)) return [v.path(g as BezierPath[])];
    return g as VectorItem[];
  }
  return [g];
}

// ---------- gradients ----------
/** Colors spread evenly, [offset, color] pairs or {offset, color} objects (offset 0–1). */
export type StopsInput = string[] | [number, string][] | { offset: number; color: string }[];

function stops(s: StopsInput): Gradient['stops'] {
  return s.map((x, i) => {
    if (typeof x === 'string') return { offset: s.length > 1 ? i / (s.length - 1) : 0, color: x };
    if (Array.isArray(x)) return { offset: x[0], color: x[1] };
    return { offset: x.offset, color: x.color };
  });
}

const paintColor = (p: string | Gradient) => (typeof p === 'string' ? p : (p.stops[0]?.color ?? '#ffffff'));
const paintGradient = (p: string | Gradient) => (typeof p === 'string' ? {} : { gradient: p });

// ---------- animation options for helpers ----------
export interface DrawOptions {
  /** start time, s relative to the layer (default 0) */
  at?: number;
  /** default 0.8 s */
  duration?: number;
  /** default expoOut */
  easing?: Easing;
  /** trim end at the start of the animation, % (default 0) */
  from?: number;
  /** trim end at the end of the animation, % (default 100) */
  to?: number;
}

function drawKeys(d: DrawOptions | true | undefined, defTo = 100): ItemKeys {
  if (!d) return {};
  const o = d === true ? {} : d;
  const at = o.at ?? 0;
  return { 'items.trim.end': [key(at, o.from ?? 0, o.easing ?? EXPO_OUT), key(at + (o.duration ?? 0.8), o.to ?? defTo)] };
}

export interface GroupTransform extends Named {
  x?: number;
  y?: number;
  anchorX?: number;
  anchorY?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  /** degrees */
  rotation?: number;
  opacity?: number;
}

interface At {
  x?: number;
  y?: number;
}

/** Raw bezier shapes (for v.morph keys, v.path and v.lineDraw), centered on `center` (default 0,0). */
const shape = {
  rect: (width: number, height: number, roundness = 0, center: Vec2 = [0, 0]): BezierPath => rectPath(width, height, roundness, center),
  ellipse: (width: number, height = width, center: Vec2 = [0, 0]): BezierPath => ellipsePath(width, height, center),
  circle: (radius: number, center: Vec2 = [0, 0]): BezierPath => ellipsePath(radius * 2, radius * 2, center),
  /** star centered on (x, y): outerRadius = center → tips, innerRadius = center → valleys (radii, not diameters) */
  star: (points = 5, outerRadius = 100, innerRadius = outerRadius / 2, o: { rotation?: number; center?: Vec2; outerRoundness?: number; innerRoundness?: number } = {}): BezierPath =>
    polystarPath({ type: 'star', points, outerRadius, innerRadius, ...o }),
  /** regular polygon centered on (x, y); radius = center → a vertex (the polygon spans 2 × radius) */
  polygon: (points: number, radius: number, o: { rotation?: number; center?: Vec2; roundness?: number } = {}): BezierPath =>
    polystarPath({ type: 'polygon', points, outerRadius: radius, outerRoundness: o.roundness, rotation: o.rotation, center: o.center }),
  /** polyline through the points; smooth 1 = Catmull-Rom curve */
  points: (pts: Vec2[], o: { closed?: boolean; smooth?: number } = {}): BezierPath => fromPoints(pts, o),
};

export const v = {
  /** raw bezier shapes: v.shape.circle(80), v.shape.rect(160, 160, 24) … (for morph keys) */
  shape,

  // ----- geometry -----
  /** rectangle centered on (x, y); width × height = its FULL size (not half); `roundness` = corner radius in px */
  rect: (width: number, height: number, o: Named & At & { roundness?: number } = {}): Item<'rect'> =>
    make({ type: 'rect', x: o.x ?? 0, y: o.y ?? 0, width, height, roundness: o.roundness ?? 0 }, o, 'rect'),
  /** ellipse centered on (x, y); width × height = its full DIAMETERS (v.circle takes a radius) */
  ellipse: (width: number, height = width, o: Named & At = {}): Item<'ellipse'> =>
    make({ type: 'ellipse', x: o.x ?? 0, y: o.y ?? 0, width, height }, o, 'ellipse'),
  /** circle centered on (x, y) — RADIUS (diameter = 2 × radius) */
  circle: (radius: number, o: Named & At = {}): Item<'ellipse'> =>
    make({ type: 'ellipse', x: o.x ?? 0, y: o.y ?? 0, width: radius * 2, height: radius * 2 }, o, 'circle'),
  /** AE polystar; roundness in %, rotation in degrees (0 = first point up) */
  polystar: (
    o: Named & At & { star?: boolean; points?: number; outerRadius?: number; innerRadius?: number; outerRoundness?: number; innerRoundness?: number; rotation?: number } = {},
  ): Item<'polystar'> => {
    const outer = o.outerRadius ?? 100;
    return make(
      {
        type: 'polystar', x: o.x ?? 0, y: o.y ?? 0, star: o.star ?? true, points: o.points ?? 5, outerRadius: outer,
        innerRadius: o.innerRadius ?? outer / 2, outerRoundness: o.outerRoundness ?? 0, innerRoundness: o.innerRoundness ?? 0, rotation: o.rotation ?? 0,
      },
      o,
      o.star === false ? 'polygon' : 'star',
    );
  },
  star: (points = 5, outerRadius = 100, innerRadius = outerRadius / 2, o: Named & At & { outerRoundness?: number; innerRoundness?: number; rotation?: number } = {}) =>
    v.polystar({ ...o, star: true, points, outerRadius, innerRadius }),
  polygon: (points: number, radius: number, o: Named & At & { roundness?: number; rotation?: number } = {}) =>
    v.polystar({ ...o, star: false, points, outerRadius: radius, outerRoundness: o.roundness }),
  /** free bezier path(s); a list of [x,y] points becomes a polyline (`smooth: 1` = curve through the points) */
  path: (shape: BezierPath | BezierPath[] | Vec2[], o: Named & { closed?: boolean; smooth?: number } = {}): Item<'path'> =>
    make({ type: 'path', paths: toPaths(shape, o) }, o, 'path'),
  /** path that morphs between shapes over time (easing = towards the next key; default easeInOut) */
  morph: (
    keys: { time: number; shape: BezierPath | BezierPath[] | Vec2[]; easing?: Easing }[],
    o: Named & { closed?: boolean; smooth?: number } = {},
  ): Item<'path'> => {
    if (!keys.length) throw new Error('v.morph: informe ao menos uma chave');
    const sorted = [...keys].sort((a, b) => a.time - b.time);
    const list: PathKey[] = sorted.map((k) => ({ id: uid('pk'), time: k.time, paths: toPaths(k.shape, o), easing: k.easing ?? { type: 'easeInOut' } }));
    return make({ type: 'path', paths: list[0].paths, keys: list }, o, 'morph');
  },
  /** group with its own transform; anchor is the pivot for scale/rotation (local coordinates) */
  group: (name: string | undefined, items: VectorItem[], t: GroupTransform = {}): Item<'group'> =>
    make(
      {
        type: 'group', x: t.x ?? 0, y: t.y ?? 0, anchorX: t.anchorX ?? 0, anchorY: t.anchorY ?? 0, scale: t.scale ?? 1, scaleX: t.scaleX ?? 1,
        scaleY: t.scaleY ?? 1, rotation: t.rotation ?? 0, opacity: t.opacity ?? 1, items,
      },
      { ...t, name },
      'group',
    ),

  // ----- paints -----
  /** solid color or a gradient from v.linearGradient / v.radialGradient */
  fill: (paint: string | Gradient = '#ffffff', o: Named & { opacity?: number; rule?: 'nonzero' | 'evenodd' } = {}): Item<'fill'> =>
    make({ type: 'fill', color: paintColor(paint), opacity: o.opacity ?? 1, rule: o.rule ?? 'nonzero', ...paintGradient(paint) }, o, 'fill'),
  stroke: (
    paint: string | Gradient = '#ffffff',
    width = 4,
    o: Named & { opacity?: number; cap?: 'butt' | 'round' | 'square'; join?: 'miter' | 'round' | 'bevel'; miterLimit?: number; dash?: number[]; dashOffset?: number } = {},
  ): Item<'stroke'> =>
    make(
      {
        type: 'stroke', color: paintColor(paint), opacity: o.opacity ?? 1, width, cap: o.cap ?? 'round', join: o.join ?? 'round',
        miterLimit: o.miterLimit ?? 4, dash: o.dash ?? [], dashOffset: o.dashOffset ?? 0, ...paintGradient(paint),
      },
      o,
      'stroke',
    ),
  /** linear gradient from (x1,y1) to (x2,y2), local coordinates (default: horizontal, −100 → 100) */
  linearGradient: (s: StopsInput, o: { x1?: number; y1?: number; x2?: number; y2?: number } = {}): Gradient => ({
    kind: 'linear', x1: o.x1 ?? -100, y1: o.y1 ?? 0, x2: o.x2 ?? 100, y2: o.y2 ?? 0, r: 0, stops: stops(s),
  }),
  radialGradient: (s: StopsInput, o: { cx?: number; cy?: number; r?: number } = {}): Gradient => ({
    kind: 'radial', x1: o.cx ?? 0, y1: o.cy ?? 0, x2: o.cx ?? 0, y2: o.cy ?? 0, r: o.r ?? 100, stops: stops(s),
  }),

  // ----- operators -----
  /** start/end in %, offset in degrees; individual = all paths above as one continuous length */
  trim: (o: Named & { start?: number; end?: number; offset?: number; mode?: 'simultaneous' | 'individual' } = {}): Item<'trim'> =>
    make({ type: 'trim', start: o.start ?? 0, end: o.end ?? 100, offset: o.offset ?? 0, mode: o.mode ?? 'simultaneous' }, o, 'trim'),
  /** copies everything above it; copy k gets the step transform k times; scale is a factor (1 = 100%) */
  repeater: (
    copies: number,
    o: Named & {
      offset?: number; x?: number; y?: number; anchorX?: number; anchorY?: number; scale?: number; rotation?: number;
      startOpacity?: number; endOpacity?: number; composite?: 'below' | 'above';
    } = {},
  ): Item<'repeater'> =>
    make(
      {
        type: 'repeater', copies, offset: o.offset ?? 0, x: o.x ?? 0, y: o.y ?? 0, anchorX: o.anchorX ?? 0, anchorY: o.anchorY ?? 0,
        scale: o.scale ?? 1, rotation: o.rotation ?? 0, startOpacity: o.startOpacity ?? 1, endOpacity: o.endOpacity ?? 1, composite: o.composite ?? 'below',
      },
      o,
      'repeater',
    ),
  roundCorners: (radius: number, o: Named = {}): Item<'roundCorners'> => make({ type: 'roundCorners', radius }, o, 'roundCorners'),
  /** + bloat / − pucker, in % */
  puckerBloat: (amount: number, o: Named = {}): Item<'puckerBloat'> => make({ type: 'puckerBloat', amount }, o, 'puckerBloat'),
  /** degrees at the center (cx, cy), fading to 0 at the outermost point */
  twist: (angle: number, o: Named & { cx?: number; cy?: number } = {}): Item<'twist'> =>
    make({ type: 'twist', angle, cx: o.cx ?? 0, cy: o.cy ?? 0 }, o, 'twist'),
  zigZag: (size: number, ridges: number, o: Named & { smooth?: boolean } = {}): Item<'zigZag'> =>
    make({ type: 'zigZag', size, ridges, smooth: o.smooth ?? false }, o, 'zigZag'),
  /** seeded wobble of the vertices: ±size px, `speed` wiggles per second, `detail` extra points per segment */
  wiggle: (size: number, o: Named & { speed?: number; detail?: number; correlation?: number; seed?: number; smooth?: boolean } = {}): Item<'wiggle'> =>
    make(
      { type: 'wiggle', size, speed: o.speed ?? 2, detail: o.detail ?? 3, correlation: o.correlation ?? 50, seed: o.seed ?? 0, smooth: o.smooth ?? true },
      o,
      'wiggle',
    ),

  // ----- animation -----
  /**
   * Attaches keyframes to an item by RELATIVE path ("end", "color", "items.dot.width"); `layer.vector`
   * turns them into layer keyframes ("props.items.<names…>.end"). Returns the same item.
   *   v.animate(v.trim({ name: 'reveal' }), { end: [kf(0, 0, ease.expoOut), kf(1, 100)] })
   */
  animate<T extends VectorItem>(item: T, keys: ItemKeys): T {
    const cur = ANIM.get(item) ?? {};
    for (const [p, list] of Object.entries(keys)) cur[p] = [...(cur[p] ?? []), ...list].sort((a, b) => a.time - b.time);
    ANIM.set(item, cur);
    return item;
  },

  // ----- high-level helpers (each returns ONE group; animations come attached) -----
  /** strokes any geometry and draws it on with an animated trim (`draw` defaults: at 0, 0.8 s, expoOut, 0 → 100%) */
  lineDraw(
    geometry: Geometry,
    o: Named & DrawOptions & { color?: string | Gradient; width?: number; cap?: 'butt' | 'round' | 'square'; join?: 'miter' | 'round' | 'bevel'; mode?: 'simultaneous' | 'individual'; x?: number; y?: number } = {},
  ): Item<'group'> {
    const g = v.group(o.name ?? 'draw', [
      ...toGeometry(geometry),
      v.trim({ name: 'trim', end: o.from ?? 0, mode: o.mode ?? 'individual' }),
      v.stroke(o.color ?? '#ffffff', o.width ?? 6, { name: 'stroke', cap: o.cap, join: o.join }),
    ], { x: o.x, y: o.y, hidden: o.hidden });
    if (o.name === undefined) AUTO.add(g);
    return v.animate(g, drawKeys(o));
  },
  /**
   * circular stroke centered on (x, y). `radius` = RADIUS of the stroke's center line (the ring spans 2 × radius +
   * width); `width` = stroke thickness, centered on that line; `progress` (%) = how much of it is drawn (starts at the
   * top, clockwise)
   */
  ring(
    radius: number,
    o: Named & At & { width?: number; color?: string | Gradient; progress?: number; offset?: number; cap?: 'butt' | 'round' | 'square'; draw?: DrawOptions | true } = {},
  ): Item<'group'> {
    const progress = o.progress ?? 100;
    const g = v.group(o.name ?? 'ring', [
      v.ellipse(radius * 2, radius * 2, { name: 'circle' }),
      v.trim({ name: 'trim', end: o.draw ? 0 : progress, offset: o.offset ?? 0 }),
      v.stroke(o.color ?? '#ffffff', o.width ?? 12, { name: 'stroke', cap: o.cap ?? 'round' }),
    ], { x: o.x, y: o.y, hidden: o.hidden });
    if (o.name === undefined) AUTO.add(g);
    return v.animate(g, drawKeys(o.draw, progress));
  },
  /** ✓ mark of about `size` px (full width), centered on (x, y) */
  check(size = 120, o: Named & At & { width?: number; color?: string | Gradient; draw?: DrawOptions | true } = {}): Item<'group'> {
    const pts: Vec2[] = [[-0.38, 0.02], [-0.12, 0.28], [0.4, -0.3]].map(([x, y]) => [x * size, y * size] as Vec2);
    const g = v.group(o.name ?? 'check', [
      v.path(pts, { name: 'path' }),
      v.trim({ name: 'trim', end: o.draw ? 0 : 100 }),
      v.stroke(o.color ?? '#ffffff', o.width ?? size * 0.12, { name: 'stroke', cap: 'round', join: 'round' }),
    ], { x: o.x, y: o.y, hidden: o.hidden });
    if (o.name === undefined) AUTO.add(g);
    return v.animate(g, drawKeys(o.draw));
  },
  /** arrow from → to; `bend` curves the shaft (fraction of its length, + = to the left of travel) */
  arrow(
    from: Vec2,
    to: Vec2,
    o: Named & { width?: number; color?: string | Gradient; head?: number; bend?: number; draw?: DrawOptions | true } = {},
  ): Item<'group'> {
    const w = o.width ?? 6;
    const head = o.head ?? w * 3.5;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const L = Math.hypot(dx, dy) || 1;
    const bend = o.bend ?? 0;
    // quadratic control point, raised as a cubic
    const q: Vec2 = [from[0] + dx / 2 + (dy / L) * bend * L, from[1] + dy / 2 - (dx / L) * bend * L];
    const c1: Vec2 = [from[0] + ((q[0] - from[0]) * 2) / 3, from[1] + ((q[1] - from[1]) * 2) / 3];
    const c2: Vec2 = [to[0] + ((q[0] - to[0]) * 2) / 3, to[1] + ((q[1] - to[1]) * 2) / 3];
    const shaft: BezierPath = {
      vertices: [[from[0], from[1]], [to[0], to[1]]],
      inTangents: [[0, 0], [c2[0] - to[0], c2[1] - to[1]]],
      outTangents: [[c1[0] - from[0], c1[1] - from[1]], [0, 0]],
      closed: false,
    };
    const tx = to[0] - c2[0];
    const ty = to[1] - c2[1];
    const tl = Math.hypot(tx, ty) || 1;
    const [ux, uy] = [tx / tl, ty / tl];
    const a = (25 * Math.PI) / 180;
    const wing = (s: number): Vec2 => [
      to[0] - head * (ux * Math.cos(a) - s * uy * Math.sin(a)),
      to[1] - head * (uy * Math.cos(a) + s * ux * Math.sin(a)),
    ];
    const g = v.group(o.name ?? 'arrow', [
      v.path(shaft, { name: 'shaft' }),
      v.path([wing(1), [to[0], to[1]], wing(-1)], { name: 'head' }),
      v.trim({ name: 'trim', end: o.draw ? 0 : 100, mode: 'individual' }),
      v.stroke(o.color ?? '#ffffff', w, { name: 'stroke', cap: 'round', join: 'round' }),
    ], { hidden: o.hidden });
    if (o.name === undefined) AUTO.add(g);
    return v.animate(g, drawKeys(o.draw));
  },
  /**
   * Radial burst of `rays` strokes (repeater): rays start at `radius` (from the center) and are `length` px long. With `draw`, rays shoot outward and vanish
   * (trim end leads, trim start follows).
   */
  burst(
    o: Named & At & { rays?: number; radius?: number; length?: number; width?: number; color?: string | Gradient; draw?: DrawOptions | true } = {},
  ): Item<'group'> {
    const rays = Math.max(1, Math.round(o.rays ?? 12));
    const r = o.radius ?? 60;
    const len = o.length ?? 40;
    const g = v.group(o.name ?? 'burst', [
      v.path([[0, -r], [0, -r - len]], { name: 'ray' }),
      v.trim({ name: 'trim', end: o.draw ? 0 : 100 }),
      v.stroke(o.color ?? '#ffffff', o.width ?? 6, { name: 'stroke', cap: 'round' }),
      v.repeater(rays, { name: 'repeater', rotation: 360 / rays }),
    ], { x: o.x, y: o.y, hidden: o.hidden });
    if (o.name === undefined) AUTO.add(g);
    if (!o.draw) return g;
    const d = o.draw === true ? {} : o.draw;
    const at = d.at ?? 0;
    const dur = d.duration ?? 0.7;
    const e = d.easing ?? EXPO_OUT;
    return v.animate(g, {
      'items.trim.end': [key(at, 0, e), key(at + dur * 0.6, 100)],
      // the tail accelerates, so rays stay long and then vanish quickly (no lingering dots)
      'items.trim.start': [key(at + dur * 0.25, 0, { type: 'easeIn' }), key(at + dur, 100)],
    });
  },

  /** layer keyframes produced by the animations attached to these items (what `layer.vector` merges in) */
  keysOf: (items: VectorItem[]): Record<string, Keyframe[]> => finalizeVector(items).keys,
};

/**
 * Fills in automatic names (unique per group), checks explicit ones and collects attached
 * animations as layer keyframe paths. Used by `layer.vector`; returns fresh copies.
 */
export function finalizeVector(items: VectorItem[]): { items: VectorItem[]; keys: Record<string, Keyframe[]> } {
  const keys: Record<string, Keyframe[]> = {};
  const walk = (list: VectorItem[], prefix: string): VectorItem[] => {
    const taken = new Set<string>();
    for (const it of list) {
      if (AUTO.has(it)) continue;
      if (!it.name || it.name.includes('.')) throw new Error(`vector: nome de item inválido "${it.name}" (não pode ser vazio nem ter ".")`);
      if (taken.has(it.name))
        throw new Error(`vector: nome de item duplicado "${it.name}" em ${prefix.slice(0, -1)} — nomes precisam ser únicos por grupo`);
      taken.add(it.name);
    }
    return list.map((it) => {
      let name = it.name;
      if (AUTO.has(it)) {
        let n = name;
        for (let k = 2; taken.has(n); k++) n = `${name}${k}`;
        taken.add(n);
        name = n;
      }
      const copy = { ...it, name } as VectorItem;
      if (copy.type === 'group') copy.items = walk((it as Item<'group'>).items, `${prefix}${name}.items.`);
      for (const [rel, ks] of Object.entries(ANIM.get(it) ?? {})) {
        const path = `${prefix}${name}.${rel}`;
        keys[path] = [...(keys[path] ?? []), ...ks.map((k) => ({ ...k }))].sort((a, b) => a.time - b.time);
      }
      return copy;
    });
  };
  return { items: walk(items, 'props.items.'), keys };
}
