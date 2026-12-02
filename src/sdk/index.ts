/**
 * Motionlabs SDK — build project.json in code. Pure functions, no DOM or Node APIs.
 *
 *   import { project, scene, layer, kf, ease, expr, path, textAnim, motion, transitions } from 'motionlabs/sdk';
 *
 * Conventions: pixels for positions/sizes, seconds for time, degrees for rotation.
 * Keyframe times are relative to the LAYER start; layer start is relative to the SCENE start.
 * Keyframes and expressions are keyed by property path: "x", "opacity", "color", "props.width", "props.fontSize"…
 */
import { ASPECT_SIZES, normalizeProject, uid } from '../model/project';
import {
  parseProject,
  DEFAULT_MODEL_LIGHTS,
  MODEL_SHAPES,
  ModelPropsSchema,
  type ModelShape,
  ProjectSchema,
  TextAnimatorSchema,
  TextAnimPhaseSchema,
  TextSelectorSchema,
  type AnimProp,
  type Asset,
  type Aspect,
  type BlendMode,
  type CursorProps,
  type Easing,
  type Expression,
  type Keyframe,
  type Layer,
  type MotionPath,
  type MotionPoint,
  type Project,
  type Scene,
  type TextAnimator,
  type TextAnimPhase,
  type TextSpan,
  type VectorItem,
  type Comp,
  type Effect,
  type Mask,
  type Matte,
  type AudioClip,
  type Variable,
  VARIABLE_NAME,
} from '../model/schema';
import { varRef } from '../model/variables';
import { finalizeNamed, fx as fxb } from './fx';
import { finalizeVector } from './vector';
import { procedural as proceduralLayer } from './procedural';
import { component as componentLayer } from './components';
import type { BezierPathData, ComponentDef, ProceduralDef } from '../model/schema';
import { BUILTIN_PROCEDURALS } from '../procedural/library';
import { resolveComponent } from '../components/runtime';
import { BUILTIN_COMPONENTS } from '../components/library';
import { closestName, componentCycle } from './components';
import { parseTime as parseTimeSpec, type TimeBase, type TimeSpec } from '../model/timeSpec';
import { checkOptions, CAMERA_KEYS, COMP_KEYS, CURSOR_KEYS, HTML_KEYS, IMAGE_KEYS, LAYER_KEYS, MODEL_KEYS, NULL_KEYS, PROJECT_KEYS, SHAPE_KEYS, TEXT_KEYS, VIDEO_KEYS } from './options';
import { paramProblems } from '../procedural/params';
import { getStyle, STYLE_IDS, type Brand, type BrandAssets, type StyleId } from '../styles';
import { brandStyle, defineBrand } from '../styles/brand';

export { defineProcedural } from './procedural';
export { mesh, encodePng } from './mesh';
export type { Geometry as MeshGeometry, MaterialSpec, MeshPartSpec, MeshTexture } from './mesh';
export type { ProceduralLayerOptions, ProceduralDefinition, Ctx, ProceduralApi, DrawFn } from './procedural';
export { defineComponent } from './components';
export { applyFinish, style, type StyleKit, type StyleTextOptions } from './style';
export type { Brand, BrandAssets, Style, StyleId } from '../styles';
export { defineBrand } from '../styles/brand';
export { audioTrack, bar, beat, beatPulse, envelopeValues, onBeats, snapToBeat } from './audio';
export type { TimeBase, TimeSpec } from '../model/timeSpec';
export type { AudioTrackOptions, BeatGrid, BeatPulseOptions, OnBeatsOptions } from './audio';
export type { ComponentLayerOptions, ComponentDefinition } from './components';
export { v, finalizeVector } from './vector';
export { icon, type IconName, type IconOptions } from './icons';
export type { DrawOptions, Geometry, GroupTransform, ItemKeys, StopsInput } from './vector';
export { fx, mask, finalizeNamed } from './fx';
export { EditError, closeGap, cutOnBeat, deleteLayer, freeId, nextClip, sequence, slipVideo, split, splitInScene, splitLayer, transition, type ClipTransition, type SequenceOptions, type TransitionOptions } from './edit';
export type { MaskOptions, Named } from './fx';
export { formatTimelineQuery, timelineQuery, type QueryHit, type TimelineQuery } from '../model/timelineQuery';

export type {
  Project, Scene, Layer, Keyframe, Easing, TextAnimator, TextAnimPhase, Asset, AnimProp, Expression, MotionPath, MotionPoint, BlendMode,
  VectorItem, Comp, Effect, Mask, Matte,
};

