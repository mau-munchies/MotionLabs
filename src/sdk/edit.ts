/**
 * Editing operations (NLE-style) on layers and scenes: split, ripple delete, close gap, slip, transitions between two
 * clips, cut on the beat, and `sequence` for the SDK. Pure data → data: the editor, the SDK, the catalog and the
 * MCP/CLI all use these, so an edit means the same thing everywhere.
 *
 * Times: `at` arguments of layer operations are LAYER seconds; scene operations take SCENE seconds.
 * Splitting is exact: each part keeps the keyframes that shape its stretch (up to the first key beyond the cut),
 * re-timed to its own start, so every curve continues unchanged across the cut.
 */
import { didYouMean } from '../model/closest';
import { interpolateKeyframes, keyframesFor } from '../model/interpolate';
import type { Easing, Keyframe, Layer, Scene } from '../model/schema';

const EPS = 1e-6;

/** Ids and names of the scene's layers: what a mistyped layer id is compared against. */
const layerNames = (scene: Scene) => scene.layers.flatMap((l) => [l.id, l.name]).filter(Boolean);
/** deep copy that also works on immer drafts (the editor edits inside commit()); layers are plain JSON */
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Thrown by the edit operations with a message for the agent/user (cut outside the layer, no gap, unknown id…). */
export const EditError = class EditError extends Error {};

export interface EditResult {
  notes: string[];
}

/** keys/points that shape [0, at] (first part) or [at, end] re-timed to start at 0 (second part) */
function cutTimes<T extends { time: number }>(list: T[], at: number, part: 'first' | 'second'): T[] {
  const s = [...list].sort((a, b) => a.time - b.time);
  if (part === 'first') {
    const i = s.findIndex((k) => k.time >= at - EPS);
    return i < 0 ? s : s.slice(0, i + 1);
  }
  let j = -1;
  s.forEach((k, i) => {
    if (k.time <= at + EPS) j = i;
  });
  return (j < 0 ? s : s.slice(j)).map((k) => ({ ...k, time: r6(k.time - at) }));
}

const remapped = (l: Layer) => Boolean(keyframesFor(l, 'props.time')?.length || l.expressions?.['props.time']);
const LINEAR: Easing = { type: 'linear' } as Easing;

export interface SplitOptions {
  /** id of the second part (default: "<id>_2"; scene/project helpers pick a free one) */
  id?: string;
  /** new ids for the keyframes/points copied into the second part (default: "<id>_2") */
  keyId?: (old: string) => string;
}

/**
 * Splits a layer at layer time `at` into two consecutive layers. The second part continues exactly where the first
 * stops: keyframes, motion path, mask/vector morphs and cursor points are cut and re-timed; a video's second part
 * starts later in the clip (trimIn + at × playbackRate); comps and procedurals continue via a time remap.
 */
