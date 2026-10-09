import { defaultEasing } from './easing';
import { FIT_SAFE_FRACTION } from './textFit';
import { resolveParams, resolveProcedural } from '../procedural/runtime';
import { valueAt, baseValue } from './interpolate';
import { canonicalPath, propKind, setPath } from './props';
import { projectStyle } from '../styles/brand';
import { ModelPropsSchema } from './schema';
import type {
  Aspect,
  Easing,
  Keyframe,
  Layer,
  PresetConfig,
  Project,
  Scene,
} from './schema';

export const EPS = 1e-6;

/** Deep copy that also works on immer drafts (structuredClone rejects Proxies). */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function uid(prefix = ''): string {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
    : Math.random().toString(36).slice(2, 12);
  return prefix ? `${prefix}_${r}` : r;
}

// ---------- Time ----------
export function snapToFrame(t: number, fps: number): number {
  return Math.round(t * fps) / fps;
}

export function totalDuration(project: Project): number {
  return project.scenes.reduce((s, sc) => s + sc.duration, 0);
}

export function frameCount(project: Project): number {
  return Math.max(1, Math.round(project.settings.durationSec * project.settings.fps));
}

export function sceneIndexAt(project: Project, t: number): number {
  const scenes = project.scenes;
  for (let i = 0; i < scenes.length; i++) {
    if (t < scenes[i].start + scenes[i].duration - EPS) return i;
  }
  return scenes.length - 1;
}

export function sceneAt(project: Project, t: number): Scene {
  return project.scenes[sceneIndexAt(project, t)];
}

export function layerLocalTime(scene: Scene, layer: Layer, t: number): number {
  return t - scene.start - layer.start;
}

export function isLayerActive(layer: Layer, localT: number): boolean {
  return layer.visible && localT >= -EPS && localT < layer.duration - EPS;
}

/** Keeps derived fields consistent: scene starts, total duration, sorted keyframes. */
/**
 * A font family written the CSS way — `"Anton"`, `'Anton', sans-serif` — as the plain family name the engine, the lint
 * and the editor look up (`Anton`): the first family of the list, without quotes. Component placeholders stay.
 */