// ---------- easing ----------
export const ease = {
  linear: { type: 'linear' } as Easing,
  in: { type: 'easeIn' } as Easing,
  out: { type: 'easeOut' } as Easing,
  inOut: { type: 'easeInOut' } as Easing,
  /** fast start, long soft landing — the default "motion design" curve */
  expoOut: { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 } as Easing,
  /** slow start, fast exit — good for things leaving the frame */
  expoIn: { type: 'cubicBezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 } as Easing,
  /** overshoots a little and settles */
  backOut: { type: 'cubicBezier', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 } as Easing,
  bezier: (x1: number, y1: number, x2: number, y2: number): Easing => ({ type: 'cubicBezier', x1, y1, x2, y2 }),
  /** physical spring (stretched to fit between the two keyframes) */
  spring: (stiffness = 170, damping = 20, mass = 1): Easing => ({ type: 'spring', stiffness, damping, mass }),
  /** lively spring with visible bounce */
  bouncy: { type: 'spring', stiffness: 200, damping: 12, mass: 1 } as Easing,
  /** calm spring, almost no bounce */
  soft: { type: 'spring', stiffness: 170, damping: 22, mass: 1 } as Easing,
  /** keeps the value until the next keyframe, then jumps (stop-motion, blinking, counters) */
  hold: { type: 'hold' } as Easing,
  /** passes the target and comes back once; overshoot 1.70158 ≈ 10 % past it, 3 ≈ 20 % */
  back: (overshoot = 1.70158): Easing => ({ type: 'back', overshoot }),
  /** wobbles around the target and settles; amplitude ≥ 1, period in fractions of the segment (0.3 = lively) */
  elastic: (amplitude = 1, period = 0.3): Easing => ({ type: 'elastic', amplitude, period }),
  /** falls onto the target and bounces `bounces` times (restitution 0..1 = height kept per bounce) */
  bounce: (bounces = 3, restitution = 0.5): Easing => ({ type: 'bounce', bounces, restitution }),
};

// ---------- keyframes ----------
/** Keyframes by property path: "x", "opacity", "color", "props.width", "props.fontSize"… */
export type KeyMap = Record<string, Keyframe[]>;

/** Keyframe at `time` (s, relative to the layer start). `easing` shapes the segment towards the NEXT keyframe. */
/**
 * A keyframe. `{ continuous: true }` makes the curve pass through it without stopping (the speed arriving = the speed
 * leaving, AE "continuous"), e.g. a path x: [kf(0, 0, ease.out), kf(0.5, 300, ease.linear, { continuous: true }), kf(1, 900)].
 */
export function kf(time: number, value: number | string, easing: Easing = ease.linear, o: { continuous?: boolean } = {}): Keyframe {
  return { id: uid('kf'), time, value, easing, ...(o.continuous ? { continuous: true } : {}) };
}

/**
 * Time in seconds from a flexible spec: 2.4 / "2.4s" / "f72" (frames) / "b12" (beats) / "bar3", and sums like
 * "b12+f3". Needs { fps } — and { bpm, offset, beatsPerBar } for beats/bars (settings.beat). See timeline().
 */
export function parseTime(spec: TimeSpec, base: TimeBase): number {
  return parseTimeSpec(spec, base);
}

/**
 * Flexible time notation: think in frames or beats. `const T = timeline({ fps: 30, bpm: 120 })`, then
 * `T.t('f72')` → 2.4 s, `T.t('b12')` → beat 12, `T.t('bar2+f3')`, and `T.kf('b4', 1, ease.out)` — a keyframe at beat 4.
 * Use the same fps/beat you pass to project() (beat offset / beatsPerBar as in settings.beat).
 */
export function timeline(base: TimeBase): { t: (spec: TimeSpec) => number; kf: (spec: TimeSpec, value: number | string, easing?: Easing) => Keyframe } {
  const t = (spec: TimeSpec) => parseTime(spec, base);
  return { t, kf: (spec, value, easing = ease.linear) => kf(t(spec), value, easing) };
}

/** Merges keyframe maps (later maps win on equal property + time). */
export function mergeKeys(...maps: (KeyMap | undefined | null | false)[]): KeyMap {
  const out: KeyMap = {};
  for (const m of maps) {
    if (!m) continue;
    for (const [prop, list] of Object.entries(m)) {
      const cur = (out[prop] ?? []).filter((k) => !list.some((n) => Math.abs(n.time - k.time) < 1e-6));
      out[prop] = [...cur, ...list.map((k) => ({ ...k, id: uid('kf') }))].sort((a, b) => a.time - b.time);
    }
  }
  return out;
}

// ---------- expressions ----------
/** Something with a layer id: a LayerSpec from `layer.*` or the id itself. */
export type LayerRef = string | { id: string };
const refId = (r: LayerRef) => (typeof r === 'string' ? r : r.id);

/**
 * Expression generators (pure, seeded). Attach with `expressions: { y: expr.wiggle(2, 20) }` or a list per path.
 * Order on a property: posterize/loop change the time, link replaces the base value, wiggle/oscillate add on top.
 */
export const expr = {
  /** smooth random drift of about ±`amp` around the value, ~`freq` changes per second */
  wiggle: (freq: number, amp: number, seed = 1, octaves = 1): Expression => ({ type: 'wiggle', freq, amp, seed, octaves }),
  /** periodic motion of ±`amp` at `freq` cycles per second; `phase` in cycles (0..1) */
  oscillate: (freq: number, amp: number, phase = 0, wave: 'sine' | 'triangle' | 'square' | 'saw' = 'sine'): Expression =>
    ({ type: 'oscillate', freq, amp, phase, wave }),
  /** repeats the keyframes after the last one: cycle (restart), pingpong (back and forth), offset (keeps accumulating) */
  loop: (mode: 'cycle' | 'pingpong' | 'offset' = 'cycle'): Expression => ({ type: 'loop', mode }),
  /** value = `prop` of another layer of the same scene (at time − delay) × mult + add */
  link: (layer: LayerRef, prop: string, o: { mult?: number; add?: number; delay?: number } = {}): Expression =>
    ({ type: 'link', layer: refId(layer), prop, mult: o.mult ?? 1, add: o.add ?? 0, delay: o.delay ?? 0 }),
  /** steps the animation at `fps` frames per second (stop-motion feel) */
  posterize: (fps: number): Expression => ({ type: 'posterize', fps }),
};

// ---------- motion paths ----------
export interface PathPoint {
  /** seconds, relative to the layer start */
  time: number;
  x: number;
  y: number;
  /** bezier tangents relative to the point, in px (default 0 = straight segments) */
  inX?: number;
  inY?: number;
  outX?: number;
  outY?: number;
  /** speed along the segment towards the NEXT point (default easeInOut) */
  easing?: Easing;
}

function toMotionPath(points: PathPoint[], autoOrient: boolean): MotionPath {
  return {
    autoOrient,
    points: points.map((p) => ({
      id: uid('mp'),
      time: p.time,
      x: p.x,
      y: p.y,
      inX: p.inX ?? 0,
      inY: p.inY ?? 0,
      outX: p.outX ?? 0,
      outY: p.outY ?? 0,
      easing: p.easing ?? ease.inOut,
    })),
  };
}

const byTime = (points: PathPoint[]) => [...points].sort((a, b) => a.time - b.time);

/**
 * Curved position over time (replaces x/y). `path(points)` uses the tangents you give;
 * `path.smooth(points)` computes Catmull-Rom tangents so the curve passes softly through every point.
 * `autoOrient` rotates the layer to follow the direction of travel (added to its rotation).
 */
export const path = Object.assign(
  (points: PathPoint[], o: { autoOrient?: boolean } = {}): MotionPath => toMotionPath(byTime(points), o.autoOrient ?? false),
  {
    smooth(points: PathPoint[], o: { autoOrient?: boolean } = {}): MotionPath {
      const pts = byTime(points);
      const withTangents = pts.map((p, i) => {
        const prev = pts[i - 1] ?? p;
        const next = pts[i + 1] ?? p;
        // bezier handle = a third of the Catmull-Rom tangent (next − prev) / 2
        const tx = (next.x - prev.x) / 6;
        const ty = (next.y - prev.y) / 6;
        return { ...p, inX: 0 - tx, inY: 0 - ty, outX: tx, outY: ty }; // 0 − t, not −t: no -0 in the JSON/tests
      });
      return toMotionPath(withTangents, o.autoOrient ?? false);
    },
  },
);

// ---------- layers ----------
export interface LayerOptions {
  /** explicit id, so other layers can reference it (parent, expr.link); default: generated */
  id?: string;
  name?: string;
  x?: number;
  y?: number;
  /** seconds from the scene start (default 0) */
  start?: number;
  /** seconds (default: until the scene ends) */
  duration?: number;
  /** place the layer so it ENDS this many seconds before the scene ends (useful for transitions) */
  fromEnd?: number;
  anchorX?: number;
  anchorY?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotation?: number;
  /** 3D tilt (degrees) around the horizontal axis — positive values bring the top edge closer (the bottom goes away). Makes the layer a 3D plane */
  rotationX?: number;
  /** 3D turn (degrees) around the vertical axis — positive values bring the right edge closer (the left goes away) */
  rotationY?: number;
  /** depth in px: + farther (smaller, toward the center), − closer. Perspective: project({ perspective }) */
  z?: number;
  opacity?: number;
  visible?: boolean;
  locked?: boolean;
  keys?: KeyMap;
  /** layer of the same scene whose position/rotation/scale this one inherits (opacity is not inherited) */
  parent?: LayerRef;
  /** Follow the parent pose this many seconds late (>= 0); own animation and camera stay current. */
  lag?: number;
  /** how the layer mixes with what is behind it */
  blend?: BlendMode;
  /** expressions by property path, e.g. { rotation: expr.wiggle(1, 8), y: [expr.loop(), expr.oscillate(0.5, 10)] } */
  expressions?: Record<string, Expression | Expression[]>;
  /** curved trajectory (see `path` / `path.smooth`); replaces x/y */
  motionPath?: MotionPath;
  /** effects applied in order (see `fx.*`); animate with "effects.<name>.<field>" */
  effects?: Effect[];
  /** masks in the layer's local space (see `mask.*`); animate with "masks.<name>.<field>" */
  masks?: Mask[];
  /** track matte: show this layer only where `layer` (same scene) is opaque (alpha) or bright (luma) */
  matte?: { layer: LayerRef; mode?: Matte['mode'] };
  /** blur along the movement (settings.shutterAngle / motionBlurSamples) */
  motionBlur?: boolean;
  /** how much the scene camera (layer.camera) moves this layer: 1 = fully (default), 0 = fixed on screen (HUD,
   * captions), 0.3 = far background, 1.5 = foreground */
  parallax?: number;
}

/** Text animator as you write it: every selector/phase field with a default may be left out (filled by project()). */
export type TextAnimatorInput = import('zod').input<typeof TextAnimatorSchema>;
/** Range selector as you write it (start 0, end 100, offset 0, shape square, amount 1 … by default). */
export type TextSelectorInput = import('zod').input<typeof TextSelectorSchema>;

/** A layer whose timing is resolved when it is added to a scene. */
export type LayerSpec = Omit<Layer, 'duration' | 'start'> & { start: number; duration?: number; fromEnd?: number };

function base(o: LayerOptions, name: string) {
  const effects = o.effects ? finalizeNamed(o.effects, 'effects') : null;
  const masks = o.masks ? finalizeNamed(o.masks, 'masks') : null;
  return {
    id: o.id ?? uid('ly'),
    name: o.name ?? name,
    visible: o.visible ?? true,
    locked: o.locked ?? false,
    start: o.start ?? 0,
    duration: o.duration,
    fromEnd: o.fromEnd,
    anchorX: o.anchorX ?? 0.5,
    anchorY: o.anchorY ?? 0.5,
    x: o.x ?? 0,
    y: o.y ?? 0,
    scale: o.scale ?? 1,
    scaleX: o.scaleX ?? 1,
    scaleY: o.scaleY ?? 1,
    rotation: o.rotation ?? 0,
    ...(o.rotationX ? { rotationX: o.rotationX } : {}),
    ...(o.rotationY ? { rotationY: o.rotationY } : {}),
    ...(o.z ? { z: o.z } : {}),
    opacity: o.opacity ?? 1,
    // keyframes attached to effects/masks first; explicit keys win
    keyframes: effects || masks ? mergeKeys(effects?.keys, masks?.keys, o.keys) : (o.keys ?? {}),
    ...(o.parent !== undefined ? { parent: refId(o.parent) } : {}),
    ...(o.lag !== undefined ? { lag: o.lag } : {}),
    ...(o.blend ? { blendMode: o.blend } : {}),
    ...(o.expressions ? { expressions: o.expressions } : {}),
    ...(o.motionPath ? { motionPath: o.motionPath } : {}),
    ...(effects ? { effects: effects.list } : {}),
    ...(masks ? { masks: masks.list } : {}),
    ...(o.matte ? { matte: { layer: refId(o.matte.layer), mode: o.matte.mode ?? 'alpha' } } : {}),
    ...(o.motionBlur !== undefined ? { motionBlur: o.motionBlur } : {}),
    ...(o.parallax !== undefined ? { parallax: o.parallax } : {}),
    presetIn: null,
    presetOut: null,
  };
}

export interface TextOptions extends LayerOptions {
  /** font size in px (the line height follows: lineHeight × size) */
  size?: number;
  /**
   * font family. Bundled (no import needed): Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display, DM Serif Display, Unbounded, JetBrains Mono — or the family of a font imported with importAssets.
   * A weight the family does not have snaps to the nearest one it has.
   */
  font?: string;
  /** 100–900 (Anton/Bebas Neue/Archivo Black/DM Serif Display only have 400) */
  weight?: number;
  color?: string;
  lineHeight?: number;
  letterSpacing?: number;
  align?: 'left' | 'center' | 'right';
  /**
   * letter / word / line animation (see textAnim). A hand-written animator may leave defaulted fields out: unit
   * "letter", order "forward", seed 1, clip false, no in/out; a phase written in part rests at x/y 0, scale 1,
   * rotation 0 and starts/ends at opacity 0 (delay 0, duration 0.5, stagger 0.03, easing expoOut in / expoIn out).
   * Only the exit: `animate: { out: textAnim.exitUp() }` or `animate: { unit: 'word', out: { y: -1, duration: 0.4 } }`
   */
  animate?: TextAnimatorInput | TextAnimator | null;
  /**
   * text on a path (letters on the curve, rotated to it): `path` in the layer's local space ((0,0) = layer position),
   * e.g. v.shape.circle(300) or v.shape.points([...], { smooth: 1 }); `offset` (px, animatable as "props.onPath.offset")
   */
  onPath?: { path: BezierPathData; offset?: number; align?: 'start' | 'center' | 'end'; baselineShift?: number } | null;
  /**
   * keep it inside a width: the size shrinks (never grows) until the longest line fits, measured with the font's real
   * widths — `true` = 90% of the frame (or comp) width, `{ width, minSize }` for your own. Use it for names/titles
   * that may get longer (a client's brand): the text keeps fitting when it changes.
   */
  fit?: true | { width?: number; minSize?: number } | null;
  /**
   * what x/y (through anchorX/anchorY) hold: 'line' (default) = the advance box; 'ink' = the painted glyphs, so
   * anchor: 'left' puts the first letter's ink exactly on x and the vertical center is what you see
   */
  box?: 'line' | 'ink';
  /** horizontal anchor shortcut: 'left' = x is the text's left edge (anchorX 0), 'right' = its right edge (1) */
  anchor?: 'left' | 'center' | 'right';
}

export interface ShapeOptions extends LayerOptions {
  /** width in px (the box is centered on x/y with the default anchors); animate with "props.width" */
  width: number;
  /** height in px; animate with "props.height" */
  height: number;
  /** fill color, hex (#RRGGBB or #RRGGBBAA; default white); animate with "color" */
  color?: string;
  /** corner radius in px (rect only; height / 2 = pill); default 0 */
  radius?: number;
  /** outline color, hex (drawn only with strokeWidth > 0; default white) */
  stroke?: string;
  /** outline width in px, centered on the edge (half falls outside the box); default 0 = no outline */
  strokeWidth?: number;
}

export interface ImageOptions extends LayerOptions {
  /** drawn size; give one of width/height to keep the asset's aspect ratio (needs an Asset object) */
  width?: number;
  height?: number;
  /** cover the given box (e.g. full frame) keeping the aspect ratio */
  cover?: { width: number; height: number };
}

export interface CursorOptions extends LayerOptions {
  /**
   * The path, times local to the layer. The cursor is visible from the layer's `start`, resting on the first point
   * until its time: to have it appear when it starts moving, set `start` to that moment (points from 0) or fade it in
   * (`keys: motion.fadeIn(firstPointTime - 0.2, 0.2)`).
   */
  points: { time: number; x: number; y: number }[];
  clicks?: number[];
  size?: number;
  color?: string;
  rippleColor?: string;
  style?: 'arrow' | 'dot' | 'touch';
  smoothing?: boolean;
}

export interface CameraOptions extends LayerOptions {
  /** 2D by default; supplying a 3D option/key enables 3D unless mode is explicit. */
  mode?: '2d' | '3d';
  /** Horizontal field of view in degrees (1..179; default 40). */
  fov?: number;
  /** Orbit around x/y/z, degrees. */
  orbitX?: number;
  orbitY?: number;
  /** Pixels toward the target; negative moves away. */
  dolly?: number;
  /** zoom factor (2 = 2× closer); animate with keys.zoom (or keys.scale) */
  zoom?: number;
}

export interface NullOptions extends LayerOptions {
  /** size of the invisible handle shown in the editor, px */
  size?: number;
}

export interface HtmlOptions extends LayerOptions {
  /** box in px (CSS px = layer px) */
  width: number;
  height: number;
  /** styles for the markup (no scripts; CSS animations/transitions are switched off — animate with vars) */
  css?: string;
  /**
   * animatable values: each reaches the markup as a CSS custom property (`var(--progress)`) and as `{{progress}}`
   * text; keyframe them with keys: { 'props.vars.progress': [kf(0, 0), kf(1, 100)] }
   */
  vars?: Record<string, number | string>;
}

export interface ModelOptions extends LayerOptions {
  /** the box the model is fitted into, px (default: a square of `size`) */
  width?: number;
  height?: number;
  /** square box side when width/height are not given (default 600) */
  size?: number;
  /** contain (default: the whole model fits the box), cover (fills it), none (1 model unit = 1 px) */
  fit?: 'contain' | 'cover' | 'none';
  /** hemispheric ambient light: strength (default 0.45), color from above and from below */
  ambient?: number;
  skyColor?: string;
  groundColor?: string;
  /**
   * directional lights (max 4; default a warm key from the upper left and a cool fill from the right). azimuth: where
   * the light comes from, 0 = the camera side, 90 = right, −90 = left; elevation: 90 = above. Animate with
   * keys: { 'props.lights.key.intensity': [...] } (ids default to key, fill, light3, light4)
   */
  lights?: { id?: string; azimuth?: number; elevation?: number; color?: string; intensity?: number }[];
  /** edge light at grazing angles: strength (default 0.25), color, falloff exponent (default 3) */
  rim?: number;
  rimColor?: string;
  rimPower?: number;
  /** highlight strength (default 1) and overall light multiplier (default 1) */
  specular?: number;
  exposure?: number;
  /** hide faces seen from behind (default true) */
  cull?: boolean;
  /** facets instead of smooth shading */
  flatShading?: boolean;
  /** built-in shapes (layer.model({ shape: 'frasco' })): body color, accent color (cap, lid, band, stone), finish */
  color?: string;
  accentColor?: string;
  finish?: 'brilhante' | 'fosco' | 'metal';
  /**
   * shape 'celular': the composition shown LIVE on the screen (564×1204 fills it; its time 0 = the layer start, looping),
   * rendered every frame at the size the screen shows. List it in project({ comps })
   */
  screen?: Comp | string;
}

export const layer = {
  /**
   * Text. Rich text: pass runs instead of a string — `layer.text(['Made for the way you ', { text: 'think', color:
   * '#FBC751', italic: true }], …)` — each with its color/weight/italic, flowing on the same line ("\n" breaks anywhere).
   */
  text(text: string | (string | TextSpan)[], o: TextOptions = {}): LayerSpec {
    if (typeof text !== 'string' && !Array.isArray(text))
      throw new Error('layer.text(texto, opções): o 1º argumento é o texto (ou uma lista de trechos), ex.: layer.text("Olá", { size: 120 })');
    checkOptions('layer.text', o, TEXT_KEYS);
    const spans = Array.isArray(text) ? text.map((s) => (typeof s === 'string' ? { text: s } : s)) : null;
    const content = spans ? spans.map((s) => s.text).join('') : (text as string);
    const anchorX = o.anchorX ?? (o.anchor === 'left' ? 0 : o.anchor === 'right' ? 1 : undefined);
    return {
      ...base({ ...o, ...(anchorX !== undefined ? { anchorX } : {}) }, content.split('\n')[0].slice(0, 30) || 'Texto'),
      type: 'text',
      props: {
        content,
        ...(spans ? { spans } : {}),
        ...(o.box ? { box: o.box } : {}),
        fontFamily: o.font ?? 'Inter',
        fontSize: o.size ?? 80,
        fontWeight: o.weight ?? 700,
        lineHeight: o.lineHeight ?? 1.1,
        letterSpacing: o.letterSpacing ?? 0,
        align: o.align ?? 'center',
        color: o.color ?? '#ffffff',
        animator: completeAnimator(autoUnit(o.animate, content)),
        ...(o.onPath ? { onPath: { offset: 0, align: 'start', baselineShift: 0, ...o.onPath } } : {}),
        ...(o.fit ? { fit: o.fit } : {}),
      },
    } as LayerSpec;
  },
  rect(o: ShapeOptions): LayerSpec {
    checkOptions('layer.rect', o, SHAPE_KEYS);
    return shape('rect', o);
  },
  ellipse(o: ShapeOptions): LayerSpec {
    checkOptions('layer.ellipse', o, SHAPE_KEYS);
    return shape('ellipse', o);
  },
  image(asset: Asset | string, o: ImageOptions = {}): LayerSpec {
    checkOptions('layer.image', o, IMAGE_KEYS);
    const id = typeof asset === 'string' ? asset : asset.id;
    const nat = typeof asset === 'string' ? null : [asset.width ?? 0, asset.height ?? 0];
    let { width, height } = o;
    if (o.cover && nat && nat[0] && nat[1]) {
      const s = Math.max(o.cover.width / nat[0], o.cover.height / nat[1]);
      width = Math.round(nat[0] * s);
      height = Math.round(nat[1] * s);
    } else if (nat && nat[0] && nat[1]) {
      if (width && !height) height = Math.round((width * nat[1]) / nat[0]);
      else if (height && !width) width = Math.round((height * nat[0]) / nat[1]);
      else if (!width && !height) [width, height] = nat;
    }
    if (!width || !height) throw new Error(`layer.image(${id}): informe width e height (ou passe o objeto Asset com dimensões)`);
    return {
      ...base(o, typeof asset === 'string' ? 'Imagem' : asset.originalName.replace(/\.[^.]+$/, '')),
      type: 'image',
      props: { assetId: id, width, height },
    } as LayerSpec;
  },
  cursor(o: CursorOptions): LayerSpec {
    checkOptions('layer.cursor', o, CURSOR_KEYS);
    const props: CursorProps = {
      style: o.style ?? 'arrow',
      size: o.size ?? 48,
      color: o.color ?? '#ffffff',
      points: o.points.map((p) => ({ id: uid('pt'), ...p })),
      clicks: (o.clicks ?? []).map((time) => ({ id: uid('ck'), time })),
      smoothing: o.smoothing ?? true,
      rippleColor: o.rippleColor ?? '#ffffff',
    };
    return { ...base({ anchorX: 0, anchorY: 0, ...o }, 'Cursor'), type: 'cursor', props } as LayerSpec;
  },
  /**
   * Vector shapes (AE shape layer) built with `v.*`; (0,0) of the items is the layer position.
   * Animations attached to items (v.animate, v.lineDraw, draw options…) become layer keyframes;
   * `o.keys` is merged on top.
   */
  vector(items: VectorItem[], o: LayerOptions = {}): LayerSpec {
    if (!Array.isArray(items)) throw new Error('layer.vector(itens, opções): o 1º argumento é a lista de itens v.*, ex.: layer.vector([v.circle(80), v.fill("#fff")], { x: 540, y: 960 })');
    checkOptions('layer.vector', o, LAYER_KEYS);
    const { items: list, keys } = finalizeVector(items);
    return { ...base({ ...o, keys: mergeKeys(keys, o.keys) }, 'Vetor'), type: 'vector', props: { items: list } } as LayerSpec;
  },
  /**
   * Scene camera (2D by default): every layer of the scene moves with it by its `parallax`. `x`/`y` = the point of the world at
   * the frame center (default: the frame center, so a new camera changes nothing — filled in by project());
   * `zoom` (2 = 2×, keyframe it as "scale"), `rotation` rolls the view, `motionBlur` blurs whip pans and fast zooms.
   * With mode: '3d' (or fov/orbitX/orbitY/dolly), x/y/z is the orbit target. fov is horizontal degrees (default 40),
   * orbitX/orbitY rotate around it, and positive dolly moves toward it in px (negative moves away). Animate using
   * keys.fov/orbitX/orbitY/dolly; JSON paths are props.fov/props.orbitX/props.orbitY/props.dolly. Parallax 0 stays fixed.
   * The rest eye distance is project.perspective (or its width-based default); dolly stops 1 px before the target.
   * The first visible camera of the scene that is active at a time wins.
   */
  camera(o: CameraOptions = {}): LayerSpec {
    checkOptions('layer.camera', o, CAMERA_KEYS);
    const { zoom, keys, mode, fov, orbitX, orbitY, dolly, ...rest } = o;
    // keys.zoom is the camera's scale
    const k: KeyMap | undefined = keys ? { ...keys } : undefined;
    if (k && 'zoom' in k) {
      k.scale = k.zoom;
      delete k.zoom;
    }
    const cameraKeys = ['fov', 'orbitX', 'orbitY', 'dolly'];
    const has3D = [fov, orbitX, orbitY, dolly].some(v => v !== undefined) || cameraKeys.some(p => k?.[p] || k?.['props.' + p]);
    for (const p of cameraKeys) if (k?.[p]) { k['props.' + p] = k[p]; delete k[p]; }
    const spec = { ...base({ ...rest, scale: zoom ?? rest.scale, keys: k }, 'Câmera'), type: 'camera', props: { mode: mode ?? (has3D ? '3d' : '2d'), fov: fov ?? 40, orbitX: orbitX ?? 0, orbitY: orbitY ?? 0, dolly: dolly ?? 0, centerX: NaN, centerY: NaN, ...(o.motionBlur ? { motionBlur: true } : {}) } } as LayerSpec & { motionBlur?: boolean };
    delete spec.motionBlur; // a camera's motion blur lives in props (it blurs the layers, not itself)
    // where project() puts the frame center (unknown here)
    (spec as { __center?: { x: boolean; y: boolean } }).__center = { x: o.x === undefined, y: o.y === undefined };
    return spec;
  },
  /**
   * HTML/CSS as a layer — interface mockups, dashboards, code editors, cards — drawn by the browser, deterministic.
   * Animate it with `vars` (CSS custom properties / {{name}}) and the usual transform keys; `{{asset:<id>}}` inserts an
   * image asset; the project's font assets (and bundled fonts named in the CSS) work inside.
   */
  html(markup: string, o: HtmlOptions): LayerSpec {
    checkOptions('layer.html', o, HTML_KEYS);
    return { ...base(o, 'HTML'), type: 'html', props: { width: o.width, height: o.height, html: markup, css: o.css ?? '', vars: o.vars ?? {} } } as LayerSpec;
  },
  /**
   * A 3D model (asset of type "model": a .glb, or an .obj with its .mtl and textures, imported with importAssets; make
   * one with `mesh.*` + `mesh.toGlb`) — or a built-in shape without any file: `layer.model({ shape: 'frasco' }, { color, accentColor, finish })`
   * (frasco, lata, caixa, esfera, joia, anel, celular). A `celular` shows a composition live on its screen: `screen: comp`. Always 3D: turn it with rotationX/rotationY/rotation (keys too), move it in depth
   * with z; it goes through parents, the 3D camera and depth sorting like 3D planes. Drawn by the CPU rasterizer:
   * identical pixels in preview and export.
   */
  model(asset: Asset | string | { shape: ModelShape }, o: ModelOptions = {}): LayerSpec {
    checkOptions('layer.model', o, MODEL_KEYS);
    const shape = typeof asset === 'object' && 'shape' in asset ? asset.shape : undefined;
    if (shape !== undefined && !(MODEL_SHAPES as readonly string[]).includes(shape)) throw new Error(`layer.model: forma "${shape}" desconhecida (valem: ${MODEL_SHAPES.join(', ')})`);
    const ref = typeof asset === 'string' || shape !== undefined ? null : (asset as Asset);
    if (ref && ref.type !== 'model') throw new Error(`layer.model(${ref.id}): o asset é ${ref.type}, não um modelo 3D (.glb/.obj)`);
    const size = o.size ?? 600;
    const lightIds = ['key', 'fill', 'light3', 'light4'];
    const lights = o.lights?.map((l, i) => ({
      id: l.id ?? lightIds[i] ?? `light${i + 1}`, azimuth: l.azimuth ?? DEFAULT_MODEL_LIGHTS[i]?.azimuth ?? 0, elevation: l.elevation ?? DEFAULT_MODEL_LIGHTS[i]?.elevation ?? 30,
      color: l.color ?? '#FFFFFF', intensity: l.intensity ?? 1,
    }));
    if (lights && lights.length > 4) throw new Error('layer.model: no máximo 4 luzes');
    const props = ModelPropsSchema.parse({
      assetId: typeof asset === 'string' ? asset : ref ? ref.id : '', ...(shape ? { shape } : {}), color: o.color, accentColor: o.accentColor, finish: o.finish,
      screen: typeof o.screen === 'string' ? o.screen : o.screen?.id,
      width: o.width ?? size, height: o.height ?? size, fit: o.fit,
      ambient: o.ambient, skyColor: o.skyColor, groundColor: o.groundColor, lights, rim: o.rim, rimColor: o.rimColor, rimPower: o.rimPower,
      specular: o.specular, exposure: o.exposure, cull: o.cull, flatShading: o.flatShading,
    });
    return { ...base(o, ref ? ref.originalName.replace(/\.[^.]+$/, '') : shape ? `Modelo 3D (${shape})` : 'Modelo 3D'), type: 'model', props } as LayerSpec;
  },
  /** invisible controller: parent other layers to it (`parent: ctrl`) and animate it to move them together */
  null(o: NullOptions = {}): LayerSpec {
    checkOptions('layer.null', o, NULL_KEYS);
    return { ...base(o, 'Null'), type: 'null', props: { size: o.size ?? 120 } } as LayerSpec;
  },
  /**
   * Draws a composition (from `comp(...)`, listed in `project({ comps })`) as one layer.
   * It plays from 0 at `speed` and loops; `timeRemap` (keyframes of comp time) takes over playback.
   */
  comp(c: Comp | string, o: CompLayerOptions = {}): LayerSpec {
    checkOptions('layer.comp', o, COMP_KEYS);
    const ref = typeof c === 'string' ? null : c;
    const width = o.width ?? ref?.width;
    const height = o.height ?? ref?.height;
    if (!width || !height) throw new Error(`layer.comp(${typeof c === 'string' ? c : c.id}): informe width e height (ou passe o objeto Comp)`);
    const keys = o.timeRemap ? mergeKeys(o.keys, { 'props.time': o.timeRemap }) : o.keys;
    return {
      ...base({ ...o, keys }, ref?.name ?? 'Composição'),
      type: 'comp',
      props: { compId: typeof c === 'string' ? c : c.id, width, height, time: 0, speed: o.speed ?? 1, loop: o.loop ?? true },
    } as LayerSpec;
  },
  /**
   * A video clip (asset of type "video": .mp4/.mov/.webm imported with importAssets). Sized like layer.image (width
   * and/or height, or `cover`); plays from `trimIn` at `rate`; without `duration` it lasts until the clip ends.
   * `timeRemap` (keyframes of source time, s) takes over playback (freeze, slow-mo, reverse — its audio is not mixed).
   */
  video(asset: Asset | string, o: VideoOptions = {}): LayerSpec {
    checkOptions('layer.video', o, VIDEO_KEYS);
    const ref = typeof asset === 'string' ? null : asset;
    if (ref && ref.type !== 'video') throw new Error(`layer.video(${ref.id}): o asset é ${ref.type}, não vídeo`);
    const { trimIn = 0, rate = 1, loop = false, volume = 1, muted = false, timeRemap, ...rest } = o;
    const img = layer.image(asset, { ...rest, keys: undefined }) as Extract<Layer, { type: 'image' }>;
    const keys = timeRemap ? mergeKeys(o.keys, { 'props.time': timeRemap }) : o.keys;
    const left = ref?.duration ? (ref.duration - trimIn) / rate : undefined;
    const duration = o.duration ?? (o.fromEnd === undefined && !loop && !timeRemap && left ? Math.round(left * 1000) / 1000 : undefined);
    return {
      ...base({ ...rest, keys, ...(duration !== undefined ? { duration } : {}) }, ref ? ref.originalName.replace(/.[^.]+$/, '') : 'Vídeo'),
      type: 'video',
      props: { assetId: img.props.assetId, width: img.props.width, height: img.props.height, trimIn, playbackRate: rate, loop, volume, muted, time: trimIn },
    } as LayerSpec;
  },
  /** code that draws or generates as a pure function of (time, params, seed): built-in name or defineProcedural (see ./procedural) */
  procedural: proceduralLayer,
  /** instance of a parametrized component: built-in name or defineComponent (see ./components) */
  component: componentLayer,
};

export interface VideoOptions extends ImageOptions {
  /** seconds skipped at the start of the clip (default 0) */
  trimIn?: number;
  /** playback rate (default 1; 0.5 = slow motion) */
  rate?: number;
  /** repeat the trimmed clip (default false) */
  loop?: boolean;
  /** gain of the clip's audio in the export (default 1) */
  volume?: number;
  /** leave the clip's audio out of the export */
  muted?: boolean;
  /** time remap: keyframes of the source time in seconds (freeze, slow-mo, reverse); its audio is not mixed */
  timeRemap?: Keyframe[];
}

export interface CompLayerOptions extends LayerOptions {
  /** drawn size (default: the composition size) */
  width?: number;
  height?: number;
  /** playback speed (default 1); ignored while time is remapped */
  speed?: number;
  /** repeat after the composition ends (default true) */
  loop?: boolean;
  /** time remap: keyframes of the composition time in seconds, e.g. [kf(0, 0), kf(1, 2, ease.inOut)] (freeze, slow-mo, reverse) */
  timeRemap?: Keyframe[];
}

function shape(kind: 'rect' | 'ellipse', o: ShapeOptions): LayerSpec {
  return {
    ...base(o, kind === 'rect' ? 'Retângulo' : 'Elipse'),
    type: 'shape',
    props: {
      shape: kind,
      width: o.width,
      height: o.height,
      color: o.color ?? '#ffffff',
      cornerRadius: o.radius ?? 0,
      strokeColor: o.stroke ?? '#ffffff',
      strokeWidth: o.strokeWidth ?? 0,
    },
  } as LayerSpec;
}

// ---------- scenes & project ----------
type LayerArg = LayerSpec | LayerSpec[] | false | null | undefined;

/** Resolves layer timing (start/duration/fromEnd) inside a timeline of `duration` seconds. */
function placeLayers(layers: LayerArg[], duration: number): Layer[] {
  const flat = layers.flat().filter(Boolean) as LayerSpec[];
  return flat.map((spec) => {
    const { fromEnd, ...l } = spec;
    let start = l.start;
    let dur = l.duration;
    if (fromEnd !== undefined) {
      dur = dur ?? fromEnd;
      start = Math.max(0, duration - fromEnd);
    }
    return { ...l, start, duration: Math.max(1e-3, dur ?? duration - start) } as Layer;
  });
}

/** A scene; layers are listed back-to-front (the last one is drawn on top). */
export function scene(name: string, duration: number, layers: LayerArg[]): Scene;
export function scene(o: { name: string; duration: number; layers: LayerArg[] }): Scene;
export function scene(name: string | { name: string; duration: number; layers: LayerArg[] }, duration?: number, layers?: LayerArg[]): Scene {
  // accept the object form too: scene({ name, duration, layers })
  if (typeof name === 'object' && name !== null) {
    checkOptions('scene', name, { name: 1, duration: 1, layers: 1 });
    ({ name, duration, layers } = name);
  }
  if (typeof name !== 'string' || !(typeof duration === 'number' && duration > 0) || !Array.isArray(layers))
    throw new Error('scene(nome, duração, camadas) — ex.: scene("Abertura", 3, [layer.text("Olá")]); também aceita scene({ name, duration, layers })');
  return { id: uid('sc'), name, start: 0, duration, layers: placeLayers(layers, duration) };
}

/**
 * A transition cover in a scene: a `transitions.*` layer ("Transição · …"), or what the transition recipes draw — a
 * short (≤ 1 s) animated shape, vector, image or procedural that ends with the scene (it closes it) or starts with it
 * (the second half, opening the next one).
 */
export function isCover(l: Layer, sc: Pick<Scene, 'duration'>): boolean {
  if (l.name.startsWith('Transição')) return true;
  if (!(l.type === 'shape' || l.type === 'vector' || l.type === 'image' || l.type === 'procedural') || l.duration > 1 + 1e-6) return false;
  if (!Object.keys(l.keyframes ?? {}).length) return false;
  return l.start < 1e-6 || Math.abs(l.start + l.duration - sc.duration) < 1e-3;
}

/**
 * Puts the scene's transition covers back on top of everything, in their order (the rest keeps its order too): call it
 * after pushing layers by hand into a scene that already has its transition — `p.scenes.forEach(coversOnTop)` for the
 * whole project. `applyRecipe` does it for you. Returns the same scene.
 */
export function coversOnTop(sc: Scene): Scene {
  const covers = sc.layers.filter((l) => isCover(l, sc));
  if (covers.length) sc.layers = [...sc.layers.filter((l) => !covers.includes(l)), ...covers];
  return sc;
}

/**
 * A reusable composition (precomp) with its own canvas and timeline: layers use its coordinates
 * ((0,0) = top-left of the comp) and its time. Draw it with `layer.comp(c)` and list it in `project({ comps })`.
 */
export function comp(name: string, o: { width: number; height: number; duration: number; id?: string }, layers: LayerArg[]): Comp {
  return { id: o.id ?? uid('cp'), name, width: o.width, height: o.height, duration: o.duration, layers: placeLayers(layers, o.duration) };
}

export interface ProjectOptions {
  name: string;
  aspect?: Exclude<Aspect, 'custom'>;
  /** 1 = 1080-based, 2 = 4K */
  quality?: number;
  width?: number;
  height?: number;
  fps?: number;
  background?: string;
  scenes: Scene[];
  assets?: Asset[];
  /** compositions drawn by `layer.comp` (see `comp`) */
  comps?: Comp[];
  /** procedurals defined for this project (see `defineProcedural`) */
  procedurals?: ProceduralDef[];
  /** components defined for this project (see `defineComponent`) */
  components?: ComponentDef[];
  /** soundtrack clips (see `audioTrack`) — played in the editor and mixed into the MP4 */
  audio?: AudioClip[];
  /** beat grid (see `beat`, `onBeats`, `beatPulse`); `motionlabs audio analyze --set-beat` finds it */
  beat?: { bpm: number; offset?: number; beatsPerBar?: number };
  /** named points in project time */
  markers?: { time: number; label?: string; id?: string }[];
  /** motion blur shutter in degrees (default 180) and sub-frame samples (default 8) */
  /**
   * ready-made style (src/styles: tech-ousado, premium-suave, varejo-energetico, editorial-elegante, ludico-jovem,
   * minimal-corporativo): saved in settings.style; the background follows it when not given, recipes applied to the
   * project take its colors and fonts for the params you leave out, and `style(id)` gives title/body/label helpers
   */
  style?: string;
  /**
   * brand kit (`defineBrand({...})` or a brand.json): its fonts, colors and "never" over its base style, embedded in
   * project.brand. `assets` maps its logo/product to asset ids in `assets` (recipes then fill `logo`/the product on
   * their own). Precedence: explicit > brand > style > engine — with both, the brand wins over `style`.
   */
  brand?: Brand & { assets?: BrandAssets };
  shutterAngle?: number;
  /** motion blur only on the layers moving fast in each frame (settings.autoMotionBlur) */
  autoMotionBlur?: boolean;
  /** focal length (px) for 3D layers (rotationX/rotationY/z): smaller = stronger perspective; default ≈ 1.39 × width */
  perspective?: number;
  motionBlurSamples?: number;
  /**
   * color grade of the whole frame: `{ exposure, contrast, saturation, temperature, lut, lutAmount }` — `lut` is the id
   * of an imported `.cube` asset (importAssets / `motionlabs assets <pasta> filme.cube`). See "Gradação de cor" in the guide.
   */
  grade?: { exposure?: number; contrast?: number; saturation?: number; temperature?: number; lut?: string; lutAmount?: number };
  /**
   * soundtrack mix: `ducking` lowers the music (audioTrack role "music") while voice/sfx clips play —
   * `{ ducking: {} }` uses −10 dB, attack 0.08 s, release 0.35 s; `{ ducking: { amount: -14 } }` goes deeper
   */
  audioMix?: { ducking?: { amount?: number; attack?: number; release?: number } | null };
  /** loudness target of the exported audio in LUFS (e.g. −14 for Reels/YouTube; two-pass loudnorm). Default: as mixed */
  loudness?: number | null;
  /**
   * what the briefing asks to see in the hook: layer names (or ids) that must be whole on screen by `by` s (default
   * 1.5) — the lint rule hook-missing checks it. Ex.: `hook: { mustShow: ['Celular na mão', 'Título'] }`
   */
  hook?: { mustShow: string[]; by?: number };
  /**
   * variables (o vídeo como modelo): `variables: [variable('preco', { type: 'text', value: 'R$ 49' })]` (ou um objeto nome → definição);
   * use `vref('preco')` ("{{var.preco}}") em textos, html e props em string (cor, id de asset, fonte). Ver guide variaveis.
   */
  variables?: VariableDecl[] | Record<string, Variable>;
}

/** A declared variable (what `variable(name, def)` returns): `ref` is the placeholder to write in layers. */
export interface VariableDecl extends Variable {
  name: string;
  /** "{{var.<name>}}" */
  ref: string;
}

/** Declares a variable: `variable('preco', { type: 'text', value: 'R$ 49', label: 'Preço' })`. Use it in `project({ variables: [...] })`. */
export function variable(name: string, def: Variable): VariableDecl {
  if (!VARIABLE_NAME.test(name)) throw new Error(`variable("${name}"): nome inválido — letras, números e _, sem começar por número`);
  if (!['text', 'color', 'number', 'image'].includes(def.type)) throw new Error(`variable("${name}"): type deve ser text, color, number ou image`);
  return { ...def, name, ref: varRef(name) };
}

/** "{{var.preco}}" — the reference to a variable, to write in a text, html, color or asset id. */
export function vref(name: string): string {
  return varRef(name);
}

/** Frame size for an aspect ratio (1080-based). */
export function frameSize(aspect: Exclude<Aspect, 'custom'> = '16:9', quality = 1): { width: number; height: number } {
  const [w, h] = ASPECT_SIZES[aspect];
  const even = (n: number) => Math.round((n * quality) / 2) * 2;
  return { width: even(w), height: even(h) };
}

function checkStyle(id: string): StyleId {
  if (!getStyle(id)) throw new Error(`project({ style: "${id}" }): estilo inexistente (existem: ${STYLE_IDS.join(', ')})`);
  return id as StyleId;
}

function variablesMap(v: VariableDecl[] | Record<string, Variable>): Record<string, Variable> {
  const entries: [string, Variable][] = Array.isArray(v) ? v.map((d) => [d.name, d]) : Object.entries(v);
  const out: Record<string, Variable> = {};
  for (const [k, d] of entries) {
    variable(k, d); // validates the name and the type
    out[k] = { type: d.type, value: d.value, ...(d.label !== undefined ? { label: d.label } : {}), ...(d.description !== undefined ? { description: d.description } : {}) };
  }
  return out;
}

/** Assembles and validates a project (throws with readable paths if something is wrong). */
export function project(o: ProjectOptions): Project {
  checkOptions('project', o, PROJECT_KEYS);
  if (!Array.isArray(o.scenes) || !o.scenes.length) throw new Error('project({ name, scenes: [scene(...)], ... }): informe ao menos uma cena');
  const size = o.width && o.height ? { width: o.width, height: o.height } : frameSize(o.aspect ?? '16:9', o.quality ?? 1);
  const brand = o.brand ? { ...defineBrand(o.brand), assets: o.brand.assets ?? {} } : undefined;
  if (brand)
    for (const [k, v] of Object.entries(brand.assets))
      for (const a of ([] as unknown[]).concat(v ?? []))
        if (!(o.assets ?? []).some((x) => x.id === a))
          throw new Error(`project({ brand }): brand.assets.${k} = "${String(a)}" não está em project({ assets: [...] }) (importe os arquivos da marca primeiro)`);
  const p = {
    version: 1 as const,
    name: o.name,
    settings: {
      durationSec: o.scenes.reduce((s, x) => s + x.duration, 0),
      aspect: o.width && o.height ? ('custom' as const) : (o.aspect ?? '16:9'),
      width: size.width,
      height: size.height,
      fps: o.fps ?? 30,
      background: o.background ?? (brand ? brandStyle(brand).palette.background : undefined) ?? getStyle(o.style)?.palette.background ?? '#0f1115',
      ...(o.style !== undefined ? { style: checkStyle(o.style) } : {}),
      ...(brand ? { brand: brand.id } : {}),
      ...(o.shutterAngle !== undefined ? { shutterAngle: o.shutterAngle } : {}),
      ...(o.autoMotionBlur !== undefined ? { autoMotionBlur: o.autoMotionBlur } : {}),
      ...(o.perspective !== undefined ? { perspective: o.perspective } : {}),
      ...(o.motionBlurSamples !== undefined ? { motionBlurSamples: o.motionBlurSamples } : {}),
    },
    // layers pushed into scene.layers AFTER scene() (e.g. scene.layers.push(...transitions.stripes())) are still
    // LayerSpecs without duration: place them with the scene's duration, like scene() would have
    scenes: o.scenes.map((s) => ({ ...s, layers: placeLoose(s.layers, s.duration) })),
    assets: o.assets ?? [],
    comps: (o.comps ?? []).map((c) => ({ ...c, layers: placeLoose(c.layers, c.duration) })),
    procedurals: o.procedurals ?? [],
    components: o.components ?? [],
    audio: o.audio ?? [],
    markers: (o.markers ?? []).map((m) => ({ id: m.id ?? uid('mk'), time: m.time, label: m.label ?? '' })),
    ...(brand ? { brand } : {}),
    ...(o.variables ? { variables: variablesMap(o.variables) } : {}),
  };
  if (o.beat) (p.settings as Record<string, unknown>).beat = { offset: 0, beatsPerBar: 4, ...o.beat };
  if (o.grade) {
    if (o.grade.lut && !(o.assets ?? []).some((a) => a.id === o.grade!.lut && a.type === 'lut'))
      throw new Error(`grade.lut: o asset ${o.grade.lut} não é um LUT (.cube) em project({ assets: [...] })`);
    (p.settings as Record<string, unknown>).grade = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, lutAmount: 1, ...o.grade };
  }
  if (o.loudness !== undefined) (p.settings as Record<string, unknown>).loudness = o.loudness;
  if (o.hook) (p.settings as Record<string, unknown>).hook = { by: 1.5, ...o.hook };
  if (o.audioMix) (p as Record<string, unknown>).audioMix = o.audioMix.ducking ? { ducking: { amount: -10, attack: 0.08, release: 0.35, ...o.audioMix.ducking } } : o.audioMix;
  for (const c of p.audio)
    if (!(o.assets ?? []).some((a) => a.id === c.assetId && a.type === 'audio'))
      throw new Error(`trilha ${c.id}: o asset de áudio ${c.assetId} não está em project({ assets: [...] })`);
  // the commonest mistake: drawing a comp without listing it
  const known = new Set(p.comps.map((c) => c.id));
  const cycle = componentCycle(p.components);
  if (cycle) throw new Error(`componente ${cycle[0]} contém a si mesmo (${cycle.join(' → ')})`);
  const ownProcedurals = new Set(p.procedurals.map((d) => d.name));
  const ownComponents = new Set(p.components.map((d) => d.name));
  for (const l of [...o.scenes.flatMap((s) => s.layers), ...p.comps.flatMap((c) => c.layers)]) {
    if (l.type === 'comp' && !known.has(l.props.compId))
      throw new Error(`camada "${l.name}" desenha a composição ${l.props.compId}, que não está em project({ comps: [...] })`);
    if (l.type === 'procedural') {
      const own = p.procedurals.find((d) => d.name === l.props.fn);
      const builtin = BUILTIN_PROCEDURALS[l.props.fn];
      if (!own && !builtin) {
        const hint = closestName(l.props.fn, [...ownProcedurals, ...Object.keys(BUILTIN_PROCEDURALS)]);
        throw new Error(`camada "${l.name}" usa o procedural "${l.props.fn}", que não está em project({ procedurals: [...] }) nem na biblioteca${hint ? ` — você quis dizer "${hint}"?` : ''}`);
      }
      const bad = paramProblems({ ...(builtin?.params ?? {}), ...(own?.params ?? {}) }, l.props.params ?? {});
      if (bad.length) throw new Error(`camada "${l.name}" (procedural ${l.props.fn}): ${bad.map((b) => `${b.name}: ${b.message}`).join('; ')}`);
    }
    if (l.type === 'component') {
      const mod = resolveComponent({ components: p.components } as never, l.props.ref);
      if (!mod) {
        const hint = closestName(l.props.ref, [...ownComponents, ...Object.keys(BUILTIN_COMPONENTS)]);
        throw new Error(`camada "${l.name}" usa o componente "${l.props.ref}", que não está em project({ components: [...] }) nem na biblioteca${hint ? ` — você quis dizer "${hint}"?` : ''}`);
      }
      const bad = paramProblems(mod.params, l.props.params ?? {});
      if (bad.length) throw new Error(`camada "${l.name}" (componente ${l.props.ref}): ${bad.map((b) => `${b.name}: ${b.message}`).join('; ')}`);
    }
  }
  // cameras built with layer.camera(): center (and default position) = the frame (or composition) center
  const centerCameras = (layers: LayerSpec[], w: number, h: number) => {
    for (const l of layers) {
      const auto = (l as { __center?: { x: boolean; y: boolean } }).__center;
      if (l.type !== 'camera' || !auto) continue;
      const props = l.props as { centerX: number; centerY: number };
      if (Number.isNaN(props.centerX)) props.centerX = w / 2;
      if (Number.isNaN(props.centerY)) props.centerY = h / 2;
      if (auto.x) l.x = w / 2;
      if (auto.y) l.y = h / 2;
      delete (l as { __center?: unknown }).__center;
    }
  };
  for (const s of o.scenes) centerCameras(s.layers as LayerSpec[], size.width, size.height);
  for (const c of p.comps) centerCameras(c.layers as LayerSpec[], c.width, c.height);
  const checked = ProjectSchema.safeParse(p);
  if (!checked.success) throw new Error(`project(): projeto inválido\n${checked.error.issues.slice(0, 12).map((i) => `- ${issueWhere(p, i.path)}: ${i.message}`).join('\n')}`);
  const parsed = checked.data;
  normalizeProject(parsed);
  return parsed;
}

