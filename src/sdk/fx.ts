/**
 * Compositing builders: layer effects (`fx.*`) and masks (`mask.*`).
 *
 *   layer.rect({ …, effects: [fx.dropShadow({ distance: 24, softness: 40 })], masks: [mask.rect({ width: 400, height: 300 })] })
 *
 * Names are automatic and unique per list ("blur", "blur2", "mask", "mask2"…) unless given. Attach keyframes with `keys`
 * (field → keyframes); they become layer keyframes at "effects.<name>.<field>" / "masks.<name>.<field>".
 */
import { uid } from '../model/project';
import type { BezierPathData, Easing, Effect, Keyframe, Mask, PathKey } from '../model/schema';

/** Common options: explicit name, hidden, and keyframes by field ({ radius: [kf(0, 40), kf(0.6, 0)] }). */
export interface Named {
  name?: string;
  hidden?: boolean;
  keys?: Record<string, Keyframe[]>;
}

const AUTO = new WeakSet<object>();
const ANIM = new WeakMap<object, Record<string, Keyframe[]>>();

function make<T extends { name: string }>(fields: Omit<T, 'name' | 'hidden'>, o: Named, auto: string): T {
  const item = { ...fields, name: o.name ?? auto, ...(o.hidden ? { hidden: true } : {}) } as unknown as T;
  if (o.name === undefined) AUTO.add(item);
  if (o.keys) ANIM.set(item, o.keys);
  return item;
}

type Opts<T> = Partial<Omit<T, 'type' | 'name' | 'hidden'>> & Named;
type Fx<K extends Effect['type']> = Extract<Effect, { type: K }>;