export function splitLayer(layer: Layer, at: number, o: SplitOptions = {}): { first: Layer; second: Layer } & EditResult {
  if (!(at > EPS && at < layer.duration - EPS)) throw new EditError(`corte fora da camada "${layer.name}": ${r6(at)} s (a camada dura ${r6(layer.duration)} s)`);
  const keyId = o.keyId ?? ((id: string) => `${id}_2`);
  const notes: string[] = [];
  const first = plain(layer);
  const second = plain(layer) as Layer;
  first.duration = r6(at);
  second.id = o.id ?? `${layer.id}_2`;
  second.name = `${layer.name} (2)`;
  second.start = r6(layer.start + at);
  second.duration = r6(layer.duration - at);

  for (const [path, list] of Object.entries(layer.keyframes)) {
    first.keyframes[path] = cutTimes(list, at, 'first');
    second.keyframes[path] = cutTimes(list, at, 'second').map((k) => ({ ...k, id: keyId(k.id) }));
  }
  if (layer.motionPath) {
    first.motionPath = { ...layer.motionPath, points: cutTimes(layer.motionPath.points, at, 'first') };
    second.motionPath = { ...layer.motionPath, points: cutTimes(layer.motionPath.points, at, 'second').map((p) => ({ ...p, id: keyId(p.id) })) };
  }
  const cutMorphs = <T extends { keys?: { id: string; time: number }[] }>(items: T[] | undefined, part: 'first' | 'second') =>
    items?.map((m) => (m.keys?.length ? { ...m, keys: cutTimes(m.keys, at, part).map((k) => (part === 'second' ? { ...k, id: keyId(k.id) } : k)) } : m));
  if (layer.masks?.length) {
    first.masks = cutMorphs(layer.masks, 'first');
    second.masks = cutMorphs(layer.masks, 'second');
  }
  if (Object.keys(layer.expressions ?? {}).length) notes.push('expressões (wiggle, loop…) recomeçam a contar na 2ª parte');

  if (first.type === 'video' && second.type === 'video' && !remapped(layer)) {
    const p = second.props;
    p.trimIn = r6(p.trimIn + at * p.playbackRate);
    p.time = p.trimIn;
  } else if ((second.type === 'comp' || second.type === 'procedural') && !remapped(layer)) {
    // continue where the first part stopped: a linear time remap from at × speed
    const sp = second.props.speed;
    second.keyframes['props.time'] = [
      { id: keyId('tr0'), time: 0, value: r6(at * sp), easing: LINEAR },
      { id: keyId('tr1'), time: second.duration, value: r6((at + second.duration) * sp), easing: LINEAR },
    ] as Keyframe[];
  } else if (second.type === 'component') {
    notes.push('componente: a 2ª parte recomeça a animação do componente (componentes não têm time remap)');
  } else if (first.type === 'text' && second.type === 'text' && layer.type === 'text' && layer.props.animator) {
    // the entrance belongs to the first part, the exit to the second
    if (first.props.animator) first.props.animator = { ...first.props.animator, out: null };
    if (second.props.animator) second.props.animator = { ...second.props.animator, in: null };
  } else if (first.type === 'cursor' && second.type === 'cursor' && layer.type === 'cursor') {
    first.props.points = cutTimes(layer.props.points, at, 'first');
    first.props.clicks = layer.props.clicks.filter((c) => c.time < at - EPS);
    second.props.points = cutTimes(layer.props.points, at, 'second').map((p) => ({ ...p, id: keyId(p.id) }));
    second.props.clicks = layer.props.clicks.filter((c) => c.time >= at - EPS).map((c) => ({ ...c, id: keyId(c.id), time: r6(c.time - at) }));
  } else if (first.type === 'vector' && second.type === 'vector' && layer.type === 'vector') {
    type Item = (typeof layer.props.items)[number];
    const walk = (items: Item[], part: 'first' | 'second'): Item[] =>
      items.map((it) =>
        it.type === 'group' ? { ...it, items: walk(it.items, part) }
        : it.type === 'path' && it.keys?.length ? { ...it, keys: cutTimes(it.keys, at, part).map((k) => (part === 'second' ? { ...k, id: keyId(k.id) } : k)) }
        : it,
      );
    first.props.items = walk(layer.props.items, 'first');
    second.props.items = walk(layer.props.items, 'second');
  }
  return { first, second, notes };
}

/** A layer id not used in `taken` ("<base>_2", "<base>_3"…). */
export function freeId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  for (let k = 2; ; k++) if (!set.has(`${base}_${k}`)) return `${base}_${k}`;
}

/** Splits layer `id` of a scene at SCENE time `t`, inserting the second part right above the first. */
export function splitInScene(scene: Scene, id: string, t: number, o: { id?: string; keyId?: (old: string) => string } = {}): { first: Layer; second: Layer } & EditResult {
  const i = scene.layers.findIndex((l) => l.id === id);
  if (i < 0) throw new EditError(`camada inexistente: ${id}${didYouMean(id, layerNames(scene))}`);
  const layer = scene.layers[i];
  const r = splitLayer(layer, t - layer.start, { id: o.id ?? freeId(layer.id, scene.layers.map((l) => l.id)), keyId: o.keyId });
  scene.layers.splice(i, 1, r.first, r.second);
  if (scene.layers.some((l) => l.parent === id)) r.notes.push('camadas filhas continuam presas à 1ª parte');
  if (scene.layers.some((l) => l.matte?.layer === id)) r.notes.push('quem usa esta camada como matte continua ligado à 1ª parte');
  return r;
}