/** Layers that already went through scene()/comp() stay as they are; loose LayerSpecs (and nested arrays) get placed. */
function placeLoose(layers: unknown[], duration: number): Layer[] {
  return (layers as LayerArg[]).flat(4).filter(Boolean).map((l) => {
    const spec = l as LayerSpec;
    return typeof spec.duration === 'number' && spec.fromEnd === undefined ? (spec as unknown as Layer) : placeLayers([spec], duration)[0];
  });
}

/** "scenes[0].layers[3] "listras-1" · props.x" — the layer's name next to its path, so the error says which one. */
function issueWhere(data: unknown, path: PropertyKey[]): string {
  let node: unknown = data;
  let at = '';
  let named = '';
  for (let k = 0; k < path.length; k++) {
    const seg = path[k];
    at += typeof seg === 'number' ? `[${seg}]` : `${at ? '.' : ''}${String(seg)}`;
    node = node && typeof node === 'object' ? (node as Record<PropertyKey, unknown>)[seg as never] : undefined;
    if (typeof seg === 'number' && path[k - 1] === 'layers' && node && typeof node === 'object' && 'name' in node) {
      named = `${at} "${String((node as { name: unknown }).name)}"`;
      const rest = path.slice(k + 1).map((x) => (typeof x === 'number' ? `[${x}]` : `.${String(x)}`)).join('').replace(/^\./, '');
      if (!rest) return named;
      // keep looking for a nested layer (comps inside comps are separate entries, so one level is enough)
      return `${named} · ${rest}`;
    }
  }
  return at || '(raiz)';
}