export const fx = {
  /**
   * gaussian blur of the whole layer, `radius` in px (depth of field, focus pulls).
   * Positional `fx.blur(12, { name })` or object `fx.blur({ radius: 12, name, keys })` — same result.
   */
  blur: (radius: number | (Opts<Fx<'blur'>>) = 10, o: Named = {}): Effect => {
    const opt = typeof radius === 'object' ? radius : { ...o, radius };
    return make<Fx<'blur'>>({ type: 'blur', radius: opt.radius ?? 10 }, opt, 'blur');
  },
  /** soft shadow; angle in degrees (135 = down-right), distance and softness in px */
  dropShadow: (o: Opts<Fx<'dropShadow'>> = {}): Effect =>
    make<Fx<'dropShadow'>>(
      { type: 'dropShadow', color: o.color ?? '#000000', opacity: o.opacity ?? 0.5, angle: o.angle ?? 135, distance: o.distance ?? 12, softness: o.softness ?? 16 },
      o,
      'dropShadow',
    ),
  /** soft light around the layer (blurred copy added on top); `color` recolors the glow */
  glow: (o: Opts<Fx<'glow'>> = {}): Effect =>
    make<Fx<'glow'>>({ type: 'glow', radius: o.radius ?? 20, intensity: o.intensity ?? 1, ...(o.color ? { color: o.color } : {}) }, o, 'glow'),
  /** brightness/contrast/saturation are factors (1 = unchanged), hue in degrees */
  colorAdjust: (o: Opts<Fx<'colorAdjust'>> = {}): Effect =>
    make<Fx<'colorAdjust'>>(
      { type: 'colorAdjust', brightness: o.brightness ?? 1, contrast: o.contrast ?? 1, saturation: o.saturation ?? 1, hue: o.hue ?? 0 },
      o,
      'colorAdjust',
    ),
  /**
   * recolors the layer keeping its alpha (amount 0..1).
   * Positional `fx.tint('#FF5A36', 0.6)` or object `fx.tint({ color: '#FF5A36', amount: 0.6, name, keys })`.
   */
  tint: (color: string | (Opts<Fx<'tint'>>), amount = 1, o: Named = {}): Effect => {
    const opt = typeof color === 'object' ? color : { ...o, color, amount };
    if (!opt.color) throw new Error(`fx.tint: informe a cor (fx.tint('#FF5A36') ou fx.tint({ color: '#FF5A36' }))`);
    return make<Fx<'tint'>>({ type: 'tint', color: opt.color, amount: opt.amount ?? 1 }, opt, 'tint');
  },
  /** trails: `count` copies at earlier times (`delay` s apart), each `decay` × as opaque as the previous */
  echo: (o: Opts<Fx<'echo'>> = {}): Effect =>
    make<Fx<'echo'>>({ type: 'echo', count: o.count ?? 4, delay: o.delay ?? 0.05, decay: o.decay ?? 0.6 }, o, 'echo'),
  /**
   * this layer through a `.cube` 3D LUT (asset id from importAssets), mixed by `amount`. For the whole frame use
   * `project({ grade: { lut } })`. `fx.lut('as_ab12', 0.8)` or `fx.lut({ assetId, amount, name, keys })`.
   */
  lut: (assetId: string | (Opts<Fx<'lut'>>), amount = 1, o: Named = {}): Effect => {
    const opt = typeof assetId === 'object' ? assetId : { ...o, assetId, amount };
    if (!opt.assetId) throw new Error(`fx.lut: informe o id do asset .cube (fx.lut('as_…') ou fx.lut({ assetId }))`);
    return make<Fx<'lut'>>({ type: 'lut', assetId: opt.assetId, amount: opt.amount ?? 1 }, opt, 'lut');
  },
  /**
   * digital glitch: RGB split + shifted slices in short hits at `times` (or `every` s from `start`), each `duration` s.
   * With no hits configured it is a constant soft chromatic aberration. `fx.glitch({ times: [0.4, 1.2] })`
   */
  glitch: (o: Opts<Fx<'glitch'>> = {}): Effect =>
    make<Fx<'glitch'>>(
      { type: 'glitch', amount: o.amount ?? 0.08, rgbSplit: o.rgbSplit ?? 14, slices: o.slices ?? 7, times: o.times ?? [],
        every: o.every ?? 0, start: o.start ?? 0, duration: o.duration ?? 0.22, seed: o.seed ?? 1 },
      o,
      'glitch',
    ),
  /**
   * light bloom in linear light: what is brighter than `threshold` (0..1) bleeds light at `scales` levels (2–5) up to
   * `radius` px; `color` tints it. Bright parts glow without clipping to flat white — use it instead of stacking
   * blurred circles. `fx.bloom({ threshold: 0.5, intensity: 1.4, radius: 80 })`
   */
  bloom: (o: Opts<Fx<'bloom'>> = {}): Effect =>
    make<Fx<'bloom'>>(
      { type: 'bloom', threshold: o.threshold ?? 0.6, intensity: o.intensity ?? 1, radius: o.radius ?? 40, scales: o.scales ?? 4, ...(o.color ? { color: o.color } : {}) },
      o,
      'bloom',
    ),
  /**
   * luminous edge from the layer's alpha (neon panels, glowing outlines of shapes, text, images): a crisp rim plus an
   * outer halo and an inner wash reaching `width` px; `color2` makes it a gradient along `angle`.
   * `fx.edgeGlow({ color: '#7CF7FF', color2: '#B06CFF', width: 18 })`
   */
  edgeGlow: (o: Opts<Fx<'edgeGlow'>> = {}): Effect =>
    make<Fx<'edgeGlow'>>(
      { type: 'edgeGlow', width: o.width ?? 12, color: o.color ?? '#7CF7FF', ...(o.color2 ? { color2: o.color2 } : {}), angle: o.angle ?? 0,
        intensity: o.intensity ?? 1, inner: o.inner ?? 0.35, outer: o.outer ?? 1 },
      o,
      'edgeGlow',
    ),
  /**
   * a band of light sweeping across the layer (cut by its alpha): animate `progress` 0 → 1. With `at`/`duration` the
   * sweep keyframes are made for you: `fx.sheen({ at: 1.2, duration: 0.8 })` (title shine, CTA gleam)
   */
  sheen: (o: Opts<Fx<'sheen'>> & { at?: number; duration?: number } = {}): Effect => {
    const { at, duration, ...rest } = o;
    const keys = at !== undefined
      ? { progress: [{ id: uid('kf'), time: at, value: 0, easing: { type: 'easeInOut' } }, { id: uid('kf'), time: at + (duration ?? 0.8), value: 1, easing: { type: 'linear' } }] as Keyframe[], ...(rest.keys ?? {}) }
      : rest.keys;
    return make<Fx<'sheen'>>(
      { type: 'sheen', angle: rest.angle ?? 20, width: rest.width ?? 80, color: rest.color ?? '#ffffff', intensity: rest.intensity ?? 0.8, progress: rest.progress ?? (at !== undefined ? 0 : 0.5) },
      { ...rest, ...(keys ? { keys } : {}) },
      'sheen',
    );
  },
};