export function cleanFontFamily(family: string): string {
  if (family.includes('{{')) return family;
  const first = (family.split(',')[0] ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
  return first || family;
}

/**
 * every text layer (scenes, comps, component templates) and font asset: fontFamily as a plain family name, and
 * `fit: true` (or a fit without width) resolved to 90% of its container's width
 */
function cleanFontFamilies(p: Project): void {
  const text = (width: number) => (l: { type?: unknown; props?: unknown }) => {
    const props = l.props as { fontFamily?: unknown; fit?: unknown; content?: unknown; spans?: unknown } | undefined;
    if (l.type !== 'text' || !props) return;
    if (typeof props.fontFamily === 'string') props.fontFamily = cleanFontFamily(props.fontFamily);
    // rich text written without content: content is the spans' joined text
    if (!props.content && Array.isArray(props.spans) && props.spans.length)
      props.content = (props.spans as { text?: unknown }[]).map((s) => (typeof s.text === 'string' ? s.text : '')).join('');
    if (props.fit === true) props.fit = { width: Math.round(width * FIT_SAFE_FRACTION) };
    else if (props.fit && typeof props.fit === 'object' && !(props.fit as { width?: unknown }).width)
      props.fit = { ...(props.fit as object), width: Math.round(width * FIT_SAFE_FRACTION) };
  };
  for (const sc of p.scenes) sc.layers.forEach(text(p.settings.width));
  for (const c of p.comps) c.layers.forEach(text(c.width));
  for (const d of p.components ?? []) d.layers.forEach(text(d.width));
  for (const a of p.assets) if (a.fontFamily) a.fontFamily = cleanFontFamily(a.fontFamily);
}

export function normalizeProject(p: Project): void {
  cleanFontFamilies(p);
  let t = 0;
  for (const sc of p.scenes) {
    sc.start = t;
    t += sc.duration;
    for (const layer of sc.layers) {
      for (const key of Object.keys(layer.keyframes)) {
        const list = layer.keyframes[key];
        if (!list || list.length === 0) delete layer.keyframes[key];
        else list.sort((a, b) => a.time - b.time);
      }
      if (layer.type === 'cursor') {
        layer.props.points.sort((a, b) => a.time - b.time);
        layer.props.clicks.sort((a, b) => a.time - b.time);
      }
      if (layer.motionPath) layer.motionPath.points.sort((a, b) => a.time - b.time);
      if (layer.expressions) {
        for (const key of Object.keys(layer.expressions)) {
          const e = layer.expressions[key];
          if (!e || (Array.isArray(e) && e.length === 0)) delete layer.expressions[key];
        }
      }
    }
  }
  for (const clip of p.audio ?? []) clip.keyframes?.volume?.sort((a, b) => a.time - b.time);
  p.settings.durationSec = Math.max(t, 1 / p.settings.fps);
}

// ---------- Factories ----------
export const ASPECT_SIZES: Record<Exclude<Aspect, 'custom'>, [number, number]> = {
  '16:9': [1920, 1080],
  '9:16': [1080, 1920],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};

export function newScene(name: string, duration: number): Scene {
  return { id: uid('sc'), name, start: 0, duration, layers: [] };
}

export function newProject(name = 'Sem título'): Project {
  const p: Project = {
    version: 1,
    name,
    settings: { durationSec: 15, aspect: '16:9', width: 1920, height: 1080, fps: 30, background: '#0f1115', shutterAngle: 180, motionBlurSamples: 8 },
    scenes: [newScene('Cena 1', 15)],
    assets: [],
    comps: [],
    procedurals: [],
    components: [],
    audio: [],
    markers: [],
  };
  normalizeProject(p);
  return p;
}

function baseLayer(name: string, scene: Scene) {
  return {
    id: uid('ly'),
    name,
    visible: true,
    locked: false,
    start: 0,
    duration: scene.duration,
    anchorX: 0.5,
    anchorY: 0.5,
    x: 0,
    y: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    keyframes: {} as Record<string, Keyframe[]>,
    presetIn: null,
    presetOut: null,
  };
}

export function newTextLayer(project: Project, scene: Scene): Layer {
  const { width, height } = project.settings;
  const style = projectStyle(project);
  const layer: Extract<Layer, { type: 'text' }> = {
    ...baseLayer('Texto', scene),
    x: width / 2,
    y: height / 2,
    type: 'text',
    props: {
      content: 'Seu texto aqui',
      fontFamily: 'Inter',
      fontSize: Math.round(height * 0.07),
      fontWeight: 700,
      lineHeight: 1.15,
      letterSpacing: 0,
      align: 'center',
      color: '#ffffff',
    },
  };
  if (style) {
    const f = style.fonts.display;
    Object.assign(layer.props, { fontFamily: f.family, fontWeight: f.weight, color: style.palette.ink, letterSpacing: Math.round(f.tracking * layer.props.fontSize * 10) / 10 });
  }
  return layer as Layer;
}

export function newShapeLayer(project: Project, scene: Scene, shape: 'rect' | 'ellipse'): Layer {
  const { width, height } = project.settings;
  const s = Math.round(Math.min(width, height) * 0.25);
  return {
    ...baseLayer(shape === 'rect' ? 'Retângulo' : 'Elipse', scene),
    x: width / 2,
    y: height / 2,
    type: 'shape',
    props: {
      shape,
      width: shape === 'rect' ? Math.round(s * 1.6) : s,
      height: s,
      color: '#4f7cff',
      cornerRadius: shape === 'rect' ? 24 : 0,
      strokeColor: '#ffffff',
      strokeWidth: 0,
    },
  };
}

export function newImageLayer(
  project: Project,
  scene: Scene,
  assetId: string,
  name: string,
  natW: number,
  natH: number,
): Layer {
  const { width, height } = project.settings;
  const fit = Math.min(1, (width * 0.6) / natW, (height * 0.6) / natH);
  return {
    ...baseLayer(name, scene),
    x: width / 2,
    y: height / 2,
    type: 'image',
    props: { assetId, width: Math.max(1, Math.round(natW * fit)), height: Math.max(1, Math.round(natH * fit)) },
  };
}

/** A 3D model layer centered in the frame, in a square box of 60% of the shorter side, default lights. */
export function newModelLayer(project: Project, scene: Scene, assetId: string, name: string): Layer {
  const { width, height } = project.settings;
  const side = Math.round(Math.min(width, height) * 0.6);
  return {
    ...baseLayer(name, scene),
    x: width / 2,
    y: height / 2,
    type: 'model',
    props: ModelPropsSchema.parse({ assetId, width: side, height: side }),
  };
}

export function newCursorLayer(project: Project, scene: Scene): Layer {
  const { width, height } = project.settings;
  const size = Math.round(Math.min(width, height) * 0.045);
  return {
    ...baseLayer('Cursor', scene),
    anchorX: 0,
    anchorY: 0,
    type: 'cursor',
    props: {
      style: 'arrow',
      size,
      color: '#ffffff',
      points: [
        { id: uid('pt'), time: 0, x: width * 0.3, y: height * 0.7 },
        { id: uid('pt'), time: 1, x: width * 0.55, y: height * 0.45 },
      ],
      clicks: [{ id: uid('ck'), time: 1.2 }],
      smoothing: true,
      rippleColor: '#ffffff',
    },
  };
}

export function newVectorLayer(project: Project, scene: Scene): Layer {
  const { width, height } = project.settings;
  return {
    ...baseLayer('Vetor', scene),
    x: width / 2,
    y: height / 2,
    type: 'vector',
    props: {
      items: [
        { type: 'ellipse', name: 'círculo', x: 0, y: 0, width: 260, height: 260 },
        { type: 'trim', name: 'desenho', start: 0, end: 100, offset: 0, mode: 'simultaneous' },
        { type: 'stroke', name: 'traço', color: '#FF7A45', opacity: 1, width: 16, cap: 'round', join: 'round', miterLimit: 4, dash: [], dashOffset: 0 },
      ],
    },
  };
}

export function newNullLayer(project: Project, scene: Scene): Layer {
  const { width, height } = project.settings;
  return { ...baseLayer('Null', scene), x: width / 2, y: height / 2, type: 'null', props: { size: 120 } };
}

/** A procedural layer (built-in or project procedural), with its default params written out so they can be keyframed. */
export function newProceduralLayer(project: Project, scene: Scene, fn = 'particles.burst'): Layer {
  const { width, height } = project.settings;
  const mod = resolveProcedural(project, fn);
  const size = Math.round(Math.min(width, height) * 0.8);
  return {
    ...baseLayer(fn, scene),
    x: width / 2,
    y: height / 2,
    type: 'procedural',
    props: { fn, seed: 1, width: size, height: size, params: resolveParams(mod?.params, {}), clip: false, time: 0, speed: 1 },
  };
}

/** A camera at rest: centered on the frame, so adding it changes nothing until it moves or zooms. */
export function newCameraLayer(project: Project, scene: Scene): Layer {
  const { width, height } = project.settings;
  return { ...baseLayer('Câmera', scene), x: width / 2, y: height / 2, type: 'camera', props: { mode: '2d', fov: 40, orbitX: 0, orbitY: 0, dolly: 0, centerX: width / 2, centerY: height / 2 } };
}

export function cloneLayer(layer: Layer): Layer {
  const copy = clone(layer);
  copy.id = uid('ly');
  copy.name = `${layer.name} cópia`;
  for (const list of Object.values(copy.keyframes)) for (const k of list) k.id = uid('kf');
  if (copy.type === 'cursor') {
    for (const p of copy.props.points) p.id = uid('pt');
    for (const c of copy.props.clicks) c.id = uid('ck');
  }
  if (copy.motionPath) for (const p of copy.motionPath.points) p.id = uid('mp');
  return copy;
}

export function cloneScene(scene: Scene): Scene {
  const copy = clone(scene);
  copy.id = uid('sc');
  copy.name = `${scene.name} cópia`;
  const ids = new Map<string, string>();
  copy.layers = scene.layers.map((l) => {
    const c = cloneLayer(l);
    c.name = l.name;
    ids.set(l.id, c.id);
    return c;
  });
  // parents and links point to layers of the copy, not of the original scene
  for (const l of copy.layers) {
    if (l.parent && ids.has(l.parent)) l.parent = ids.get(l.parent)!;
    for (const list of Object.values(l.expressions ?? {}))
      for (const e of Array.isArray(list) ? list : [list]) if (e.type === 'link' && ids.has(e.layer)) e.layer = ids.get(e.layer)!;
  }
  return copy;
}

// ---------- Lookup ----------
export function findLayer(project: Project, layerId: string): { scene: Scene; layer: Layer; index: number } | null {
  for (const scene of project.scenes) {
    const index = scene.layers.findIndex((l) => l.id === layerId);
    if (index >= 0) return { scene, layer: scene.layers[index], index };
  }
  return null;
}

// ---------- Keyframe editing ----------
/** Key under which a property's keyframes are stored (respects v1 aliases such as "color"). */
export function keyframeKey(layer: Layer, prop: string): string {
  const c = canonicalPath(prop);
  for (const k of [prop, c, c === 'props.color' ? 'color' : '']) if (k && layer.keyframes[k]?.length) return k;
  return prop;
}

/** Keyframe at local time `t`, within half a frame. */
export function keyframeAtTime(layer: Layer, prop: string, t: number, fps: number): Keyframe | undefined {
  return layer.keyframes[keyframeKey(layer, prop)]?.find((k) => Math.abs(k.time - t) < 0.5 / fps);
}

export function isAnimated(layer: Layer, prop: string): boolean {
  return (layer.keyframes[keyframeKey(layer, prop)]?.length ?? 0) > 0;
}

function setBase(layer: Layer, prop: string, value: number | string) {
  const kind = propKind(layer, prop);
  if (!kind) return;
  setPath(layer, prop, kind === 'number' ? Number(value) : String(value));
}

/**
 * Sets a property value at the playhead. If the property is animated, this creates or updates
 * the keyframe at the playhead; otherwise it changes the static value.
 */
export function setAnimatedValue(layer: Layer, prop: string, value: number | string, localT: number, fps: number): void {
  const list = layer.keyframes[keyframeKey(layer, prop)];
  if (!list || list.length === 0) {
    setBase(layer, prop, value);
    return;
  }
  const existing = keyframeAtTime(layer, prop, localT, fps);
  if (existing) existing.value = value;
  else {
    list.push({ id: uid('kf'), time: snapToFrame(localT, fps), value, easing: inheritEasing(list, localT) });
    list.sort((a, b) => a.time - b.time);
  }
}

function inheritEasing(list: Keyframe[], t: number): Easing {
  const before = [...list].reverse().find((k) => k.time <= t);
  return clone(before?.easing ?? defaultEasing('easeInOut'));
}

/** Keyframe toggle: adds a keyframe with the current value, or removes the one at the playhead. */
export function toggleKeyframe(layer: Layer, prop: string, localT: number, fps: number): void {
  const key = keyframeKey(layer, prop);
  const existing = keyframeAtTime(layer, prop, localT, fps);
  const list = layer.keyframes[key] ?? [];
  if (existing) {
    const current = valueAt(layer, prop, localT);
    layer.keyframes[key] = list.filter((k) => k.id !== existing.id);
    if (layer.keyframes[key].length === 0) {
      setBase(layer, prop, current);
      delete layer.keyframes[key];
    }
    return;
  }
  const value = valueAt(layer, prop, localT);
  list.push({ id: uid('kf'), time: snapToFrame(Math.max(0, localT), fps), value, easing: inheritEasing(list, localT) });
  list.sort((a, b) => a.time - b.time);
  layer.keyframes[key] = list;
}

// ---------- Motion path ----------
/**
 * Turns the layer's position into a curved motion path: one point per position keyframe time
 * (or start/end points if position is static), with soft tangents. x/y keyframes are removed.
 */
export function convertToMotionPath(layer: Layer, fps: number): void {
  const times = new Set<number>();
  for (const k of [...(layer.keyframes.x ?? []), ...(layer.keyframes.y ?? [])]) times.add(k.time);
  if (times.size < 2) {
    times.add(0);
    times.add(snapToFrame(Math.min(1, layer.duration), fps));
  }
  const sorted = [...times].sort((a, b) => a - b);
  const pts = sorted.map((t) => ({ t, x: valueAt(layer, 'x', t) as number, y: valueAt(layer, 'y', t) as number }));
  if (pts.length === 2 && pts[0].x === pts[1].x && pts[0].y === pts[1].y) {
    pts[1].x += 300;
    pts[1].y -= 120;
  }
  layer.motionPath = {
    autoOrient: false,
    points: pts.map((p, i) => {
      const prev = pts[i - 1] ?? p;
      const next = pts[i + 1] ?? p;
      // Catmull-Rom style tangents: a third of the way towards the neighbours' direction
      const tx = (next.x - prev.x) / 6;
      const ty = (next.y - prev.y) / 6;
      return { id: uid('mp'), time: p.t, x: Math.round(p.x), y: Math.round(p.y), inX: -tx, inY: -ty, outX: tx, outY: ty, easing: { type: 'easeInOut' } };
    }),
  };
  delete layer.keyframes.x;
  delete layer.keyframes.y;
}

// ---------- Presets ----------
export const DEFAULT_PRESET: PresetConfig = {
  kind: 'fade',
  direction: 'up',
  distance: 80,
  delay: 0,
  duration: 0.6,
  easing: { type: 'easeOut' },
};

function upsertGenerated(layer: Layer, prop: string, kfs: Keyframe[]) {
  const list = (layer.keyframes[prop] ?? []).filter(
    (k) => !kfs.some((n) => Math.abs(n.time - k.time) < 1e-4),
  );
  layer.keyframes[prop] = [...list, ...kfs].sort((a, b) => a.time - b.time);
}

/** Removes keyframes previously generated by a preset of this side. */
export function clearPreset(layer: Layer, side: 'in' | 'out'): void {
  const source = side === 'in' ? 'preset-in' : 'preset-out';
  for (const key of Object.keys(layer.keyframes)) {
    layer.keyframes[key] = layer.keyframes[key].filter((k) => k.source !== source);
    if (layer.keyframes[key].length === 0) delete layer.keyframes[key];
  }
  if (side === 'in') layer.presetIn = null;
  else layer.presetOut = null;
}

/**
 * Generates regular, editable keyframes for an in/out animation.
 * Re-applying replaces the keyframes generated by the previous application.
 */
export function applyPreset(layer: Layer, side: 'in' | 'out', cfg: PresetConfig, fps: number): void {
  clearPreset(layer, side);
  const source = side === 'in' ? 'preset-in' : 'preset-out';
  const dur = Math.min(cfg.duration, layer.duration);
  const t0 = side === 'in'
    ? snapToFrame(cfg.delay, fps)
    : snapToFrame(Math.max(0, layer.duration - cfg.delay - dur), fps);
  const t1 = snapToFrame(t0 + dur, fps);
  const easing = clone(cfg.easing);
  const restAt = side === 'in' ? t1 : t0;
  const kf = (time: number, value: number | string): Keyframe => ({ id: uid('kf'), time, value, easing: clone(easing), source });

  // "rest" values are the layer's values at the moment the animation settles
  const rest = (prop: string) => {
    const v = layer.keyframes[prop]?.length ? valueAt(layer, prop, restAt) : baseValue(layer, prop);
    return typeof v === 'number' ? v : Number(v);
  };

  const pair = (prop: string, hidden: number) => {
    const r = rest(prop);
    upsertGenerated(layer, prop, side === 'in' ? [kf(t0, hidden), kf(t1, r)] : [kf(t0, r), kf(t1, hidden)]);
  };

  pair('opacity', 0);
  if (cfg.kind === 'slide') {
    const axis = cfg.direction === 'left' || cfg.direction === 'right' ? 'x' : 'y';
    const sign = cfg.direction === 'left' || cfg.direction === 'up' ? -1 : 1;
    // "in from left" starts on the left; "out to left" ends on the left
    const r = rest(axis);
    pair(axis, r + sign * cfg.distance);
  } else if (cfg.kind === 'scale') {
    pair('scale', Math.max(0, rest('scale') * (cfg.distance / 100)));
  }
  if (side === 'in') layer.presetIn = clone(cfg);
  else layer.presetOut = clone(cfg);
}

// ---------- Stagger ----------
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type StaggerOrder = 'forward' | 'reverse' | 'random';

/** Offsets layer start times by `interval`, in the given order. `layers` is in panel order. */
export function applyStagger(layers: Layer[], order: StaggerOrder, interval: number, seed: number, fps: number): void {
  if (layers.length === 0) return;
  const base = Math.min(...layers.map((l) => l.start));
  let ordered = [...layers];
  if (order === 'reverse') ordered.reverse();
  if (order === 'random') {
    const rnd = mulberry32(seed);
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
  }
  ordered.forEach((l, i) => {
    l.start = snapToFrame(base + i * interval, fps);
  });
}

// ---------- Settings ----------
/** Changes canvas size, optionally keeping layer positions relative to the frame. Never deletes layers. */
export function resizeProject(p: Project, width: number, height: number, keepRelative: boolean): void {
  const sx = width / p.settings.width;
  const sy = height / p.settings.height;
  p.settings.width = width;
  p.settings.height = height;
  if (!keepRelative) return;
  for (const sc of p.scenes) {
    for (const l of sc.layers) {
      l.x *= sx;
      l.y *= sy;
      for (const k of l.keyframes.x ?? []) if (typeof k.value === 'number') k.value *= sx;
      for (const k of l.keyframes.y ?? []) if (typeof k.value === 'number') k.value *= sy;
      if (l.type === 'cursor') for (const pt of l.props.points) { pt.x *= sx; pt.y *= sy; }
      if (l.motionPath)
        for (const pt of l.motionPath.points) {
          pt.x *= sx; pt.y *= sy; pt.inX *= sx; pt.inY *= sy; pt.outX *= sx; pt.outY *= sy;
        }
    }
  }
}

/** Moves a layer by (dx, dy) everywhere its position lives: x/y, their keyframes, motion path and cursor points. */
export function translateLayer(l: Layer, dx: number, dy: number): void {
  l.x += dx;
  l.y += dy;
  for (const k of l.keyframes.x ?? []) if (typeof k.value === 'number') k.value += dx;
  for (const k of l.keyframes.y ?? []) if (typeof k.value === 'number') k.value += dy;
  if (l.type === 'cursor') for (const pt of l.props.points) { pt.x += dx; pt.y += dy; }
  if (l.motionPath) for (const pt of l.motionPath.points) { pt.x += dx; pt.y += dy; }
}

/** Ids of the other layers a layer depends on (parent, link expressions, track matte source). */
export function layerDependencies(layer: Layer): string[] {
  const out = new Set<string>();
  if (layer.parent) out.add(layer.parent);
  if (layer.matte?.layer) out.add(layer.matte.layer);
  for (const list of Object.values(layer.expressions ?? {})) {
    for (const e of Array.isArray(list) ? list : [list]) if (e.type === 'link') out.add(e.layer);
  }
  return [...out];
}

/**
 * What precomposing `ids` would move: the selection plus every parent up the chain (children keep their pose).
 * `problems` lists dependencies that would cross the composition boundary (links, mattes, outside children);
 * precomposing must be refused while there are any — the result would not validate or would render wrong.
 */
export function precomposePlan(scene: Scene, ids: string[]): { ids: string[]; problems: string[] } {
  const byId = new Map(scene.layers.map((l) => [l.id, l]));
  const picked = new Set(ids.filter((id) => byId.has(id)));
  for (const id of [...picked]) {
    let p = byId.get(id)?.parent;
    while (p && byId.has(p) && !picked.has(p)) {
      picked.add(p);
      p = byId.get(p)!.parent;
    }
  }
  const name = (id: string) => `"${byId.get(id)?.name ?? id}"`;
  const problems: string[] = [];
  for (const l of scene.layers) {
    const inside = picked.has(l.id);
    for (const dep of layerDependencies(l)) {
      if (!byId.has(dep) || picked.has(dep) === inside) continue;
      const kind = l.parent === dep ? 'é filha de' : l.matte?.layer === dep ? 'usa como matte' : 'tem expressão ligada a';
      problems.push(`${name(l.id)} ${kind} ${name(dep)}${inside ? ', que ficaria fora da composição' : ', que iria para dentro da composição'}`);
    }
  }
  return { ids: scene.layers.filter((l) => picked.has(l.id)).map((l) => l.id), problems };
}