/**
 * A hand-written animator completed with the defaults TextAnimatorInput promises (a textAnim preset is already
 * complete and passes unchanged). Unknown fields are refused with the valid ones, instead of being dropped.
 */
function completeAnimator(a: TextAnimatorInput | TextAnimator | null | undefined): TextAnimator | null {
  if (a === undefined || a === null) return null;
  if (typeof a !== 'object' || Array.isArray(a)) throw new Error('animate: use um preset (textAnim.rise(), textAnim.exitUp()…) ou um objeto { unit, in, out } — ex.: animate: { out: textAnim.exitUp() }');
  const unknown = (o: object, valid: object, where: string) => {
    const bad = Object.keys(o).filter((k) => !(k in valid));
    if (bad.length)
      throw new Error(`${where}: campo desconhecido ${bad.map((k) => `"${k}"`).join(', ')} (valem: ${Object.keys(valid).join(', ')})${bad.includes('preset') ? ' — para um movimento pronto use textAnim (ex.: out: textAnim.exitUp())' : ''}`);
  };
  unknown(a, TextAnimatorSchema.shape, 'animate');
  const phase = (ph: unknown, which: 'in' | 'out') => {
    if (ph === undefined || ph === null) return null;
    if (typeof ph !== 'object') throw new Error(`animate.${which}: esperado um objeto de fase (ex.: textAnim.exitUp() ou { y: -1, duration: 0.4 }) ou null`);
    // textAnim presets carry the animator options inside their phases too (dropped on validation): only fields that
    // exist nowhere are mistakes
    const bad = Object.keys(ph).filter((k) => !(k in TextAnimPhaseSchema.shape) && !(k in TextAnimatorSchema.shape));
    if (bad.length) unknown(Object.fromEntries(bad.map((k) => [k, 1])), TextAnimPhaseSchema.shape, `animate.${which}`);
    return { delay: 0, duration: 0.5, stagger: 0.03, easing: which === 'in' ? ease.expoOut : ease.expoIn, x: 0, y: 0, scale: 1, rotation: 0, opacity: 0, ...ph };
  };
  const inp = a as Record<string, unknown>;
  return { unit: 'letter', order: 'forward', seed: 1, clip: false, ...inp, in: phase(inp.in, 'in'), out: phase(inp.out, 'out') } as TextAnimator;
}