/** Mask options; rect/ellipse are centered on (x, y) in the layer's local space ((0,0) = layer position). */
export type MaskOptions = Partial<Omit<Mask, 'name' | 'hidden' | 'shape' | 'path' | 'keys' | 'morph'>> & Named;

function maskOf(shape: Mask['shape'], o: MaskOptions, path: BezierPathData | null = null): Mask {
  return make<Mask>(
    {
      mode: o.mode ?? 'add',
      inverted: o.inverted ?? false,
      feather: o.feather ?? 0,
      opacity: o.opacity ?? 1,
      shape,
      x: o.x ?? 0,
      y: o.y ?? 0,
      width: o.width ?? 200,
      height: o.height ?? 200,
      roundness: o.roundness ?? 0,
      ...(path ? { path } : {}),
    },
    o,
    'mask',
  );
}

export const mask = {
  /** rectangle (roundness = corner radius) — animate "masks.<name>.width" for a wipe/reveal */
  rect: (o: MaskOptions = {}): Mask => maskOf('rect', o),
  ellipse: (o: MaskOptions = {}): Mask => maskOf('ellipse', o),
  /** free bezier path (vertices + tangents relative to each vertex), local coordinates */
  path: (path: BezierPathData, o: MaskOptions = {}): Mask => maskOf('path', o, path),
  /**
   * path mask that morphs between shapes over time (wipes/reveals by shape); `easing` shapes the move towards the
   * NEXT key (default easeInOut). morph: 'auto' (arc-length, any pair) or 'index' (vertex k → k, like After Effects).
   */
  morph: (
    shapes: { time: number; path: BezierPathData; easing?: Easing }[],
    o: MaskOptions & { morph?: 'auto' | 'index' } = {},
  ): Mask => {
    if (!shapes.length) throw new Error('mask.morph: informe ao menos uma forma');
    const sorted = [...shapes].sort((a, b) => a.time - b.time);
    const { morph, ...rest } = o;
    const keys: PathKey[] = sorted.map((s, i) => ({ id: `mk${i}_${s.time}`, time: s.time, paths: [s.path], easing: s.easing ?? { type: 'easeInOut' } }));
    return { ...maskOf('path', rest, sorted[0].path), keys, ...(morph ? { morph } : {}) };
  },
};

/**
 * Fills in automatic names (unique per list), checks explicit ones and returns the attached keyframes
 * as layer paths ("effects.<name>.<field>"). Returns fresh copies.
 */
export function finalizeNamed<T extends { name: string }>(list: T[], group: 'effects' | 'masks'): { list: T[]; keys: Record<string, Keyframe[]> } {
  const taken = new Set<string>();
  for (const it of list) {
    if (AUTO.has(it)) continue;
    if (!it.name || it.name.includes('.')) throw new Error(`${group}: nome inválido "${it.name}" (não pode ser vazio nem ter ".")`);
    if (taken.has(it.name)) throw new Error(`${group}: nome duplicado "${it.name}" — nomes precisam ser únicos na camada`);
    taken.add(it.name);
  }
  const keys: Record<string, Keyframe[]> = {};
  const out = list.map((it) => {
    let name = it.name;
    if (AUTO.has(it)) {
      for (let k = 2; taken.has(name); k++) name = `${it.name}${k}`;
      taken.add(name);
    }
    for (const [field, ks] of Object.entries(ANIM.get(it) ?? {})) keys[`${group}.${name}.${field}`] = ks.map((k) => ({ ...k }));
    return { ...it, name };
  });
  return { list: out, keys };
}