/** Layers that span the whole scene (backgrounds, overlays) are not clips: ripple/gaps ignore them. */
const spansScene = (l: Layer, scene: Scene) => l.start <= EPS && l.start + l.duration >= scene.duration - EPS;

/** Moves every layer starting at/after `from` by `delta` s; with `shrink`, the scene (and its full-length layers) follow. */
function pull(scene: Scene, from: number, delta: number, shrink: boolean) {
  for (const l of scene.layers) {
    if (spansScene(l, scene)) {
      if (shrink) l.duration = r6(Math.max(0.01, l.duration - delta));
    } else if (l.start >= from - EPS) l.start = r6(Math.max(0, l.start - delta));
  }
  if (shrink) scene.duration = r6(Math.max(0.1, scene.duration - delta));
}

/**
 * Deletes a layer; with `ripple` (default), the clips that start after it move back by its duration (and with
 * `shrinkScene`, default true, the scene gets that much shorter), like an NLE ripple delete.
 */
export function deleteLayer(scene: Scene, id: string, o: { ripple?: boolean; shrinkScene?: boolean } = {}): EditResult {
  const i = scene.layers.findIndex((l) => l.id === id);
  if (i < 0) throw new EditError(`camada inexistente: ${id}${didYouMean(id, layerNames(scene))}`);
  const [gone] = scene.layers.splice(i, 1);
  const notes: string[] = [];
  if (o.ripple ?? true) {
    if (spansScene(gone, scene)) notes.push('a camada ocupava a cena inteira: nada foi puxado');
    else pull(scene, gone.start + gone.duration, gone.duration, o.shrinkScene ?? true);
  }
  for (const l of scene.layers) if (l.parent === id) l.parent = null;
  return { notes };
}

/**
 * Closes the empty stretch (no clip on screen, backgrounds aside) around SCENE time `t`: everything after it moves
 * back. Returns the gap that was closed.
 */
export function closeGap(scene: Scene, t: number, o: { shrinkScene?: boolean } = {}): EditResult & { gap: [number, number] } {
  const clips = scene.layers.filter((l) => !spansScene(l, scene));
  if (clips.some((l) => l.start <= t + EPS && l.start + l.duration > t + EPS)) throw new EditError(`não há vão em ${r6(t)} s: uma camada está na tela nesse instante`);
  const t0 = Math.max(0, ...clips.map((l) => l.start + l.duration).filter((e) => e <= t + EPS));
  const later = clips.map((l) => l.start).filter((s) => s > t - EPS);
  if (!later.length) throw new EditError(`não há nada depois de ${r6(t)} s para puxar`);
  const t1 = Math.min(...later);
  pull(scene, t1, t1 - t0, o.shrinkScene ?? true);
  return { notes: [], gap: [r6(t0), r6(t1)] };
}

/**
 * Slip (NLE): moves the clip's content inside the same bar — the layer keeps its place and length, `trimIn` changes
 * by `delta` source seconds (clamped so the clip still covers the bar when `clipDuration` is known).
 */
export function slipVideo(layer: Layer, delta: number, clipDuration?: number): Layer {
  if (layer.type !== 'video') throw new EditError(`slip vale para camadas de vídeo ("${layer.name}" é ${layer.type})`);
  const p = layer.props;
  const max = clipDuration !== undefined && !p.loop ? Math.max(0, clipDuration - layer.duration * p.playbackRate) : Infinity;
  const out = plain(layer);
  out.props.trimIn = r6(Math.min(Math.max(0, p.trimIn + delta), max));
  out.props.time = out.props.trimIn;
  return out;
}