// ---------- text animation presets ----------
type PhaseOpts = Partial<TextAnimPhase>;
type AnimOpts = {
  unit?: TextAnimator['unit']; order?: TextAnimator['order']; seed?: number; clip?: boolean; out?: TextAnimPhase | null;
  /** range selector on top of the in/out phases (see textAnim.selector) */
  selector?: TextSelectorInput | null;
  /** later, swap the text for another (see textAnim.swap): `textAnim.rise({ swap: { to: 'depois', at: 1.6 } })` */
  swap?: SwapInput | null;
};
type TypingCaret = { color?: string; width?: number; blink?: number };
type SwapInput = { to: string | string[]; at: number; every?: number; duration?: number; stagger?: number; y?: number; easing?: Easing; color?: string };
type ScrambleInput = { delay?: number; duration?: number; stagger?: number; glyphs?: number; charset?: string; together?: boolean; color?: string };

function phase(defaults: TextAnimPhase, o: PhaseOpts = {}): TextAnimPhase {
  return { ...defaults, ...o };
}
function animator(defaults: Omit<TextAnimator, 'in' | 'out'>, inn: TextAnimPhase | null, o: AnimOpts = {}): TextAnimator {
  return { ...defaults, ...('unit' in o && o.unit ? { unit: o.unit } : {}), ...(o.order ? { order: o.order } : {}),
    ...(o.seed !== undefined ? { seed: o.seed } : {}), ...(o.clip !== undefined ? { clip: o.clip } : {}), in: inn, out: o.out ?? null,
    ...(o.selector ? { selector: TextSelectorSchema.parse(o.selector) } : {}),
    ...(o.swap ? { swap: swapSpec(o.swap) } : {}) };
}
function swapSpec(s: SwapInput): NonNullable<TextAnimator['swap']> {
  const okTo = typeof s.to === 'string' || (Array.isArray(s.to) && s.to.length > 0 && s.to.every((w) => typeof w === 'string'));
  if (!okTo || typeof s.at !== 'number')
    throw new Error('swap: { to: "texto novo" (ou uma lista), at: segundos } — ex.: textAnim.swap("depois", 1.5) ou textAnim.swap(["rápido", "simples"], 1, { every: 1.2 })');
  return TextAnimatorSchema.shape.swap.unwrap().unwrap().parse(s);
}

const P0: TextAnimPhase = { delay: 0, duration: 0.55, stagger: 0.035, easing: ease.expoOut, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

/**
 * Letter presets (rise, pop) made without an explicit `unit`: layer.text animates a text over 8 characters by WORD —
 * letters entering one by one left words half drawn in the frames (blind round 2). The mark lives here, not in the
 * JSON: saved projects never change. The value is whether the stagger was the preset's own (then it becomes 0.08 s,
 * the word pace of textAnim.words).
 */
const AUTO_UNIT = new WeakMap<object, { ownStagger: boolean }>();
function markAutoUnit(a: TextAnimator, o: PhaseOpts & AnimOpts): TextAnimator {
  if (!o.unit) AUTO_UNIT.set(a, { ownStagger: o.stagger === undefined });
  return a;
}
function autoUnit<T>(a: T, content: string): T {
  const auto = a && typeof a === 'object' ? AUTO_UNIT.get(a) : undefined;
  if (!auto || content.trim().length <= 8) return a;
  const t = a as unknown as TextAnimator;
  return { ...t, unit: 'word', in: t.in && auto.ownStagger ? { ...t.in, stagger: 0.08 } : t.in } as T;
}

/**
 * Letter/word/line animations. x/y offsets are in LINE HEIGHTS (1 = one line), so they work at any font size.
 * Each preset takes phase overrides ({ delay, duration, stagger, easing, ... }) plus { unit, order, clip, out }.
 */
export const textAnim = {
  /**
   * letters rise out of an invisible mask (the classic kinetic-type reveal). In layer.text, a text over 8 characters
   * rises by WORD (no half-drawn words on screen); pass `unit: 'letter'` to keep letters
   */
  rise: (o: PhaseOpts & AnimOpts = {}) =>
    markAutoUnit(animator({ unit: 'letter', order: 'forward', seed: 1, clip: true }, phase({ ...P0, y: 1.15 }, o), o), o),
  /** words slide up through the mask */
  words: (o: PhaseOpts & AnimOpts = {}) =>
    animator({ unit: 'word', order: 'forward', seed: 1, clip: true }, phase({ ...P0, y: 1.15, stagger: 0.08, duration: 0.5 }, o), o),
  /** letters pop from zero with a bouncy spring (by WORD for a text over 8 characters, like rise; `unit: 'letter'` keeps letters) */
  pop: (o: PhaseOpts & AnimOpts = {}) =>
    markAutoUnit(animator({ unit: 'letter', order: 'forward', seed: 1, clip: false },
      phase({ ...P0, duration: 0.6, stagger: 0.04, easing: ease.bouncy, scale: 0, rotation: -25, opacity: 0 }, o), o), o),
  /** letters fall from above, spinning, in random order */
  drop: (o: PhaseOpts & AnimOpts = {}) =>
    animator({ unit: 'letter', order: 'random', seed: 7, clip: false },
      phase({ ...P0, duration: 0.7, stagger: 0.05, easing: ease.spring(170, 14), y: -1.6, rotation: 40, opacity: 0 }, o), o),
  /** letters scale up from the middle outwards */
  center: (o: PhaseOpts & AnimOpts = {}) =>
    animator({ unit: 'letter', order: 'center', seed: 1, clip: false },
      phase({ ...P0, duration: 0.5, stagger: 0.04, easing: ease.spring(200, 16), scale: 0.2, opacity: 0 }, o), o),
  /**
   * Typing: characters appear in order at `cps` per second (or spread over `duration` s; `stagger` = seconds per
   * character, the old option) after `delay`; spaces cost no time. `caret: true` (or { color, width, blink }) draws a
   * text cursor after the last typed character — solid while typing, blinking (`blink` s period, 0 = steady) before
   * and after. Ex.: `textAnim.typewriter({ cps: 14, delay: 0.4, caret: { color: '#FBC751' } })`.
   */
  typewriter: (o: { cps?: number; duration?: number; stagger?: number; delay?: number; caret?: boolean | TypingCaret | null } & Omit<AnimOpts, 'unit' | 'order' | 'clip'> = {}): TextAnimator =>
({
      ...animator({ unit: 'letter', order: 'forward', seed: 1, clip: false }, null, o),
      typing: {
        delay: o.delay ?? 0,
        ...(o.duration ? { duration: o.duration } : { cps: o.cps ?? 1 / (o.stagger ?? 0.045) }),
        caret: o.caret ? { blink: 1, ...(o.caret === true ? {} : o.caret) } : null,
      },
    }),
  /**
   * Scramble (decode): each letter cycles through `glyphs` random characters of `charset` for `duration` s, then settles
   * — a wave (`stagger` s between letters, in `order`), or `together: true`: all start scrambled and settle one by one.
   * Seeded (`seed`): the same frames on every render. `color` tints the letters while they scramble.
   */
  scramble: (o: ScrambleInput & Omit<AnimOpts, 'clip'> = {}): TextAnimator => ({
    ...animator({ unit: 'letter', order: 'forward', seed: 1, clip: false }, null, o),
    scramble: TextAnimatorSchema.shape.scramble.unwrap().unwrap().parse({
      delay: o.delay, duration: o.duration, stagger: o.stagger, glyphs: o.glyphs, charset: o.charset, together: o.together, color: o.color,
    }),
  }),
  /**
   * Swap the text for `to` at `at` s (layer time), letter by letter: the old letters rise out, the new ones rise in
   * (through a mask; `clip: false` = rise + fade). The new text keeps the old one's alignment edge. On an entrance:
   * `textAnim.rise({ swap: { to: 'depois', at: 1.6 } })`.
   */
  swap: (to: string | string[], at: number, o: Omit<SwapInput, 'to' | 'at'> & Omit<AnimOpts, 'swap'> = {}): TextAnimator =>
    animator({ unit: 'letter', order: 'forward', seed: 1, clip: true }, null, { ...o, swap: { ...o, to, at } as SwapInput }),
  /**
   * Range selector (AE text animator): a window over the units (start/end/offset in % of the text) that applies
   * x/y/scale/rotation/opacity/blur/spread/color with a strength set by `shape`. Keyframe
   * "props.animator.selector.offset" (or start/end) to sweep a highlight, a wave or a reveal. Alone:
   * `animate: { unit: 'letter', order: 'forward', seed: 1, clip: false, in: null, out: null, selector: textAnim.selector({...}) }`,
   * or on top of a preset: `textAnim.rise({ selector: { end: 30, color: '#FBC751' } })`.
   */
  selector: (o: TextSelectorInput = {}) => TextSelectorSchema.parse(o),
  /** only a selector, no in/out phases (text is static apart from what the selector does) */
  highlight: (selector: TextSelectorInput, o: Pick<AnimOpts, 'unit' | 'order' | 'seed'> = {}): TextAnimator => ({
    unit: o.unit ?? 'letter', order: o.order ?? 'forward', seed: o.seed ?? 1, clip: false, in: null, out: null, selector: TextSelectorSchema.parse(selector),
  }),
  /** an OUT phase: units leave upward through the mask. Use as `textAnim.rise({ out: textAnim.exitUp() })` */
  exitUp: (o: PhaseOpts = {}): TextAnimPhase => phase({ ...P0, delay: 0.05, duration: 0.32, stagger: 0.018, easing: ease.expoIn, y: -1.15 }, o),
  /** an OUT phase: units fade and shrink */
  exitFade: (o: PhaseOpts = {}): TextAnimPhase =>
    phase({ ...P0, delay: 0, duration: 0.3, stagger: 0.02, easing: ease.expoIn, scale: 0.6, opacity: 0 }, o),
};

// ---------- layer motion recipes (return keyframe maps; combine with mergeKeys) ----------
export const motion = {
  /** fade in starting at `at` */
  fadeIn: (at = 0, dur = 0.4, e = ease.expoOut): KeyMap => ({ opacity: [kf(at, 0, e), kf(at + dur, 1)] }),
  fadeOut: (at: number, dur = 0.3, e = ease.expoIn): KeyMap => ({ opacity: [kf(at, 1, e), kf(at + dur, 0)] }),
  /** move from (x+dx, y+dy) to (x, y) */
  slideIn: (x: number, y: number, dx: number, dy: number, at = 0, dur = 0.6, e = ease.expoOut): KeyMap => ({
    ...(dx ? { x: [kf(at, x + dx, e), kf(at + dur, x)] } : {}),
    ...(dy ? { y: [kf(at, y + dy, e), kf(at + dur, y)] } : {}),
  }),
  /**
   * Scale from 0 to `scale` (default 1) with a bouncy spring, optionally spinning in. Scale keyframes replace the
   * layer's static `scale`: for a layer sized with `scale: 0.5`, pass it — `motion.popIn(0.2, 0.6, 0, ease.bouncy, 0.5)`
   * or `motion.popIn({ at: 0.2, scale: 0.5 })` — or it pops to 1 (QA wave 4).
   */
  popIn: (
    at: number | { at?: number; dur?: number; spin?: number; ease?: Easing; scale?: number } = 0,
    dur = 0.6,
    spin = 0,
    e: Easing = ease.bouncy,
    scale = 1,
  ): KeyMap => {
    const o = typeof at === 'object' ? { at: 0, dur: 0.6, spin: 0, ease: ease.bouncy as Easing, scale: 1, ...at } : { at, dur, spin, ease: e, scale };
    return {
      scale: [kf(o.at, 0, o.ease), kf(o.at + o.dur, o.scale)],
      ...(o.spin ? { rotation: [kf(o.at, o.spin, o.ease), kf(o.at + o.dur, 0)] } : {}),
    };
  },
  /** grow along X from 0 (set anchorX: 0 on the layer to grow from the left) */
  growX: (at = 0, dur = 0.45, e = ease.expoOut): KeyMap => ({ scaleX: [kf(at, 0, e), kf(at + dur, 1)] }),
  /** slow zoom + drift for photos */
  kenBurns: (x: number, y: number, dur: number, zoom = 1.12, driftX = 0, driftY = -30): KeyMap => ({
    scale: [kf(0, 1, ease.linear), kf(dur, zoom)],
    ...(driftX ? { x: [kf(0, x, ease.inOut), kf(dur, x + driftX)] } : {}),
    ...(driftY ? { y: [kf(0, y, ease.inOut), kf(dur, y + driftY)] } : {}),
  }),
  /** gentle up/down float (loops twice over `dur`) */
  float: (y: number, dur: number, amp = 18): KeyMap => ({
    y: [kf(0, y, ease.inOut), kf(dur / 4, y - amp, ease.inOut), kf((dur * 3) / 4, y + amp, ease.inOut), kf(dur, y)],
  }),
  /** continuous spin */
  spin: (dur: number, degrees = 90, from = 0): KeyMap => ({ rotation: [kf(0, from), kf(dur, from + degrees)] }),
  /** squash on impact at `at` (pair with a drop that lands at `at`) */
  squash: (at: number, amount = 0.12): KeyMap => ({
    scaleY: [kf(at, 1, ease.expoOut), kf(at + 0.08, 1 - amount, ease.soft), kf(at + 0.5, 1)],
    scaleX: [kf(at, 1, ease.expoOut), kf(at + 0.08, 1 + amount / 2, ease.soft), kf(at + 0.5, 1)],
  }),
  /** horizontal scroll (marquees, waves) */
  scrollX: (x: number, dur: number, distance: number): KeyMap => ({ x: [kf(0, x), kf(dur, x + distance)] }),
};

// ---------- transitions (cover layers placed at the END of the outgoing scene) ----------
/** the transitions cover a frame: without its size they would compute NaN everywhere — say so, with the fix */
function frameOf(o: { width?: unknown; height?: unknown }, fn: string) {
  if (!(typeof o.width === 'number' && o.width > 0 && typeof o.height === 'number' && o.height > 0))
    throw new Error(`${fn}: passe o tamanho do quadro em width e height (ex.: ${fn}({ ...frameSize('9:16'), color: '#14213D' }) — frameSize dá { width, height } do formato)`);
}

/**
 * Scenes cut hard; a transition is a layer that covers the frame at the end of scene A,
 * and scene B starts with a background of the same color. These helpers return that cover layer.
 */
export const transitions = {
  /**
   * circle grows from (cx, cy) until it covers the frame — by default from the middle of the bottom edge (a dome rising
   * from outside the content; QA round 3: born in the middle, it grew over the title). Start it from an object (a
   * button, an icon) or from the background — never from inside a card or a phone screen: a disc of another color growing in a card reads as a hole
   * punched in it (QA blind round 2: "disco branco furando o card"). It casts a soft shadow by default (`shadow: false`
   * turns it off), so while it is small it reads as a shape coming forward, not a hole; `ring` adds a border in a
   * contrasting color (`ringWidth` px, default 1.5% of the short side) for when it must start inside a card.
   */
  circle(o: { color: string; width: number; height: number; cx?: number; cy?: number; length?: number; shadow?: boolean; ring?: string; ringWidth?: number }): LayerSpec {
    frameOf(o, 'transitions.circle');
    const len = o.length ?? 0.45;
    const cx = o.cx ?? o.width / 2;
    const cy = o.cy ?? o.height;
    const r = Math.hypot(Math.max(cx, o.width - cx), Math.max(cy, o.height - cy)) * 2 + 40;
    const short = Math.min(o.width, o.height);
    // the size grows instead of the scale, so the shadow and the border keep their size from the first frame; it
    // closes ON the cut, not a frame before (QA blind round 2: the scene's last frame held solid, then the next scene's
    // first one — two flat frames at the peak)
    const grow = () => [kf(0, 0, ease.expoIn), kf(len, r)];
    return layer.ellipse({ name: 'Transição · círculo', x: cx, y: cy, width: r, height: r, color: o.color, fromEnd: len,
      ...(o.ring ? { stroke: o.ring, strokeWidth: o.ringWidth ?? Math.round(short * 0.015) } : {}),
      ...(o.shadow === false ? {} : { effects: [fxb.dropShadow({ name: 'sombra', color: '#000000', opacity: 0.3, angle: 90, distance: Math.round(short * 0.008), softness: Math.round(short * 0.03) })] }),
      keys: { 'props.width': grow(), 'props.height': grow() } });
  },
  /**
   * the other half, at the start of the next scene: an iris — the cover color over the whole frame with a round HOLE
   * at (cx, cy) — by default the middle of the bottom edge, like `circle` — that grows (expoOut) until it clears the farthest corner, revealing the new scene from that point out.
   * On the first frame the hole is already open (~12% of the short side), so only the previous scene's last frame is
   * solid color: no flat frame held on the cut (QA blind round 2: a disc shrinking OVER the new scene read as a pink
   * blot, and two solid frames at the peak as a dead frame). Start the scene with this; `circle` closes the previous one.
   */
  circleOpen(o: { color: string; width: number; height: number; cx?: number; cy?: number; length?: number }): LayerSpec {
    frameOf(o, 'transitions.circleOpen');
    const len = o.length ?? 0.45;
    const cx = o.cx ?? o.width / 2;
    const cy = o.cy ?? o.height;
    // the hole's end diameter: just past the farthest corner from (cx, cy)
    const d = 2 * Math.hypot(Math.max(cx, o.width - cx), Math.max(cy, o.height - cy)) + 8;
    const d0 = Math.round(Math.min(o.width, o.height) * 0.12);
    const grow = () => [kf(0, d0, ease.expoOut), kf(len, d)];
    return layer.rect({ name: 'Transição · círculo abre', x: o.width / 2, y: o.height / 2, width: o.width + 4, height: o.height + 4, color: o.color,
      start: 0, duration: len, keys: { 'masks.iris.width': grow(), 'masks.iris.height': grow() },
      masks: [{ name: 'iris', mode: 'add', inverted: true, feather: 0, opacity: 1, shape: 'ellipse', x: cx - o.width / 2, y: cy - o.height / 2, width: d, height: d, roundness: 0 }] });
  },
  /** panel with rounded leading edge rises from the bottom (or slides from a side) */
  bar(o: { color: string; width: number; height: number; from?: 'bottom' | 'top' | 'left' | 'right'; length?: number; radius?: number }): LayerSpec {
    frameOf(o, 'transitions.bar');
    const len = o.length ?? 0.38;
    const w = o.width + 160;
    const h = o.height + 220;
    const from = o.from ?? 'bottom';
    const cx = o.width / 2;
    const cy = o.height / 2;
    const keys: KeyMap =
      from === 'bottom' ? { y: [kf(0, cy + h, ease.expoIn), kf(len - 2 / 30, cy)] }
      : from === 'top' ? { y: [kf(0, cy - h, ease.expoIn), kf(len - 2 / 30, cy)] }
      : from === 'left' ? { x: [kf(0, cx - w, ease.expoIn), kf(len - 2 / 30, cx)] }
      : { x: [kf(0, cx + w, ease.expoIn), kf(len - 2 / 30, cx)] };
    return layer.rect({ name: 'Transição · barra', x: cx, y: cy, width: w, height: h, color: o.color, radius: o.radius ?? 160,
      fromEnd: len, keys });
  },
  /** three diagonal stripes sweep across; the last color ends covering the frame */
  stripes(o: { colors: [string, string, string]; width: number; height: number; length?: number; angle?: number }): LayerSpec[] {
    frameOf(o, 'transitions.stripes');
    const len = o.length ?? 0.5;
    const ang = o.angle ?? -12;
    const diag = Math.hypot(o.width, o.height);
    return o.colors.map((color, i) => {
      const t0 = i * 0.07;
      const d = len - t0;
      return layer.rect({ name: `Transição · faixa ${i + 1}`, x: o.width / 2, y: o.height / 2, width: diag * 1.4, height: diag * 1.2,
        color, rotation: ang, fromEnd: d,
        keys: { y: [kf(0, o.height / 2 + diag * 1.3, ease.expoIn), kf(d - 2 / 30, o.height / 2)] } });
    });
  },
  /**
   * An image (e.g. the wavy panel of svg.wavePanel) rises from below and covers the frame in the LAST `length` s of the
   * scene (fromEnd), drifting slightly left. `width`/`height` = the FRAME size. Sizing: `fit: 'cover'` (default) scales
   * the image (keeping its aspect) to at least 2× the frame width × 1.3× its height, so any asset works (2160×2400 for a
   * 1080×1920 frame is drawn as is); `fit: 'native'` draws it at the asset's own size. It starts with its top edge just
   * below the frame and ends with it 50 px above the frame top.
   */
  panel(asset: Asset, o: { width: number; height: number; length?: number; fit?: 'cover' | 'native' }): LayerSpec {
    const len = o.length ?? 0.42;
    const aw = asset.width ?? o.width * 2;
    const ah = asset.height ?? o.height * 1.3;
    const k = (o.fit ?? 'cover') === 'cover' ? Math.max((o.width * 2) / aw, (o.height * 1.3) / ah) : 1;
    const w = aw * k;
    const h = ah * k;
    const restY = h / 2 - 50; // top edge just above the frame
    return layer.image(asset, { name: 'Transição · painel', x: o.width / 2, y: o.height + h / 2, width: w, height: h, fromEnd: len,
      keys: { y: [kf(0, o.height + h / 2 + 60, ease.expoIn), kf(len - 2 / 30, restY)], x: [kf(0, o.width / 2 + 200), kf(len, o.width / 2 - 160)] } });
  },
};

// ---------- generated vector shapes (import with importSvgString from 'motionlabs/node') ----------
function wavePath(width: number, period: number, amp: number, top: number, height: number) {
  const pts: string[] = [];
  for (let x = 0; x <= width; x += 4) pts.push(`${x},${(top + amp * Math.sin((2 * Math.PI * x) / period)).toFixed(2)}`);
  return `M0,${height} L${pts.join(' L')} L${width},${height} Z`;
}

export const svg = {
  /** seamless wave strip: shifting x by `period` loops perfectly */
  waveStrip: (color: string, o: { width?: number; height?: number; period?: number; amplitude?: number } = {}) => {
    const w = o.width ?? 2160, h = o.height ?? 320, p = o.period ?? 540, a = o.amplitude ?? 34;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${wavePath(w, p, a, a + 16, h)}" fill="${color}"/></svg>`;
  },
  /** tall panel with a wavy top edge, for transitions.panel */
  wavePanel: (color: string, o: { width?: number; height?: number; period?: number; amplitude?: number } = {}) => {
    const w = o.width ?? 2160, h = o.height ?? 2400, p = o.period ?? 540, a = o.amplitude ?? 46;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${wavePath(w, p, a, a + 24, h)}" fill="${color}"/></svg>`;
  },
  /** sticker / badge burst */
  starburst: (color: string, o: { points?: number; size?: number; depth?: number } = {}) => {
    const n = o.points ?? 16, s = o.size ?? 400, r = s / 2 - 6, ri = r * (1 - (o.depth ?? 0.14));
    const pts: string[] = [];
    for (let i = 0; i < n * 2; i++) {
      const rr = i % 2 ? ri : r;
      const a = (Math.PI * i) / n - Math.PI / 2;
      pts.push(`${(s / 2 + rr * Math.cos(a)).toFixed(2)},${(s / 2 + rr * Math.sin(a)).toFixed(2)}`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><path d="M${pts.join(' L')} Z" fill="${color}" stroke="${color}" stroke-width="10" stroke-linejoin="round"/></svg>`;
  },
};