// ---------- transitions between two clips ----------
export type ClipTransition = 'cut' | 'crossfade' | 'dip' | 'whip';
/** Transitions `transition()`/`sequence()` know: cut, crossfade, dip (to a color) and whip. */
export const CLIP_TRANSITIONS: ClipTransition[] = ['cut', 'crossfade', 'dip', 'whip'];

const EXPO_OUT: Easing = { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 } as Easing;
const EXPO_IN: Easing = { type: 'cubicBezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 } as Easing;
const SMOOTH: Easing = { type: 'cubicBezier', x1: 0.45, y1: 0, x2: 0.55, y2: 1 } as Easing;

/** value of `prop` at layer time t from its keys (or the base value) */
function valueOf(l: Layer, prop: 'opacity' | 'x', t: number): number {
  const list = l.keyframes[prop];
  return list?.length ? Number(interpolateKeyframes(list, t)) : prop === 'opacity' ? l.opacity : l.x;
}

/** Replaces the keys of `prop` inside [t0, t1] (layer time) with `keys`, keeping the ones outside. */
function setKeys(l: Layer, prop: string, t0: number, t1: number, keys: Keyframe[]) {
  const kept = (l.keyframes[prop] ?? []).filter((k) => k.time < t0 - EPS || k.time > t1 + EPS);
  l.keyframes[prop] = [...kept, ...keys].sort((a, b) => a.time - b.time);
}

/** deterministic key ids: layer + transition + time (unique inside one property list) */
const keyOf = (l: Layer) => (prefix: string, time: number, value: number, easing: Easing = LINEAR): Keyframe =>
  ({ id: `${l.id}-${prefix}-${Math.round(time * 1000)}`, time: r6(time), value: r6(value), easing });

export interface TransitionOptions {
  kind?: ClipTransition;
  /** seconds (default 0.5; whip 0.4) */
  duration?: number;
  /** dip: color of the dip (default black) */
  color?: string;
  /** frame size (dip covers the frame; whip travels one frame width) */
  width?: number;
  height?: number;
  /** id of the dip layer (default: generated) */
  dipId?: string;
}

/**
 * Transition from clip `a` into clip `b` of the same scene (b follows a):
 * - cut: b starts exactly where a ends;
 * - crossfade: b overlaps the end of a by `duration` and fades in above it (a stays opaque underneath);
 * - dip: a fades to `color` and b fades in from it (a full-frame color layer between them);
 * - whip: a leaves sideways (expoIn) and b arrives from the other side (expoOut), with motion blur.
 * Moves b (never a) and returns notes.
 */
export function transition(scene: Scene, aId: string, bId: string, o: TransitionOptions = {}): EditResult & { dip?: Layer } {
  const a = scene.layers.find((l) => l.id === aId);
  const b = scene.layers.find((l) => l.id === bId);
  if (!a || !b) throw new EditError(`camada inexistente: ${!a ? aId : bId}${didYouMean(!a ? aId : bId, layerNames(scene))}`);
  if (a === b) throw new EditError('escolha duas camadas diferentes');
  const kind = o.kind ?? 'crossfade';
  const d = Math.max(1 / 60, o.duration ?? (kind === 'whip' ? 0.4 : 0.5));
  const aEnd = a.start + a.duration;
  const notes: string[] = [];
  const keepLength = (start: number) => {
    // b keeps its length; the scene grows when b would end past it
    b.start = r6(Math.max(0, start));
    if (b.start + b.duration > scene.duration + EPS) notes.push(`a camada "${b.name}" passa do fim da cena: estenda a cena para ela aparecer inteira`);
  };
  const ia = scene.layers.indexOf(a);
  const ib = scene.layers.indexOf(b);
  if (kind === 'cut') {
    keepLength(aEnd);
    return { notes };
  }
  if (kind === 'crossfade') {
    if (d >= Math.min(a.duration, b.duration)) throw new EditError(`a transição (${d} s) é mais longa que uma das camadas`);
    keepLength(aEnd - d);
    // the incoming clip goes above the outgoing one and fades in over it
    if (ib < ia) {
      scene.layers.splice(ib, 1);
      scene.layers.splice(scene.layers.indexOf(a) + 1, 0, b);
    }
    const top = valueOf(b, 'opacity', d);
    const kb = keyOf(b);
    setKeys(b, 'opacity', 0, d, [kb('xf', 0, 0, SMOOTH), kb('xf', d, top)]);
    notes.push('crossfade: a camada que entra fica por cima e aparece sobre a que sai');
    return { notes };
  }
  if (kind === 'dip') {
    const half = d / 2;
    keepLength(aEnd);
    const aFrom = valueOf(a, 'opacity', a.duration - half);
    const ka = keyOf(a);
    const kb = keyOf(b);
    setKeys(a, 'opacity', a.duration - half, a.duration, [ka('dp', a.duration - half, aFrom, EXPO_IN), ka('dp', a.duration, 0)]);
    const bTo = valueOf(b, 'opacity', half);
    setKeys(b, 'opacity', 0, half, [kb('dp', 0, 0, EXPO_OUT), kb('dp', half, bTo)]);
    const W = o.width ?? 1080;
    const H = o.height ?? 1920;
    const dip: Layer = {
      id: o.dipId ?? `dip_${aId}`, name: 'Mergulho', type: 'shape', visible: true, locked: false,
      start: r6(Math.max(0, aEnd - half)), duration: r6(d), anchorX: 0.5, anchorY: 0.5, x: W / 2, y: H / 2,
      scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
      props: { shape: 'rect', width: W, height: H, color: o.color ?? '#000000', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 },
    } as unknown as Layer;
    // under both clips: they fade to it and out of it
    scene.layers.splice(Math.min(scene.layers.indexOf(a), scene.layers.indexOf(b)), 0, dip);
    return { notes, dip };
  }
  // whip
  const half = d / 2;
  const W = o.width ?? 1080;
  keepLength(aEnd);
  const ax = valueOf(a, 'x', a.duration - half);
  const ka = keyOf(a);
  const kb = keyOf(b);
  setKeys(a, 'x', a.duration - half, a.duration, [ka('wp', a.duration - half, ax, EXPO_IN), ka('wp', a.duration, ax - W)]);
  const bx = valueOf(b, 'x', half);
  setKeys(b, 'x', 0, half, [kb('wp', 0, bx + W, EXPO_OUT), kb('wp', half, bx)]);
  a.motionBlur = true;
  b.motionBlur = true;
  return { notes };
}

/**
 * Cut on the beat (roll edit): moves the cut between `a` and the clip that follows it to the nearest beat — a ends
 * there, b starts there, and a video b keeps showing the same content at the same moment (trimIn follows).
 * `snap` maps a scene time to the beat (e.g. t => snapToBeat(t, grid) with scene start taken into account).
 */
export function cutOnBeat(scene: Scene, aId: string, bId: string, snap: (sceneTime: number) => number): EditResult & { cut: number } {
  const a = scene.layers.find((l) => l.id === aId);
  const b = scene.layers.find((l) => l.id === bId);
  if (!a || !b) throw new EditError(`camada inexistente: ${!a ? aId : bId}${didYouMean(!a ? aId : bId, layerNames(scene))}`);
  const cut = r6(snap(a.start + a.duration));
  if (!(cut > a.start + EPS) || !(cut < b.start + b.duration - EPS)) throw new EditError(`a batida mais próxima (${cut} s) fica fora das duas camadas`);
  const shift = cut - b.start;
  const notes: string[] = [];
  a.duration = r6(cut - a.start);
  if (shift > EPS) {
    // later cut: b loses its head — exactly the second part of a split at the cut
    const { second } = splitLayer(b, shift, { id: b.id, keyId: (k) => k });
    Object.assign(b, second, { name: b.name });
  } else if (shift < -EPS) {
    // earlier cut: b starts sooner and everything in it keeps its absolute time
    const ext = -shift;
    const later = <T extends { time: number }>(list: T[]) => list.map((k) => ({ ...k, time: r6(k.time + ext) }));
    for (const [path, list] of Object.entries(b.keyframes)) b.keyframes[path] = later(list);
    if (b.motionPath) b.motionPath = { ...b.motionPath, points: later(b.motionPath.points) };
    b.start = cut;
    b.duration = r6(b.duration + ext);
    if (b.type === 'video' && !remapped(b)) {
      const want = b.props.trimIn - ext * b.props.playbackRate;
      if (want < -EPS) notes.push(`o vídeo "${b.name}" não tem ${r6(-want)} s antes do trimIn: o começo mostra o 1º frame`);
      b.props.trimIn = r6(Math.max(0, want));
      b.props.time = b.props.trimIn;
    }
  }
  return { notes, cut };
}

// ---------- SDK: specs before the project exists ----------
type Spec = Omit<Layer, 'start' | 'duration'> & { start: number; duration?: number };

/** SDK split: two consecutive specs (the second continues exactly where the first stops). Needs `duration`. */
export function split<T extends Spec>(spec: T, at: number): [T, T] {
  if (spec.duration === undefined) throw new EditError(`split("${spec.name}"): a camada precisa de duration`);
  const r = splitLayer({ ...spec, id: spec.id ?? 'clip' } as unknown as Layer, at, { id: spec.id ? `${spec.id}_2` : 'clip_2' });
  const out = [r.first, r.second].map((l) => (spec.id ? l : ({ ...l, id: undefined }) as unknown as Layer)) as unknown as [T, T];
  return out;
}

export interface SequenceOptions {
  /** start of the first clip (scene seconds, default 0) */
  start?: number;
  /** how each clip enters the next (default 'cut') */
  transition?: ClipTransition;
  /** transition length (s) */
  duration?: number;
  /** dip color */
  color?: string;
  /** frame size (dip / whip) */
  width?: number;
  height?: number;
}

/**
 * Places clips one after another (each needs `duration`) with a transition between consecutive clips:
 * `scene('Edição', 9, sequence([layer.video(a, {...}), layer.video(b, {...})], { transition: 'crossfade' }))`.
 * Crossfades overlap the clips (the total gets shorter); dips add a color layer under each cut.
 */
export function sequence<T extends Spec>(clips: T[], o: SequenceOptions = {}): T[] {
  const temp = clips.map((c, i) => ({ ...c, id: c.id ?? `__seq${i}` }) as unknown as Layer);
  temp.forEach((c, i) => {
    if (c.duration === undefined) throw new EditError(`sequence: o clipe ${i + 1} ("${c.name}") precisa de duration`);
  });
  const scene = { id: 'seq', name: 'seq', start: 0, duration: 1e6, layers: [] as Layer[] } as Scene;
  let prev: Layer | null = null;
  for (const c of temp) {
    c.start = r6(prev ? prev.start + prev.duration : (o.start ?? 0));
    scene.layers.push(c);
    if (prev && (o.transition ?? 'cut') !== 'cut')
      transition(scene, prev.id, c.id, { kind: o.transition, duration: o.duration, color: o.color, width: o.width, height: o.height, dipId: `${prev.id}_dip` });
    prev = c;
  }
  return scene.layers.map((l) => (l.id.startsWith('__seq') ? ({ ...l, id: undefined }) : l)) as unknown as T[];
}

/**
 * The clip that follows `a` in its scene: `next` when given, else the layer (not a full-scene background) that
 * starts soonest after a.
 */
export function nextClip(scene: Scene, a: Layer, next?: string): Layer {
  if (next) {
    const b = scene.layers.find((l) => l.id === next);
    if (!b) throw new EditError(`camada inexistente: ${next}${didYouMean(next, layerNames(scene))}`);
    return b;
  }
  const after = scene.layers.filter((l) => l !== a && !spansScene(l, scene) && l.start > a.start + EPS).sort((x, y) => x.start - y.start);
  if (!after.length) throw new EditError(`não há clipe depois de "${a.name}" nesta cena (informe o id da camada que entra)`);
  return after[0];
}
