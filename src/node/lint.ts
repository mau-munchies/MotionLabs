/**
 * Motion lint: design checks an agent can run before (or instead of) looking at frames.
 *   lintProject(project)  — pure, JSON only, milliseconds
 *   lintPixels(dir)       — renders every frame small and looks for pops, frozen stretches and cut flashes
 * Each issue has a rule id, a severity, the exact path, the time (project seconds) and a concrete fix.
 */
import fs from 'node:fs';
import { join as joinPath } from 'node:path';
import { easingFn } from '../model/easing';
import { assetFile } from './assetPath';
import { evaluatedLayer, hexToRgb, lerpColor, numAt, valueAt } from '../model/interpolate';
import { BUILTIN_PROCEDURALS } from '../procedural/library';
import { PROCEDURAL_PHASES } from '../procedural/library/settle';
import { makeApi, resolveParams } from '../procedural/runtime';
import { componentTime, expandComponent, resolveComponent } from '../components/runtime';
import { clipVolumeAt } from '../audio/envelope';
import { type Style } from '../styles';
import { projectBrand, projectStyle } from '../styles/brand';
import { canonicalPath } from '../model/props';
import { resolveVariables, variableRefs } from '../model/variables';
import type { Easing, Keyframe, Layer, Project, Scene, TextAnimator, VectorItem } from '../model/schema';
import { rankCount, splitUnits, unitRanks } from '../model/textAnimator';
import { apply, layerPose, RIPPLE_DURATION, type Mat } from '../render/geometry';
import { apply4, project3, projectPose, usesPerspective, type ProjectionSettings } from '../render/space3d';
import { vectorBounds } from '../render/vector';
import { bundledFamily, textWidthEm } from '../render/textMetrics';
import { activeSpans, scrambleEnd, swapEnd, swapEvery, swapTargets, typingEnd } from '../model/textAnimatorLive';
import { lineEms } from '../model/textFit';
import { BUNDLED_FONTS } from '../render/bundledFonts';
import { cleanFontFamily } from '../model/project';
import { didYouMean } from '../model/closest';
import { parseMotionSpec, specId, specKind, type MotionSpec, type SpecCheck, type SpecResult } from '../model/motionSpec';
import { videoAudioClips, videoAudioSkipped } from '../audio/videoAudio';

export type Severity = 'error' | 'warn' | 'info';

export const LINT_RULES = [
  'linear-motion',
  'overshoot',
  'simultaneous-start',
  'long-hold',
  'final-hold',
  'reading-time',
  'text-out-of-frame',
  'text-in-corner',
  'crossfade-only',
  'tiny-text',
  'contrast',
  'heavy-effects',
  'matte-source-visible',
  'video',
  'never-visible',
  'pacing',
  'empty-frame',
  'text-scale',
  'font-unavailable',
  'audio-keyframes',
  'transition-gap',
  'empty-first-frame',
  'out-of-frame',
  'off-style',
  'style-never',
  'pixel-pop',
  'pixel-static',
  'pixel-flash',
  /** (review) a layer that threw while drawing — the sheet shows a red placeholder instead of it */
  'layer-error',
  // v1.1 — the agent's variation (blind revalidation): what the briefing asks in the hook, numbers that contradict each
  // other between scenes, a mouse pointer in a phone video, a last frame still fading
  'hook-missing',
  'number-mismatch',
  'cursor-on-phone',
  'final-frame-fade',
  // v1.1 — what the blind reviewers saw and the agent let through: text cut inside an html layer (review, in the
  // browser), a nearly still ending, a scramble caught mid-way, a small product shot, two names for one persona
  'html-overflow',
  'static-ending',
  'hook-static',
  'counter-zero',
  'frozen-countdown',
  'overlay-translucent',
  'cover-origin',
  'overshoot-frame',
  'text-collision',
  'text-crossfade',
  'chart-sync',
  'text-effect-long',
  'small-product',
  'name-mismatch',
  'tap-off-center',
  // v1.3 — a poor frame after a cover/dive, and labels stuck to each other
  'thin-after-cover',
  'text-touching',
  // v1.3 — variables ({{var.x}})
  'variable-unknown',
  'variable-unused',
  // v1.4 — a silent film, the animation map (what happens when) and the camera
  'film-silent',
  'dead-zone',
  'tween-pace',
  'offscreen-most',
  'stagger-irregular',
  'camera',
  // v1.4 — what the director asked for (motion-spec.json), checked
  'motion-spec',
  /** (review) a sheet thumbnail that came out (almost) one flat colour: a hole, or a coverage peak */
  'uniform-frame',
] as const;
export type LintRule = (typeof LINT_RULES)[number];

export interface LintIssue {
  rule: LintRule;
  severity: Severity;
  /** where: `scenes[1].layers[3]`, optionally followed by the property (`.keyframes["x"]`) */
  path: string;
  /** layer name, for humans */
  layer?: string;
  /** project time in seconds */
  time?: number;
  message: string;
  /** concrete suggestion */
  fix: string;
}

export interface LintThresholds {
  /** overshoot above this fraction of the change is reported as info (0.02 = 2%) */
  overshoot: number;
  /** …and as a warning above this one (pops from zero stay info). The guide's lively spring 200/12/1 is ~23%. */
  overshootWarn: number;
  /** this many layers starting to move on the same frame of a scene */
  simultaneous: number;
  /** seconds without any visual change (outside the final hold) */
  longHold: number;
  /** seconds of stillness wanted at the end of the video */
  finalHold: number;
  /** reading time = readBase + readPerChar × characters */
  readBase: number;
  readPerChar: number;
  /** shortfalls up to this many seconds are tolerated */
  readSlack: number;
  /** safe-area margin, fraction of each frame dimension */
  safeMargin: number;
  /** corner zone, fraction of each frame dimension */
  cornerZone: number;
  /** minimum font size as a fraction of the frame height: portrait / landscape-or-square */
  tinyPortrait: number;
  tinyLandscape: number;
  /** minimum WCAG contrast ratio for text */
  contrast: number;
  /** text width estimate for fonts that are not bundled (bundled ones are measured): average glyph width / font size */
  charWidth: number;
  /** blur-like radius (px) considered heavy on a large layer */
  heavyBlur: number;
  /** "large layer": fraction of the frame area */
  largeLayer: number;
  /** this many motion-blurred layers (at 8+ samples) is a heavy render */
  motionBlurLayers: number;
  /** pacing: below this salience (≈ fraction of the frame changing) the frame reads as still */
  pacingSalience: number;
}

export const DEFAULT_THRESHOLDS: LintThresholds = {
  overshoot: 0.02,
  overshootWarn: 0.3,
  simultaneous: 3,
  longHold: 1,
  finalHold: 0.6,
  readBase: 0.4,
  readPerChar: 0.05,
  readSlack: 0.1,
  safeMargin: 0.05,
  cornerZone: 0.15,
  tinyPortrait: 0.03,
  tinyLandscape: 0.025,
  contrast: 3,
  charWidth: 0.58,
  heavyBlur: 40,
  largeLayer: 0.25,
  motionBlurLayers: 6,
  pacingSalience: 0.035,
};

export interface LintOptions {
  /** turn a rule off (false) or force its severity */
  rules?: Partial<Record<LintRule, boolean | Severity>>;
  thresholds?: Partial<LintThresholds>;
  /** the project folder: lets the checks that read asset files run (the colors inside the brand's logo SVG) */
  dir?: string;
  /** the director's motion spec (motion-spec.json): given, it is used as is; null, none; absent, read from `<dir>/motion-spec.json` when it exists */
  spec?: MotionSpec | null;
}

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

/** Sorts by severity, then time; applies rule switches and severity overrides. */
export function finalizeIssues(issues: LintIssue[], opts: LintOptions = {}): LintIssue[] {
  const out: LintIssue[] = [];
  for (const i of issues) {
    const cfg = opts.rules?.[i.rule];
    if (cfg === false) continue;
    out.push(typeof cfg === 'string' ? { ...i, severity: cfg } : i);
  }
  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.time ?? 0) - (b.time ?? 0));
}

// ---------- helpers ----------
type Interval = [number, number];
const r2 = (t: number) => Math.round(t * 100) / 100;
const fmt = (t: number) => `${r2(t).toFixed(2)}s`;
const MOTION_PATHS = new Set(['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'props.width', 'props.height']);
const SCALE_LIKE = new Set(['scale', 'scaleX', 'scaleY', 'props.width', 'props.height']);
const asList = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function changed(a: Keyframe, b: Keyframe): boolean {
  return typeof a.value === 'number' && typeof b.value === 'number' ? Math.abs(a.value - b.value) > 1e-9 : a.value !== b.value;
}

type Frame = { width: number; height: number };

/**
 * A slow drift (secondary motion you can read through): position < 6% of the frame per second,
 * scale < 0.12/s, rotation < 12°/s, other numbers < 12% of their value per second, tiny opacity changes.
 * Colors also count as "not motion" here.
 */
export function isSlowChange(path: string, a: number | string, b: number | string, dt: number, frame: Frame): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return true;
  const p = canonicalPath(path);
  const rate = Math.abs(b - a) / Math.max(dt, 1e-6);
  if (p === 'x') return rate < 0.06 * frame.width;
  if (p === 'y') return rate < 0.06 * frame.height;
  if (p === 'rotation') return rate < 12;
  if (p === 'opacity') return Math.abs(b - a) < 0.1;
  if (p.startsWith('scale') || p.startsWith('anchor')) return rate < 0.12;
  return rate / Math.max(Math.abs(a), Math.abs(b), 1) < 0.12;
}

/** the direction of a small change (scale ≤ 6%, position ≤ 1.5% of the frame, rotation ≤ 4°: the size of a pulse, not of a move), else 0 */
function pulseStep(path: string, a: number | string, b: number | string, frame: Frame): number {
  if (typeof a !== 'number' || typeof b !== 'number') return 0;
  const p = canonicalPath(path);
  const d = b - a;
  const lim = p === 'x' ? 0.015 * frame.width : p === 'y' ? 0.015 * frame.height : p === 'rotation' ? 4 : p === 'scale' || p === 'scaleX' || p === 'scaleY' ? 0.06 * Math.max(Math.abs(a), Math.abs(b), 1e-6) : 0;
  return lim && Math.abs(d) <= lim ? Math.sign(d) : 0;
}

/**
 * Intervals (layer-local) where a keyframed path changes; hold segments change at an instant. Slow drifts go to `slow`,
 * and so does a pulse — a small change going back and forth (a CTA breathing ±4% to the end, QA saas round 2: its last
 * beat squeezed by beatCuts read as a new move at the end): it reads as life, however fast each beat is.
 */
function keyframeIntervals(path: string, kfs: Keyframe[] | undefined, frame: Frame): { fast: Interval[]; slow: Interval[] } {
  const fast: Interval[] = [];
  const slow: Interval[] = [];
  if (!kfs) return { fast, slow };
  const small = (i: number) => (i >= 0 && i < kfs.length - 1 && kfs[i].easing.type !== 'hold' ? pulseStep(path, kfs[i].value, kfs[i + 1].value, frame) : 0);
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (!changed(a, b)) continue;
    const dt = b.time - a.time;
    const s = small(i);
    const pulse = s !== 0 && (small(i - 1) === -s || small(i + 1) === -s);
    if (a.easing.type === 'hold') fast.push([b.time, b.time]);
    // constant speed for over a second (scrolling wave, marquee, spin) is continuous motion, like a loop
    else if (pulse || (a.easing.type === 'linear' && dt > 1) || isSlowChange(path, a.value, b.value, dt, frame)) slow.push([a.time, b.time]);
    else fast.push([a.time, b.time]);
  }
  return { fast, slow };
}

function textSteps(layer: Layer, content?: string): number {
  if (layer.type !== 'text' || !layer.props.animator) return 0;
  const a = layer.props.animator;
  const n = splitUnits((content ?? layer.props.content).split('\n'), a.unit).length;
  return rankCount(unitRanks(n, a.order, a.seed));
}

/** When a text's letters are all in (layer-local): after the entrance phase, the typing and the scramble. */
function textEntryEnd(layer: Layer): number {
  if (layer.type !== 'text' || !layer.props.animator) return 0;
  const a = layer.props.animator;
  let end = a.in ? a.in.delay + a.in.duration + Math.max(0, textSteps(layer) - 1) * a.in.stagger : 0;
  if (a.typing) end = Math.max(end, typingEnd(a.typing, layer.props.content));
  if (a.scramble) end = Math.max(end, scrambleEnd(a.scramble, textSteps(layer)));
  return end;
}

/** When a text's first letters show (layer-local): the latest start of its entrance / typing / scramble. */
function textEntryStart(a: TextAnimator): number {
  return Math.max(a.in?.delay ?? 0, a.typing?.delay ?? 0, a.scramble?.delay ?? 0);
}

interface Changes {
  /** deliberate motion: entrances, exits, moves (keyframes, motion paths, text animators, cursor) */
  main: Interval[];
  /** secondary motion you can read through: wiggle, oscillate, loops, slow drifts, color shifts */
  ambient: Interval[];
}

/**
 * When a layer visibly changes, in layer-local seconds. With `inherit`, the parent chain's motion counts too
 * (a child of a moving null moves).
 */
function layerChanges(layer: Layer, scene: Scene, frame: Frame, inherit: boolean, depth = 0): Changes {
  const main: Interval[] = [];
  const ambient: Interval[] = [];
  for (const [path, kfs] of Object.entries(layer.keyframes)) {
    if ((path === 'x' || path === 'y') && layer.motionPath?.points.length) continue;
    const { fast, slow } = keyframeIntervals(path, kfs, frame);
    // effects change the look, not the position: a pulsing glow or shifting shadow is read through.
    // A blur is the exception — it hides the text while it is strong. (Masks stay "main": an animated mask is a reveal.)
    const effect = path.startsWith('effects.') ? layer.effects?.find((e) => e.name === path.split('.')[1]) : undefined;
    // a text selector sweeping (karaoke, wave, shine) emphasizes words that stay readable
    if ((effect && effect.type !== 'blur') || path.startsWith('props.animator.selector.')) {
      ambient.push(...fast, ...slow);
      continue;
    }
    main.push(...fast);
    ambient.push(...slow);
  }
  if (layer.motionPath && layer.motionPath.points.length > 1) {
    const pts = layer.motionPath.points;
    main.push([pts[0].time, pts[pts.length - 1].time]);
  }
  if (layer.type === 'text' && layer.props.animator) {
    const a = layer.props.animator;
    const steps = textSteps(layer);
    if (a.in) main.push([a.in.delay, a.in.delay + a.in.duration + Math.max(0, steps - 1) * a.in.stagger]);
    if (a.typing) main.push([a.typing.delay, typingEnd(a.typing, layer.props.content)]);
    if (a.scramble) main.push([a.scramble.delay, scrambleEnd(a.scramble, steps)]);
    if (a.swap) main.push([a.swap.at, swapEnd(a.swap, steps, textSteps(layer, swapTargets(a.swap).at(-1)))]);
    if (a.out) {
      const total = a.out.duration + Math.max(0, steps - 1) * a.out.stagger;
      main.push([layer.duration - a.out.delay - total, layer.duration - a.out.delay]);
    }
  }
  // a playing precomp or video animates on its own (time remap keyframes are handled as "props.time" above)
  if ((layer.type === 'comp' || layer.type === 'component' || layer.type === 'procedural' || layer.type === 'video') && !layer.keyframes['props.time']?.length)
    ambient.push([0, layer.duration]);
  if (layer.type === 'vector') {
    // path morphs are motion; the wiggle operator is continuous secondary motion
    const walk = (items: VectorItem[]) => {
      for (const it of items) {
        if (it.type === 'group') walk(it.items);
        else if (it.type === 'path' && it.keys && it.keys.length > 1) main.push([it.keys[0].time, it.keys[it.keys.length - 1].time]);
        else if (it.type === 'wiggle' && it.size !== 0 && (it.speed ?? 0) > 0) ambient.push([0, layer.duration]);
      }
    };
    walk(layer.props.items);
  }
  if (layer.type === 'cursor') {
    const pts = layer.props.points;
    if (pts.length > 1) main.push([pts[0].time, pts[pts.length - 1].time]);
    for (const c of layer.props.clicks) main.push([c.time, c.time + 0.5]);
  }
  for (const [path, value] of Object.entries(layer.expressions ?? {})) {
    for (const e of asList(value)) {
      if ((e.type === 'wiggle' || e.type === 'oscillate') && e.amp !== 0) ambient.push([0, layer.duration]);
      else if (e.type === 'loop') {
        const kfs = layer.keyframes[path] ?? layer.keyframes[canonicalPath(path)];
        if (kfs && kfs.length > 1) ambient.push([kfs[kfs.length - 1].time, layer.duration]);
      } else if (e.type === 'link' && depth < 4) {
        const target = scene.layers.find((l) => l.id === e.layer);
        if (target) {
          const shift = target.start - layer.start + e.delay;
          const kfs = target.keyframes[e.prop] ?? target.keyframes[canonicalPath(e.prop)];
          const { fast, slow } = keyframeIntervals(e.prop, kfs, frame);
          main.push(...fast.map(([a, b]): Interval => [a + shift, b + shift]));
          ambient.push(...slow.map(([a, b]): Interval => [a + shift, b + shift]));
        }
      }
    }
  }
  if (inherit && layer.parent && depth < 8) {
    const parent = scene.layers.find((l) => l.id === layer.parent);
    if (parent && parent.id !== layer.id) {
      const shift = parent.start - layer.start + (layer.lag ?? 0);
      const pc = layerChanges(parent, scene, frame, true, depth + 1);
      main.push(...pc.main.map(([a, b]): Interval => [a + shift, b + shift]));
      ambient.push(...pc.ambient.map(([a, b]): Interval => [a + shift, b + shift]));
    }
  }
  const clip = (list: Interval[]) =>
    list.map(([a, b]): Interval => [Math.max(0, a), Math.min(layer.duration, b)]).filter(([a, b]) => b >= a);
  return { main: clip(main), ambient: clip(ambient) };
}

/** Gaps between change intervals inside [w0, w1]. Instants ([t, t]) split gaps too. */
function gaps(intervals: Interval[], w0: number, w1: number): Interval[] {
  const sorted = intervals.filter(([a, b]) => b >= w0 && a <= w1).sort((p, q) => p[0] - q[0]);
  const out: Interval[] = [];
  let cursor = w0;
  for (const [a, b] of sorted) {
    if (a > cursor) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (w1 > cursor) out.push([cursor, w1]);
  return out;
}

/** Seconds the layer is on screen inside its scene (layer-local window end). */
const windowEnd = (layer: Layer, scene: Scene) => Math.max(0, Math.min(layer.duration, scene.duration - layer.start));

const isShown = (l: Layer) => l.visible && !(l.opacity <= 0 && !l.keyframes.opacity?.length);

// ---------- geometry estimates (no DOM) ----------
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Local box. Text width is MEASURED from the font's advance widths when the family is bundled (src/render/textMetrics),
 * else estimated as charWidth × fontSize per character; height = lines × fontSize × lineHeight.
 */
function estimateBox(layer: Layer, charWidth: number, localT: number): { x: number; y: number; w: number; h: number } {
  let w: number;
  let h: number;
  switch (layer.type) {
    case 'vector': {
      // exact painted bounds; (0,0) is the layer position, anchors are not used
      const b = vectorBounds(layer.props.items, localT);
      return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : { x: 0, y: 0, w: 0, h: 0 };
    }
    case 'text': {
      const p = layer.props;
      // text on a path sits along the curve: its box is the path's (control points, a safe hull) grown by the glyphs
      if (p.onPath && p.onPath.path.vertices.length) {
        const pts = p.onPath.path.vertices.flatMap(([x, y], i) => [
          [x, y],
          [x + p.onPath!.path.inTangents[i][0], y + p.onPath!.path.inTangents[i][1]],
          [x + p.onPath!.path.outTangents[i][0], y + p.onPath!.path.outTangents[i][1]],
        ]);
        const xs = pts.map((q) => q[0]);
        const ys = pts.map((q) => q[1]);
        // glyphs stand upright on the curve: up to a cap height (≈ 0.75 em) off it vertically, less sideways (slanted ends)
        const px = p.fontSize * 0.35;
        const py = p.fontSize * 0.75;
        return { x: Math.min(...xs) - px, y: Math.min(...ys) - py, w: Math.max(...xs) - Math.min(...xs) + 2 * px, h: Math.max(...ys) - Math.min(...ys) + 2 * py };
      }
      const lines = p.content.split('\n');
      // rich text: each run with its weight
      const ems = activeSpans(p) ? lineEms(p) : lines.map((l) => ({ line: l, em: textWidthEm(l, p.fontFamily, p.fontWeight) ?? charWidth * l.length }));
      w = Math.max(1, ...ems.map(({ line: l, em }) => em * p.fontSize + p.letterSpacing * Math.max(0, l.length - 1)));
      // a swap: the box holds both texts (the new one may be longer)
      const words = p.animator?.swap ? swapTargets(p.animator.swap) : [];
      for (const to of words)
        w = Math.max(w, ...to.split('\n').map((l) => (textWidthEm(l, p.fontFamily, p.fontWeight) ?? charWidth * l.length) * p.fontSize + p.letterSpacing * Math.max(0, l.length - 1)));
      h = lines.length * p.fontSize * p.lineHeight;
      // box: 'ink' — the glyphs (ascender to descender ≈ 0.95 em on the last line) instead of the full line heights
      if (p.box === 'ink') h = Math.max(1, (lines.length - 1) * p.fontSize * p.lineHeight + p.fontSize * 0.95);
      break;
    }
    case 'shape':
    case 'comp':
    case 'component':
    case 'procedural':
    case 'image':
    case 'video':
    case 'html':
    case 'model':
      w = layer.props.width;
      h = layer.props.height;
      break;
    default:
      w = h = 'size' in layer.props ? layer.props.size : 0;
  }
  return { x: -layer.anchorX * w, y: -layer.anchorY * h, w, h };
}

/** frame settings of the project being linted (3D layers are measured through the render's own projection) */
let projection: ProjectionSettings | null = null;
/** the project being linted (set by lintProject): coverage helpers expand component instances through it */
let current: Project | null = null;

/** screen point of local (x, y, z) for a layer seen in perspective (3D plane or 3D camera) */
function projector(layer: Layer, localT: number, scene: Scene): ((x: number, y: number, z?: number) => [number, number]) | null {
  if (!projection || !usesPerspective(layer, localT, scene)) return null;
  const { matrix: m, view, post } = projectPose(layer, localT, scene, projection);
  return (x, y, z = 0) => {
    const [px, py] = project3(view, apply4(m, x, y, z));
    return post ? apply(post, px, py) : [px, py];
  };
}

function worldRect(layer: Layer, localT: number, scene: Scene, charWidth: number): { rect: Rect; matrix: Mat; layer: Layer } {
  const ev = evaluatedLayer(layer, localT, { scene });
  let { matrix } = layerPose(layer, localT, { scene });
  const b = estimateBox(ev, charWidth, localT);
  const proj = projector(layer, localT, scene);
  let pts: [number, number][];
  if (proj) {
    pts = [proj(b.x, b.y), proj(b.x + b.w, b.y), proj(b.x + b.w, b.y + b.h), proj(b.x, b.y + b.h)];
    // affine stand-in for the rules that read scale (text size on screen…): the projected box edges per local unit
    const o = proj(0, 0);
    const ex = [(pts[1][0] - pts[0][0]) / (b.w || 1), (pts[1][1] - pts[0][1]) / (b.w || 1)];
    const ey = [(pts[3][0] - pts[0][0]) / (b.h || 1), (pts[3][1] - pts[0][1]) / (b.h || 1)];
    matrix = [ex[0], ex[1], ey[0], ey[1], o[0], o[1]];
    // a 3D model is a volume, not its plane: seen edge-on (rotationY near ±90°) it still fills the screen — measure the
    // 8 corners of a w × h × min(w, h) box around the plane, as the editor's selection does
    if (layer.type === 'model') {
      const d = Math.min(b.w, b.h) / 2;
      pts = [-d, d].flatMap((z) => [proj(b.x, b.y, z), proj(b.x + b.w, b.y, z), proj(b.x + b.w, b.y + b.h, z), proj(b.x, b.y + b.h, z)]);
    }
  } else {
    pts = [apply(matrix, b.x, b.y), apply(matrix, b.x + b.w, b.y), apply(matrix, b.x + b.w, b.y + b.h), apply(matrix, b.x, b.y + b.h)];
  }
  return {
    rect: {
      x0: Math.min(...pts.map((p) => p[0])),
      y0: Math.min(...pts.map((p) => p[1])),
      x1: Math.max(...pts.map((p) => p[0])),
      y1: Math.max(...pts.map((p) => p[1])),
    },
    matrix,
    layer: ev,
  };
}

/**
 * Maps a point of a layer's box (u, v from its top-left, in layer px) to frame px at layer time `lt`: the same pose as
 * the render (parents, the scene camera, 3D projection). Used by `review` to place the text measured inside html layers.
 */
export function boxToFrame(project: Project, layer: Layer, lt: number, scene: Scene): (u: number, v: number) => [number, number] {
  projection = { width: project.settings.width, height: project.settings.height, perspective: project.settings.perspective };
  const ev = evaluatedLayer(layer, lt, { scene });
  const b = estimateBox(ev, DEFAULT_THRESHOLDS.charWidth, lt);
  const proj = projector(layer, lt, scene);
  const { matrix } = layerPose(layer, lt, { scene });
  return (u, v) => (proj ? proj(b.x + u, b.y + v) : apply(matrix, b.x + u, b.y + v));
}

/** a layer's box in its scene's space at layer time `lt` (review: what a component draws over its screen) */
export function layerRect(layer: Layer, lt: number, scene: Scene): { x0: number; y0: number; x1: number; y1: number } {
  return worldRect(layer, lt, scene, DEFAULT_THRESHOLDS.charWidth).rect;
}

/**
 * The geometry the lint trusts for a layer at layer time `lt`: its box in frame px, the pose matrix (parents, scene camera,
 * 3D projection — the render's own) and its opacity × its parents' (`layer_measure`). Sets the project the way `boxToFrame`
 * does; `layerRect` does not.
 */
export function measureGeometry(project: Project, layer: Layer, lt: number, scene: Scene): { rect: Rect; matrix: Mat; opacity: number } {
  projection = { width: project.settings.width, height: project.settings.height, perspective: project.settings.perspective };
  current = project;
  const { rect, matrix } = worldRect(layer, lt, scene, DEFAULT_THRESHOLDS.charWidth);
  return { rect, matrix, opacity: worldOpacity(layer, scene, lt) };
}

// ---------- color ----------
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c, i) => (i < 3 ? c / 255 : c));
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// ---------- easing overshoot ----------
/** Peak overshoot of a spring released at rest (fraction of the change). Exact for springPosition. */
export function springOvershoot(stiffness: number, damping: number, mass: number): number {
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  return zeta >= 1 ? 0 : Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
}

/** Smallest damping whose overshoot stays within `limit`. */
export function minDamping(stiffness: number, mass: number, limit: number): number {
  const l = Math.log(Math.max(1e-6, limit));
  const zeta = -l / Math.sqrt(Math.PI * Math.PI + l * l);
  return Math.ceil(2 * zeta * Math.sqrt(stiffness * mass));
}

function easingOvershoot(e: Easing): number {
  if (e.type === 'spring') return springOvershoot(e.stiffness, e.damping, e.mass);
  const shaped = e.type === 'back' || e.type === 'elastic' || e.type === 'bounce';
  if (!shaped && (e.type !== 'cubicBezier' || (e.y1 >= 0 && e.y1 <= 1 && e.y2 >= 0 && e.y2 <= 1))) return 0;
  const f = easingFn(e);
  let over = 0;
  for (let i = 1; i < 400; i++) {
    const v = f(i / 400);
    over = Math.max(over, v - 1, -v);
  }
  return over;
}

// ---------- the rules ----------
interface Ctx {
  project: Project;
  th: LintThresholds;
  issues: LintIssue[];
  /** project folder, when the caller has one (file-based checks) */
  dir?: string;
}

function each(project: Project, fn: (layer: Layer, scene: Scene, si: number, li: number, at: string) => void) {
  project.scenes.forEach((sc, si) => sc.layers.forEach((l, li) => fn(l, sc, si, li, `scenes[${si}].layers[${li}]`)));
}

/** Changing, eased (not linear/hold) segments of the layer's motion paths other than `except`. */
function easedSegments(layer: Layer, except: string): Interval[] {
  const out: Interval[] = [];
  for (const [path, kfs] of Object.entries(layer.keyframes)) {
    if (path === except || !MOTION_PATHS.has(canonicalPath(path))) continue;
    for (let i = 0; i < kfs.length - 1; i++)
      if (changed(kfs[i], kfs[i + 1]) && kfs[i].easing.type !== 'linear' && kfs[i].easing.type !== 'hold') out.push([kfs[i].time, kfs[i + 1].time]);
  }
  return out;
}

function ruleEasing({ project, th, issues }: Ctx) {
  const { fps } = project.settings;
  each(project, (layer, scene, _si, _li, at) => {
    if (!isShown(layer)) return;
    const t0 = scene.start + layer.start;
    const overshoots: { path: string; i: number; over: number; delta: number; popIn: boolean; e: Easing; time: number; end: number }[] = [];
    for (const [path, kfs] of Object.entries(layer.keyframes)) {
      const canon = canonicalPath(path);
      const loops = asList(layer.expressions?.[path] ?? layer.expressions?.[canon]).some((e) => e.type === 'loop');

      // linear-motion: one issue per layer + property
      if (MOTION_PATHS.has(canon)) {
        const linear: { a: Keyframe; b: Keyframe; speed: number; slow: boolean }[] = [];
        for (let i = 0; i < kfs.length - 1; i++) {
          const a = kfs[i];
          const b = kfs[i + 1];
          if (a.easing.type !== 'linear' || !changed(a, b) || typeof a.value !== 'number' || typeof b.value !== 'number') continue;
          if (b.time - a.time <= 1 / fps + 1e-6) continue; // a one-frame jump is a cut, not motion
          // a segment through a continuous keyframe carries the motion on without stopping: it is the point, not mechanical
          if (a.continuous || b.continuous) continue;
          const dt = b.time - a.time;
          linear.push({ a, b, speed: (b.value - a.value) / dt, slow: isSlowChange(path, a.value, b.value, dt, project.settings) });
        }
        if (linear.length) {
          // constant speed for more than a second (marquee, spin, Ken Burns) is a deliberate linear move
          let run = 0;
          let longest = 0;
          linear.forEach((s, i) => {
            const prev = linear[i - 1];
            const same = prev && prev.b === s.a && Math.abs(prev.speed - s.speed) <= Math.abs(s.speed) * 0.01;
            run = (same ? run : 0) + (s.b.time - s.a.time);
            longest = Math.max(longest, run);
          });
          // a linear drift next to an eased move of the same layer (e.g. lateral drift of a rising panel) is secondary
          const eased = easedSegments(layer, path);
          const companion = linear.every((s) => eased.some(([a, b]) => a < s.b.time && b > s.a.time));
          const why = loops ? 'loop' : longest > 1 ? `velocidade constante por ${r2(longest)} s` : linear.every((s) => s.slow) ? 'deriva lenta' : companion ? 'acompanha um movimento com easing' : '';
          const first = linear[0];
          const isEntrance = first.a === kfs[0];
          const isExit = linear[linear.length - 1].b === kfs[kfs.length - 1] && layer.duration - kfs[kfs.length - 1].time < 0.15;
          issues.push({
            rule: 'linear-motion',
            severity: why ? 'info' : 'warn',
            path: `${at}.keyframes["${path}"]`,
            layer: layer.name,
            time: r2(t0 + first.a.time),
            message: why
              ? `${path} linear (${why}) — ok como movimento secundário/contínuo`
              : `${path} com easing linear em ${linear.length} trecho(s) (a partir de ${fmt(t0 + first.a.time)}): movimento mecânico`,
            fix: why
              ? 'Se for o movimento principal, use easeInOut.'
              : `Troque o easing do keyframe em t=${r2(first.a.time)} por ${
                  isExit ? 'expoIn (cubicBezier .7,0,.84,0)' : isEntrance ? 'expoOut (cubicBezier .16,1,.3,1) ou uma mola' : 'easeInOut'
                }.`,
          });
        }
      }

      if (canon === 'opacity') continue; // opacity is clamped: an overshoot is invisible
      for (let i = 0; i < kfs.length - 1; i++) {
        const a = kfs[i];
        const b = kfs[i + 1];
        if (typeof a.value !== 'number' || typeof b.value !== 'number' || !changed(a, b)) continue;
        // back / elastic / bounce pass the target (or bounce on it) by definition: a deliberate shape, not a slip
        if (a.easing.type === 'back' || a.easing.type === 'elastic' || a.easing.type === 'bounce') continue;
        const over = easingOvershoot(a.easing);
        if (over <= th.overshoot) continue;
        const popIn = SCALE_LIKE.has(canon) && Math.abs(a.value) <= 0.2 * Math.abs(b.value);
        overshoots.push({ path, i, over, delta: Math.abs(b.value - a.value), popIn, e: a.easing, time: a.time, end: b.time });
      }
    }
    // a rotation/position bounce that rides on a pop from zero is part of the pop
    for (const o of overshoots)
      if (!o.popIn) o.popIn = overshoots.some((p) => p.popIn && SCALE_LIKE.has(canonicalPath(p.path)) && p.time < o.end && p.end > o.time);

    // overshoot: one issue per layer, about its worst segment. Bounces are a style (the guide recommends them),
    // so only a big overshoot that is not a pop from zero is a warning.
    if (!overshoots.length) return;
    const worst = overshoots.reduce((w, o) => (o.over > w.over ? o : w));
    const strong = overshoots.filter((o) => o.over > th.overshootWarn && !o.popIn);
    const e = worst.e;
    issues.push({
      rule: 'overshoot',
      severity: strong.length ? 'warn' : 'info',
      path: `${at}.keyframes["${worst.path}"][${worst.i}]`,
      layer: layer.name,
      time: r2(t0 + Math.min(...overshoots.map((o) => o.time))),
      message:
        `passa do alvo em ${[...new Set(overshoots.map((o) => o.path))].join(', ')}: até ${Math.round(worst.over * 100)}% ` +
        `(≈ ${r2(worst.over * worst.delta)} em ${worst.path})` +
        (strong.length ? '' : worst.popIn ? ' — pop a partir de zero, provavelmente intencional' : ' — bounce moderado'),
      fix:
        e.type === 'spring'
          ? `Menos bounce: damping ≥ ${minDamping(e.stiffness, e.mass, th.overshootWarn)} (≤${Math.round(th.overshootWarn * 100)}%) ou ≥ ${minDamping(e.stiffness, e.mass, th.overshoot)} (sem bounce visível), com stiffness ${e.stiffness}, mass ${e.mass}.`
          : 'Use y1/y2 dentro de [0, 1] (ex.: expoOut .16,1,.3,1) para pousar sem passar do alvo.',
    });
  });
}

function ruleSimultaneous({ project, th, issues }: Ctx) {
  const fps = project.settings.fps;
  project.scenes.forEach((sc, si) => {
    const byFrame = new Map<number, { li: number; layer: Layer }[]>();
    sc.layers.forEach((layer, li) => {
      if (!isShown(layer)) return;
      const starts = layerChanges(layer, sc, project.settings, false).main.map(([a]) => a);
      if (!starts.length) return;
      const t = layer.start + Math.min(...starts);
      if (t >= sc.duration) return;
      const f = Math.round(t * fps);
      byFrame.set(f, [...(byFrame.get(f) ?? []), { li, layer }]);
    });
    for (const [f, list] of byFrame) {
      if (list.length < th.simultaneous) continue;
      const names = list.map((x) => `"${x.layer.name}"`);
      issues.push({
        rule: 'simultaneous-start',
        severity: 'warn',
        path: `scenes[${si}]`,
        time: r2(sc.start + f / fps),
        message: `${list.length} camadas começam a se mover no mesmo frame: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}`,
        fix: `Escalone as entradas em 0.03–0.1 s (ex.: start ou 1º keyframe +0.06 s por camada, na ordem de leitura: ${list
          .map((x) => `layers[${x.li}]`)
          .join(', ')}).`,
      });
    }
  });
}

function ruleHolds({ project, th, issues }: Ctx) {
  const { durationSec } = project.settings;
  const all: Interval[] = [];
  const main: Interval[] = [];
  project.scenes.forEach((sc, si) => {
    if (si > 0) main.push([sc.start, sc.start]); // a cut is a change
    for (const layer of sc.layers) {
      if (!isShown(layer) || layer.type === 'null') continue;
      const s = sc.start + layer.start;
      const end = windowEnd(layer, sc);
      if (layer.start > 0) main.push([s, s]); // appears
      if (end < sc.duration - layer.start - 1e-6 && end > 0) main.push([s + end, s + end]); // disappears
      const c = layerChanges(layer, sc, project.settings, true);
      const clip = ([a, b]: Interval): Interval => [s + Math.min(a, end), s + Math.min(b, end)];
      main.push(...c.main.filter(([a]) => a < end).map(clip));
      all.push(...c.ambient.filter(([a]) => a < end).map(clip));
    }
  });
  all.push(...main);

  // long-hold: frozen stretches (nothing moves, not even slowly), except the final hold
  for (const [a, b] of gaps(all, 0, durationSec)) {
    if (b >= durationSec - 1e-6 || b - a <= th.longHold) continue;
    issues.push({
      rule: 'long-hold',
      severity: 'warn',
      path: `scenes[${Math.max(0, project.scenes.findIndex((sc) => a < sc.start + sc.duration - 1e-6))}]`,
      time: r2(a),
      message: `${r2(b - a)} s sem nenhuma mudança visual (${fmt(a)}–${fmt(b)})`,
      fix: 'Adicione movimento secundário (oscillate/float lento, Ken Burns, wiggle sutil) ou encurte esse trecho.',
    });
  }

  // final-hold: the main motion must settle before the end (slow drifts, float and wiggle are fine)
  const last = Math.max(0, ...main.filter(([a]) => a < durationSec - 1e-6).map(([, b]) => Math.min(b, durationSec)));
  const hold = durationSec - last;
  if (hold < th.finalHold)
    issues.push({
      rule: 'final-hold',
      severity: 'warn',
      path: `scenes[${project.scenes.length - 1}]`,
      time: r2(last),
      message: `o vídeo termina ${r2(hold)} s depois do último movimento principal (${fmt(last)}) — sem respiro no fim`,
      fix: `Estenda a última cena em ${r2(1 - hold)} s (ou termine as animações antes) para segurar ~1 s parado.`,
    });
}

/**
 * Longest readable stretch of a text layer (layer-local): after its animator entrance, visible (opacity ≥ 0.5,
 * not scaled away) and without main motion. Slow drifts, float and wiggle do not stop reading.
 */
/**
 * A change that does not disturb reading: the box keeps its size and place within 8% and the opacity within 0.1 — a CTA
 * "press" or a small pulse on the button the text sits on (QA: a 1.5 s read was flagged because of the click).
 */
function smallChange(layer: Layer, scene: Scene, [a, b]: Interval): boolean {
  const end = windowEnd(layer, scene);
  const ts = [a, (a + b) / 2, b].map((t) => Math.min(Math.max(0, t), Math.max(0, end - 1e-3)));
  const boxes = ts.map((t) => worldRect(layer, t, scene, DEFAULT_THRESHOLDS.charWidth).rect);
  const w0 = Math.max(1, boxes[0].x1 - boxes[0].x0);
  const h0 = Math.max(1, boxes[0].y1 - boxes[0].y0);
  const cx0 = (boxes[0].x0 + boxes[0].x1) / 2;
  const cy0 = (boxes[0].y0 + boxes[0].y1) / 2;
  const ops = ts.map((t) => numAt(layer, 'opacity', t, { scene }));
  return boxes.every((r) =>
    Math.abs((r.x1 - r.x0) / w0 - 1) <= 0.08 && Math.abs((r.y1 - r.y0) / h0 - 1) <= 0.08 &&
    Math.abs((r.x0 + r.x1) / 2 - cx0) <= 0.08 * Math.max(w0, h0) && Math.abs((r.y0 + r.y1) / 2 - cy0) <= 0.08 * Math.max(w0, h0),
  ) && Math.max(...ops) - Math.min(...ops) < 0.1;
}

function textRest(layer: Layer, scene: Scene, frame: Frame): Interval | null {
  const end = windowEnd(layer, scene);
  const a = layer.type === 'text' ? layer.props.animator : null;
  const from = a ? Math.min(end, textEntryEnd(layer)) : 0;
  // the animator's letters and effects (a blur) always count; transform changes (its own or a parent's) only when they
  // are not a small pulse
  const all = layerChanges(layer, scene, frame, true).main;
  const transformOnly = {
    ...layer,
    keyframes: Object.fromEntries(Object.entries(layer.keyframes).filter(([k]) => GEO_PATH.test(canonicalPath(k)))),
    ...(layer.type === 'text' ? { props: { ...layer.props, animator: null } } : {}),
  } as Layer;
  const geo = new Set(layerChanges(transformOnly, scene, frame, true).main.map(([x, y]) => `${x}|${y}`));
  const moving = all.filter((iv) => !geo.has(`${iv[0]}|${iv[1]}`) || !smallChange(layer, scene, iv));
  const readable = gaps(moving, from, end).filter(([g0, g1]) => {
    const m = (g0 + g1) / 2;
    const ctx = { scene };
    return numAt(layer, 'opacity', m, ctx) >= 0.5 && Math.abs(numAt(layer, 'scale', m, ctx) * numAt(layer, 'scaleY', m, ctx)) >= 0.3;
  });
  return readable.length ? readable.reduce((best, x) => (x[1] - x[0] > best[1] - best[0] ? x : best)) : null;
}

/**
 * Cards of a series: text layers with the same layout (position, size, font) in 3 or more slots — scenes, or turns of
 * one scene that do not overlap in time ("feature 01 / 02 / 03" swapping in place; blind revalidation: the saas had them
 * in one scene and each got a reading-time warning). Returns layer id → how many cards the series has.
 */
function cardSeries(project: Project): Map<string, number> {
  const groups = new Map<string, { id: string; scene: string; a: number; b: number }[]>();
  for (const sc of project.scenes)
    for (const l of sc.layers) {
      if (l.type !== 'text' || !isShown(l)) continue;
      const key = `${Math.round(l.x / 10)}|${Math.round(l.y / 10)}|${l.props.fontSize}|${cleanFontFamily(l.props.fontFamily)}|${l.props.fontWeight}`;
      const g = groups.get(key) ?? [];
      g.push({ id: l.id, scene: sc.id, a: sc.start + l.start, b: sc.start + l.start + windowEnd(l, sc) });
      groups.set(key, g);
    }
  const out = new Map<string, number>();
  for (const g of groups.values()) {
    // slots: members that take turns (each starts once the previous one is about over), in time order
    const turns = [...g].sort((x, y) => x.a - y.a);
    let slots = 0;
    let lastEnd = -Infinity;
    for (const x of turns)
      if (x.a >= lastEnd - 0.35) {
        slots++;
        lastEnd = x.b;
      } else lastEnd = Math.max(lastEnd, x.b);
    if (slots >= 3) for (const x of g) out.set(x.id, slots);
  }
  return out;
}

/**
 * Kinetic type cut on the beat (ON / THE / BEAT…): single-word text layers that follow one another (each starts at or
 * before the previous one ends + 0.25 s) in runs of 3 or more. Their short screen time is the point.
 */
function kineticWords(scene: Scene): Set<string> {
  const words = scene.layers
    .filter((l) => l.type === 'text' && isShown(l) && !/\s/.test(l.props.content.trim()) && l.props.content.trim().length > 0)
    .sort((a, b) => a.start - b.start);
  const out = new Set<string>();
  let run: Layer[] = [];
  const flush = () => {
    if (run.length >= 3) run.forEach((l) => out.add(l.id));
    run = [];
  };
  for (const l of words) {
    const prev = run.at(-1);
    if (prev && l.start > prev.start + prev.duration + 0.25) flush();
    run.push(l);
  }
  flush();
  return out;
}

function ruleText({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  const minSize = (H > W ? th.tinyPortrait : th.tinyLandscape) * H;
  const kinetic = new Map(project.scenes.map((sc) => [sc.id, kineticWords(sc)]));
  const series = cardSeries(project);
  each(project, (layer, scene, _si, li, at) => {
    if (layer.type !== 'text' || !isShown(layer)) return;
    const content = layer.props.content;
    const label = content.replace(/\s+/g, ' ').trim().slice(0, 32);
    const t0 = scene.start + layer.start;
    const rest = textRest(layer, scene, project.settings);
    const end = windowEnd(layer, scene);
    const restT = rest ? rest[0] : end / 2;
    const stable = rest ? rest[1] - rest[0] : 0;
    const ctx = { scene };
    const opacity = numAt(layer, 'opacity', restT, ctx);
    const { rect, matrix, layer: ev } = worldRect(layer, restT, scene, th.charWidth);
    const size = (ev.type === 'text' ? ev.props.fontSize : 0) * Math.hypot(matrix[2], matrix[3]);
    const mx = th.safeMargin * W;
    const my = th.safeMargin * H;
    // bigger than the FRAME (not just the safe area): a marquee / ghost word. A headline that only grazes the edges
    // is a fitting mistake, not decoration (QA wave 4: "SUA MARCA" at 1066 of 1080 px was waved through as info)
    const oversized = rect.x1 - rect.x0 > W || rect.y1 - rect.y0 > H;

    // contrast against the layer behind (opaque shape) or the video background
    const color = valueAt(layer, 'color', restT, ctx);
    const normalBlend = !layer.blendMode || layer.blendMode === 'normal';
    const bg = normalBlend && typeof color === 'string' ? backgroundBehind(project, scene, li, scene.start + layer.start + restT, rect, th.charWidth) : null;
    const ratio = bg && typeof color === 'string' ? contrastRatio(color, bg.color) : null;
    // decorative text (ghost word, marquee, tone-on-tone texture) is not meant to be read
    // a translucent color (#FF5C8A30) is as faint as a low opacity
    const ghost = opacity * (typeof color === 'string' && color.startsWith('#') ? hexToRgb(color)[3] : 1) < 0.35;
    // bigger than the frame AND travelling across it is a marquee; an opaque headline that is merely too big for the
    // frame is a fitting mistake (QA P2-28: "MOTIONLABS STUDIO" at x -242–1322 was waved through as info)
    const travels = (['x', 'y'] as const).some((k) => {
      const vals = (layer.keyframes[k] ?? []).map((f) => f.value).filter((v): v is number => typeof v === 'number');
      return (vals.length > 1 && Math.max(...vals) - Math.min(...vals) >= 0.2 * (k === 'x' ? W : H)) || !!layer.expressions?.[k];
    }) || (layer.motionPath?.points.length ?? 0) > 1 || (layer.keyframes['props.onPath.offset']?.length ?? 0) > 1;
    const marquee = oversized && travels;
    const decorative = ghost || marquee || (ratio !== null && ratio < 1.5 && size >= 0.08 * H);
    const why = ghost ? 'opacidade baixa' : marquee ? 'maior que o quadro e rolando (marquee)' : 'tom sobre tom, gigante (palavra-fantasma)';

    // reading-time
    const chars = content.replace(/\s+/g, '').length;
    const need = th.readBase + th.readPerChar * chars;
    // a word of a kinetic-type run is meant to flash by: still reported, as info
    const inRun = kinetic.get(scene.id)?.has(layer.id) ?? false;
    // a card of a quick series with the same layout (feature 1/2/3…): the viewer reads the pattern — info, not warn
    const inSeries = series.get(layer.id) ?? 0;
    if (chars && !decorative && stable + th.readSlack < need)
      issues.push({
        rule: 'reading-time',
        severity: inRun || inSeries ? 'info' : 'warn',
        path: at,
        layer: layer.name,
        time: r2(t0 + restT),
        message: (rest
          ? `"${label}" (${chars} caracteres) fica legível e parado ${r2(stable)} s; precisa de ~${r2(need)} s`
          : `"${label}" nunca fica legível e parado (entra e sai sem pausa)`) +
          (inRun ? ' — palavra de tipografia cinética em sequência, provavelmente intencional' : inSeries ? ` — card de uma sequência de ${inSeries} com o mesmo layout` : ''),
        // kinetic words: a longer hold is the wrong fix (wave 1 — it made the video static)
        fix: inRun
          ? 'Mantenha o corte rápido: repita a palavra/ideia no próximo beat (ou junte as palavras numa frase) em vez de alongar.'
          : `Ganhe ${r2(need - stable)} s: estenda a camada/cena, adiante o fim da entrada ou atrase a saída (ou encurte o texto).`,
      });

    // tiny-text: below ~3/4 of the minimum it is hard to read on a phone (warn); between that and the minimum it is
    // fine for secondary text — captions, footers, labels — but not for a headline (info)
    if (size > 0 && size < minSize && !decorative)
      issues.push(tinyText(size, minSize, `${at}.props.fontSize`, layer.name, r2(t0 + restT), label, '', microLabel(layer), false, leadText(scene, layer, restT, size, th.charWidth)));

    // text-out-of-frame / text-in-corner (box is an estimate)
    // text-out-of-frame: at the start of the rest AND at its end — a push-in on the title, a camera zoom (applied by
    // layerPose) or a slow scale grow are biggest at the end (the "Pauta" case: 88% of the width × 1.22 by the end)
    const overflow = (r: Rect, ex: number, ey: number) => Math.max(0, ex - r.x0, r.x1 - (W - ex), ey - r.y0, r.y1 - (H - ey));
    const lateT = Math.max(restT, (rest ? rest[1] : end) - 1 / 30);
    const lateBox = lateT > restT + 0.05 ? worldRect(layer, lateT, scene, th.charWidth).rect : rect;
    // only a box that GREW in place counts (push-in, zoom): a whip pan or a slide carries the text off on purpose
    const span = Math.max(rect.x1 - rect.x0, rect.y1 - rect.y0, 1);
    const grewInPlace =
      Math.hypot((lateBox.x0 + lateBox.x1) / 2 - (rect.x0 + rect.x1) / 2, (lateBox.y0 + lateBox.y1) / 2 - (rect.y0 + rect.y1) / 2) < 0.1 * span;
    // at the end of a slow push half the safe margin is enough (2.5%): grazing it is fine, crossing the edge is not
    const worstLate = grewInPlace && overflow(lateBox, mx / 2, my / 2) > 0 && overflow(lateBox, mx / 2, my / 2) >= overflow(rect, mx, my);
    const box = worstLate ? lateBox : rect;
    const out = worstLate || rect.x0 < mx || rect.x1 > W - mx || rect.y0 < my || rect.y1 > H - my;
    if (out)
      issues.push({
        rule: 'text-out-of-frame',
        severity: decorative ? 'info' : 'warn',
        path: at,
        layer: layer.name,
        time: r2(t0 + (worstLate ? lateT : restT)),
        message:
          `"${label}" ${worstLate ? `no fim do movimento (push/zoom da câmera) chega a menos de ${(th.safeMargin * 50).toFixed(1).replace('.', ',')}% da borda` : `em repouso sai da área segura (${th.safeMargin * 100}%)`}: caixa estimada x ${Math.round(box.x0)}–${Math.round(box.x1)}, ` +
          `y ${Math.round(box.y0)}–${Math.round(box.y1)} num quadro ${W}×${H}` +
          (decorative ? ` — decorativo (${why}), provavelmente intencional` : ''),
        fix: decorative
          ? 'Se não for intencional, reduza fontSize ou quebre a linha (\\n).'
          : `${worstLate ? 'Diminua o push/zoom (scale final ≤ 1,05) ou o título; ' : ''}Use fit no texto (props.fit: true — encolhe até caber, mesmo se o texto mudar), reduza fontSize ou reposicione (x/y) para caber com margem de ${th.safeMargin * 100}%. A largura vem das métricas da fonte (fontes embutidas; outras: ${th.charWidth} × fontSize por caractere): confira em render_stills.`,
      });
    else {
      const cx = (rect.x0 + rect.x1) / 2;
      const cy = (rect.y0 + rect.y1) / 2;
      const z = th.cornerZone;
      if ((cx < z * W || cx > (1 - z) * W) && (cy < z * H || cy > (1 - z) * H) && !decorative)
        issues.push({
          rule: 'text-in-corner',
          severity: 'warn',
          path: at,
          layer: layer.name,
          time: r2(t0 + restT),
          message: `"${label}" está num canto do quadro (centro em ${Math.round(cx)}, ${Math.round(cy)})`,
          fix: 'Cantos ficam sob a interface das redes e longe do olhar: traga para o terço central, a menos que seja assinatura/handle.',
        });
    }

    if (!bg || ratio === null || ratio >= th.contrast || typeof color !== 'string') return;
    const options = ['#ffffff', '#111111'].map((c) => ({ c, r: contrastRatio(c, bg.color) })).sort((a, b) => b.r - a.r);
    issues.push({
      rule: 'contrast',
      severity: decorative ? 'info' : 'warn',
      path: `${at}.props.color`,
      layer: layer.name,
      time: r2(t0 + restT),
      message:
        `"${label}" ${color} sobre ${bg.from} ${bg.color}: contraste ${ratio.toFixed(1)}:1 (mínimo ${th.contrast}:1)` +
        (decorative ? ` — decorativo (${why})` : ''),
      fix: decorative ? 'Ok se for textura de fundo; se precisa ser lido, aumente o contraste.' : `Escureça/clareie o texto ou o fundo; ex.: texto ${options[0].c} dá ${options[0].r.toFixed(1)}:1.`,
    });
  });

  // text inside compositions, at the size it is drawn (comp layer size × its scale, through nested comps)
  const seen = new Set<string>();
  const walk = (compId: string, factor: number, t0: number, via: string, depth: number, device = false) => {
    const ci = project.comps.findIndex((c) => c.id === compId);
    const comp = project.comps[ci];
    if (!comp || depth > 6) return;
    comp.layers.forEach((l, li) => {
      if (!isShown(l)) return;
      const scale = Math.abs(numAt(l, 'scale', l.duration / 2, {}) * numAt(l, 'scaleY', l.duration / 2, {}));
      if (l.type === 'comp') {
        walk(l.props.compId, factor * scale * (l.props.width / Math.max(1, project.comps.find((c) => c.id === l.props.compId)?.width ?? l.props.width)), t0, `${via} › "${l.name}"`, depth + 1, device || deviceScreen(project, l.props.compId, l.name));
        return;
      }
      if (l.type !== 'text' || numAt(l, 'opacity', l.duration / 2, {}) < 0.35) return;
      const size = l.props.fontSize * scale * factor;
      const path = `comps[${ci}].layers[${li}].props.fontSize`;
      if (size <= 0 || size >= minSize || seen.has(path)) return;
      seen.add(path);
      const label = l.props.content.replace(/\s+/g, ' ').trim().slice(0, 32);
      issues.push(tinyText(size, minSize, path, l.name, r2(t0), label, `dentro de ${via} (desenhada a ${Math.round(factor * 100)}%)`, microLabel(l), device));
    });
  };
  each(project, (layer, scene) => {
    if (layer.type !== 'comp' || !isShown(layer)) return;
    const comp = project.comps.find((c) => c.id === layer.props.compId);
    if (!comp) return;
    const mid = layer.duration / 2;
    const { matrix } = worldRect(layer, mid, scene, th.charWidth);
    const factor = (layer.props.width / comp.width) * Math.hypot(matrix[2], matrix[3]);
    walk(comp.id, factor, scene.start + layer.start + mid, `"${layer.name}"`, 0, deviceScreen(project, comp.id, layer.name));
  });
}

/** warn below 75% of the minimum (hard to read anywhere), info up to the minimum (ok for secondary text). */
/** below this many px on screen a micro-label is unreadable too */
const MICRO_LABEL_MIN = 26;

/**
 * An identity micro-label: short (≤ 28 characters), in ALL CAPS with tracking (≥ 0.05 em) or in a monospace font —
 * the "NOVO APP · COFRINHO" kind of detail the blind evaluator praised as identity (wave 4), not a message to read.
 */
function microLabel(layer: Layer): boolean | 'long' {
  if (layer.type !== 'text') return false;
  const text = layer.props.content.trim();
  if (!text || text.includes('\n')) return false;
  const caps = /\p{L}/u.test(text) && text === text.toUpperCase();
  const tracked = layer.props.letterSpacing >= 0.05 * layer.props.fontSize;
  const mono = /mono/i.test(layer.props.fontFamily);
  if (!((caps && tracked) || mono)) return false;
  // the style of a micro-label but longer than one reads as a detail: the fix is to shorten it, not to grow it
  return [...text].length > 28 ? 'long' : true;
}

/**
 * A composition drawn as a device screen (an app mockup): the comp a component shows as its screen (`screenComp` of
 * phone-frame / phone-hand…), or a comp named like a screen. Its small UI text is texture, not the message.
 */
function deviceScreen(project: Project, compId: string, layerName = ''): boolean {
  const comp = project.comps.find((c) => c.id === compId);
  if (/\b(tela|screen|mockup|celular|phone|app)\b/i.test(`${layerName} ${comp?.name ?? ''}`)) return true;
  const shown = (layers: Layer[]) =>
    layers.some((l) => l.type === 'component' && Object.entries(l.props.params ?? {}).some(([k, v]) => /screen/i.test(k) && v === compId));
  return shown(project.scenes.flatMap((s) => s.layers)) || shown(project.comps.flatMap((c) => c.layers));
}

/**
 * Supporting text (QA saas round 2: the line under a feature card's title was told to reach the headline's 58 px): a
 * text shown with another, ≥ 1.4× bigger on screen, in the same scene — the title it supports. Returns that title.
 */
function leadText(scene: Scene, layer: Layer, lt: number, size: number, charWidth: number): string | null {
  const t = layer.start + lt;
  for (const l of scene.layers) {
    if (l === layer || l.type !== 'text' || !isShown(l)) continue;
    const ot = t - l.start;
    if (ot < 0 || ot >= windowEnd(l, scene) || numAt(l, 'opacity', ot, { scene }) < 0.5) continue;
    const { matrix, layer: ev } = worldRect(l, ot, scene, charWidth);
    if (ev.type === 'text' && ev.props.fontSize * Math.hypot(matrix[2], matrix[3]) >= 1.4 * size) return l.name;
  }
  return null;
}

/** supporting text (under a bigger title): hard to read below 70% of the format's minimum, fine from ~77% (≈ 40 / 44 px in 9:16) */
const SUPPORT_HARD = 0.7;
const SUPPORT_OK = 0.77;

function tinyText(size: number, minSize: number, path: string, layer: string, time: number, label: string, where = '', micro: boolean | 'long' = false, ui = false, lead: string | null = null): LintIssue {
  const hard = minSize * (lead ? SUPPORT_HARD : 0.75);
  const px = Math.round(size);
  if (lead && !micro)
    return size < hard
      ? {
          rule: 'tiny-text', severity: 'warn', path, layer, time,
          message: `"${label}" tem ${px} px na tela${where ? ` ${where}` : ''}: texto de apoio (sob "${lead}") ilegível no celular — apoio pede ~${Math.ceil(minSize * SUPPORT_OK)} px; a mensagem principal, ~${Math.round(minSize)}`,
          fix: `Use fontSize que dê ≥ ${Math.ceil(minSize * SUPPORT_OK)} px na tela (texto de apoio; o título fica ≥ ${Math.ceil(minSize)} px), ou encurte a linha.`,
        }
      : {
          rule: 'tiny-text', severity: 'info', path, layer, time,
          message: `"${label}" tem ${px} px na tela${where ? ` ${where}` : ''}: ok como texto de apoio (sob "${lead}"); pequeno se for a mensagem principal (~${Math.round(minSize)} px)`,
          fix: `Se é o que o espectador precisa ler, use ≥ ${Math.ceil(minSize)} px na tela; como apoio, ≥ ${Math.ceil(minSize * SUPPORT_OK)} px basta.`,
        };
  if (ui)
    return {
      rule: 'tiny-text', severity: 'info', path, layer, time,
      message: `"${label}" tem ${px} px na tela ${where}: detalhe de interface — ok como textura; a mensagem vai fora, grande`,
      fix: 'Se o espectador precisa ler isso, repita a mensagem fora da tela do aparelho, em texto grande.',
    };
  if (micro === 'long' && size >= MICRO_LABEL_MIN)
    return {
      rule: 'tiny-text', severity: 'warn', path, layer, time,
      message: `"${label}" tem ${px} px na tela${where ? ` ${where}` : ''}: estilo de micro-rótulo, mas longo demais (até 28 caracteres leem como detalhe)`,
      fix: 'Encurte para até 28 caracteres (corte palavras, abrevie) — aumentar a fonte desfaz o estilo de micro-rótulo.',
    };
  if (micro === true && size >= MICRO_LABEL_MIN)
    return {
      rule: 'tiny-text', severity: 'info', path, layer, time,
      message: `"${label}" tem ${px} px na tela${where ? ` ${where}` : ''}: micro-rótulo de identidade — ok como detalhe, não como mensagem`,
      fix: `Se ele carrega informação que o espectador precisa ler, use ≥ ${Math.ceil(minSize)} px na tela; como rótulo de marca, pode ficar.`,
    };
  return size < hard
    ? {
        rule: 'tiny-text', severity: 'warn', path, layer, time,
        message: `"${label}" tem ${px} px na tela${where ? ` ${where}` : ''} — ilegível no celular (mínimo ~${Math.round(minSize)} px neste formato; nunca abaixo de ~${Math.round(hard)})`,
        fix: `Use fontSize que dê ≥ ${Math.ceil(minSize)} px na tela (ou aumente scale).`,
      }
    : {
        rule: 'tiny-text', severity: 'info', path, layer, time,
        message: `"${label}" tem ${px} px na tela${where ? ` ${where}` : ''}: ok para texto secundário (legenda, rodapé, rótulo), pequeno para título ou frase principal (~${Math.round(minSize)} px)`,
        fix: `Se é o texto principal, use ≥ ${Math.ceil(minSize)} px na tela.`,
      };
}

/** Color right behind a text box: the top-most opaque shape below it covering its center, else settings.background. */
/**
 * Color a full-frame procedural shows at (x, y) — undefined when it is not a background (does not cover the frame,
 * or is a sparse drawing), null when it is one but its color cannot be computed from its params.
 * bg.gradient-noise: linear (angle + drift·t, 0° = left→right, y down) or radial stops, uniform; noise is neutral.
 */
function proceduralBackground(project: Project, l: Extract<Layer, { type: 'procedural' }>, lt: number, x: number, y: number, scene: Scene, charWidth: number): string | null | undefined {
  const { width: W, height: H } = project.settings;
  const { rect } = worldRect(l, lt, scene, charWidth);
  const covered = (Math.min(W, rect.x1) - Math.max(0, rect.x0)) * (Math.min(H, rect.y1) - Math.max(0, rect.y0));
  if (covered < 0.9 * W * H || x < rect.x0 || x > rect.x1 || y < rect.y0 || y > rect.y1) return undefined;
  if (numAt(l, 'opacity', lt, { scene }) < 0.9 || (l.blendMode && l.blendMode !== 'normal')) return undefined;
  const spec = BUILTIN_PROCEDURALS[l.props.fn]?.params ?? {};
  const param = (k: string) => (l.props.params as Record<string, unknown> | undefined)?.[k] ?? (spec[k] as { default?: unknown } | undefined)?.default;
  const colors = param('colors');
  const isBg = /^(bg|gradient)\./.test(l.props.fn);
  if (!Array.isArray(colors) || !colors.length || !colors.every((c) => typeof c === 'string')) return isBg ? null : undefined;
  const stops = colors as string[];
  if (l.props.fn !== 'bg.gradient-noise') return isBg ? averageColor(stops) : undefined;
  // the point in the layer's own area (w×h, origin top-left of its box)
  const w = l.props.width;
  const h = l.props.height;
  const px = x - (l.x - w / 2);
  const py = y - (l.y - h / 2);
  let g: number;
  if (param('type') === 'radial') g = Math.hypot(px - w / 2, py - h / 2) / (Math.hypot(w, h) / 2);
  else {
    // the procedural's own time (what drift uses): the remap when keyframed, else layer time × speed
    const t = l.keyframes['props.time']?.length ? numAt(l, 'props.time', lt, { scene }) : lt * Math.abs(l.props.speed);
    const a = ((Number(param('angle') ?? 135) + Number(param('drift') ?? 0) * t) * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    g = ((px - w / 2) * dx + (py - h / 2) * dy) / (Math.abs(dx) * w + Math.abs(dy) * h) + 0.5;
  }
  g = Math.min(1, Math.max(0, g)) * (stops.length - 1);
  const s = Math.min(stops.length - 2, Math.floor(g));
  return stops.length === 1 ? stops[0] : lerpColor(stops[s], stops[s + 1], g - s);
}

function averageColor(list: string[]): string {
  const rgb = list.map((c) => hexToRgb(c));
  const avg = (k: number) => Math.round(rgb.reduce((a, c) => a + c[k], 0) / rgb.length);
  return `#${[avg(0), avg(1), avg(2)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function backgroundBehind(project: Project, scene: Scene, li: number, sceneLocalT: number, text: Rect, charWidth: number) {
  const behind = layerBehind(project, scene, li, sceneLocalT, text, charWidth);
  // null: something behind cannot be judged from JSON (a photo, a precomp) — not "nothing behind"
  return behind === undefined ? { color: project.settings.background, from: 'o fundo do vídeo' } : behind;
}

/** the opaque layer right behind a text box (as backgroundBehind); undefined when nothing in this scene is behind it */
function layerBehind(project: Project, scene: Scene, li: number, sceneLocalT: number, text: Rect, charWidth: number): { color: string; from: string } | null | undefined {
  const cx = (text.x0 + text.x1) / 2;
  const cy = (text.y0 + text.y1) / 2;
  const t = sceneLocalT - scene.start;
  // text cut by a track matte shows only over its source: that shape is what it is read against
  const self = scene.layers[li];
  if (self?.matte) {
    const src = scene.layers.find((l) => l.id === self.matte!.layer);
    if (!src || src.type !== 'shape') return null;
    const st = t - src.start;
    const c = valueAt(src, 'color', st, { scene });
    if (!src.visible || self.matte.mode !== 'alpha' || typeof c !== 'string' || hexToRgb(c)[3] < 0.9) return null;
    return { color: c, from: `"${src.name}" (matte)` };
  }
  for (let i = li - 1; i >= 0; i--) {
    const l = scene.layers[i];
    const lt = t - l.start;
    if (!l.visible || lt < 0 || lt >= l.duration || l.type === 'text' || l.type === 'null' || l.type === 'cursor') continue;
    if (l.type === 'procedural') {
      // generated backgrounds (a gradient under everything) have a color at the text's point; particles, fields and
      // other sparse drawings are not a background (look further down); an unknown full-frame one cannot be judged
      const g = proceduralBackground(project, l, lt, cx, cy, scene, charWidth);
      if (g === undefined) continue;
      if (g === null) return null;
      return { color: g, from: `"${l.name}"` };
    }
    const { rect } = worldRect(l, lt, scene, charWidth);
    if (cx < rect.x0 || cx > rect.x1 || cy < rect.y0 || cy > rect.y1) continue;
    if (numAt(l, 'opacity', lt, { scene }) < 0.9 || (l.blendMode && l.blendMode !== 'normal')) continue;
    // photos, illustrations, precomps and components behind: cannot judge from JSON
    if (l.type === 'image' || l.type === 'video' || l.type === 'vector' || l.type === 'comp' || l.type === 'component') return null;
    const c = valueAt(l, 'color', lt, { scene });
    if (typeof c !== 'string' || hexToRgb(c)[3] < 0.9) continue;
    return { color: c, from: `"${l.name}"` };
  }
  return undefined;
}

/**
 * contrast of the text a component draws (QA app round 2: the countdown's white unit labels at 70% over a pink
 * background): each text of the instance at rest, against what is behind it inside the component (its cards), else
 * what is behind the instance in the scene — its opacity mixed into its color, as it is seen.
 */
function ruleComponentContrast({ project, th, issues }: Ctx) {
  project.scenes.forEach((sc, si) =>
    sc.layers.forEach((layer, li) => {
      if (layer.type !== 'component' || !isShown(layer)) return;
      const mod = resolveComponent(project, layer.props.ref);
      if (!mod) return;
      let comp;
      try {
        comp = expandComponent(mod, layer.props.ref, layer.props.params as Record<string, unknown>, { duration: layer.duration });
      } catch {
        return;
      }
      const lt = windowEnd(layer, sc) / 2;
      if (numAt(layer, 'opacity', lt, { scene: sc }) < 0.5) return;
      const c = componentTime(mod, layer.duration, lt);
      const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
      const ev = evaluatedLayer(layer, lt, { scene: sc });
      const w = ev.type === 'component' ? ev.props.width : layer.props.width;
      const h = ev.type === 'component' ? ev.props.height : layer.props.height;
      const { matrix } = worldRect(layer, lt, sc, th.charWidth);
      const sx = w / comp.width;
      const sy = h / comp.height;
      const toFrame = (x: number, y: number) => apply(matrix, -layer.anchorX * w + x * sx, -layer.anchorY * h + y * sy);
      const seen = new Set<string>();
      comp.layers.forEach((t, ti) => {
        if (t.type !== 'text' || !isShown(t)) return;
        const tt = c - t.start;
        if (tt < 0 || tt >= windowEnd(t, inner)) return;
        const op = numAt(t, 'opacity', tt, { scene: inner });
        const color = valueAt(t, 'color', tt, { scene: inner });
        if (op < 0.35 || typeof color !== 'string' || !color.startsWith('#') || hexToRgb(color)[3] < 0.35) return;
        const r = worldRect(t, tt, inner, th.charWidth).rect;
        const pts = [toFrame(r.x0, r.y0), toFrame(r.x1, r.y0), toFrame(r.x1, r.y1), toFrame(r.x0, r.y1)];
        const fr = { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) };
        const own = layerBehind(project, inner, ti, c, r, th.charWidth);
        if (own === null) return;
        const bg = own ?? backgroundBehind(project, sc, li, sc.start + layer.start + lt, fr, th.charWidth);
        if (!bg) return;
        const seenAs = lerpColor(bg.color, color.slice(0, 7), op * hexToRgb(color)[3]);
        const ratio = contrastRatio(seenAs, bg.color);
        if (ratio >= th.contrast) return;
        const key = `${color}|${bg.color}`;
        if (seen.has(key)) return;
        seen.add(key);
        const label = t.props.content.replace(/\s+/g, ' ').trim().slice(0, 32);
        const options = ['#ffffff', '#111111'].map((x) => ({ x, r: contrastRatio(x, bg.color) })).sort((a, b) => b.r - a.r);
        // over the component's own shapes it is the component's color pairing (info); over the scene it is how it was placed
        issues.push({
          rule: 'contrast', severity: own ? 'info' : 'warn', path: `scenes[${si}].layers[${li}].props.params`, layer: layer.name, time: r2(sc.start + layer.start + lt),
          message: `"${label}" do componente ${layer.props.ref} (${color}${op < 1 ? ` a ${Math.round(op * 100)}%` : ''}) sobre ${own ? `${bg.from} do componente` : bg.from} ${bg.color}: contraste ${ratio.toFixed(1)}:1 (mínimo ${th.contrast}:1)`,
          fix: `Mude a cor do texto nos params do componente (ou o fundo atrás dele): ex. ${options[0].x} dá ${options[0].r.toFixed(1)}:1.`,
        });
      });
    }),
  );
}

function ruleCrossfade({ project, issues }: Ctx) {
  const { width: W, height: H, fps } = project.settings;
  project.scenes.slice(0, -1).forEach((sc, si) => {
    const li = sc.layers.length - 1;
    const top = sc.layers[li];
    if (!top || !isShown(top) || (top.type !== 'shape' && top.type !== 'image')) return;
    if (top.start + top.duration < sc.duration - 1 / fps) return;
    const keys = Object.keys(top.keyframes).map(canonicalPath);
    if (!keys.length || keys.some((k) => k !== 'opacity') || top.motionPath || Object.keys(top.expressions ?? {}).length) return;
    const { rect } = worldRect(top, windowEnd(top, sc) - 1 / fps, sc, 0.58);
    if (rect.x0 > 1 || rect.y0 > 1 || rect.x1 < W - 1 || rect.y1 < H - 1) return;
    issues.push({
      rule: 'crossfade-only',
      severity: 'info',
      path: `scenes[${si}].layers[${li}]`,
      layer: top.name,
      time: r2(sc.start + top.start),
      message: `transição da cena ${si + 1} para ${si + 2} só por opacidade (fade)`,
      fix: 'Prefira uma cobertura com movimento: círculo (transitions.circle), barra (transitions.bar), painel/onda ou um morph de elemento.',
    });
  });
}

/** Render cost: big blurs on big layers, many echoes, motion blur on many (or still) layers. */
function ruleHeavyEffects({ project, th, issues }: Ctx) {
  const { width: W, height: H, motionBlurSamples: samples = 8 } = project.settings;
  const blurred: { at: string; layer: Layer; t: number }[] = [];
  each(project, (layer, scene, _si, _li, at) => {
    if (!isShown(layer)) return;
    const t0 = scene.start + layer.start;
    const mid = windowEnd(layer, scene) / 2;
    const { rect } = worldRect(layer, mid, scene, th.charWidth);
    const area = (Math.max(0, rect.x1 - rect.x0) * Math.max(0, rect.y1 - rect.y0)) / (W * H);
    const large = area >= th.largeLayer;
    (layer.effects ?? []).forEach((e, ei) => {
      if (e.hidden) return;
      // the largest value the radius-like field reaches (keyframes included)
      const field = e.type === 'blur' || e.type === 'glow' ? 'radius' : e.type === 'dropShadow' ? 'softness' : null;
      if (field && large) {
        const kfs = layer.keyframes[`effects.${e.name}.${field}`] ?? [];
        const peak = Math.max((e as Record<string, unknown>)[field] as number, ...kfs.map((k) => (typeof k.value === 'number' ? k.value : 0)));
        if (peak > th.heavyBlur)
          issues.push({
            rule: 'heavy-effects',
            severity: e.type === 'blur' ? 'warn' : 'info',
            path: `${at}.effects[${ei}]`,
            layer: layer.name,
            time: r2(t0),
            message: `${e.type} "${e.name}" chega a ${Math.round(peak)} px numa camada que cobre ${Math.round(area * 100)}% do quadro — render lento`,
            fix: `Mantenha ${field} ≤ ${th.heavyBlur} px em camadas grandes (desfoque de fundo: reduza a camada ou use uma imagem já desfocada).`,
          });
      }
      if (e.type === 'echo' && e.count > 10)
        issues.push({
          rule: 'heavy-effects',
          severity: 'info',
          path: `${at}.effects[${ei}]`,
          layer: layer.name,
          time: r2(t0),
          message: `echo "${e.name}" desenha a camada ${e.count + 1}× por frame${layer.motionBlur ? ` (× ${samples} amostras de motion blur)` : ''}`,
          fix: 'Use 4–8 cópias; acima disso o rastro quase não muda e o render pesa.',
        });
    });
    if (layer.motionBlur) {
      blurred.push({ at, layer, t: t0 });
      const c = layerChanges(layer, scene, project.settings, true);
      if (!c.main.length && !c.ambient.length)
        issues.push({
          rule: 'heavy-effects',
          severity: 'info',
          path: `${at}.motionBlur`,
          layer: layer.name,
          time: r2(t0),
          message: 'motion blur numa camada que não se move: só custo de render',
          fix: 'Tire motionBlur desta camada.',
        });
    }
  });
  if (blurred.length >= th.motionBlurLayers && samples >= 8)
    issues.push({
      rule: 'heavy-effects',
      severity: 'warn',
      path: 'settings.motionBlurSamples',
      time: r2(Math.min(...blurred.map((b) => b.t))),
      message: `${blurred.length} camadas com motion blur a ${samples} amostras: cada uma é desenhada ${samples}× por frame`,
      fix: 'Ligue motionBlur só no que se move rápido (entradas, whips, quedas) ou reduza settings.motionBlurSamples para 6.',
    });
  else if (blurred.length && samples > 16)
    issues.push({
      rule: 'heavy-effects',
      severity: 'info',
      path: 'settings.motionBlurSamples',
      message: `motionBlurSamples = ${samples}: acima de 16 quase não melhora e deixa o render mais lento`,
      fix: 'Use 8–12.',
    });
}

/** A track-matte source is usually meant to be invisible (in After Effects it is hidden automatically). */
function ruleMatteSource({ project, issues }: Ctx) {
  each(project, (layer, scene, _si, _li, at) => {
    if (!layer.matte || !layer.visible) return;
    const li = scene.layers.findIndex((l) => l.id === layer.matte!.layer);
    const src = scene.layers[li];
    if (!src || !isShown(src)) return;
    issues.push({
      rule: 'matte-source-visible',
      severity: 'info',
      path: `scenes[${project.scenes.indexOf(scene)}].layers[${li}].visible`,
      layer: src.name,
      time: r2(scene.start + src.start),
      message: `"${src.name}" é matte de "${layer.name}" (${at}) e também aparece no vídeo`,
      fix: `Se ela só serve de recorte, use visible: false em "${src.name}".`,
    });
  });
}

/**
 * Video layers: a time remap that leaves the clip (the frame freezes at the end/start without anyone asking) and
 * audio that cannot go into the export (remapped, or inside a composition) — never silently.
 */
function ruleVideo({ project, issues }: Ctx) {
  const fps = project.settings.fps;
  project.scenes.forEach((scene, si) =>
    scene.layers.forEach((layer, li) => {
      if (layer.type !== 'video' || !layer.visible) return;
      const asset = project.assets.find((a) => a.id === layer.props.assetId);
      const remap = layer.keyframes['props.time'];
      if (!asset?.duration || !remap?.length) return;
      // sample the remap frame by frame: where does it ask for a time outside [0, clip length]?
      let first: number | null = null;
      let last = 0;
      for (let f = 0; f * (1 / fps) < layer.duration; f++) {
        const t = f / fps;
        const v = numAt(layer, 'props.time', t, { scene });
        if (v > asset.duration + 1 / fps || v < -1e-6) {
          first ??= t;
          last = t;
        }
      }
      if (first === null) return;
      issues.push({
        rule: 'video', severity: 'warn', path: `scenes[${si}].layers[${li}].keyframes.props.time`, layer: layer.name, time: r2(scene.start + layer.start + first),
        message: `o tempo remapeado passa do fim do vídeo (${asset.duration} s) entre ${r2(scene.start + layer.start + first)} e ${r2(scene.start + layer.start + last)} s: a imagem fica parada no último frame`,
        fix: `Mantenha os valores de props.time entre 0 e ${asset.duration} (ou encurte a camada).`,
      });
    }),
  );
  for (const s of videoAudioSkipped(project))
    issues.push({
      rule: 'video', severity: 'warn', path: s.where, layer: s.layer.name, time: 0, message: s.message,
      fix: 'Se o áudio do clipe não importa, marque muted: true; para ouvi-lo, tire o time remap (use playbackRate) ou leve o vídeo para a cena.',
    });
}

/**
 * Layers that never show anything: a procedural whose own `delay` param (chart.bars and friends) starts after the
 * procedural time the layer reaches (duration × speed).
 */
function ruleNeverVisible({ project, issues }: Ctx) {
  each(project, (layer, scene, _si, _li, at) => {
    if (layer.type !== 'procedural' || !isShown(layer) || layer.keyframes['props.time']?.length) return;
    const delay = (layer.props.params as Record<string, unknown> | undefined)?.delay;
    const reach = layer.duration * Math.abs(layer.props.speed);
    if (typeof delay !== 'number' || delay < reach) return;
    issues.push({
      rule: 'never-visible', severity: 'warn', path: `${at}.props.params.delay`, layer: layer.name, time: r2(scene.start + layer.start),
      message: `"${layer.name}" (${layer.props.fn}) nunca aparece: delay ${delay} s, mas a camada só chega a ${r2(reach)} s do procedural`,
      fix: `Diminua params.delay (abaixo de ${r2(reach)}) ou alongue a camada.`,
    });
  });
}

/** layer-local [from, to] and salience: about how much of the frame (0–1) changes while it happens */
/** [from, to, salience, slow]: `slow` marks a deliberate slow move counted fully (a push-in) — alive, but not an event */
type Motion = [number, number, number, boolean?];

/**
 * Short-form pacing (blind test, wave 1: "static holds"). In videos up to 30 s or vertical ones, a stretch of 1.2 s or
 * more where nothing relevant moves is a warning; the final 0.8 s may hold. "Relevant" is weighted by AREA (wave 4):
 * each change counts as the part of the frame it changes (the layer's box × how much of it changes), and the frame
 * is moving while those add up to `pacingSalience` (default 0.035, calibrated on the blind-test videos) — a thin trend line drawing in, a 6% pulse on a number, a small
 * icon drifting do not keep a frame alive. Slow drifts on backgrounds and ghost layers do not count.
 */
function rulePacing({ project, th, issues }: Ctx) {
  const { durationSec: D, width: W, height: H } = project.settings;
  if (!(D <= 30 || H > W)) return;
  const motions: Motion[] = pacingMotions(project, th.charWidth).map((m) => [m.from, m.to, m.salience]);
  const limit = D - 0.8;
  const STEP = 1 / 30;
  const moving = (t: number) => {
    let sum = 0;
    for (const [a, b, w] of motions) if (a - STEP / 2 <= t && t <= b + STEP / 2 && (sum += w) >= th.pacingSalience) return true;
    return false;
  };
  const holds: Interval[] = [];
  let from: number | null = null;
  const steps = Math.floor(limit / STEP);
  for (let i = 0; i <= steps; i++) {
    const t = i * STEP;
    if (!moving(t)) from ??= t;
    else if (from !== null) {
      holds.push([from, t]);
      from = null;
    }
  }
  // a final stillness the author asked for (a countdown with `hold` keeping its "JÁ!" to the end, QA R-25) is the
  // ending's business: static-ending judges it
  if (from !== null && !authoredHold(project, limit)) holds.push([from, limit]);
  for (const [a, b] of holds) {
    if (b - a < 1.2) continue;
    issues.push({
      rule: 'pacing', severity: 'warn',
      path: `scenes[${Math.max(0, project.scenes.findIndex((sc) => a < sc.start + sc.duration - 1e-6))}]`, time: r2(a),
      message: `trecho parado de ${r2(b - a)} s entre ${fmt(a)} e ${fmt(b)}: em vídeos curtos/Reels, mantenha algo em movimento (movimentos pequenos — menos de ~3,5% da tela mudando — não contam)`,
      fix: 'Traga a entrada da próxima peça para mais cedo, mova a câmera (push-in lento), anime a escala do título ou corte esse trecho.',
    });
  }
}

/** a component told to hold its last state (`hold: true`, the countdown's) is on screen at project time `t` */
function authoredHold(project: Project, t: number): boolean {
  return project.scenes.some((sc) => {
    const st = t - sc.start;
    if (st < 0 || st >= sc.duration) return false;
    return sc.layers.some((l) => {
      if (l.type !== 'component' || !isShown(l) || (l.props.params as Record<string, unknown> | undefined)?.hold !== true) return false;
      const lt = st - l.start;
      return lt >= 0 && lt < windowEnd(l, sc);
    });
  });
}

/** Every change pacing weighs, in project time, with its salience and the layer it comes from (also for debugging a hold). */
export function pacingMotions(project: Project, charWidth = DEFAULT_THRESHOLDS.charWidth): { from: number; to: number; salience: number; layer: string; kind: string; slow?: boolean }[] {
  const { width: W, height: H } = project.settings;
  const out: { from: number; to: number; salience: number; layer: string; kind: string; slow?: boolean }[] = [];
  project.scenes.forEach((sc, si) => {
    if (si > 0) out.push({ from: sc.start, to: sc.start, salience: 1, layer: `corte → ${sc.name}`, kind: 'cut' });
    for (const layer of sc.layers) {
      if (layer.type === 'null') {
        for (const [a, b, w, slow] of groupMotion(layer, sc, project.settings, charWidth)) out.push({ from: sc.start + layer.start + a, to: sc.start + layer.start + b, salience: w, layer: layer.name, kind: 'null', slow });
        continue;
      }
      if (!isShown(layer)) continue;
      const s = sc.start + layer.start;
      const end = windowEnd(layer, sc);
      const background = layer.type !== 'camera' && coversFrame(layer, sc, charWidth, W, H);
      // what the layer is (procedurals: with their function — particles are sparse dots, not a moving frame)
      const kind = layer.type === 'procedural' ? `procedural:${layer.props.fn}` : layer.type;
      for (const [a, b, w, slow] of pacingMotion(project, layer, sc, project.settings, background, charWidth))
        if (a <= end && w > 0) out.push({ from: s + Math.min(a, end), to: s + Math.min(b, end), salience: w, layer: layer.name, kind, slow });
    }
  });
  return out;
}

/**
 * A null moving its children together (a push on a whole group): its slow moves count fully when the children it
 * carries cover ≥ 5% of the frame — the same rule as a push-in on one sizable layer. (Its fast moves already show in
 * the children's own geometry.)
 */
function groupMotion(nul: Layer, sc: Scene, frame: Frame, charWidth: number): Motion[] {
  const kids = sc.layers.filter((l) => l.parent === nul.id && l.type !== 'null' && isShown(l));
  if (!kids.length) return [];
  const F = frame.width * frame.height;
  const covered = kids.reduce((sum, k) => sum + rectArea(clipRect(worldRect(k, windowEnd(k, sc) / 2, sc, charWidth).rect, frame)) / F, 0);
  if (covered < 0.05) return [];
  const end = windowEnd(nul, sc);
  const out: Motion[] = [];
  for (const [path, kfs] of Object.entries(nul.keyframes))
    if (GEO_PATH.test(canonicalPath(path))) for (const [a, b] of keyframeIntervals(path, kfs, frame).slow) if (a < end) out.push([a, Math.min(b, end), 1, true]);
  return out;
}

/** how much of the layer's box a keyframed change alters (0–1): a move by its size, a scale by its area, a fade by its depth */
function changeIntensity(path: string, a: number | string, b: number | string, box: { w: number; h: number }): number {
  if (typeof a !== 'number' || typeof b !== 'number') return 0.5;
  const p = canonicalPath(path);
  const d = Math.abs(b - a);
  if (p === 'x' || p === 'anchorX') return Math.min(1, d / Math.max(1, box.w));
  if (p === 'y' || p === 'anchorY') return Math.min(1, d / Math.max(1, box.h));
  if (p === 'rotation') return Math.min(1, d / 30);
  if (p === 'opacity') return Math.min(1, d);
  if (p.startsWith('scale') || p === 'zoom') {
    const lo = Math.min(Math.abs(a), Math.abs(b));
    const hi = Math.max(Math.abs(a), Math.abs(b));
    if (hi <= 0) return 0;
    return p === 'scale' || p === 'zoom' ? 1 - (lo / hi) ** 2 : 1 - lo / hi;
  }
  return 1;
}

/** seconds ahead each sample looks for change: about what the eye integrates as "it moved" */
const CHANGE_WINDOW = 0.25;
/** geometry sampling step (s) */
const GEO_STEP = 1 / 15;
/** keyframed paths whose change the box geometry (and opacity) measures directly */
const GEO_PATH = /^(x|y|scale|scaleX|scaleY|rotation|anchorX|anchorY|opacity|skewX|skewY)$/;

const clipRect = (r: Rect, frame: Frame): Rect => ({
  x0: Math.max(0, r.x0), y0: Math.max(0, r.y0), x1: Math.min(frame.width, Math.max(0, r.x1)), y1: Math.min(frame.height, Math.max(0, r.y1)),
});
const rectArea = (r: Rect) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
const overlap = (p: Rect, q: Rect) => rectArea({ x0: Math.max(p.x0, q.x0), y0: Math.max(p.y0, q.y0), x1: Math.min(p.x1, q.x1), y1: Math.min(p.y1, q.y1) });

/** the color's alpha (#rrggbbaa / #rgba), 1 otherwise: a translucent fill changes the picture that much less */
function colorAlpha(layer: Layer, lt: number, sc: Scene): number {
  const c = 'color' in layer.props ? valueAt(layer, 'color', lt, { scene: sc }) : null;
  return typeof c === 'string' && c.startsWith('#') ? hexToRgb(c)[3] : 1;
}

/**
 * Where a layer reads as motion for `pacing` (layer-local, with salience ≈ the fraction of the frame that changes):
 * - its box and opacity, sampled: the part of the frame that changes over the next 0.25 s (box symmetric difference,
 *   weighted by opacity and color alpha) — an eased transition starts small, a ghost glyph drifting barely counts;
 * - appearing/disappearing: the area visible at that instant;
 * - what geometry cannot see, weighted by the box: text animators, morphs, other keyframed props; content that animates
 *   by itself — a precomp or clip, a component while ITS layers move (mapped through its stretch), a procedural
 *   through its phases (charts — PROCEDURAL_PHASES) or fully while it plays (a full-frame generated background: no);
 * - a deliberate slow move (push-in on the title, camera drift) on a sizable layer (≥ 5% of the frame) counts fully,
 *   unless it is a background or faint (opacity × color alpha < 0.35).
 */
function pacingMotion(project: Project, layer: Layer, sc: Scene, frame: Frame, background: boolean, charWidth: number, depth = 0): Motion[] {
  const end = windowEnd(layer, sc);
  const F = frame.width * frame.height;
  const out: Motion[] = [];
  const camera = layer.type === 'camera';
  const visibleArea = (t: number) => (camera ? 0 : rectArea(clipRect(worldRect(layer, t, sc, charWidth).rect, frame)) * numAt(layer, 'opacity', t, { scene: sc }) * colorAlpha(layer, t, sc));
  if (layer.start > 0) out.push([0, 0, visibleArea(0) / F]);
  if (end < sc.duration - layer.start - 1e-6 && end > 0) out.push([end, end, visibleArea(Math.max(0, end - 1e-3)) / F]);

  // 1. geometry + opacity, sampled
  let frac = camera ? 1 : 0;
  if (!camera)
    for (let t = 0; t < end; t += GEO_STEP) {
      const u = Math.min(end - 1e-3, t + CHANGE_WINDOW);
      const A = clipRect(worldRect(layer, t, sc, charWidth).rect, frame);
      const B = clipRect(worldRect(layer, u, sc, charWidth).rect, frame);
      frac = Math.max(frac, rectArea(A) / F, rectArea(B) / F);
      const oa = numAt(layer, 'opacity', t, { scene: sc });
      const ob = numAt(layer, 'opacity', u, { scene: sc });
      const both = overlap(A, B);
      const changed = oa * (rectArea(A) - both) + ob * (rectArea(B) - both) + Math.abs(oa - ob) * both;
      const w = (changed * colorAlpha(layer, t, sc)) / F;
      if (w > 1e-4) out.push([t, Math.min(end, t + GEO_STEP), w]);
    }

  // 2. the rest, by interval: keyframes geometry does not see (props, effects, camera), animators, morphs…
  const alpha = camera ? 1 : colorAlpha(layer, end / 2, sc);
  const box = (() => {
    const r = camera ? { x0: 0, y0: 0, x1: frame.width, y1: frame.height } : worldRect(layer, end / 2, sc, charWidth).rect;
    return { w: r.x1 - r.x0, h: r.y1 - r.y0 };
  })();
  const keep = Object.fromEntries(Object.entries(layer.keyframes).filter(([k]) => camera || !GEO_PATH.test(canonicalPath(k))));
  const rest = { ...layer, keyframes: keep, motionPath: camera ? layer.motionPath : undefined } as Layer;
  const strength = new Map<string, number>();
  for (const [path, kfs] of Object.entries(keep))
    for (let i = 0; kfs && i < kfs.length - 1; i++) {
      const key = kfs[i].easing.type === 'hold' ? `${kfs[i + 1].time}|${kfs[i + 1].time}` : `${kfs[i].time}|${kfs[i + 1].time}`;
      strength.set(key, Math.max(strength.get(key) ?? 0, changeIntensity(path, kfs[i].value, kfs[i + 1].value, box)));
    }
  for (const [a, b] of layerChanges(rest, sc, frame, true).main) if (a < end) out.push([a, b, frac * alpha * (strength.get(`${a}|${b}`) ?? 1)]);
  if (layer.type === 'comp' || layer.type === 'video') out.push([0, end, frac * alpha]);
  else if (layer.type === 'procedural' && !background) out.push(...proceduralMotion(project, layer, end).map(([a, b, w]): Motion => [a, b, w * frac * alpha]));
  else if (layer.type === 'component') out.push(...componentMotion(project, layer, end, charWidth, depth).map(([a, b, w]): Motion => [a, b, w * frac]));
  else if (layer.type === 'text' && layer.props.onPath) out.push(...pathTextMotion(layer, sc, frame, charWidth, end));

  // 3. a deliberate slow move on something sizable keeps the frame alive (push-in on the title, camera drift)
  if (!background && !faint(layer, sc) && frac >= 0.05)
    for (const [path, kfs] of Object.entries(layer.keyframes))
      if (camera || GEO_PATH.test(canonicalPath(path))) for (const [a, b] of keyframeIntervals(path, kfs, frame).slow) if (a < end) out.push([a, b, 1, true]);
  return out;
}

/**
 * Text running along its path (an animated `props.onPath.offset`, QA f1: "texto na onda"): the box is the path's, which
 * does not move — the letters do. Each stretch where the offset runs at half an em per second or more moves the
 * letters' area, even at a constant speed (a marquee is the motion, not a drift).
 */
function pathTextMotion(layer: Extract<Layer, { type: 'text' }>, sc: Scene, frame: Frame, charWidth: number, end: number): Motion[] {
  const kfs = layer.keyframes['props.onPath.offset'];
  if (!kfs || kfs.length < 2) return [];
  const { matrix } = worldRect(layer, end / 2, sc, charWidth);
  const scale = Math.hypot(matrix[2], matrix[3]);
  const fs = layer.props.fontSize * scale;
  const chars = Math.max(...layer.props.content.split('\n').map((l) => [...l].length));
  const area = Math.min(frame.width * frame.height, chars * charWidth * fs * fs) / (frame.width * frame.height);
  const out: Motion[] = [];
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (typeof a.value !== 'number' || typeof b.value !== 'number' || a.time >= end || a.easing.type === 'hold') continue;
    const dt = b.time - a.time;
    if (dt <= 0 || (Math.abs(b.value - a.value) * scale) / dt < 0.5 * fs) continue;
    const mid = (a.time + Math.min(b.time, end)) / 2;
    out.push([a.time, Math.min(b.time, end), area * numAt(layer, 'opacity', mid, { scene: sc }) * colorAlpha(layer, mid, sc)]);
  }
  return out;
}

/** a procedural moves through its phases (known charts, weights relative to its box), else fully while it plays */
function proceduralMotion(project: Project, layer: Extract<Layer, { type: 'procedural' }>, end: number): Motion[] {
  const phases = PROCEDURAL_PHASES[layer.props.fn];
  const own = project.procedurals?.some((p) => p.name === layer.props.fn);
  const animated = Object.keys(layer.keyframes).some((k) => k === 'props.time' || k === 'props.speed' || k.startsWith('props.params.'));
  const speed = layer.props.speed;
  if (!phases || own || animated || speed <= 0) return [[0, end, 1]];
  const params = resolveParams(BUILTIN_PROCEDURALS[layer.props.fn]?.params, (layer.props.params ?? {}) as Record<string, unknown>);
  const local = (t: number) => (t - layer.props.time) / speed;
  return phases(params)
    .map(([a, b, w]): Motion => [Math.max(0, local(a)), Math.min(end, local(b)), w])
    .filter(([a, b]) => b > a);
}

/** a component moves while its own layers move (salience relative to its canvas), mapped through the instance's stretch */
function componentMotion(project: Project, layer: Extract<Layer, { type: 'component' }>, end: number, charWidth: number, depth: number): Motion[] {
  const mod = resolveComponent(project, layer.props.ref);
  if (!mod || depth > 1) return [[0, end, 1]];
  let comp;
  try {
    comp = expandComponent(mod, layer.props.ref, layer.props.params as Record<string, unknown>, { duration: layer.duration });
  } catch {
    return [[0, end, 1]];
  }
  const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
  const moving: Motion[] = [];
  for (const l of comp.layers)
    if (isShown(l) && l.type !== 'null')
      moving.push(...pacingMotion(project, l, inner, comp, false, charWidth, depth + 1).map(([a, b, w]): Motion => [l.start + a, l.start + b, w]));
  // sample the instance: its salience at each step is what moves in the component time it covers
  const STEP = 1 / 30;
  const out: Motion[] = [];
  let prev = componentTime(mod, layer.duration, 0);
  for (let t = STEP; t <= end + 1e-9; t += STEP) {
    const c = componentTime(mod, layer.duration, t);
    let w = 0;
    for (const [a, b, s] of moving) if (a <= c + 1e-6 && b >= prev - 1e-6) w += s;
    if (w > 0) out.push([t - STEP, t, Math.min(1, w)]);
    prev = c;
  }
  return out;
}

/** opacity × color alpha below 0.35 at mid-window: a ghost layer whose slow drift nobody reads as motion */
/**
 * A layer that is faint for its WHOLE life (a watermark, a ghosted texture) — sampled across its window, not only at
 * the middle: faces that swap (a card flip shows the front, then the back) are faint for half of it and still content.
 */
function faint(layer: Layer, sc: Scene): boolean {
  const end = windowEnd(layer, sc);
  let most = 0;
  for (let i = 0; i <= 8; i++) {
    const lt = (end * i) / 8 - (i === 8 ? 1e-3 : 0);
    const op = numAt(layer, 'opacity', lt, { scene: sc });
    const color = 'color' in layer.props ? valueAt(layer, 'color', lt, { scene: sc }) : null;
    most = Math.max(most, op * (typeof color === 'string' && color.startsWith('#') ? hexToRgb(color)[3] : 1));
  }
  return most < 0.35;
}

/** a layer whose box covers ≥ 90% of the frame (a background, not content) */
function coversFrame(layer: Layer, scene: Scene, charWidth: number, W: number, H: number, always = false): boolean {
  const covers = (t: number) => {
    const rect = current && layer.type === 'component' ? coverRect(current, layer, t, scene, charWidth) : worldRect(layer, t, scene, charWidth).rect;
    const w = Math.max(0, Math.min(W, rect.x1) - Math.max(0, rect.x0));
    const h = Math.max(0, Math.min(H, rect.y1) - Math.max(0, rect.y0));
    return w * h >= 0.9 * W * H;
  };
  const t = Math.min(layer.duration / 2, 1);
  if (!covers(t)) return false;
  // a background keeps covering the frame for its whole life; an intentional close (a big element framed up close for a
  // moment, then pulled back) covers it at one sample only — that one is content (v1.3, saas round 4)
  return !always || (covers(layer.duration * 0.5) && covers(Math.max(t, layer.duration * 0.95 - 1e-3)));
}

/**
 * Near-empty frames: sampled every 0.25 s, the visible content (backgrounds aside) covers under 8% of the frame for
 * more than 0.3 s, away from scene cuts (transitions).
 */
function ruleEmptyFrame({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  const STEP = 0.25;
  project.scenes.forEach((sc, si) => {
    // a full-frame precomp, video or html is the content itself (a screen the camera dives into), not a background
    const content = (l: Layer) => l.type === 'comp' || l.type === 'video' || l.type === 'html';
    if (sc.layers.some((l) => isShown(l) && content(l) && coversFrame(l, sc, th.charWidth, W, H))) return;
    const bgIds = new Set(sc.layers.filter((l) => isShown(l) && l.type !== 'null' && l.type !== 'camera' && coversFrame(l, sc, th.charWidth, W, H, true)).map((l) => l.id));
    let runStart: number | null = null;
    let last = 0;
    const flush = (t: number) => {
      if (runStart !== null && t - runStart > 0.3)
        issues.push({
          rule: 'empty-frame', severity: 'warn', path: `scenes[${si}]`, time: r2(sc.start + runStart),
          message: `quadro quase vazio entre ${fmt(sc.start + runStart)} e ${fmt(sc.start + t)}: menos de 8% da tela tem conteúdo`,
          fix: 'Entre com a próxima peça mais cedo, aumente o elemento principal ou traga um apoio (forma, ícone, número) para preencher o quadro.',
        });
      runStart = null;
    };
    for (let t = 0.3; t <= sc.duration - 0.3 + 1e-9; t += STEP) {
      let area = 0;
      for (const l of sc.layers) {
        if (!isShown(l) || bgIds.has(l.id) || l.type === 'null' || l.type === 'camera') continue;
        const lt = t - l.start;
        if (lt < 0 || lt >= l.duration) continue;
        if (numAt(l, 'opacity', lt, { scene: sc }) < 0.15) continue;
        const { rect } = worldRect(l, lt, sc, th.charWidth);
        const w = Math.max(0, Math.min(W, rect.x1) - Math.max(0, rect.x0));
        const h = Math.max(0, Math.min(H, rect.y1) - Math.max(0, rect.y0));
        area += w * h;
      }
      const empty = area < 0.08 * W * H;
      if (empty && runStart === null) runStart = t;
      if (!empty) flush(t);
      last = t;
    }
    flush(last + STEP);
  });
}

/** Vertical videos: the scene's headline (its biggest text) should be big — a small title reads as weak on a phone. */
function ruleTextScale({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  if (H <= W) return;
  project.scenes.forEach((sc, si) => {
    const texts = sc.layers.map((l, li) => ({ l, li })).filter(({ l }) => l.type === 'text' && isShown(l) && numAt(l, 'opacity', l.duration / 2, { scene: sc }) >= 0.35);
    if (!texts.length) return;
    const sizeOf = (l: Layer) => (l.type === 'text' ? l.props.fontSize : 0) * Math.abs(l.scale * l.scaleY);
    const { l, li } = texts.reduce((best, x) => (sizeOf(x.l) > sizeOf(best.l) ? x : best));
    let peak = 0;
    for (let t = 0; t < l.duration; t += 0.1) {
      const { rect } = worldRect(l, t, sc, th.charWidth);
      peak = Math.max(peak, Math.min(W, rect.x1) - Math.max(0, rect.x0));
    }
    if (peak >= 0.45 * W) return;
    issues.push({
      rule: 'text-scale', severity: 'info', path: `scenes[${si}].layers[${li}].props.fontSize`, layer: l.name, time: r2(sc.start + l.start),
      message: `título pequeno para Reels: "${l.name}" ocupa ${Math.round((peak / W) * 100)}% da largura no auge`,
      fix: 'Em tipografia cinética, use 60–80% da largura do quadro (fontSize maior ou palavras por vez).',
    });
  });
}

/**
 * A text in a family that is neither bundled, nor imported as a font asset, nor a CSS generic: the render falls back
 * to whatever the machine has, so the video changes from one machine to the next. Reported once per family.
 */
function ruleFontUnavailable({ project, issues }: Ctx) {
  const generic = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui']);
  const imported = new Set(project.assets.filter((a) => a.type === 'font' && a.fontFamily).map((a) => cleanFontFamily(a.fontFamily!).toLowerCase()));
  const seen = new Set<string>();
  const containers = [
    ...project.scenes.map((sc, si) => ({ at: `scenes[${si}]`, start: sc.start, layers: sc.layers })),
    ...project.comps.map((c, ci) => ({ at: `comps[${ci}]`, start: 0, layers: c.layers })),
  ];
  for (const c of containers)
    c.layers.forEach((l, li) => {
      if (l.type !== 'text') return;
      const family = cleanFontFamily(l.props.fontFamily);
      const key = family.toLowerCase();
      if (seen.has(key) || generic.has(key) || imported.has(key) || bundledFamily(family)) return;
      seen.add(key);
      issues.push({
        rule: 'font-unavailable', severity: 'info', path: `${c.at}.layers[${li}].props.fontFamily`, layer: l.name, time: r2(c.start + l.start),
        message: `a fonte "${family}" não vem com o Motionlabs nem foi importada: o render usa uma substituta e o resultado pode mudar de máquina para máquina`,
        fix: `Use uma das embutidas (${BUNDLED_FONTS.map((f) => f.family).join(', ')}) ou importe o arquivo da fonte (asset_import / motionlabs assets).`,
      });
    });
}

// ---------- ready-made styles ----------
/** every layer of the scenes and comps, with its path (component templates are the style's business, not checked) */
function allLayers(project: Project): { l: Layer; at: string; sc?: Scene }[] {
  return [
    ...project.scenes.flatMap((sc, si) => sc.layers.map((l, li) => ({ l, at: `scenes[${si}].layers[${li}]`, sc }))),
    ...project.comps.flatMap((c, ci) => c.layers.map((l, li) => ({ l, at: `comps[${ci}].layers[${li}]` }))),
  ];
}

const rgbOf = (c: string) => hexToRgb(c).slice(0, 3) as [number, number, number];
/** the same color for the eye: RGB distance under ~ΔE 6 (alpha ignored: a translucent palette color is still the palette) */
const nearColor = (a: string, b: string) => {
  const [p, q] = [rgbOf(a), rgbOf(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 24;
};
/** saturated enough to count as a "strong color" (HSL saturation and a mid lightness) */
function strongColor(c: string): boolean {
  const [r, g, b] = rgbOf(c).map((x) => x / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return s > 0.35 && l > 0.15 && l < 0.85;
}

/** the colors a layer paints with, as written (text/shape color; vector fill/stroke colors) */
function layerColors(l: Layer): string[] {
  const out: string[] = [];
  const add = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) && out.push(c);
  if ('color' in l.props) add((l.props as { color?: unknown }).color);
  if (l.type === 'vector') {
    const walk = (items: VectorItem[]) => {
      for (const it of items) {
        if (it.type === 'group') walk(it.items);
        else if (it.type === 'fill' || it.type === 'stroke') add((it as { color?: unknown }).color);
      }
    };
    walk(l.props.items);
  }
  return out;
}

/**
 * With `settings.style`: `off-style` (info) — a font or a color outside the style (fonts by role, palette; pure
 * black/white and near shades pass); `style-never` (warn) — the style's checkable "never" (caps on a rounded font,
 * a generic font alone as the headline, a forbidden procedural/effect, too many strong colors).
 */
function ruleStyle({ project, issues, dir }: Ctx) {
  // the brand kit embedded in the project wins over settings.style (explicit > brand > style > engine)
  const st: Style | undefined = projectStyle(project);
  if (!st) return;
  const of = (st as Style & { brand?: string }).brand ? `da marca ${st.name}` : `do estilo ${st.name}`;
  const layers = allLayers(project);
  const fonts = Object.values(st.fonts).map((f) => f.family);
  const allowedFonts = new Set(fonts.map((f) => f.toLowerCase()));
  const palette = Object.values(st.palette).filter((c): c is string => typeof c === 'string');
  const inPalette = (c: string) => palette.some((p) => nearColor(c, p)) || nearColor(c, '#FFFFFF') || nearColor(c, '#000000');

  // off-style: once per font family and once per color
  const seenFont = new Set<string>();
  const seenColor: string[] = [];
  for (const { l, at, sc } of layers) {
    if (!isShown(l)) continue;
    const time = r2((sc?.start ?? 0) + l.start);
    if (l.type === 'text') {
      const fam = cleanFontFamily(l.props.fontFamily);
      if (!allowedFonts.has(fam.toLowerCase()) && !seenFont.has(fam.toLowerCase())) {
        seenFont.add(fam.toLowerCase());
        issues.push({
          rule: 'off-style', severity: 'info', path: `${at}.props.fontFamily`, layer: l.name, time,
          message: `fonte "${fam}" fora ${of} (título: ${st.fonts.display.family}, apoio: ${st.fonts.support.family}, rótulo: ${st.fonts.label.family})`,
          fix: `Use as fontes do estilo (style.title/body/label no SDK) — ou tire settings.style se a mistura é intencional.`,
        });
      }
    }
    for (const c of layerColors(l)) {
      if (inPalette(c) || seenColor.some((x) => nearColor(x, c))) continue;
      seenColor.push(c);
      issues.push({
        rule: 'off-style', severity: 'info', path: at, layer: l.name, time,
        message: `cor ${c} fora da paleta ${of} (${palette.join(', ')})`,
        fix: 'Use as cores da paleta (fundo, tinta, assinatura, acento, neutro) — tons translúcidos delas também valem.',
      });
    }
  }

  // style-never
  const never = (path: string, layer: string | undefined, time: number, what: string) =>
    issues.push({
      rule: 'style-never', severity: 'warn', path, layer, time,
      message: `${what} — "Nunca" ${of}: ${st.never.text}`,
      fix: 'Troque a fonte/efeito/cor pelo do estilo (veja motionlabs styles ' + st.id + '), ou mude de estilo.',
    });
  for (const rule of st.never.rules) {
    const hit = (pred: (x: { l: Layer; at: string; sc?: Scene }) => boolean) => layers.filter((x) => isShown(x.l) && pred(x));
    const when = (x: { l: Layer; sc?: Scene }) => r2((x.sc?.start ?? 0) + x.l.start);
    if (rule.kind === 'caps-font') {
      const set = new Set(rule.fonts.map((f) => f.toLowerCase()));
      for (const x of hit(({ l }) => l.type === 'text' && set.has(cleanFontFamily(l.props.fontFamily).toLowerCase()) && /\p{L}/u.test(l.props.content) && l.props.content === l.props.content.toUpperCase()).slice(0, 3))
        never(`${x.at}.props.content`, x.l.name, when(x), `CAIXA ALTA em ${x.l.type === 'text' ? cleanFontFamily(x.l.props.fontFamily) : ''} ("${x.l.type === 'text' ? x.l.props.content.replace(/\s+/g, ' ').slice(0, 24) : ''}")`);
    } else if (rule.kind === 'display-font') {
      const titles = hit(({ l }) => l.type === 'text' && l.props.fontSize >= rule.minSize);
      const set = new Set(rule.fonts.map((f) => f.toLowerCase()));
      if (titles.length && titles.every(({ l }) => l.type === 'text' && set.has(cleanFontFamily(l.props.fontFamily).toLowerCase())))
        never(`${titles[0].at}.props.fontFamily`, titles[0].l.name, when(titles[0]), `todos os títulos (≥ ${rule.minSize} px) estão em ${rule.fonts.join('/')}`);
    } else if (rule.kind === 'procedural') {
      for (const x of hit(({ l }) => l.type === 'procedural' && rule.fns.includes(l.props.fn)).slice(0, 3))
        never(x.at, x.l.name, when(x), `procedural ${x.l.type === 'procedural' ? x.l.props.fn : ''}`);
    } else if (rule.kind === 'effect') {
      for (const x of hit(({ l }) => (l.effects ?? []).some((e) => rule.types.includes(e.type))).slice(0, 3))
        never(`${x.at}.effects`, x.l.name, when(x), `efeito ${(x.l.effects ?? []).find((e) => rule.types.includes(e.type))?.type}`);
    } else if (rule.kind === 'logo-color') {
      // the brand's logo (its asset, or a layer named "logo") painted or tinted in a forbidden color
      const brand = projectBrand(project);
      const ids = new Set([brand?.assets?.logo, brand?.assets?.logoOnDark].filter(Boolean));
      const isLogo = (l: Layer) => (l.type === 'image' && ids.has(l.props.assetId)) || /\blogo\b|logotipo/i.test(l.name);
      for (const x of hit(({ l }) => isLogo(l)).slice(0, 3)) {
        const painted = [...layerColors(x.l), ...(x.l.effects ?? []).filter((e) => e.type === 'tint' && !e.hidden).map((e) => (e as { color: string }).color)];
        const bad = painted.find((c) => rule.forbidden.some((f) => nearColor(c, f)));
        if (bad) never(x.at, x.l.name, when(x), `logo em ${bad}`);
      }
      // the logo FILE itself (an SVG that already comes golden): the kit's logo assets and image layers called "logo"
      if (dir) {
        const fileIds = new Set([...ids, ...layers.filter(({ l }) => l.type === 'image' && isLogo(l)).map(({ l }) => (l.type === 'image' ? l.props.assetId : ''))]);
        for (const id of fileIds) {
          const asset = project.assets.find((a) => a.id === id);
          if (!asset || !/\.svg$/i.test(asset.relativePath)) continue;
          const bad = svgColors(dir, asset.relativePath).find((c) => rule.forbidden.some((f) => nearColor(c, f)));
          if (bad) never(`assets[${project.assets.indexOf(asset)}]`, asset.originalName, 0, `o arquivo do logo (${asset.originalName}) já vem em ${bad}`);
        }
      }
    } else if (rule.kind === 'max-colors') {
      const base = [st.palette.background, st.palette.ink, st.palette.neutral];
      const strong: string[] = [];
      for (const { l } of hit(() => true))
        for (const c of layerColors(l)) if (strongColor(c) && !base.some((b) => nearColor(b, c)) && !strong.some((s) => nearColor(s, c))) strong.push(c);
      if (strong.length > rule.count) never('scenes', undefined, 0, `${strong.length} cores fortes (${strong.join(', ')}); o limite é ${rule.count}`);
    }
  }
}

// ---------- component instances in the frame ----------
/**
 * A component instance whose drawn content (its expanded layers at rest, through the instance's size and transform)
 * falls partly outside the frame (QA P3-80: cta-button-click at posX/posY 0.95 left half the button out, silently).
 * The instance box itself can be larger than what it draws, so the content is what is measured.
 */
/**
 * What a component instance actually draws at layer time `lt`, in frame px: the union of its visible inner layers,
 * through the instance's box and pose (null when it cannot be expanded or draws nothing). A phone-frame instance is
 * 1080×1920 like the frame, but it draws a ~600 px phone: coverage rules must see the phone, not a full-frame box.
 */
const drawnCache = new WeakMap<Layer, Map<string, Rect | null>>();
/** the parts of a component drawn to leave the frame (the arm of phone-hand runs out at the bottom): not the device */
const BLEED_PART = /^(m[aã]o|bra[cç]o|antebra[cç]o|hand|arm)\b/i;
function componentDrawn(project: Project, layer: Extract<Layer, { type: 'component' }>, lt: number, scene: Scene, charWidth: number, body = false): Rect | null {
  const key = Math.round(lt * 20) / 20;
  const ck = `${key}${body ? '|body' : ''}`;
  const cached = drawnCache.get(layer);
  if (cached?.has(ck)) return cached.get(ck)!;
  const remember = (r: Rect | null) => {
    const m = drawnCache.get(layer) ?? new Map<string, Rect | null>();
    m.set(ck, r);
    drawnCache.set(layer, m);
    return r;
  };
  const mod = resolveComponent(project, layer.props.ref);
  if (!mod) return remember(null);
  let comp;
  try {
    comp = expandComponent(mod, layer.props.ref, layer.props.params as Record<string, unknown>, { duration: layer.duration });
  } catch {
    return remember(null);
  }
  const c = componentTime(mod, layer.duration, key);
  const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
  // union of what is visible inside the component at that moment, in component space
  let box: Rect | null = null;
  for (const l of comp.layers) {
    if (!isShown(l) || l.type === 'null' || l.type === 'camera' || (body && BLEED_PART.test(l.name))) continue;
    const t = c - l.start;
    if (t < 0 || t >= windowEnd(l, inner) || numAt(l, 'opacity', t, { scene: inner }) < 0.15) continue;
    const r = worldRect(l, t, inner, charWidth).rect;
    box = box ? { x0: Math.min(box.x0, r.x0), y0: Math.min(box.y0, r.y0), x1: Math.max(box.x1, r.x1), y1: Math.max(box.y1, r.y1) } : r;
  }
  if (!box) return remember(null);
  // component space → the instance's local box → the frame
  const ev = evaluatedLayer(layer, key, { scene });
  const w = ev.type === 'component' ? ev.props.width : layer.props.width;
  const h = ev.type === 'component' ? ev.props.height : layer.props.height;
  const { matrix } = worldRect(layer, key, scene, charWidth);
  const sx = w / comp.width;
  const sy = h / comp.height;
  const local = (x: number, y: number) => apply(matrix, -layer.anchorX * w + x * sx, -layer.anchorY * h + y * sy);
  const pts = [local(box.x0, box.y0), local(box.x1, box.y0), local(box.x1, box.y1), local(box.x0, box.y1)];
  return remember({ x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) });
}

/** the rect a layer occupies for coverage rules: what a component draws, else its box */
function coverRect(project: Project, layer: Layer, lt: number, scene: Scene, charWidth: number): Rect {
  if (layer.type === 'component') {
    const d = componentDrawn(project, layer, lt, scene, charWidth);
    if (d) return d;
  }
  return worldRect(layer, lt, scene, charWidth).rect;
}

function ruleComponentFrame({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  each(project, (layer, scene, _si, _li, at) => {
    if (layer.type !== 'component' || !isShown(layer)) return;
    const t = windowEnd(layer, scene) / 2;
    // the hand holding a phone leaves the frame by design (QA app round 2: 26% "out" was the arm): the device counts
    const drawn = componentDrawn(project, layer, t, scene, th.charWidth, true);
    if (!drawn) return;
    const area = rectArea(drawn);
    if (area <= 0) return;
    const out = 1 - rectArea(clipRect(drawn, { width: W, height: H })) / area;
    if (out <= 0.2) return;
    const pct = Math.round(out * 100);
    issues.push({
      rule: 'out-of-frame', severity: 'warn', path: at, layer: layer.name, time: r2(scene.start + layer.start + t),
      message: `${out >= 0.4 ? 'metade' : `${pct}%`} do componente "${layer.name}" (${layer.props.ref}) fica fora do quadro em repouso (${pct}% do que ele desenha: x ${Math.round(drawn.x0)}–${Math.round(drawn.x1)}, y ${Math.round(drawn.y0)}–${Math.round(drawn.y1)} num quadro ${W}×${H})`,
      fix: 'Traga para dentro (x/y ou posX/posY da receita) ou diminua (width/height, fit) — com margem de 5% das bordas.',
    });
  });
}

// ---------- first frame ----------
/**
 * The hook starts on frame 0 (QA P3-71): when the first frame shows only the background (a title that rises from a
 * mask a beat later, everything with a delay) the feed shows an empty card as the thumbnail and the first impression.
 * Deliberately empty openings are fine when something enters within 0.1 s.
 */
function ruleEmptyFirstFrame({ project, th, issues }: Ctx) {
  const sc = project.scenes[0];
  if (!sc) return;
  const frame = project.settings;
  const bottom = sc.layers.find((l) => isShown(l) && l.type === 'shape' && coversFrame(l, sc, th.charWidth, frame.width, frame.height));
  const bg = bottom && bottom.type === 'shape' && typeof bottom.props.color === 'string' ? bottom.props.color : project.settings.background;
  // what is ON SCREEN or already entering at t (any opacity, a text whose animator has started), backgrounds aside
  const present = (t: number) => {
    let sum = 0;
    for (const l of sc.layers) {
      if (!isShown(l) || l.type === 'null' || l.type === 'camera') continue;
      const lt = t - l.start;
      if (lt < 0 || lt >= windowEnd(l, sc) || numAt(l, 'opacity', lt, { scene: sc }) <= 0.05 || faint(l, sc)) continue;
      if (coversFrame(l, sc, th.charWidth, frame.width, frame.height)) continue;
      if (l.type === 'text') {
        const c = valueAt(l, 'color', lt, { scene: sc });
        if (typeof c === 'string' && c.startsWith('#') && bg.startsWith('#') && contrastRatio(c, bg) < 1.5) continue;
        if (l.props.animator && lt < textEntryStart(l.props.animator)) continue;
      }
      sum += rectArea(clipRect(worldRect(l, lt, sc, th.charWidth).rect, frame)) / (frame.width * frame.height);
    }
    return sum;
  };
  // nothing on frame 0 and nothing entering within 0.1 s (a deliberate empty beat is fine: any piece that has started)
  if (present(0) >= 0.03 || present(0.1) > 1e-6) return;
  let first = 0;
  while (first < sc.duration && present(first) < 0.03) first += 1 / 30;
  issues.push({
    rule: 'empty-first-frame', severity: 'warn', path: 'scenes[0]', time: 0,
    message: `o quadro 0 só tem fundo: o gancho precisa de algo já entrando no primeiro quadro (o conteúdo aparece em ${fmt(Math.min(first, sc.duration))})`,
    fix: 'Comece a entrada principal no frame 0 (delay 0) — ou já visível e se movendo — para a miniatura e o primeiro olhar não serem um fundo vazio.',
  });
}

/** named SVG colors worth knowing for logo checks (the rest of the names are ignored) */
const SVG_NAMED: Record<string, string> = {
  gold: '#FFD700', goldenrod: '#DAA520', darkgoldenrod: '#B8860B', orange: '#FFA500', darkorange: '#FF8C00',
  black: '#000000', white: '#FFFFFF', red: '#FF0000', yellow: '#FFFF00',
};

/** the fill/stroke/stop colors written in an SVG asset (hex, rgb() or a few names); [] when the file cannot be read */
function svgColors(dir: string, relativePath: string): string[] {
  let text: string;
  try {
    text = fs.readFileSync(assetFile(dir, relativePath), 'utf8');
  } catch {
    return [];
  }
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\)|[a-z]+)/gi)) {
    const v = m[1].toLowerCase();
    if (v.startsWith('#')) out.add(v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v.slice(0, 7));
    else if (v.startsWith('rgb')) {
      const [r, g, b] = (v.match(/\d+(\.\d+)?/g) ?? []).map(Number);
      if ([r, g, b].every((n) => Number.isFinite(n))) out.add(`#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`);
    } else if (SVG_NAMED[v]) out.add(SVG_NAMED[v].toLowerCase());
  }
  return [...out];
}

// ---------- transition gap ----------
/** the part of the frame a layer covers at scene time `t` (0 outside its window) */
function coverFraction(layer: Layer, sc: Scene, t: number, frame: Frame, charWidth: number): number {
  const lt = t - layer.start;
  if (lt < 0 || lt >= windowEnd(layer, sc) || layer.type === 'null' || layer.type === 'camera') return 0;
  if (numAt(layer, 'opacity', lt, { scene: sc }) < 0.5) return 0;
  const r = current && layer.type === 'component' ? coverRect(current, layer, lt, sc, charWidth) : worldRect(layer, lt, sc, charWidth).rect;
  return rectArea(clipRect(r, frame)) / (frame.width * frame.height);
}

/** a cover (not the scene's own background): covers ≥ 90% of the frame at `t`, but arrived (or grew) during the scene */
function isTransientCover(layer: Layer, sc: Scene, t: number, frame: Frame, charWidth: number): boolean {
  if (!isShown(layer) || coverFraction(layer, sc, t, frame, charWidth) < 0.9) return false;
  return layer.start > 0.05 || coverFraction(layer, sc, layer.start, frame, charWidth) < 0.9 || windowEnd(layer, sc) < sc.duration - layer.start - 0.05;
}

/**
 * Visible content of a scene at `t` (fraction of the frame): every shown layer that is not a background or a cover
 * (≥ 90% of the frame), not a ghost (opacity × color alpha < 0.35, or text tone-on-tone with the scene's background),
 * and — for text with an entrance animator — only once its letters are mostly in.
 */
function contentCoverage(project: Project, sc: Scene, t: number, charWidth: number, bgColor: string, covers: Set<string>): number {
  const frame = project.settings;
  let sum = 0;
  for (const l of sc.layers) {
    if (!isShown(l) || l.type === 'null' || l.type === 'camera' || covers.has(l.id)) continue;
    const lt = t - l.start;
    if (lt < 0 || lt >= windowEnd(l, sc)) continue;
    const f = coverFraction(l, sc, t, frame, charWidth);
    if (f >= 0.9 || f <= 0) continue;
    if (faint(l, sc)) continue;
    if (l.type === 'text') {
      const c = valueAt(l, 'color', lt, { scene: sc });
      if (typeof c === 'string' && c.startsWith('#') && bgColor.startsWith('#') && contrastRatio(c, bgColor) < 1.5) continue;
      const a = l.props.animator?.in;
      if (a && lt < a.delay + Math.min(0.1, a.duration * 0.5)) continue; // the first letters read ~0.1 s into the entrance
      const ty = l.props.animator?.typing ?? l.props.animator?.scramble;
      if (ty && lt < ty.delay + 0.1) continue; // typing / scramble: the same for the first characters
    }
    sum += f;
  }
  return sum;
}

/**
 * Transition gap (blind test, waves 1–3: "quadro quase vazio" right after a wipe). When a cut comes from a cover (the
 * previous scene ends under a full-frame cover, or this one starts under one that then leaves), the incoming scene's
 * main pieces should already be there as the cover clears: if its content takes more than 0.15 s after that to reach
 * half of what the scene settles on, the viewer sees an empty background.
 */
function ruleTransitionGap({ project, th, issues }: Ctx) {
  const frame = project.settings;
  const STEP = 1 / 30;
  project.scenes.forEach((sc, si) => {
    if (si === 0 || sc.duration < 0.6) return;
    const prev = project.scenes[si - 1];
    const fromPrev = prev.layers.some((l) => isTransientCover(l, prev, prev.duration - STEP, frame, th.charWidth));
    // a cover at the start of this scene: when it stops covering
    let clear = 0;
    let inside = false;
    for (const l of sc.layers)
      if (isTransientCover(l, sc, 0, frame, th.charWidth)) {
        inside = true;
        let t = 0;
        while (t < sc.duration && coverFraction(l, sc, t, frame, th.charWidth) >= 0.9) t += STEP;
        clear = Math.max(clear, t);
      }
    if (!fromPrev && !inside) return;
    const bottom = sc.layers.find((l) => isShown(l) && l.type === 'shape' && coversFrame(l, sc, th.charWidth, frame.width, frame.height));
    const bg = bottom && bottom.type === 'shape' && typeof bottom.props.color === 'string' ? bottom.props.color : project.settings.background;
    // anything that covers the frame at some point is a cover (in or out), never content — sampled every 0.1 s
    const covers = new Set<string>();
    for (const l of sc.layers)
      for (let t = l.start; t < l.start + windowEnd(l, sc); t += 0.1)
        if (isTransientCover(l, sc, t, frame, th.charWidth)) {
          covers.add(l.id);
          break;
        }
    // what the scene settles on: before its own way out (the last 0.4 s may carry the next transition)
    const series: [number, number][] = [];
    for (let t = clear; t < sc.duration - 0.4 - 1e-9; t += STEP) series.push([t, contentCoverage(project, sc, t, th.charWidth, bg, covers)]);
    const settled = Math.max(0, ...series.map(([, c]) => c));
    if (settled < 0.03) {
      shortGap(project, si, th, issues);
      return;
    }
    // ready: something new of ≥ 3% of the frame came in, or half of what the scene settles on is there
    const c0 = series[0]?.[1] ?? 0;
    const ready = series.find(([, c]) => c >= Math.min(0.5 * settled, c0 + 0.03))?.[0] ?? sc.duration;
    const gap = ready - clear;
    // 0.15 s, plus one sampling step (an entrance that starts on the cut reads at ~0.1 s)
    if (gap <= 0.15 + STEP + 1e-6) {
      shortGap(project, si, th, issues);
      return;
    }
    const at = sc.start + clear;
    issues.push({
      rule: 'transition-gap', severity: 'warn', path: `scenes[${si}]`, time: r2(at),
      message: `quadro quase vazio por ${r2(gap)} s depois da transição em ${fmt(at)}: a cena "${sc.name}" só mostra o conteúdo principal em ${fmt(sc.start + ready)}`,
      fix: 'Entre com a peça principal da cena seguinte por baixo da cobertura (start/delay ≤ 0,1 s depois do corte), para ela já estar lá quando a cobertura sai.',
    });
  });
}

/**
 * What the viewer sees of a scene at `t` besides its background (fraction of the frame): layers under the topmost
 * cover are hidden; a full-frame precomp, video, html or image is content (a screen, a photo), a full-frame shape or
 * procedural is a background or a cover; text counts once its first letters are in (one frame after its effect starts).
 */
function visibleContent(project: Project, sc: Scene, t: number, charWidth: number): number {
  const frame = project.settings;
  // a device component (phone-frame / phone-hand…) showing a screen comp is the screen the dive goes into: content, not a cover
  const carriesScreen = (l: Layer) =>
    l.type === 'component' && Object.entries(l.props.params ?? {}).some(([k, v]) => /screen/i.test(k) && typeof v === 'string' && project.comps.some((c) => c.id === v));
  const rich = (l: Layer) => carriesScreen(l) || l.type === 'comp' || l.type === 'video' || l.type === 'html' || l.type === 'image' || l.type === 'model';
  // the topmost cover hides what is under it — unless it is masked (an iris: the hole shows the content)
  let top = -1;
  sc.layers.forEach((l, i) => {
    if (!l.masks?.some((m) => !m.hidden) && isTransientCover(l, sc, t, frame, charWidth)) top = i;
  });
  if (top >= 0 && rich(sc.layers[top])) return 1;
  let sum = 0;
  sc.layers.forEach((l, i) => {
    if (i <= top || !isShown(l) || l.type === 'null' || l.type === 'camera') return;
    const lt = t - l.start;
    if (lt < 0 || lt >= windowEnd(l, sc)) return;
    const f = coverFraction(l, sc, t, frame, charWidth);
    if (f <= 0) return;
    if (f >= 0.9) {
      if (rich(l)) sum += 1;
      return;
    }
    if (faint(l, sc)) return;
    if (l.type === 'text') {
      const a = l.props.animator;
      const d = a?.in?.delay ?? a?.typing?.delay ?? a?.scramble?.delay;
      if (a && d !== undefined && lt < d + 1 / frame.fps) return;
    }
    sum += f;
  });
  return sum;
}

/**
 * Short gaps at a cut that has a cover (blind revalidation: "quadro rosa vazio em ~10 s", "quadro quase vazio em ~10,3 s" —
 * 2 to 4 frames of bare background or a solid cover around the cut, too short for the long transition-gap check): frame by frame,
 * from 0.3 s before the cut to 0.5 s after it, the visible content (backgrounds and covers aside) under 2% of the frame
 * for 2 frames or more in a row. An iris (masked full-frame cover) closing to a point is dark by design and not counted.
 */
function shortGap(project: Project, si: number, th: LintThresholds, issues: LintIssue[]) {
  const { fps } = project.settings;
  const sc = project.scenes[si];
  const prev = project.scenes[si - 1];
  const cut = sc.start;
  const k0 = Math.ceil((cut - 0.3) * fps - 1e-6);
  const k1 = Math.floor((cut + 0.5) * fps + 1e-6);
  let run = 0;
  let start = 0;
  let best = 0;
  let bestStart = 0;
  for (let k = Math.max(0, k0); k <= k1; k++) {
    const T = k / fps;
    if (T >= sc.start + sc.duration - 1e-9) break;
    const s = T < cut - 1e-9 ? prev : sc;
    // an iris closing to a point and opening again (a masked full-frame cover) is dark by design: not a gap
    const iris = s.layers.some((l) => l.masks?.some((m) => !m.hidden) && isTransientCover(l, s, T - s.start, project.settings, th.charWidth));
    if (!iris && visibleContent(project, s, T - s.start, th.charWidth) < 0.02) {
      if (!run) start = T;
      run++;
      if (run > best) {
        best = run;
        bestStart = start;
      }
    } else run = 0;
  }
  if (best < 2) return;
  // info, never a warning: a cover at its peak meeting an entrance that starts on the cut looks exactly like this (every
  // cover recipe's preview does), so it cannot be told apart from the gaps the reviewers saw — the agent judges it
  issues.push({
    rule: 'transition-gap', severity: 'info', path: `scenes[${si}]`, time: r2(bestStart),
    message: `quadro quase vazio por ${best} quadros a partir de ${fmt(bestStart)} (corte para "${sc.name}" em ${fmt(cut)}): só fundo/cobertura na tela — numa pausa do vídeo vira um quadro vazio`,
    fix: 'Deixe a peça principal da cena seguinte já na tela quando a cobertura sai (entrada começando ≤ 1 quadro depois do corte, ou por baixo da cobertura), ou termine a cobertura sobre o conteúdo novo.',
  });
}

/**
 * thin-after-cover (saas/app round 4: a scene that comes out of a dive or a cover and stays poor): after a cut with a
 * cover (the previous scene ends under one, or this one starts under one), the visible content (covers and backgrounds
 * aside) stays under 10% of the frame for 0.3 s or more, within the first 2 s after the cover clears. The long gap
 * (transition-gap, 3%/0.15 s) and empty-frame (8%) already say it when they fire: this one only adds the middle band.
 */
function ruleThinAfterCover({ project, th, issues }: Ctx) {
  const frame = project.settings;
  const STEP = 1 / 30;
  project.scenes.forEach((sc, si) => {
    if (si === 0 || sc.duration < 0.9) return;
    const prev = project.scenes[si - 1];
    const fromPrev = prev.layers.some((l) => isTransientCover(l, prev, prev.duration - STEP, frame, th.charWidth));
    let clear = 0;
    let inside = false;
    for (const l of sc.layers)
      if (isTransientCover(l, sc, 0, frame, th.charWidth)) {
        inside = true;
        let t = 0;
        while (t < sc.duration && coverFraction(l, sc, t, frame, th.charWidth) >= 0.9) t += STEP;
        clear = Math.max(clear, t);
      }
    if (!fromPrev && !inside) return;
    const end = Math.min(sc.duration - 0.3, clear + 2);
    let from: number | null = null;
    let found: [number, number] | null = null;
    for (let t = clear; t <= end + 1e-9 && !found; t += STEP) {
      const thin = visibleContent(project, sc, t, th.charWidth) < 0.1;
      if (thin && from === null) from = t;
      if (!thin && from !== null) {
        if (t - from >= 0.3) found = [from, t];
        from = null;
      }
    }
    if (!found && from !== null && end - from >= 0.3) found = [from, end];
    if (!found) return;
    const [a, b] = found;
    // 0.3–0.6 s is a beat of a title waiting for the rest (info); longer is a poor frame the viewer sits on (warn)
    const severity = b - a >= 0.6 ? 'warn' : 'info';
    // already said by a louder rule on the same stretch
    if (issues.some((i) => (i.rule === 'empty-frame' || i.rule === 'transition-gap') && i.severity === 'warn' && i.path === `scenes[${si}]` && (i.time ?? 0) >= sc.start + a - 0.35 && (i.time ?? 0) <= sc.start + b + 0.1)) return;
    issues.push({
      rule: 'thin-after-cover', severity, path: `scenes[${si}]`, time: r2(sc.start + a),
      message: `quadro pobre depois da cobertura/mergulho: de ${fmt(sc.start + a)} a ${fmt(sc.start + b)} a cena "${sc.name}" mostra menos de 10% da tela com conteúdo`,
      fix: 'Traga a peça principal (ou um apoio grande) para dentro do quadro assim que a cobertura sai; se a tela do mergulho continua, mantenha-a na cena nova em vez de recomeçar do fundo.',
    });
  });
}

/**
 * Volume keyframes of a soundtrack clip are in seconds OF THE CLIP (0 = when it starts playing). Keys past its length
 * never play — usually project times written by mistake; when every reachable value is 0 the clip is silent (QA P3-58).
 */
function ruleAudioKeyframes({ project, issues }: Ctx) {
  const D = project.settings.durationSec;
  (project.audio ?? []).forEach((clip, i) => {
    const keys = clip.keyframes?.volume;
    if (!keys?.length || clip.muted) return;
    const asset = project.assets.find((a) => a.id === clip.assetId);
    let len = D - clip.start;
    if (clip.duration !== undefined) len = Math.min(len, clip.duration);
    if (asset?.duration !== undefined) len = Math.min(len, asset.duration - clip.offset);
    if (!(len > 0)) return;
    const outside = keys.filter((k) => k.time < 0 || k.time > len + 1e-6);
    if (!outside.length) return;
    let loudest = 0;
    for (let k = 0; k <= 50; k++) loudest = Math.max(loudest, clipVolumeAt(clip, (len * k) / 50));
    issues.push({
      rule: 'audio-keyframes', severity: 'warn', path: `audio[${i}].keyframes.volume`, time: r2(clip.start),
      message:
        `keyframes de volume fora do clipe (0–${r2(len)} s): ${outside.map((k) => `${r2(k.time)} s`).join(', ')} nunca tocam` +
        (loudest <= 1e-3 ? ' — o clipe fica mudo o tempo todo' : ''),
      fix: 'Os tempos de keyframes.volume são em segundos do clipe (0 = quando ele começa a tocar), não do projeto: subtraia o start do clipe — ou alongue o clipe (duration).',
    });
  });
}

/** Design checks on the JSON alone. Text widths are measured for bundled fonts, estimated otherwise — confirm with render_stills. */
export function lintProject(raw: Project, opts: LintOptions = {}): LintIssue[] {
  const project = resolveVariables(raw); // the checks see the texts as they will be drawn
  const ctx: Ctx = { project, th: { ...DEFAULT_THRESHOLDS, ...opts.thresholds }, issues: [], dir: opts.dir };
  projection = { width: project.settings.width, height: project.settings.height, perspective: project.settings.perspective };
  current = project;
  ruleEasing(ctx);
  ruleSimultaneous(ctx);
  ruleHolds(ctx);
  ruleText(ctx);
  ruleCrossfade(ctx);
  ruleHeavyEffects(ctx);
  ruleMatteSource(ctx);
  ruleVideo(ctx);
  ruleNeverVisible(ctx);
  rulePacing(ctx);
  ruleEmptyFrame(ctx);
  ruleTextScale(ctx);
  ruleFontUnavailable(ctx);
  ruleAudioKeyframes(ctx);
  ruleTransitionGap(ctx);
  ruleThinAfterCover(ctx);
  ruleEmptyFirstFrame(ctx);
  ruleComponentFrame(ctx);
  ruleComponentContrast(ctx);
  ruleStyle(ctx);
  ruleHook(ctx);
  ruleNumbers(ctx);
  ruleCursorOnPhone(ctx);
  ruleFinalFrame(ctx);
  ruleStaticEnding(ctx);
  ruleHookStatic(ctx);
  ruleCounterZero(ctx);
  ruleFrozenCountdown(ctx);
  ruleOverlayTranslucent(ctx);
  ruleCoverOrigin(ctx);
  ruleOvershootFrame(ctx);
  ruleTextCollision(ctx);
  ruleTextCrossfade(ctx);
  ruleChartSync(ctx);
  ruleTextEffect(ctx);
  ruleSmallProduct(ctx);
  ruleNames(ctx);
  ruleTaps(ctx);
  ruleVariables(raw, ctx);
  ruleFilmSilent(ctx);
  ruleDeadZone(ctx);
  ruleTweenPace(ctx);
  ruleOffscreenMost(ctx);
  ruleStaggerIrregular(ctx);
  ruleCamera(ctx);
  ruleMotionSpec(ctx, opts);
  return finalizeIssues(ctx.issues, opts);
}

// ---------- the animation map (v1.4): silence, dead zones, tween pace, off-screen layers, stagger, camera ----------

/** film-silent: 3 s or more with no soundtrack and no video carrying sound — on the feed the sound holds the attention */
function ruleFilmSilent({ project, issues }: Ctx) {
  if (project.settings.durationSec < 3 || project.audio?.length || videoAudioClips(project).length) return;
  issues.push({
    rule: 'film-silent', severity: 'info', path: 'audio', time: 0,
    message: 'vídeo sem som: nenhuma trilha nem vídeo com áudio — no feed o som segura a atenção',
    fix: 'motionlabs audio music <pasta> --style … (ou asset_import + project.audio); mudo de propósito: rules {"film-silent": false}',
  });
}

interface Seg {
  path: string;
  canon: string;
  a: Keyframe;
  b: Keyframe;
  /** project seconds */
  t0: number;
  t1: number;
}

/** Changing keyframe segments of a layer in project time (loops and paths replaced by a motion path left out). */
function layerSegments(layer: Layer, scene: Scene): Seg[] {
  const base = scene.start + layer.start;
  const out: Seg[] = [];
  for (const [path, kfs] of Object.entries(layer.keyframes)) {
    const canon = canonicalPath(path);
    if (asList(layer.expressions?.[path] ?? layer.expressions?.[canon]).some((e) => e.type === 'loop')) continue;
    if ((canon === 'x' || canon === 'y') && layer.motionPath?.points.length) continue;
    for (let i = 0; i < kfs.length - 1; i++)
      if (changed(kfs[i], kfs[i + 1])) out.push({ path, canon, a: kfs[i], b: kfs[i + 1], t0: base + kfs[i].time, t1: base + kfs[i + 1].time });
  }
  return out;
}

/** Layer-local windows of a text animator's phases (entrance, typing, scramble, swap, exit). */
function animatorWindows(layer: Layer): Interval[] {
  if (layer.type !== 'text' || !layer.props.animator) return [];
  const a = layer.props.animator;
  const steps = textSteps(layer);
  const out: Interval[] = [];
  if (a.in) out.push([a.in.delay, a.in.delay + a.in.duration + Math.max(0, steps - 1) * a.in.stagger]);
  if (a.typing) out.push([a.typing.delay, typingEnd(a.typing, layer.props.content)]);
  if (a.scramble) out.push([a.scramble.delay, scrambleEnd(a.scramble, steps)]);
  if (a.swap) out.push([a.swap.at, swapEnd(a.swap, steps, textSteps(layer, swapTargets(a.swap).at(-1)))]);
  if (a.out) out.push([layer.duration - a.out.delay - (a.out.duration + Math.max(0, steps - 1) * a.out.stagger), layer.duration - a.out.delay]);
  return out;
}

/**
 * dead-zone: the film in 0.5 s buckets from 0 to D − 1.5. A bucket is active when something NEW happens in it: a keyframe
 * segment that changes value (≥ 0.15 s, not hold) on a visible layer, a text animator window, a scene cut, or the first
 * second of a component instance. Expressions, procedurals, video and loops are idle: they do not count. 2+ idle buckets
 * in a row are reported (info) — the last 1.5 s (the ending) is not judged here.
 */
function ruleDeadZone({ project, issues }: Ctx) {
  const STEP = 0.5;
  const n = Math.floor((project.settings.durationSec - 1.5) / STEP + 1e-9);
  if (n < 2) return;
  const active: boolean[] = new Array(n).fill(false);
  const mark = (a: number, b: number) => {
    const to = Math.max(b, a + 1e-6);
    for (let k = Math.max(0, Math.floor(a / STEP + 1e-9)); k < n && k * STEP < to - 1e-9; k++) if ((k + 1) * STEP > a + 1e-9) active[k] = true;
  };
  project.scenes.forEach((sc, si) => {
    if (si > 0) mark(sc.start, sc.start);
    const end = sc.start + sc.duration;
    for (const layer of sc.layers) {
      if (!isShown(layer) || layer.start >= sc.duration) continue;
      const base = sc.start + layer.start;
      for (const s of layerSegments(layer, sc))
        if (s.b.time - s.a.time >= 0.15 - 1e-9 && s.a.easing.type !== 'hold' && s.t0 < end) mark(s.t0, Math.min(s.t1, end));
      for (const [a, b] of animatorWindows(layer)) if (base + a < end) mark(base + Math.max(0, a), Math.min(base + Math.max(a, b), end));
      if (layer.type === 'component') mark(base, Math.min(base + 1, end));
    }
  });
  for (let k = 0; k < n; ) {
    if (active[k]) {
      k++;
      continue;
    }
    let e = k;
    while (e < n && !active[e]) e++;
    if (e - k >= 2) {
      const a = k * STEP;
      const b = e * STEP;
      issues.push({
        rule: 'dead-zone', severity: 'info', path: `scenes[${Math.max(0, project.scenes.findIndex((sc) => a < sc.start + sc.duration - 1e-6))}]`, time: r2(a),
        message: `sem evento novo por ${(b - a).toFixed(1)} s (${fmt(a)}–${fmt(b)}): idle não conta como acontecimento`,
        fix: `traga a próxima entrada para ${fmt((a + b) / 2)} (meio do vão) ou corte o trecho`,
      });
    }
    k = e;
  }
}

const PACE_PATHS = new Set(['x', 'y', 'scale', 'scaleX', 'scaleY', 'opacity', 'rotation']);

/**
 * tween-pace: a segment of x/y/scale/opacity/rotation under 0.2 s reads as a jump; over 2 s it drags — except linear
 * (a deliberate drift, judged by linear-motion), a camera, or a layer that covers the frame (a background).
 */
function ruleTweenPace({ project, th, issues }: Ctx) {
  const { width: W, height: H, fps } = project.settings;
  each(project, (layer, scene, _si, _li, at) => {
    if (!isShown(layer)) return;
    let covers: boolean | undefined;
    const done = new Set<string>();
    for (const s of layerSegments(layer, scene)) {
      if (!PACE_PATHS.has(s.canon) || s.a.easing.type === 'hold') continue;
      const dt = s.b.time - s.a.time;
      if (dt <= 1 / fps + 1e-6) continue; // a one-frame step is a cut, not a tween
      const fast = dt < 0.2;
      if (!fast && !(dt > 2 && s.a.easing.type !== 'linear' && layer.type !== 'camera')) continue;
      if (!fast) {
        covers ??= coversFrame(layer, scene, th.charWidth, W, H);
        if (covers) continue;
      }
      const key = `${s.path}|${fast}`;
      if (done.has(key)) continue;
      done.add(key);
      issues.push({
        rule: 'tween-pace', severity: 'info', path: `${at}.keyframes["${s.path}"]`, layer: layer.name, time: r2(s.t0),
        message: fast ? `tween rápido: ${dt.toFixed(2)} s em "${s.path}" — lê como salto` : `tween lento: ${dt.toFixed(2)} s em "${s.path}" — arrasta`,
        fix: fast
          ? 'use 0.3–0.6 s numa entrada (0.2–0.35 s numa microinteração); um salto de propósito é corte, não tween'
          : 'encurte para 0.5–1.2 s numa entrada (até 2 s); deriva lenta de propósito: easing linear',
      });
    }
  });
}

/** offscreen-most: the layer's box is entirely outside the frame in more than half of the time it is visible (info) */
function ruleOffscreenMost({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  each(project, (layer, scene, _si, _li, at) => {
    if (!isShown(layer) || layer.type === 'null' || layer.type === 'camera') return;
    const win = windowEnd(layer, scene);
    if (win <= 0) return;
    const step = Math.max(0.1, win / 120);
    let seen = 0;
    let out = 0;
    for (let lt = 0; lt < win - 1e-9; lt += step) {
      if (worldOpacity(layer, scene, lt) <= 0.05) continue;
      const { rect: r } = worldRect(layer, lt, scene, th.charWidth);
      if (!(r.x1 > r.x0 || r.y1 > r.y0)) continue; // no box (empty vector…)
      seen++;
      if (r.x1 <= 0 || r.x0 >= W || r.y1 <= 0 || r.y0 >= H) out++;
    }
    if (!seen || out / seen <= 0.5) return;
    issues.push({
      rule: 'offscreen-most', severity: 'info', path: at, layer: layer.name, time: r2(scene.start + layer.start),
      message: `fora do quadro em ${Math.round((out / seen) * 100)}% do tempo visível`,
      fix: 'traga a camada para dentro do quadro (x/y), ou apague-a se sobrou de uma versão anterior; se uma câmera a revela de propósito, ignore',
    });
  });
}

/**
 * stagger-irregular: 3+ layers of a scene whose first segment animates the same paths for the same duration (±0.05 s)
 * and whose starts fit within 4× that duration — a stagger. Reported (info) when the largest deviation of the gaps
 * between starts is above 30% of their mean, with the regular starts as the fix.
 */
function ruleStaggerIrregular({ project, issues }: Ctx) {
  project.scenes.forEach((sc, si) => {
    const items: { key: string; start: number; dur: number }[] = [];
    for (const layer of sc.layers) {
      if (!isShown(layer) || layer.type === 'null' || layer.type === 'camera') continue;
      const segs = layerSegments(layer, sc).filter((s) => s.a.easing.type !== 'hold');
      if (!segs.length) continue;
      const first = Math.min(...segs.map((s) => s.t0));
      const head = segs.filter((s) => Math.abs(s.t0 - first) < 1e-6);
      items.push({ key: [...new Set(head.map((s) => s.canon))].sort().join(','), start: first - sc.start, dur: head[0].b.time - head[0].a.time });
    }
    const clusters: { key: string; dur: number; starts: number[] }[] = [];
    for (const it of items) {
      const c = clusters.find((x) => x.key === it.key && Math.abs(x.dur - it.dur) <= 0.05 + 1e-9);
      if (c) c.starts.push(it.start);
      else clusters.push({ key: it.key, dur: it.dur, starts: [it.start] });
    }
    for (const c of clusters) {
      if (c.starts.length < 3) continue;
      const starts = [...c.starts].sort((a, b) => a - b);
      const span = starts[starts.length - 1] - starts[0];
      if (!(span < 4 * c.dur)) continue;
      const gp = starts.slice(1).map((t, i) => t - starts[i]);
      const mean = span / gp.length;
      if (!(mean > 1e-6) || Math.max(...gp.map((g) => Math.abs(g - mean))) <= 0.3 * mean) continue;
      issues.push({
        rule: 'stagger-irregular', severity: 'info', path: `scenes[${si}]`, time: r2(sc.start + starts[0]),
        message: `stagger irregular em ${starts.length} camadas que entram do mesmo jeito: vãos de ${gp.map((g) => g.toFixed(2)).join(', ')} s entre os inícios (média ${mean.toFixed(2)} s)`,
        fix: `comece em ${starts.map((_, i) => (starts[0] + i * mean).toFixed(2)).join(', ')} s (passo ${mean.toFixed(2)} s)`,
      });
    }
  });
}

/** the noise floor of a camera movement, by property (null: not a camera movement) */
function cameraNoise(canon: string): number | null {
  if (canon === 'x' || canon === 'y') return 2;
  if (canon === 'scale' || canon === 'scaleX' || canon === 'scaleY') return 0.005;
  if (canon === 'rotation') return 0.5;
  return canon.startsWith('props.') ? 1 : null;
}

/**
 * camera (warn): more than 2 movements on one camera (movements = segments above the noise, merged when they overlap or
 * sit under 0.1 s apart); a spring/back/elastic/bounce segment (the world swings on a string); two visible cameras
 * active at once (only the first in the list counts).
 */
function ruleCamera({ project, issues }: Ctx) {
  const t2 = (t: number) => r2(t).toFixed(2);
  project.scenes.forEach((sc, si) => {
    const cams = sc.layers.map((l, li) => ({ l, li })).filter((c) => c.l.type === 'camera' && c.l.visible);
    for (const { l, li } of cams) {
      const at = `scenes[${si}].layers[${li}]`;
      const segs = layerSegments(l, sc).filter((s) => {
        const noise = cameraNoise(s.canon);
        return noise !== null && typeof s.a.value === 'number' && typeof s.b.value === 'number' && Math.abs(s.b.value - s.a.value) >= noise - 1e-9;
      });
      const moves: Interval[] = [];
      for (const s of [...segs].sort((p, q) => p.t0 - q.t0)) {
        const last = moves[moves.length - 1];
        if (last && s.t0 <= last[1] + 0.1) last[1] = Math.max(last[1], s.t1);
        else moves.push([s.t0, s.t1]);
      }
      if (moves.length > 2)
        issues.push({
          rule: 'camera', severity: 'warn', path: at, layer: l.name, time: r2(moves[0][0]),
          message: `a câmera faz ${moves.length} movimentos nesta cena (${moves.map(([a, b]) => `${t2(a)}–${t2(b)} s`).join(', ')}): mais de 2 por plano vira passeio`,
          fix: 'deixe 1–2 movimentos por plano (um empurrão e, no máximo, um reposicionamento) e corte para outra cena em vez de continuar passeando',
        });
      const bad = segs.filter((s) => ['spring', 'back', 'elastic', 'bounce'].includes(s.a.easing.type)).sort((p, q) => p.t0 - q.t0)[0];
      if (bad)
        issues.push({
          rule: 'camera', severity: 'warn', path: `${at}.keyframes["${bad.path}"]`, layer: l.name, time: r2(bad.t0),
          message: 'câmera com mola/back: o mundo balança num barbante',
          fix: 'expoOut nos pousos, easeInOut no reposicionamento',
        });
    }
    // two cameras active at once: the later ones in the list are ignored
    const win = (l: Layer): Interval => [l.start, Math.min(l.start + l.duration, sc.duration)];
    const reported: Interval[] = [];
    cams.forEach(({ l, li }, k) => {
      const [b0, b1] = win(l);
      let from = Infinity;
      let to = -Infinity;
      for (const prev of cams.slice(0, k)) {
        const [a0, a1] = win(prev.l);
        const o0 = Math.max(a0, b0);
        const o1 = Math.min(a1, b1);
        if (o1 > o0 + 1e-6) {
          from = Math.min(from, o0);
          to = Math.max(to, o1);
        }
      }
      if (from === Infinity || reported.some(([r0, r1]) => from >= r0 - 1e-6 && to <= r1 + 1e-6)) return;
      reported.push([from, to]);
      issues.push({
        rule: 'camera', severity: 'warn', path: `scenes[${si}].layers[${li}]`, layer: l.name, time: r2(sc.start + from),
        message: `duas câmeras ativas em ${t2(sc.start + from)}–${t2(sc.start + to)} s: só a primeira da lista vale`,
        fix: 'deixe uma câmera por vez: encurte a primeira (duration) e comece a segunda onde ela termina, ou apague a que sobra',
      });
    });
  });
}

// ---------- the agent's variation (v1.1): hook, numbers, pointer on a phone, last frame ----------

/** the layer's opacity × its parents' (parent chain inside the scene) */
function worldOpacity(layer: Layer, scene: Scene, localT: number, depth = 0): number {
  const o = numAt(layer, 'opacity', localT, { scene });
  const parent = layer.parent && depth < 16 ? scene.layers.find((l) => l.id === layer.parent) : undefined;
  if (!parent) return o;
  return o * worldOpacity(parent, scene, localT + layer.start - parent.start, depth + 1);
}

/** on screen at layer time `lt`: shown, opacity > 0.5, letters in (text), at least half of its box inside the frame */
function onScreen(layer: Layer, scene: Scene, lt: number, frame: Frame, charWidth: number): boolean {
  if (!isShown(layer) || lt < 0 || lt >= windowEnd(layer, scene)) return false;
  if (layer.type === 'text' && lt < textEntryEnd(layer) - 1e-6) return false;
  if (worldOpacity(layer, scene, lt) <= 0.5) return false;
  const r = worldRect(layer, lt, scene, charWidth).rect;
  const a = rectArea(r);
  return a > 0 && rectArea(clipRect(r, frame)) / a >= 0.5;
}

/**
 * hook-missing: `settings.hook.mustShow` lists what the briefing asks to see in the hook (layer names or ids); each must be
 * on screen by `settings.hook.by` s (revalidation: "o gancho não mostra mão+celular antes de 2,2 s").
 */
function ruleHook({ project, th, issues }: Ctx) {
  const hook = project.settings.hook;
  if (!hook) return;
  const { width, height, fps, durationSec } = project.settings;
  const frame = { width, height };
  const by = hook.by ?? 1.5;
  for (const want of hook.mustShow) {
    const key = want.trim().toLowerCase();
    const found: { layer: Layer; scene: Scene; at: string }[] = [];
    each(project, (l, sc, _si, _li, at) => {
      if (l.id === want || l.name.trim().toLowerCase() === key) found.push({ layer: l, scene: sc, at });
    });
    if (!found.length) {
      issues.push({
        rule: 'hook-missing', severity: 'warn', path: 'settings.hook.mustShow', time: 0,
        message: `settings.hook pede "${want}" no gancho, mas nenhuma camada tem esse nome ou id`,
        fix: 'Use o nome (ou o id) exato da camada que mostra o que o briefing pede no gancho — ou crie essa camada na cena 1.',
      });
      continue;
    }
    let first = Infinity;
    let where = found[0];
    for (const f of found) {
      const s0 = f.scene.start + f.layer.start;
      const stop = Math.min(durationSec, s0 + windowEnd(f.layer, f.scene));
      for (let k = Math.max(0, Math.ceil(s0 * fps - 1e-6)); k / fps < stop && k / fps < first; k++) {
        if (!onScreen(f.layer, f.scene, k / fps - s0, frame, th.charWidth)) continue;
        if (k / fps < first) {
          first = k / fps;
          where = f;
        }
        break;
      }
    }
    if (first <= by + 1e-6) continue;
    issues.push({
      rule: 'hook-missing', severity: 'warn', path: where.at, layer: where.layer.name, time: r2(Number.isFinite(first) ? first : 0),
      message: Number.isFinite(first)
        ? `"${want}" (pedido no gancho) só aparece inteiro em ${fmt(first)} — o briefing quer até ${by} s`
        : `"${want}" (pedido no gancho) nunca fica visível de verdade (opacidade > 0,5, dentro do quadro, letras já entradas)`,
      fix: `Traga "${want}" para o começo: entrando entre 0 e ${r2(Math.max(0.2, by - 0.6))} s e inteiro até ${by} s (start/delay menores, entrada mais curta), sem depender de outra cena.`,
    });
  }
}

/** a money / percent quantity read from a text */
interface Quantity {
  unit: string;
  value: number;
  /** the digits, sorted ("2.480" and "4.820" are the same digits swapped) */
  digits: string;
  /** the word that labels it ("saldo", "economia"), lowercase without accents */
  keyword: string | null;
  scene: number;
  path: string;
  layer: string;
  raw: string;
  time: number;
}

const QTY_RE = /(R\$|US\$|€|£|\$)?\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s?(%|mil\b|k\b|mi\b|milh(?:ão|ões)\b|M\b|bi\b)?/g;
const QTY_STOP = new Set(['por', 'com', 'ate', 'mais', 'menos', 'apenas', 'para', 'pra', 'seu', 'sua', 'seus', 'suas', 'the', 'for', 'and', 'you', 'your', 'uma', 'dos', 'das', 'nos', 'nas', 'sao', 'tem', 'foi', 'era', 'reais', 'real', 'mes', 'ano', 'dia', 'off', 'mil']);
const plainWord = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function parseAmount(s: string): number {
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last < 0) return Number(s);
  const tail = s.slice(last + 1);
  // "2.480" / "1,280,000": thousands; "4,8" / "49,90": decimals
  if (tail.length === 3) return Number(s.replace(/[.,]/g, ''));
  return Number(`${s.slice(0, last).replace(/[.,]/g, '')}.${tail}`);
}

/** money and percent amounts in a text, each with the word that labels it (the one before it, else the one after) */
export function quantitiesIn(text: string): { unit: string; value: number; digits: string; keyword: string | null; raw: string }[] {
  const out: { unit: string; value: number; digits: string; keyword: string | null; raw: string }[] = [];
  for (const line of text.split('\n')) {
    for (const m of line.matchAll(QTY_RE)) {
      const [raw, cur, num, suf] = m;
      const unit = cur ? (cur === 'US$' ? '$' : cur) : suf === '%' ? '%' : '';
      if (!unit) continue;
      const mult = !suf || suf === '%' ? 1 : /^(mil|k)$/i.test(suf) ? 1e3 : /^bi$/i.test(suf) ? 1e9 : 1e6;
      const value = parseAmount(num) * mult;
      if (!Number.isFinite(value)) continue;
      const words = (s: string) => (s.match(/\p{L}{3,}/gu) ?? []).map(plainWord).filter((w) => !QTY_STOP.has(w));
      const before = words(line.slice(0, m.index));
      const after = words(line.slice((m.index ?? 0) + raw.length));
      out.push({ unit, value, digits: num.replace(/\D/g, '').split('').sort().join(''), keyword: before.at(-1) ?? after[0] ?? null, raw: raw.trim() });
    }
  }
  return out;
}

/** 4820.5 → "4.820,5" (as the counters draw it; at most 2 decimals, so it reads back as the same amount) */
const ptBR = (v: number) => {
  const [i, f] = String(Math.abs(v)).split('.');
  return `${v < 0 ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${f ? `,${f.slice(0, 2)}` : ''}`;
};

/** the params of a component / procedural layer with the module's defaults filled in */
function paramsOf(project: Project, layer: Layer): Record<string, unknown> {
  const raw = ((layer as unknown as { props: { params?: Record<string, unknown> } }).props.params ?? {}) as Record<string, unknown>;
  let defs: Record<string, { default?: unknown }> | undefined;
  if (layer.type === 'component') defs = resolveComponent(project, layer.props.ref)?.params as never;
  if (layer.type === 'procedural') defs = (BUILTIN_PROCEDURALS as Record<string, { params?: Record<string, { default?: unknown }> }>)[layer.props.fn]?.params;
  const out: Record<string, unknown> = {};
  for (const [k, d] of Object.entries(defs ?? {})) out[k] = d?.default;
  return { ...out, ...raw };
}

/**
 * number-mismatch: the same amount told two ways in different scenes ("R$ 2.480 no saldo × R$ 4.820 no gráfico").
 * Conservative: same unit AND (the same label word before it, or the same digits in another order).
 */
function ruleNumbers({ project, issues }: Ctx) {
  const qs: Quantity[] = [];
  const add = (text: string, si: number, path: string, layer: string, time: number) => {
    for (const q of quantitiesIn(text)) qs.push({ ...q, scene: si, path, layer, time });
  };
  each(project, (l, sc, si, _li, at) => {
    if (!isShown(l)) return;
    const time = r2(sc.start + l.start);
    if (l.type === 'text') add(l.props.content, si, `${at}.props.content`, l.name, time);
    else if (l.type === 'component' || l.type === 'procedural') {
      // counters and stats: prefix + final value + suffix, labelled by their caption
      const p = paramsOf(project, l);
      const value = [p.to, p.value, p.target].find((v) => typeof v === 'number');
      const pre = typeof p.prefix === 'string' ? p.prefix : '';
      const suf = typeof p.suffix === 'string' ? p.suffix : '';
      const label = typeof p.label === 'string' ? p.label : '';
      if (typeof value === 'number' && /[$€£%]/.test(pre + suf)) add(`${pre}${ptBR(value)}${suf} ${label}`, si, `${at}.props.params`, l.name, time);
    }
  });
  const seen = new Set<string>();
  for (let i = 0; i < qs.length; i++)
    for (let j = 0; j < i; j++) {
      const a = qs[j];
      const b = qs[i];
      if (a.scene === b.scene || a.unit !== b.unit || Math.abs(a.value - b.value) < 1e-9) continue;
      const sameLabel = !!a.keyword && a.keyword === b.keyword;
      const swapped = a.unit !== '%' && a.digits.length >= 3 && a.digits === b.digits;
      if (!sameLabel && !swapped) continue;
      const key = `${a.path}|${b.path}|${a.raw}|${b.raw}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issues.push({
        rule: 'number-mismatch', severity: 'warn', path: b.path, layer: b.layer, time: b.time,
        message: `"${b.raw}" (cena ${b.scene + 1}, "${b.layer}") contradiz "${a.raw}" (cena ${a.scene + 1}, "${a.layer}")` +
          (sameLabel ? ` — os dois rotulados "${a.keyword}"` : ' — os mesmos dígitos em outra ordem'),
        fix: 'Use o mesmo valor nas duas cenas (o espectador compara: saldo, gráfico e contador contam a mesma história) — ou mude o rótulo se forem coisas diferentes.',
      });
    }
}

/** cursor-on-phone: a mouse arrow in a tall (phone) video — nobody uses a mouse on a phone; use a touch */
function ruleCursorOnPhone({ project, issues }: Ctx) {
  const { width: W, height: H, aspect } = project.settings;
  if (H < W * 1.2) return;
  const flag = (path: string, layer: string, time: number, fix: string) =>
    issues.push({
      rule: 'cursor-on-phone', severity: 'warn', path, layer, time,
      message: `cursor de mouse (seta) num vídeo ${aspect} — no celular ninguém usa mouse: soa como gravação de computador`,
      fix,
    });
  each(project, (l, sc, _si, _li, at) => {
    if (!isShown(l)) return;
    const time = r2(sc.start + l.start);
    if (l.type === 'cursor' && l.props.style === 'arrow') flag(`${at}.props.style`, l.name, time, 'Troque por toque: props.style = "touch" (dedo com onda no clique).');
    if (l.type === 'component') {
      const mod = resolveComponent(project, l.props.ref);
      if (!mod) return;
      let comp;
      try {
        comp = expandComponent(mod, l.props.ref, l.props.params as Record<string, unknown>, { duration: l.duration });
      } catch {
        return;
      }
      if (!comp.layers.some((x) => x.type === 'cursor' && x.props.style === 'arrow')) return;
      const param = 'pointer' in (mod.params ?? {}) ? 'pointer' : 'style';
      flag(`${at}.props.params.${param}`, l.name, time, `Troque por toque: params.${param} = "touch" no componente ${l.props.ref}.`);
    }
  });
  (project.comps ?? []).forEach((c, ci) =>
    c.layers.forEach((l, li) => {
      if (l.type === 'cursor' && isShown(l) && l.props.style === 'arrow')
        flag(`comps[${ci}].layers[${li}].props.style`, l.name, 0, 'Troque por toque: props.style = "touch" (dedo com onda no clique).');
    }),
  );
}

const BACKDROP_FN = /^(grid|texture|pattern|light|particles|bg|background|transition)\./;
const BACKDROP_REF = /background|backdrop|^bg-|texture|grain|transition|wipe|leak/;

/**
 * final-frame-fade: on the LAST frame a main piece (title, logo, counter, component) is still fading or its letters
 * are leaving ("a contagem esmaecendo no último quadro"). Movement at the end is final-hold's.
 */
function ruleFinalFrame({ project, th, issues }: Ctx) {
  const { durationSec: D, fps, width: W, height: H } = project.settings;
  const tEnd = D - 1 / fps;
  const si = project.scenes.findIndex((sc) => tEnd >= sc.start - 1e-9 && tEnd < sc.start + sc.duration - 1e-9);
  const sc = project.scenes[si];
  if (!sc) return;
  const F = W * H;
  const peak = (l: Layer, scene: Scene, end: number) => {
    let m = 0;
    for (let t = 0; t <= end; t += 0.1) m = Math.max(m, worldOpacity(l, scene, Math.min(t, end)));
    return m;
  };
  const principal = (l: Layer, scene: Scene, lt: number, minFont: number): boolean => {
    switch (l.type) {
      case 'text':
        return l.props.fontSize >= minFont;
      case 'image':
      case 'vector':
        return rectArea(worldRect(l, lt, scene, th.charWidth).rect) < 0.6 * F;
      case 'component':
        // components are pieces, even when big (a logo sting filling a square frame) — backdrops and transitions aside
        return !BACKDROP_REF.test(l.props.ref);
      case 'procedural':
        return !BACKDROP_FN.test(l.props.fn) && rectArea(worldRect(l, lt, scene, th.charWidth).rect) < 0.6 * F;
      default:
        return false;
    }
  };
  const minFont = H * (H > W ? th.tinyPortrait : th.tinyLandscape);
  sc.layers.forEach((layer, li) => {
    const lt = tEnd - sc.start - layer.start;
    if (!isShown(layer) || lt < 0 || lt >= windowEnd(layer, sc) || !principal(layer, sc, lt, minFont)) return;
    // under a transition cover closing the video (the clip goes on in the next one): what fades beneath is not seen
    const frame = { width: W, height: H };
    if (sc.layers.slice(li + 1).some((c) => isTransientCover(c, sc, tEnd - sc.start, frame, th.charWidth))) return;
    const at = `scenes[${si}].layers[${li}]`;
    const op = worldOpacity(layer, sc, lt);
    let why: string | null = null;
    let fix = 'Termine a saída antes (ou tire o fade-out): no último quadro a peça principal fica inteira, opacidade 1, parada ~0,6 s.';
    // fading NOW (still going down): a line dimmed on purpose and holding (kinetic type: the earlier words at 0.4) is fine
    const falling = (l: Layer, scene: Scene, t: number) => worldOpacity(l, scene, t) < worldOpacity(l, scene, Math.max(0, t - 0.15)) - 0.02;
    if (op > 0.05 && op < 0.9 && peak(layer, sc, lt) >= 0.9 && falling(layer, sc, lt)) why = `com opacidade ${op.toFixed(2)} (esmaecendo)`;
    else if (op >= 0.9 && layer.type === 'text' && layer.props.animator?.out) {
      const a = layer.props.animator;
      const out = a.out!;
      const total = out.duration + Math.max(0, textSteps(layer) - 1) * out.stagger;
      const start = layer.duration - out.delay - total;
      if (lt > start + 1e-6 && lt < layer.duration - out.delay - 1e-6) {
        why = 'com as letras saindo (animator.out)';
        fix = 'Tire a saída do texto final (animator.out = null) ou termine a camada antes do fim: o último quadro mostra a mensagem inteira.';
      }
    } else if (op >= 0.9 && layer.type === 'component') {
      // the component's own exit (fade/shrink at its end) running on the last frame
      const mod = resolveComponent(project, layer.props.ref);
      let comp;
      try {
        comp = mod ? expandComponent(mod, layer.props.ref, layer.props.params as Record<string, unknown>, { duration: layer.duration }) : null;
      } catch {
        comp = null;
      }
      if (mod && comp) {
        const c = componentTime(mod, layer.duration, lt);
        const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
        const fading = comp.layers.find((l) => {
          const ilt = c - l.start;
          if (!isShown(l) || ilt < 0 || ilt >= windowEnd(l, inner) || l.type === 'null' || l.type === 'camera') return false;
          const o = worldOpacity(l, inner, ilt);
          return o > 0.05 && o < 0.9 && peak(l, inner, ilt) >= 0.9 && falling(l, inner, ilt);
        });
        if (fading) {
          why = `saindo (a saída do próprio componente: "${fading.name}" com opacidade ${worldOpacity(fading, inner, c - fading.start).toFixed(2)})`;
          fix = 'exit' in (mod.params ?? {}) ? 'Desligue a saída: params.exit = false — a peça fica inteira no último quadro.' : 'Estenda a camada além do fim do vídeo ou termine o vídeo antes da saída do componente.';
        }
      }
    }
    if (!why) return;
    issues.push({
      rule: 'final-frame-fade', severity: 'warn', path: at, layer: layer.name, time: r2(tEnd),
      message: `no último quadro "${layer.name}" está ${why} — o vídeo termina com a peça sumindo`,
      fix,
    });
  });
}

// ---------- pixels ----------
export interface PixelLintOptions extends LintOptions {
  /** thumbnail width used for the analysis (default 270) */
  width?: number;
  /** a frame is a pop when it differs from both neighbours this many times more than the surrounding motion */
  popRatio?: number;
  /** minimum mean difference (0..1) for a pop */
  popMin?: number;
  /** minimum mean difference (0..1) for a flash at a scene cut */
  flashMin?: number;
  /** below this mean difference (0..1) two frames count as identical */
  staticEps?: number;
  /** seconds of identical frames (outside the end) to report */
  staticSec?: number;
}

/** Mean absolute differences between frames, from a low-res render of every frame. */
export interface FrameDiffs {
  fps: number;
  frames: number;
  /** d[i] = diff(frame i, frame i−1); d[0] = 0 */
  d: number[];
  /** s[i] = diff(frame i, frame i−2); s[0] = s[1] = 0 */
  s: number[];
  /** frame index where each scene after the first starts */
  cuts: number[];
}

/** Finds pops, frozen stretches and cut flashes in frame differences (pure; see lintPixels). */
export function analyzeFrameDiffs(fd: FrameDiffs, opts: PixelLintOptions = {}): LintIssue[] {
  const popRatio = opts.popRatio ?? 3;
  const popMin = opts.popMin ?? 0.01;
  const flashMin = opts.flashMin ?? 0.08;
  const eps = opts.staticEps ?? 0.0005;
  const staticSec = opts.staticSec ?? opts.thresholds?.longHold ?? 1;
  const { d, s, fps, frames: n, cuts } = fd;
  const issues: LintIssue[] = [];
  const isCutDiff = (i: number) => cuts.includes(i); // d[i] spans a cut when frame i starts a scene
  const at = (i: number) => r2(i / fps);

  for (let i = 1; i < n - 1; i++) {
    const a = d[i];
    const b = d[i + 1];
    const low = Math.min(a, b);
    const nearCut = isCutDiff(i) || isCutDiff(i + 1);
    const around = [i - 1, i + 2].filter((j) => j >= 1 && j < n && !isCutDiff(j)).map((j) => d[j]);
    const motion = Math.max(0, ...around);
    if (nearCut) {
      if (low > flashMin && low > popRatio * motion)
        issues.push({
          rule: 'pixel-flash',
          severity: 'warn',
          path: `frames[${i}]`,
          time: at(i),
          message: `frame ${i} (${fmt(i / fps)}) no corte de cena é diferente dos dois vizinhos (${(a * 100).toFixed(1)}% / ${(b * 100).toFixed(1)}%) — flash de 1 frame`,
          fix: 'Confira a transição: a cobertura deve terminar exatamente no fim da cena e a cena seguinte começar com o fundo da mesma cor.',
        });
    } else if (low > popMin && low > popRatio * Math.max(motion, s[i + 1]))
      issues.push({
        rule: 'pixel-pop',
        severity: 'warn',
        path: `frames[${i}]`,
        time: at(i),
        message: `frame ${i} (${fmt(i / fps)}) salta e volta: difere ${(low * 100).toFixed(1)}% dos vizinhos, que diferem ${(s[i + 1] * 100).toFixed(1)}% entre si`,
        fix: 'Procure um keyframe isolado (hold/valor fora da curva), uma camada que aparece por 1 frame ou start/duração que não batem.',
      });
  }

  // frozen stretches (identical frames), except the final hold
  let runStart = 0;
  for (let i = 1; i <= n; i++) {
    const still = i < n && d[i] < eps;
    if (still) continue;
    const len = (i - 1 - runStart) / fps;
    if (len > staticSec && i < n)
      issues.push({
        rule: 'pixel-static',
        severity: 'warn',
        path: `frames[${runStart}..${i - 1}]`,
        time: at(runStart),
        message: `${r2(len)} s de frames idênticos (${fmt(runStart / fps)}–${fmt((i - 1) / fps)})`,
        fix: 'Adicione movimento secundário (float, Ken Burns, wiggle sutil) ou encurte o trecho.',
      });
    runStart = i;
  }
  return finalizeIssues(issues, opts);
}

/**
 * Renders every frame at thumbnail size (the same renderFrame as the export, via the contact-sheet hook)
 * and measures how much each frame differs from the previous ones. Pixels never leave the page.
 */
/** Minimal page surface the pixel measurement needs (a Playwright page on render.html, already prepared). */
export interface PreparedPage {
  evaluate<R, A>(fn: (a: A) => R | Promise<R>, arg: A): Promise<R>;
}

/**
 * Frame-to-frame differences of every frame, measured on a render page that already has the project prepared
 * (window.__project set and __prepare done) — so `motionlabs review` reuses the page of its contact sheet.
 */
export async function frameDiffsOnPage(page: PreparedPage, project: Project, thumbWidth = 270): Promise<FrameDiffs> {
  const { fps, durationSec } = project.settings;
  const frames = Math.max(1, Math.round(durationSec * fps));
  const times = Array.from({ length: frames }, (_, i) => i / fps);
  const { d, s } = await page.evaluate(
    async ({ project, times, tw }: { project: Project; times: number[]; tw: number }) => {
      const w = window as unknown as { __sheet: (t: number[], c: number, w: number) => Promise<string> };
      const th = Math.round((tw * project.settings.height) / project.settings.width);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // no named helpers in here: the TS runner wraps them in __name(), which does not exist in the page
      const d: number[] = [0];
      const s: number[] = [0, 0];
      let prev: Uint8Array | null = null;
      let prev2: Uint8Array | null = null;
      const CHUNK = 20;
      for (let k = 0; k < times.length; k += CHUNK) {
        const ts = times.slice(k, k + CHUNK);
        // one row of thumbnails; gap and label height are derived from the sheet size
        const img = new Image();
        img.src = await w.__sheet(ts, ts.length, tw);
        await img.decode();
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        const gap = (img.width - ts.length * tw) / (ts.length + 1);
        const top = img.height - gap - th;
        for (let i = 0; i < ts.length; i++) {
          const px = ctx.getImageData(Math.round(gap + i * (tw + gap)), Math.round(top), tw, th).data;
          const cur = new Uint8Array(tw * th * 3);
          for (let p = 0, q = 0; p < px.length; p += 4, q += 3) {
            cur[q] = px[p];
            cur[q + 1] = px[p + 1];
            cur[q + 2] = px[p + 2];
          }
          for (const [ref, list] of [[prev, d], [prev2, s]] as [Uint8Array | null, number[]][]) {
            if (!ref) continue;
            let sum = 0;
            for (let p = 0; p < cur.length; p++) sum += Math.abs(cur[p] - ref[p]);
            list.push(sum / cur.length / 255);
          }
          prev2 = prev;
          prev = cur;
        }
      }
      return { d, s };
    },
    { project, times, tw: Math.round(thumbWidth) },
  );
  const cuts = project.scenes.slice(1).map((sc) => Math.round(sc.start * fps));
  return { fps, frames, d, s, cuts };
}

/** Opens a render page and prepares the project on it (fonts, images, video frames) — one page, many uses. */
export async function openPreparedPage(project: Project, dir: string) {
  const { getBrowser, startEngine } = await import('./engine');
  const engine = await startEngine();
  const page = await (await getBrowser()).newPage();
  await page.goto(`${engine.baseUrl}/render.html`);
  await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
  await page.evaluate(
    async ({ project, dir }) => {
      const w = window as unknown as { __project: unknown; __prepare: (p: unknown, d: string) => Promise<void> };
      w.__project = project;
      await w.__prepare(project, dir);
    },
    { project, dir },
  );
  return page;
}

export async function frameDiffs(dirOrFile: string, thumbWidth = 270): Promise<FrameDiffs> {
  const { readProject, resolveProjectDir } = await import('./io');
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const page = await openPreparedPage(project, dir);
  try {
    return await frameDiffsOnPage(page, project, thumbWidth);
  } finally {
    await page.close().catch(() => undefined);
  }
}

export async function lintPixels(dirOrFile: string, opts: PixelLintOptions = {}): Promise<LintIssue[]> {
  return analyzeFrameDiffs(await frameDiffs(dirOrFile, opts.width), opts);
}

/** Short, actionable text: one block per error/warning, worst first; infos are summarized unless `all`. */
export function formatLint(issues: LintIssue[], all = false): string {
  if (!issues.length) return 'Nenhum problema encontrado.';
  const count = (s: Severity) => issues.filter((i) => i.severity === s).length;
  const head = `${count('error')} erros, ${count('warn')} avisos, ${count('info')} infos`;
  const block = (i: LintIssue) => {
    const where = `${i.path}${i.layer ? ` "${i.layer}"` : ''}`;
    const t = i.time !== undefined ? `${i.time.toFixed(2)}s` : '';
    return `${i.severity.padEnd(5)} ${t.padStart(6)}  ${i.rule}  ${where}\n      ${i.message}\n      → ${i.fix}`;
  };
  const shown = all ? issues : issues.filter((i) => i.severity !== 'info');
  const lines = shown.map(block);
  if (!all && count('info')) {
    const byRule = new Map<string, number>();
    for (const i of issues) if (i.severity === 'info') byRule.set(i.rule, (byRule.get(i.rule) ?? 0) + 1);
    lines.push(`info: ${[...byRule].map(([r, n]) => `${r} ×${n}`).join(', ')} (detalhes com --all / json)`);
  }
  return [head, ...lines].join('\n');
}

// ---------- v1.1 blind revalidation: still ending, scramble caught mid-way, small product, persona names ----------

/** how much a kind of motion weighs for "the ending moves": particles are sparse dots, not the frame moving */
const endingWeight = (kind: string) => (kind.startsWith('procedural:particles.') ? 0.05 : 1);

/**
 * static-ending (blind revalidation: "final quase parado por ~3,5–5 s"): the last relevant movement comes 3.5 s or more
 * before the end (the measure misses small late moves — a word wave, a karaoke fill — by ~1–1.5 s, so 3.5 s, the low end
 * of what the reviewers described, keeps finished demos that end ~2 s still out of it). Relevant = ONE layer whose salience averaged over 0.5 s reaches the pacing threshold: a ticking digit,
 * a cursor blip, sparse particles and a handful of tiny moves at once do not keep the frame "alive".
 */
function ruleStaticEnding({ project, th, issues }: Ctx) {
  const { durationSec: D } = project.settings;
  if (D < 4) return;
  const motions = pacingMotions(project, th.charWidth)
    .map((m) => ({ key: `${m.layer}|${m.kind}`, a: m.from, b: Math.max(m.to, m.from + 0.1), w: m.salience * endingWeight(m.kind) }))
    .filter((m) => m.w > 0);
  const HALF = 0.25;
  let last = 0;
  for (let t = 0; t <= D + 1e-9; t += 1 / 30) {
    const act = new Map<string, number>();
    for (const m of motions) {
      const o = Math.min(m.b, t + HALF) - Math.max(m.a, t - HALF);
      if (o > 0) act.set(m.key, (act.get(m.key) ?? 0) + m.w * o);
    }
    if (Math.max(0, ...act.values()) / (2 * HALF) >= th.pacingSalience) last = Math.min(D, t);
  }
  // a slow, continuous move of a sizable piece is alive too (QA R-21: a title sliding 340 px until 4.8 s, a 6% push-in):
  // per 0.5 s it changes little of the frame, but the eye follows it
  const { width: W, height: H } = project.settings;
  project.scenes.forEach((sc) =>
    sc.layers.forEach((l) => {
      if (!isShown(l) || l.type === 'null' || l.type === 'camera' || faint(l, sc)) return;
      const mid = windowEnd(l, sc) / 2;
      const r = worldRect(l, mid, sc, th.charWidth);
      const big = l.type === 'text' ? l.props.fontSize * Math.hypot(r.matrix[2], r.matrix[3]) >= 0.05 * H : rectArea(clipRect(r.rect, { width: W, height: H })) >= 0.03 * W * H;
      if (!big) return;
      for (const [path, kfs] of Object.entries(l.keyframes)) {
        const p = canonicalPath(path);
        const reach = p === 'x' ? 0.02 * W : p === 'y' ? 0.02 * H : /^scale/.test(p) ? 0.03 : p === 'rotation' ? 3 : 0;
        if (!reach) continue;
        for (let i = 0; i < kfs.length - 1; i++) {
          const a = kfs[i];
          const b = kfs[i + 1];
          if (b.time - a.time < 0.5 || a.easing.type === 'hold' || typeof a.value !== 'number' || typeof b.value !== 'number') continue;
          if (Math.abs(b.value - a.value) < reach) continue;
          const end = sc.start + l.start + Math.min(b.time, windowEnd(l, sc));
          last = Math.max(last, Math.min(D, end));
        }
      }
    }),
  );
  const still = D - last;
  if (still < 3.5) return;
  issues.push({
    rule: 'static-ending', severity: 'warn', path: `scenes[${project.scenes.length - 1}]`, time: r2(last),
    message: `os últimos ${r2(still)} s ficam quase parados (último movimento relevante em ${fmt(last)}): o fim parece congelado — piscadas pequenas (um dígito, um cursor, partículas) não contam`,
    fix: `Encurte a última cena para ~1–1,5 s depois do último movimento (corte ~${r2(still - 1.2)} s), ou dê a ela um movimento de verdade até o fim (CTA que pulsa, câmera que aproxima devagar, marca que entra) — o respiro final é ~0,6–1 s.`,
  });
}

/** the hook's window: from the first beat to ~2 s, where the viewer decides to stay */
const HOOK = { from: 0.5, to: 2.2, salience: 0.03, still: 1 };

/**
 * hook-static (blind round 2: "o gancho fica quase parado de 0,5 a 2,2 s"): in short-form, from 0.5 s to ~2.2 s some
 * piece must keep making events — an entrance, a word swap, a counter, a cut. Measured like static-ending (one layer's
 * salience over 0.5 s), but slow pushes and drifts do not count here: a 6% zoom and a 1.5° tremble on the hook word
 * read as still to the reviewers. A still stretch of 1 s or more in that window is a warning.
 */
function ruleHookStatic({ project, th, issues }: Ctx) {
  const { durationSec: D, width: W, height: H } = project.settings;
  if (!(D <= 30 || H > W)) return;
  // a video has a hook; a piece on its own does not — a recipe preview (up to ~4.8 s, even with a transition into a
  // scene B) or one recipe stretched over a single scene
  if (project.scenes.length < 2 || D < 5) return;
  const to = Math.min(HOOK.to, D - 0.5);
  if (to - HOOK.from < HOOK.still) return;
  const motions = pacingMotions(project, th.charWidth)
    .filter((m) => !m.slow)
    .map((m) => ({ key: `${m.layer}|${m.kind}`, a: m.from, b: Math.max(m.to, m.from + 0.1), w: m.salience * endingWeight(m.kind) }))
    .filter((m) => m.w > 0);
  const HALF = 0.25;
  const alive = (t: number) => {
    const act = new Map<string, number>();
    for (const m of motions) {
      const o = Math.min(m.b, t + HALF) - Math.max(m.a, t - HALF);
      if (o > 0) act.set(m.key, (act.get(m.key) ?? 0) + m.w * o);
    }
    return Math.max(0, ...act.values()) / (2 * HALF) >= HOOK.salience;
  };
  let from: number | null = null;
  let worst: [number, number] | null = null;
  // alive(t) looks ±HALF around t, so every event bleeds HALF into the stillness on each side: give it back (QA R-37:
  // a 1.08 s still hook measured 0.58 s) — within the window, which is all that is judged
  const close = (t: number) => {
    if (from !== null) {
      const a = from > HOOK.from + 1e-6 ? Math.max(HOOK.from, from - HALF) : from;
      const b = t < to - 1e-6 ? Math.min(to, t + HALF) : t;
      if (b - a >= HOOK.still - 1e-6 && (!worst || b - a > worst[1] - worst[0])) worst = [a, b];
    }
    from = null;
  };
  for (let t = HOOK.from; t <= to + 1e-9; t += 1 / 30) {
    if (alive(t)) close(t);
    else from ??= t;
  }
  close(to);
  if (!worst) return;
  const [a, b] = worst as [number, number];
  issues.push({
    rule: 'hook-static', severity: 'warn', path: `scenes[${Math.max(0, project.scenes.findIndex((sc) => a < sc.start + sc.duration - 1e-6))}]`, time: r2(a),
    message: `o gancho fica quase parado de ${fmt(a)} a ${fmt(b)}: nos primeiros ~2 s algo precisa seguir acontecendo — zoom lento e tremor sutil não seguram o olhar`,
    fix: 'Encadeie eventos até ~2 s: entrada do elemento principal escalonada (palavra a palavra), troca de palavra ou número subindo por volta de 1–1,5 s, ou corte para o próximo plano antes de 1,5 s.',
  });
}

/** a counter may sit at zero this long on screen (the default chart.counter waits 0.1 s: 3–4 frames) */
const ZERO_HOLD = 0.2;

/**
 * counter-zero (blind round 2: a "+0" waiting on screen): a counter visible while it still shows 0 — a chart.counter
 * before its delay, or a number in an html layer ({{var}}) keyframed up from 0 — for more than 0.2 s.
 */
function ruleCounterZero({ project, issues }: Ctx) {
  const { fps } = project.settings;
  const report = (path: string, layer: string, time: number, sec: number, shows: string, fix: string) =>
    issues.push({
      rule: 'counter-zero', severity: 'warn', path, layer, time: r2(time),
      message: `${shows} fica na tela mostrando 0 por ${r2(sec)} s antes de contar: um contador parado em zero lê como dado vazio ("+0")`,
      fix,
    });
  /** longest run (s) of frames in [a, b) where `zero(t)` and the layer is seen */
  const run = (l: Layer, sc: Scene, a: number, b: number, zero: (t: number) => boolean): [number, number] => {
    let best: [number, number] = [0, 0];
    let from: number | null = null;
    for (let f = Math.ceil(a * fps); f / fps < b; f++) {
      const t = f / fps;
      if (zero(t) && numAt(l, 'opacity', t, { scene: sc }) >= 0.3) from ??= t;
      else {
        if (from !== null && t - from > best[1] - best[0]) best = [from, t];
        from = null;
      }
    }
    if (from !== null && b - from > best[1] - best[0]) best = [from, b];
    return best;
  };
  const check = (l: Layer, sc: Scene, path: string, base: number) => {
    if (!isShown(l)) return;
    const end = windowEnd(l, sc);
    if (l.type === 'procedural' && l.props.fn === 'chart.counter') {
      const p = (l.props.params ?? {}) as Record<string, unknown>;
      const from = typeof p.from === 'number' ? p.from : 0;
      const dec = typeof p.decimals === 'number' ? p.decimals : 0;
      const delay = typeof p.delay === 'number' ? p.delay : 0.1;
      if (Number(Math.abs(from).toFixed(dec)) !== 0) return;
      const [a, b] = run(l, sc, 0, Math.min(delay, end), () => true);
      if (b - a > ZERO_HOLD + 1e-6)
        report(path, l.name, base + l.start + a, b - a, `o contador "${l.name}" (${String(p.prefix ?? '')}0${String(p.suffix ?? '')})`,
          `Entre com ele já contando: delay ≤ 0,2 s, ou opacidade 0 até o delay (a entrada acompanha o início da contagem), ou comece de um valor diferente de zero (from).`);
      return;
    }
    if (l.type === 'html') {
      const names = new Map<string, number>();
      for (const m of `${l.props.html}`.matchAll(/\{\{\s*([\w-]+)\s*(?::\s*(\d+)\s*)?(?::\s*[A-Za-z]{2,3}(?:-[A-Za-z]{2})?\s*)?\}\}/g))
        if (l.keyframes[`props.vars.${m[1]}`]?.length) names.set(m[1], m[2] === undefined ? 2 : Number(m[2]));
      for (const [name, dec] of names) {
        const [a, b] = run(l, sc, 0, end, (t) => {
          const v = numAt(l, `props.vars.${name}`, t, { scene: sc });
          return Number(Math.abs(v).toFixed(dec)) === 0;
        });
        // only a zero BEFORE it counts up (a value that ends at 0 on purpose — a countdown reaching zero — is fine)
        const kfs = l.keyframes[`props.vars.${name}`];
        const first = kfs[0]?.value;
        if (b - a > ZERO_HOLD + 1e-6 && typeof first === 'number' && Number(Math.abs(first).toFixed(dec)) === 0 && a <= kfs[0].time + 1e-6)
          report(path, l.name, base + l.start + a, b - a, `o número {{${name}}} da camada html "${l.name}"`,
            `Comece a animar props.vars.${name} quando a camada aparece (o primeiro keyframe junto da entrada), ou parta de um valor diferente de zero.`);
      }
    }
  };
  project.scenes.forEach((sc, si) => sc.layers.forEach((l, li) => check(l, sc, `scenes[${si}].layers[${li}]`, sc.start)));
  (project.comps ?? []).forEach((c, ci) => {
    const inner = { id: c.id, name: c.name, start: 0, duration: c.duration, layers: c.layers } as Scene;
    c.layers.forEach((l, li) => check(l, inner, `comps[${ci}].layers[${li}]`, 0));
  });
}

/**
 * text-effect-long (blind revalidation: "quadros pegos no meio do embaralhamento parecem quebrados"): a scramble that
 * keeps the letters scrambled for more than 40% of the time the text is on screen.
 */
/** a text's time on screen (layer-local): until its window ends or a cover drawn above it takes the frame (the scene's way out) */
function screenEnd(project: Project, layer: Layer, sc: Scene): number {
  let screen = windowEnd(layer, sc);
  const li = sc.layers.indexOf(layer);
  // a cover opening the scene (a circle that opens onto it) is its way in, not out: only one after the text was seen
  let seen = false;
  for (let t = 0; li >= 0 && t < screen; t += 1 / 30) {
    const covered = sc.layers.some((c, ci) => ci > li && !c.masks?.some((m) => !m.hidden) && isTransientCover(c, sc, layer.start + t, project.settings, DEFAULT_THRESHOLDS.charWidth));
    if (!covered) seen = true;
    else if (seen) {
      screen = t;
      break;
    }
  }
  return screen;
}

/** a reveal by glyph (letter by letter, typing) of message-sized text: long from 0.6 s, or over 30% of its screen time */
const REVEAL_LONG = { sec: 0.6, share: 0.3, severity: 'info' as LintIssue['severity'] };

function ruleTextEffect({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  const minSize = (H > W ? th.tinyPortrait : th.tinyLandscape) * H;
  each(project, (layer, sc, _si, _li, at) => {
    if (layer.type !== 'text' || !isShown(layer)) return;
    const an = layer.props.animator;
    if (!an) return;
    const label = layer.props.content.replace(/\s+/g, ' ').trim().slice(0, 32);
    // blind round 2: "palavras pela metade" — a phrase revealed HARD for long is caught half-written: typed, or units
    // rising through a clip edge (glyphs cut in half), or letters popping in at once (no fade, or a fade much shorter
    // than the stagger) — part of the text whole, the rest absent. A soft rise/blur with overlapping letters reads fine,
    // and so does a single short word (the brand popping in).
    const steps = textSteps(layer);
    const content = layer.props.content.trim();
    const phrase = content.split(/\s+/).length >= 2 || [...content.replace(/\s+/g, '')].length > 8;
    const ph = an.in;
    const moves = !!ph && (Math.abs(ph.x) > 0.05 || Math.abs(ph.y) > 0.05);
    const hard = !!ph && steps > 1 && ((an.clip && moves && an.unit === 'letter') || (an.unit === 'letter' && (ph.opacity >= 0.99 ? ph.scale < 0.5 || an.clip : ph.duration <= 1.5 * ph.stagger)));
    const reveal: [number, number, string] | null = !phrase
      ? null
      : an.typing
        ? [an.typing.delay, typingEnd(an.typing, layer.props.content), 'digitado']
        : hard && ph
          ? [ph.delay, ph.delay + ph.duration + (steps - 1) * ph.stagger, an.clip && moves ? `revelado ${an.unit === 'word' ? 'palavra a palavra' : 'letra a letra'} através de um recorte` : 'revelado letra a letra de uma vez']
          : null;
    if (reveal && !an.scramble) {
      const [a, b, how] = reveal;
      const screen = screenEnd(project, layer, sc);
      const shown = screen - Math.max(0, a);
      const busy = Math.min(screen, b) - Math.max(0, a);
      const { matrix } = worldRect(layer, Math.min(screen, b), sc, th.charWidth);
      const size = layer.props.fontSize * Math.hypot(matrix[2], matrix[3]);
      if (shown > 0 && size >= minSize - 0.5 && microLabel(layer) === false && (busy >= REVEAL_LONG.sec - 1e-6 || busy > REVEAL_LONG.share * shown + 1e-6))
        // info (a weak finish signal for the critic): the recipes that ask for letters keep them; scramble stays warn
        issues.push({
          rule: 'text-effect-long', severity: REVEAL_LONG.severity, path: at, layer: layer.name, time: r2(sc.start + layer.start + Math.max(0, a)),
          message: `"${label}" é ${how} em ${r2(busy)} s (${Math.round((100 * busy) / shown)}% dos ${r2(shown)} s na tela): quadros pegos no meio mostram a palavra pela metade`,
          fix: 'Revele por palavra (unit: "word") ou em ≤ 0,5 s (duration e stagger menores) — ou troque por uma entrada suave (rise/blur com fade, letras se sobrepondo): frase de mensagem não deve ficar legível e incompleta.',
        });
    }
    const s = an.scramble;
    if (!s) return;
    const screen = screenEnd(project, layer, sc);
    // the text shows up when the scramble starts: its screen time runs from there
    const shown = screen - Math.max(0, s.delay);
    if (shown <= 0) return;
    const busy = Math.min(screen, scrambleEnd(s, textSteps(layer))) - Math.max(0, s.delay);
    if (busy <= 0.4 * shown + 1e-6) return;
    issues.push({
      rule: 'text-effect-long', severity: 'warn', path: at, layer: layer.name, time: r2(sc.start + layer.start + Math.max(0, s.delay)),
      message: `"${label}" fica embaralhado (scramble) ${r2(busy)} s dos ${r2(shown)} s em que está na tela (${Math.round((100 * busy) / shown)}%): quadros pegos no meio parecem texto quebrado`,
      fix: `Encurte o scramble (duration/stagger) para ≤ 40% do tempo de tela (~${r2(0.4 * shown)} s), ou deixe o texto mais tempo na tela depois de assentar.`,
    });
  });
}

const SCREEN_NAME = /(^|[^a-zà-ÿ])(tela|screen|app|celular|phone|mockup)([^a-zà-ÿ]|$)/i;

/** the product's share of a layer's box: the phone of phone-frame / phone-hand is 600 of their 1080 px; a screen (html or
 * precomp named like one, QA R-22) is all of it */
function productShare(l: Layer, project: Project): number {
  if (l.type === 'component' && /^phone-(frame|hand)$/.test(l.props.ref)) return 600 / 1080;
  if (l.type === 'html' && SCREEN_NAME.test(l.name)) return 1;
  if (l.type === 'comp') {
    const comp = project.comps?.find((c) => c.id === l.props.compId);
    if (SCREEN_NAME.test(`${l.name} ${comp?.name ?? ''}`)) return 1;
  }
  return 0;
}

/**
 * small-product (blind revalidation: "celular pequeno demais na cena de produto, ~1/3 da largura"): in a vertical video, a
 * phone (phone-frame, phone-hand) or an html screen never wider than 45% of the frame, even at its largest.
 */
function ruleSmallProduct({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  if (H <= W) return;
  project.scenes.forEach((sc, si) =>
    sc.layers.forEach((l, li) => {
      const share = isShown(l) ? productShare(l, project) : 0;
      if (!share) return;
      const end = windowEnd(l, sc);
      let best = 0;
      let when = 0;
      for (let t = 0; t < end; t += 0.1) {
        if (worldOpacity(l, sc, t) < 0.5) continue;
        const r = worldRect(l, t, sc, th.charWidth).rect;
        const w = (r.x1 - r.x0) * share;
        if (w > best) {
          best = w;
          when = t;
        }
      }
      if (best <= 0 || best >= 0.45 * W) return;
      issues.push({
        rule: 'small-product', severity: 'warn', path: `scenes[${si}].layers[${li}]`, layer: l.name, time: r2(sc.start + l.start + when),
        message: `o produto (${l.type === 'html' ? 'tela' : 'celular'}) ocupa no máximo ${Math.round((100 * best) / W)}% da largura num vídeo vertical: fica pequeno demais para ler a tela`,
        fix: `Aumente para ~55–70% da largura (scale ${r2(((0.6 * W) / best) * numAt(l, 'scale', when, { scene: sc }))} ou width maior), ou aproxime com a câmera na cena do produto.`,
      });
    }),
  );
}

const GREETING = /(?:^|[^\p{L}])(?:oi|olá|ola|ei|hey|hi|hello|bom dia|boa tarde|boa noite|bem-vind[oa])\s*,?\s+(\p{Lu}\p{Ll}{2,14})(?![\p{L}])/gu;
const PERSON_LAYER = /autor|author|nome|name|persona|cliente|usu[aá]ri/i;
const PERSON_PARAM = /^(author|name|user|persona|customer|cliente|autor|nome)$/i;
const FULL_NAME = /^(\p{Lu}\p{Ll}{2,14})(?:\s+(?:d[aeo]s?\s+)?\p{Lu}\p{Ll}+){0,3}$/u;

/** first names a text reads as a person's: after a greeting ("oi, Ana") or the whole text when it is a name field */
function personNames(text: string, nameField: boolean): string[] {
  const out = [...text.matchAll(GREETING)].map((m) => m[1]);
  const m = nameField ? FULL_NAME.exec(text.trim()) : null;
  if (m) out.push(m[1]);
  return out;
}

/**
 * name-mismatch (blind revalidation: persona "Ana" in the app × "Marina" in the testimonial): two first names used as the
 * person in different scenes (greetings, author/name fields, component params) that never appear together — conservative,
 * info only: they may be two real people.
 */
function ruleNames({ project, issues }: Ctx) {
  const where = new Map<string, Set<number>>();
  const add = (name: string, scenes: Iterable<number>) => {
    const set = where.get(name) ?? new Set<number>();
    for (const s of scenes) set.add(s);
    where.set(name, set);
  };
  const htmlText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\{\{[^}]*\}\}/g, ' ').replace(/\s+/g, ' ');
  const fromLayer = (l: Layer, scenes: number[]) => {
    if (l.type === 'text') for (const n of personNames(l.props.content, PERSON_LAYER.test(l.name))) add(n, scenes);
    else if (l.type === 'html') for (const n of personNames(htmlText(l.props.html), false)) add(n, scenes);
    else if (l.type === 'component')
      for (const [k, v] of Object.entries(l.props.params ?? {})) if (typeof v === 'string') for (const n of personNames(v, PERSON_PARAM.test(k))) add(n, scenes);
  };
  // precomps count in every scene that draws them (a comp layer, or a component param pointing at the comp)
  const compScenes = new Map<string, number[]>();
  project.scenes.forEach((sc, si) =>
    sc.layers.forEach((l) => {
      const ids = l.type === 'comp' ? [l.props.compId] : l.type === 'component' ? Object.values(l.props.params ?? {}).filter((v): v is string => typeof v === 'string') : [];
      for (const id of ids) compScenes.set(id, [...(compScenes.get(id) ?? []), si]);
    }),
  );
  project.scenes.forEach((sc, si) => sc.layers.forEach((l) => fromLayer(l, [si])));
  for (const c of project.comps ?? []) {
    const scenes = compScenes.get(c.id);
    if (scenes?.length) for (const l of c.layers) fromLayer(l, scenes);
  }
  const names = [...where.keys()];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = where.get(names[i])!;
      const b = where.get(names[j])!;
      if ([...a].some((s) => b.has(s))) continue;
      const sa = Math.min(...a);
      const sb = Math.min(...b);
      const later = Math.max(sa, sb);
      issues.push({
        rule: 'name-mismatch', severity: 'info', path: `scenes[${later}]`, time: r2(project.scenes[later].start),
        message: `"${names[i]}" (cena ${sa + 1}) e "${names[j]}" (cena ${sb + 1}) aparecem como a pessoa do vídeo: se é a mesma persona, use um nome só`,
        fix: `Use um nome só nos dois lugares (ex.: "${names[i]}" na saudação da tela e no autor do depoimento), ou deixe claro que são pessoas diferentes.`,
      });
    }
}

// ---------- tap-off-center (blind revalidation: "o toque na borda do botão") ----------

const BUTTON_NAME = /bot[aã]o|button|\bcta\b|p[ií]lula|pill/i;
const BUTTON_REF = /button|\bcta\b/i;
/** how far from the target's centre a tap may land, as a fraction of its half-size per axis */
const TAP_OFF = 0.4;

/** a point in a layer's local space (its anchor at 0,0) → frame px at layer time `lt`, as the render poses it */
function pointToFrame(layer: Layer, lt: number, scene: Scene): (x: number, y: number) => [number, number] {
  const proj = projector(layer, lt, scene);
  const { matrix } = layerPose(layer, lt, { scene });
  return (x, y) => (proj ? proj(x, y) : apply(matrix, x, y));
}

interface TapHit {
  /** the cursor tap and the target, in the same space (frame px, or a component's own space) */
  tip: [number, number];
  target: Layer;
  rect: Rect;
}

/**
 * The clickable piece under a tap at scene time `t`: a button-like layer (named botão/button/cta/pílula/pill, or a
 * cta/button component) under the tip — or within 1.5× its box (a tap beside the button is worse) — else the topmost
 * visible non-text layer under it, else a text. Backgrounds (≥ 90% of the space) never are.
 */
function tapTarget(project: Project | null, scene: Scene, cursor: Layer, t: number, tip: [number, number], space: { width: number; height: number }, charWidth: number): TapHit | null {
  const cands: { l: Layer; rect: Rect; named: boolean }[] = [];
  for (const l of scene.layers) {
    if (l === cursor || !isShown(l) || l.type === 'null' || l.type === 'camera' || l.type === 'cursor') continue;
    const lt = t - l.start;
    if (lt < 0 || lt >= windowEnd(l, scene) || worldOpacity(l, scene, lt) < 0.5) continue;
    const rect = project ? coverRect(project, l, lt, scene, charWidth) : worldRect(l, lt, scene, charWidth).rect;
    if (rectArea(clipRect(rect, space)) >= 0.9 * space.width * space.height || rectArea(rect) <= 0) continue;
    const named = (l.type === 'component' && BUTTON_REF.test(l.props.ref)) || (l.type !== 'component' && BUTTON_NAME.test(l.name));
    cands.push({ l, rect, named });
  }
  const within = (r: Rect, k: number) => {
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    return Math.abs(tip[0] - cx) <= ((r.x1 - r.x0) / 2) * k && Math.abs(tip[1] - cy) <= ((r.y1 - r.y0) / 2) * k;
  };
  const pick = (list: typeof cands) => (list.length ? list[list.length - 1] : null); // topmost = drawn last
  const hit =
    pick(cands.filter((c) => c.named && within(c.rect, 1))) ??
    pick(cands.filter((c) => c.named && within(c.rect, 1.5))) ??
    pick(cands.filter((c) => c.l.type !== 'text' && within(c.rect, 1))) ??
    pick(cands.filter((c) => within(c.rect, 1)));
  return hit ? { tip, target: hit.l, rect: hit.rect } : null;
}

/** how far off the target's centre (max over the axes of |d| / half-size; within ~12 px counts as centred) */
function tapOffset(h: TapHit): number {
  const hw = Math.max(1, (h.rect.x1 - h.rect.x0) / 2);
  const hh = Math.max(1, (h.rect.y1 - h.rect.y0) / 2);
  const dx = Math.max(0, Math.abs(h.tip[0] - (h.rect.x0 + h.rect.x1) / 2) - 12);
  const dy = Math.max(0, Math.abs(h.tip[1] - (h.rect.y0 + h.rect.y1) / 2) - 12);
  return Math.max(dx / hw, dy / hh);
}

/**
 * tap-off-center (blind revalidation: the tap lands on the edge of the button): every click of a cursor — in a scene,
 * or the component's own cursor inside a component (cta-button) — measured against the clickable piece under it.
 */
function ruleTaps({ project, th, issues }: Ctx) {
  const frame = project.settings;
  const report = (path: string, layer: string, time: number, h: TapHit, fix: string) => {
    const off = tapOffset(h);
    if (off <= TAP_OFF) return;
    issues.push({
      rule: 'tap-off-center', severity: 'warn', path, layer, time: r2(time),
      message: `o toque em ${fmt(time)} cai a ${Math.round(off * 100)}% do centro de "${h.target.name}" (perto da borda): parece que errou o botão`,
      fix,
    });
  };
  project.scenes.forEach((sc, si) =>
    sc.layers.forEach((l, li) => {
      if (!isShown(l)) return;
      if (l.type === 'cursor') {
        for (const c of l.props.clicks) {
          if (c.time < 0 || c.time >= windowEnd(l, sc)) continue;
          // the cursor's pose already sits on its tip (the render places the layer at cursorPosition)
          const tip = pointToFrame(l, c.time, sc)(0, 0);
          const h = tapTarget(project, sc, l, l.start + c.time, tip, frame, th.charWidth);
          if (!h) continue;
          const cx = Math.round((h.rect.x0 + h.rect.x1) / 2);
          const cy = Math.round((h.rect.y0 + h.rect.y1) / 2);
          report(`scenes[${si}].layers[${li}].props.clicks`, l.name, sc.start + l.start + c.time, h,
            `Mire o centro: no clique (${r2(c.time)} s do cursor) a ponta em (${cx}, ${cy}) na tela — ±${Math.round(TAP_OFF * 100)}% do meio-tamanho de "${h.target.name}".`);
          // the click ring is drawn where the cursor IS while it plays (0.5 s): a finger leaving right after the tap drags
          // the ring off the button (blind round 3: "o ripple caiu abaixo do botão")
          for (let dt = 1 / project.settings.fps; dt <= RIPPLE_DURATION * 0.66 && c.time + dt < windowEnd(l, sc); dt += 1 / project.settings.fps) {
            const [x, y] = pointToFrame(l, c.time + dt, sc)(0, 0);
            if (x >= h.rect.x0 && x <= h.rect.x1 && y >= h.rect.y0 && y <= h.rect.y1) continue;
            issues.push({
              rule: 'tap-off-center', severity: 'warn', path: `scenes[${si}].layers[${li}].props.points`, layer: l.name, time: r2(sc.start + l.start + c.time + dt),
              message: `o anel do toque sai de "${h.target.name}" ${r2(dt)} s depois do clique: o cursor se move enquanto o anel ainda aparece e o arrasta para fora do botão`,
              fix: `Segure o cursor no ponto do clique até ~${r2(RIPPLE_DURATION)} s depois dele (um ponto de cursor em ${r2(c.time + RIPPLE_DURATION)} s no mesmo lugar) antes de sair.`,
            });
            break;
          }
        }
        return;
      }
      if (l.type !== 'component') return;
      // the component's own cursor clicking its own button (cta-button): in the component's space
      const mod = resolveComponent(project, l.props.ref);
      if (!mod) return;
      let comp;
      try {
        comp = expandComponent(mod, l.props.ref, l.props.params as Record<string, unknown>, { duration: l.duration });
      } catch {
        return;
      }
      const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
      for (const cur of comp.layers) {
        if (cur.type !== 'cursor' || !isShown(cur)) continue;
        for (const c of cur.props.clicks) {
          const tip = apply(layerPose(cur, c.time, { scene: inner }).matrix, 0, 0);
          const h = tapTarget(null, inner, cur, cur.start + c.time, tip, comp, th.charWidth);
          if (!h) continue;
          report(`scenes[${si}].layers[${li}]`, l.name, sc.start + l.start + cur.start + c.time, h,
            `O ponteiro do componente ${l.props.ref} mira longe do centro de "${h.target.name}": ajuste o parâmetro de ponteiro (pointer) ou o próprio componente.`);
        }
      }
    }),
  );
}

/** a countdown's shown value: its digit groups ("00:01", "3", "07:23:59:04") read as one number; null when not a number */
function countValue(text: string): number | null {
  const t = text.trim();
  if (!/\d/.test(t) || !/^[^\d]{0,4}[\d\s:.,]+[^\d]{0,12}$/.test(t)) return null;
  return (t.match(/\d+/g) ?? []).reduce((a, g) => a * 1000 + Number(g), 0);
}

/**
 * frozen-countdown (blind round 2: "contagem regressiva congelada em 01 no fim"): a countdown made by hand — a text
 * swapping through decreasing numbers, numeric texts following one another in place, or an html number stepping
 * down (hold keyframes) — that stops on a value other than zero and stays on screen for 1.5 s or more (or 1.5 ticks).
 */
function ruleFrozenCountdown({ project, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  const report = (path: string, layer: string, time: number, shown: string, hold: number) =>
    issues.push({
      rule: 'frozen-countdown', severity: 'warn', path, layer, time: r2(time),
      message: `a contagem regressiva para em "${shown}" e fica assim ${r2(hold)} s: parece travada (não chega a zero nem sai)`,
      fix: 'Leve a contagem até o fim (zero / "JÁ!") antes de segurar, ou corte/saia logo depois do último número (≤ 1 tick) — um relógio parado no meio lê como erro.',
    });
  const long = (hold: number, tick: number) => hold >= Math.max(1.5, 1.5 * tick) - 1e-6;
  project.scenes.forEach((sc, si) => {
    const nums: { l: Layer; li: number; v: number; text: string }[] = [];
    sc.layers.forEach((l, li) => {
      if (!isShown(l)) return;
      const at = `scenes[${si}].layers[${li}]`;
      if (l.type === 'text') {
        const sw = l.props.animator?.swap;
        const targets = sw ? swapTargets(sw) : [];
        if (sw && targets.length >= 2) {
          const seq = [l.props.content, ...targets];
          const vals = seq.map(countValue);
          if (vals.every((v, i) => v !== null && (i === 0 || v < vals[i - 1]!)) && vals.at(-1) !== 0) {
            const tick = swapEvery(sw);
            const last = sw.at + (targets.length - 1) * tick;
            const hold = screenEnd(project, l, sc) - last;
            if (long(hold, tick)) report(at, l.name, sc.start + l.start + last, seq.at(-1)!, hold);
          }
          return;
        }
        const v = countValue(l.props.content);
        if (v !== null && !l.props.animator?.swap) nums.push({ l, li, v, text: l.props.content.trim() });
        return;
      }
      if (l.type === 'html') {
        for (const [path, kfs] of Object.entries(l.keyframes)) {
          if (!path.startsWith('props.vars.') || kfs.length < 3) continue;
          const vals = kfs.map((k) => k.value);
          if (!vals.every((v, i) => typeof v === 'number' && (i === 0 || v < (vals[i - 1] as number)))) continue;
          if (!kfs.slice(0, -1).every((k) => k.easing.type === 'hold')) continue;
          const lastV = vals.at(-1) as number;
          if (Math.round(lastV) === 0) continue;
          const steps = kfs.slice(1).map((k, i) => k.time - kfs[i].time);
          const tick = steps.sort((a, b) => a - b)[Math.floor(steps.length / 2)];
          const hold = windowEnd(l, sc) - kfs.at(-1)!.time;
          if (long(hold, tick)) report(at, l.name, sc.start + l.start + kfs.at(-1)!.time, `${path.slice(11)} = ${Math.round(lastV)}`, hold);
        }
      }
    });
    // numeric texts following one another in the same place, counting down
    const near = (a: Layer, b: Layer) => Math.abs(numAt(a, 'x', 0, { scene: sc }) - numAt(b, 'x', 0, { scene: sc })) <= 0.05 * W && Math.abs(numAt(a, 'y', 0, { scene: sc }) - numAt(b, 'y', 0, { scene: sc })) <= 0.05 * H;
    const used = new Set<Layer>();
    for (const n of [...nums].sort((a, b) => a.l.start - b.l.start)) {
      if (used.has(n.l)) continue;
      const chain = [n];
      for (const m of [...nums].sort((a, b) => a.l.start - b.l.start)) {
        const prev = chain.at(-1)!;
        if (m === prev || used.has(m.l) || !near(prev.l, m.l) || m.v >= prev.v) continue;
        if (Math.abs(m.l.start - (prev.l.start + windowEnd(prev.l, sc))) <= 0.15) chain.push(m);
      }
      if (chain.length < 3) continue;
      chain.forEach((c) => used.add(c.l));
      const last = chain.at(-1)!;
      if (last.v === 0) continue;
      const ticks = chain.slice(0, -1).map((c) => windowEnd(c.l, sc)).sort((a, b) => a - b);
      const tick = ticks[Math.floor(ticks.length / 2)];
      const hold = windowEnd(last.l, sc);
      if (long(hold, tick)) report(`scenes[${si}].layers[${last.li}]`, last.l.name, sc.start + last.l.start, last.text, hold);
    }
  });
}

/** the shapes (and content pieces: screen precomps, html, pictures) a component draws at layer time `lt`, in frame px, with how opaque each one is */
function componentShapes(project: Project, layer: Extract<Layer, { type: 'component' }>, lt: number, sc: Scene, charWidth: number): { name: string; rect: Rect; alpha: number }[] {
  const mod = resolveComponent(project, layer.props.ref);
  if (!mod) return [];
  let comp;
  try {
    comp = expandComponent(mod, layer.props.ref, layer.props.params as Record<string, unknown>, { duration: layer.duration });
  } catch {
    return [];
  }
  const c = componentTime(mod, layer.duration, lt);
  const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
  const ev = evaluatedLayer(layer, lt, { scene: sc });
  const w = ev.type === 'component' ? ev.props.width : layer.props.width;
  const h = ev.type === 'component' ? ev.props.height : layer.props.height;
  const { matrix } = worldRect(layer, lt, sc, charWidth);
  const toFrame = (x: number, y: number) => apply(matrix, -layer.anchorX * w + x * (w / comp.width), -layer.anchorY * h + y * (h / comp.height));
  const outer = numAt(layer, 'opacity', lt, { scene: sc });
  const out: { name: string; rect: Rect; alpha: number }[] = [];
  for (const l of comp.layers) {
    const t = c - l.start;
    // shapes, and the content pieces (a screen precomp, an html panel, a picture) — those opaque as drawn
    if (!['shape', 'comp', 'html', 'image', 'video'].includes(l.type) || !isShown(l) || t < 0 || t >= windowEnd(l, inner)) continue;
    const r = worldRect(l, t, inner, charWidth).rect;
    const pts = [toFrame(r.x0, r.y0), toFrame(r.x1, r.y0), toFrame(r.x1, r.y1), toFrame(r.x0, r.y1)];
    out.push({
      name: `${layer.name} · ${l.name}`,
      rect: { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) },
      alpha: outer * numAt(l, 'opacity', t, { scene: inner }) * (l.type === 'shape' ? colorAlpha(l, t, inner) : 1),
    });
  }
  return out;
}

/** a card this see-through lets what is under it read through (the blind round 2 banner was 95% opaque) */
const SEE_THROUGH = { min: 0.15, max: 0.98 };

/**
 * overlay-translucent (blind round 2: "notificação translúcida" — the app's balance read through the banner): a card
 * at rest (a shape, or a shape a component draws: banner, toast, panel), 3–90% of the frame and see-through
 * (opacity × fill alpha between 0.15 and 0.98), drawn over text — a text layer, an html layer, a precomp or a device
 * screen below it. A full-frame scrim or a faint tint is not a card.
 */
function ruleOverlayTranslucent({ project, th, issues }: Ctx) {
  const { width: W, height: H } = project.settings;
  const F = W * H;
  const frame = { width: W, height: H };
  project.scenes.forEach((sc, si) => {
    const seen = new Set<string>();
    for (let t = 0; t < sc.duration; t += 0.25) {
      sc.layers.forEach((o, oi) => {
        if (!isShown(o) || (o.type !== 'shape' && o.type !== 'component')) return;
        const lt = t - o.start;
        if (lt < 0 || lt >= windowEnd(o, sc)) return;
        // at rest: the same opacity 0.1 s later (a card fading in or out is not the problem)
        const op = numAt(o, 'opacity', lt, { scene: sc });
        if (Math.abs(op - numAt(o, 'opacity', Math.min(windowEnd(o, sc) - 1e-3, lt + 0.1), { scene: sc })) > 0.02) return;
        const cards = o.type === 'shape'
          ? [{ name: o.name, rect: worldRect(o, lt, sc, th.charWidth).rect, alpha: op * colorAlpha(o, lt, sc) }]
          : componentShapes(project, o, lt, sc, th.charWidth);
        for (const card of cards) {
          const area = rectArea(clipRect(card.rect, frame));
          if (card.alpha < SEE_THROUGH.min || card.alpha >= SEE_THROUGH.max || area < 0.03 * F || area >= 0.9 * F) continue;
          for (let ui = 0; ui < oi; ui++) {
            const u = sc.layers[ui];
            const ut = t - u.start;
            if (!isShown(u) || ut < 0 || ut >= windowEnd(u, sc) || numAt(u, 'opacity', ut, { scene: sc }) < 0.5) continue;
            const device = u.type === 'component' && /^phone-(frame|hand)$/.test(u.props.ref) && !!(u.props.params as Record<string, unknown>)?.screenComp;
            if (u.type !== 'text' && u.type !== 'html' && u.type !== 'comp' && !device) continue;
            // a text to read: a decorative quote mark or bullet behind a card is not one
            if (u.type === 'text' && (u.props.content.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2) continue;
            const ur = u.type === 'component' ? coverRect(project, u, ut, sc, th.charWidth) : worldRect(u, ut, sc, th.charWidth).rect;
            const under = rectArea(clipRect(ur, frame));
            const ov = overlap(clipRect(card.rect, frame), clipRect(ur, frame));
            // a text under it at all; a screen or a precomp under a good part of the card
            if (under <= 0 || ov < (u.type === 'text' ? 0.2 * under : 0.2 * area)) continue;
            const key = `${card.name}|${u.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            issues.push({
              rule: 'overlay-translucent', severity: 'warn', path: `scenes[${si}].layers[${oi}]`, layer: o.name, time: r2(sc.start + t),
              message: `"${card.name}" é translúcido (${Math.round(card.alpha * 100)}% opaco) sobre "${u.name}": o que está embaixo aparece através do card e briga com o texto dele`,
              fix: 'Deixe o card opaco (cor sem transparência, opacidade 1), ou tire o conteúdo de baixo dessa área enquanto o card está na tela.',
            });
          }
        }
      });
    }
  });
}

/** a growing cover reads as a spot while its disc is this small (diagonal / the frame's short side) */
const COVER_SPOT = { min: 0.02, max: 0.4, frames: 2 };

/**
 * cover-origin (blind round 2, QA R-28: "disco creme furando o card do saldo", "bolinha roxa no A de CAOS"): a
 * transition cover (a shape that grows to cover the frame) born as a small disc ON content still on screen — a text,
 * a card, a precomp/screen — in another color than what it sits on. While small it reads as a hole or a stain; born
 * from the background, or from an element of its own color (a circle growing out of the button), it reads as the move.
 */
function ruleCoverOrigin({ project, th, issues }: Ctx) {
  const frame = project.settings;
  const short = Math.min(frame.width, frame.height);
  const F = frame.width * frame.height;
  const step = 1 / frame.fps;
  /** layer-local time it first covers the frame (a transition cover), else -1 */
  const coverAt = (c: Layer, sc: Scene) => {
    for (let lt = 0; lt < windowEnd(c, sc); lt += step) if (isTransientCover(c, sc, c.start + lt, frame, th.charWidth)) return lt;
    return -1;
  };
  project.scenes.forEach((sc, si) => {
    // the pieces of transitions (a ring then a disc): one growing over another is the transition itself
    const covers = new Set(sc.layers.filter((l) => isShown(l) && coverAt(l, sc) >= 0));
    sc.layers.forEach((c, ci) => {
      if (c.type !== 'shape' || !covers.has(c)) return;
      // the moment it covers the frame: it must get there growing from small
      const full = coverAt(c, sc);
      if (full <= 0) return;
      let hits = 0;
      let first: { t: number; under: string; color: string } | null = null;
      for (let lt = 0; lt < full; lt += step) {
        if (numAt(c, 'opacity', lt, { scene: sc }) < 0.5) continue;
        const color = valueAt(c, 'color', lt, { scene: sc });
        if (typeof color !== 'string' || !color.startsWith('#') || hexToRgb(color)[3] < 0.5) continue;
        const r = worldRect(c, lt, sc, th.charWidth).rect;
        const d = Math.hypot(r.x1 - r.x0, r.y1 - r.y0);
        if (d < COVER_SPOT.min * short || d > COVER_SPOT.max * short) continue;
        const cx = (r.x0 + r.x1) / 2;
        const cy = (r.y0 + r.y1) / 2;
        const t = c.start + lt;
        const inside = (q: Rect) => cx >= q.x0 && cx <= q.x1 && cy >= q.y0 && cy <= q.y1;
        let under: string | null = null;
        // the topmost piece under the disc's centre (drawn last before the cover)
        for (let ui = ci - 1; ui >= 0 && !under; ui--) {
          const u = sc.layers[ui];
          const ut = t - u.start;
          if (!isShown(u) || covers.has(u) || ut < 0 || ut >= windowEnd(u, sc) || u.type === 'null' || u.type === 'camera' || u.type === 'cursor') continue;
          if (numAt(u, 'opacity', ut, { scene: sc }) < 0.5) continue;
          if (u.type === 'component') {
            const part = componentShapes(project, u, ut, sc, th.charWidth).reverse().find((s) => s.alpha >= 0.5 && inside(s.rect) && rectArea(clipRect(s.rect, frame)) < 0.9 * F);
            if (part) under = part.name;
            continue;
          }
          const q = worldRect(u, ut, sc, th.charWidth).rect;
          if (!inside(q) || rectArea(clipRect(q, frame)) >= 0.9 * F) continue;
          if (u.type === 'text') {
            const tc = valueAt(u, 'color', ut, { scene: sc });
            if ((u.props.content.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2) continue;
            if (typeof tc === 'string' && tc.startsWith('#') && contrastRatio(tc, color) < 1.25) continue;
            under = u.name;
          } else if (u.type === 'shape') {
            const uc = valueAt(u, 'color', ut, { scene: sc });
            if (typeof uc !== 'string' || !uc.startsWith('#') || hexToRgb(uc)[3] < 0.5) continue;
            // born from an element of its own color: the circle growing out of the button
            if (contrastRatio(uc, color) < 1.25) break;
            under = u.name;
          } else if (u.type === 'html' || u.type === 'comp' || u.type === 'image' || u.type === 'video') under = u.name;
        }
        if (!under) continue;
        hits++;
        first ??= { t, under, color };
      }
      if (hits < COVER_SPOT.frames || !first) return;
      issues.push({
        rule: 'cover-origin', severity: 'warn', path: `scenes[${si}].layers[${ci}]`, layer: c.name, time: r2(sc.start + first.t),
        message: `a transição "${c.name}" nasce como um disco ${first.color} sobre "${first.under}" (${fmt(sc.start + first.t)}, ${hits} quadros): um ponto de outra cor por cima do conteúdo lê como furo ou defeito`,
        fix: 'Faça a cobertura nascer de uma área vazia do fundo, ou do próprio elemento com a mesma cor (o círculo saindo do botão), ou tire o conteúdo de baixo antes de ela começar.',
      });
    });
  });
}

/**
 * overshoot-frame (blind round 3: the CTA button wider than the frame at 12.5 s): a layer that fits the frame at rest
 * but, while its scale animates (a back/elastic/spring overshoot, a punch), grows past its rest size and crosses the
 * frame edge for 2 frames or more. An entrance sliding in from off-frame is not this (its centre travels).
 */
function ruleOvershootFrame({ project, th, issues }: Ctx) {
  const { width: W, height: H, fps } = project.settings;
  const rectOf = (l: Layer, lt: number, sc: Scene) => (l.type === 'component' ? coverRect(project, l, lt, sc, th.charWidth) : worldRect(l, lt, sc, th.charWidth).rect);
  each(project, (l, sc, _si, _li, at) => {
    if (!isShown(l) || l.type === 'null' || l.type === 'camera' || l.type === 'cursor' || l.type === 'procedural') return;
    const kfs = Object.entries(l.keyframes).filter(([k]) => /^scale(X|Y)?$/.test(canonicalPath(k))).flatMap(([, v]) => v);
    if (kfs.length < 2) return;
    const end = windowEnd(l, sc);
    const t0 = Math.max(0, Math.min(...kfs.map((k) => k.time)));
    const t1 = Math.min(end - 1e-3, Math.max(...kfs.map((k) => k.time)));
    const rest = rectOf(l, t1, sc);
    const restArea = rectArea(rest);
    // touching the edge counts (a button edge to edge reads as bursting the screen): within 1% of it
    const mx = 0.01 * W;
    const my = 0.01 * H;
    const edge = (r: Rect) => r.x0 < mx || r.y0 < my || r.x1 > W - mx || r.y1 > H - my;
    if (restArea <= 0 || edge(rest)) return; // at the edge at rest: out-of-frame / safe-area's
    const rc = [(rest.x0 + rest.x1) / 2, (rest.y0 + rest.y1) / 2];
    let run = 0;
    let best = 0;
    let worst: { t: number; r: Rect } | null = null;
    // an overshoot comes from smaller than the rest size (a slam-in shrinking from huge to its place is not one)
    let below = false;
    for (let f = Math.ceil(t0 * fps); f / fps <= t1; f++) {
      const t = f / fps;
      const r = rectOf(l, t, sc);
      if (rectArea(r) < 0.98 * restArea) below = true;
      if (!below) continue;
      const out = edge(r);
      const grown = rectArea(r) > 1.02 * restArea;
      const still = Math.hypot((r.x0 + r.x1) / 2 - rc[0], (r.y0 + r.y1) / 2 - rc[1]) < 0.03 * Math.max(W, H);
      if (out && grown && still && numAt(l, 'opacity', t, { scene: sc }) >= 0.5) {
        run++;
        if (run > best) best = run;
        if (!worst || r.x1 - r.x0 > worst.r.x1 - worst.r.x0) worst = { t, r };
      } else run = 0;
    }
    if (best < 2 || !worst) return;
    const r = worst.r;
    const side = r.x0 < mx && r.x1 > W - mx ? 'nas duas laterais' : r.x0 < mx ? 'à esquerda' : r.x1 > W - mx ? 'à direita' : r.y0 < my ? 'no topo' : 'na base';
    issues.push({
      rule: 'overshoot-frame', severity: 'warn', path: `${at}.keyframes["scale"]`, layer: l.name, time: r2(sc.start + l.start + worst.t),
      message: `"${l.name}" encosta ou passa da borda do quadro ${side} por ${best} quadros no pico da escala (${Math.round(r.x1 - r.x0)}×${Math.round(r.y1 - r.y0)} px num quadro ${W}×${H}; em repouso ${Math.round(rest.x1 - rest.x0)} px): o elemento estoura a tela`,
      fix: `Reduza o overshoot (back/spring mais contido) ou o tamanho em repouso para o pico caber: hoje o pico chega a ${Math.round(((r.x1 - r.x0) / (rest.x1 - rest.x0)) * 100)}% do repouso — deixe repouso × pico ≤ 92% do quadro.`,
    });
  });
}

/**
 * The texts a built-in procedural draws at its local time `t`, in its own box (px): a recording 2D context that keeps
 * the transform, font size, alignment and alpha, and measures a line as chars × charWidth × size (the lint's estimate).
 */
function proceduralTexts(l: Extract<Layer, { type: 'procedural' }>, t: number, fps: number, charWidth: number): { text: string; rect: Rect }[] {
  const mod = BUILTIN_PROCEDURALS[l.props.fn];
  if (!mod?.draw) return [];
  const out: { text: string; rect: Rect }[] = [];
  type St = { m: Mat; size: number; align: string; base: string; alpha: number; fill: number };
  let st: St = { m: [1, 0, 0, 1, 0, 0], size: 10, align: 'start', base: 'alphabetic', alpha: 1, fill: 1 };
  const stack: St[] = [];
  const mul = (m: Mat, n: Mat): Mat => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const alphaOf = (c: unknown) => {
    if (typeof c !== 'string') return 1;
    if (/^#[0-9a-f]{8}$/i.test(c)) return parseInt(c.slice(7), 16) / 255;
    const m = c.match(/rgba\([^)]*,\s*([\d.]+)\s*\)$/);
    return m ? Number(m[1]) : 1;
  };
  const methods: Record<string, (...a: never[]) => unknown> = {
    save: () => stack.push({ ...st }),
    restore: () => {
      st = stack.pop() ?? st;
    },
    translate: (x: number, y: number) => (st.m = mul(st.m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => (st.m = mul(st.m, [x, 0, 0, y, 0, 0])),
    rotate: (a: number) => (st.m = mul(st.m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0])),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => (st.m = mul(st.m, [a, b, c, d, e, f])),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => (st.m = [a, b, c, d, e, f]),
    resetTransform: () => (st.m = [1, 0, 0, 1, 0, 0]),
    measureText: (s: string) => ({ width: [...String(s)].length * charWidth * st.size, actualBoundingBoxAscent: 0.75 * st.size, actualBoundingBoxDescent: 0.2 * st.size }),
    fillText: (s: string, x: number, y: number) => {
      const text = String(s).trim();
      if (!text || st.alpha * st.fill < 0.5) return;
      const w = [...text].length * charWidth * st.size;
      const x0 = st.align === 'center' ? x - w / 2 : st.align === 'right' || st.align === 'end' ? x - w : x;
      const cap = 0.75 * st.size;
      const y0 = st.base === 'top' || st.base === 'hanging' ? y : st.base === 'middle' ? y - cap / 2 : y - cap;
      const pts = [apply(st.m, x0, y0), apply(st.m, x0 + w, y0), apply(st.m, x0 + w, y0 + cap), apply(st.m, x0, y0 + cap)];
      out.push({ text, rect: { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) } });
    },
  };
  const props: Record<string, unknown> = {};
  const proxy = new Proxy(props, {
    get: (o, k) => {
      if (typeof k !== 'string') return undefined;
      if (k in methods) return methods[k];
      if (k in o) return o[k];
      // any other drawing call (paths, fills, gradients) does nothing; gradients/patterns return a dummy
      return (..._a: unknown[]) => ({ addColorStop: () => undefined });
    },
    set: (o, k, v) => {
      if (k === 'font') st.size = Number(String(v).match(/([\d.]+)px/)?.[1] ?? st.size);
      else if (k === 'textAlign') st.align = String(v);
      else if (k === 'textBaseline') st.base = String(v);
      else if (k === 'globalAlpha') st.alpha = Number(v);
      else if (k === 'fillStyle') st.fill = alphaOf(v);
      o[k as string] = v;
      return true;
    },
  });
  try {
    const api = makeApi({ t, duration: l.duration, fps, w: l.props.width, h: l.props.height, seed: l.props.seed ?? 1, params: resolveParams(mod.params, (l.props.params ?? {}) as Record<string, unknown>) });
    mod.draw(proxy as never, api);
  } catch {
    return [];
  }
  return out;
}

/**
 * text-collision (blind round 3: "sem Pauta" over "5h" in the chart): two different texts, both shown (≥ 50%), whose
 * boxes overlap by a quarter of the smaller one or more, for 0.5 s or more — text layers, and the labels a built-in
 * procedural draws (charts). The same word stacked on itself (an outline, an echo) is a style, not a collision.
 */
function ruleTextCollision({ project, th, issues }: Ctx) {
  const { fps } = project.settings;
  project.scenes.forEach((sc, si) => {
    const hits = new Map<string, { n: number; best: number; issue: LintIssue }>();
    const touches = new Map<string, { n: number; best: number; issue: LintIssue }>();
    for (let t = 0; t < sc.duration; t += 0.25) {
      const texts: { text: string; rect: Rect; who: string; path: string; em?: number; parent?: string }[] = [];
      sc.layers.forEach((l, li) => {
        const lt = t - l.start;
        if (!isShown(l) || lt < 0 || lt >= windowEnd(l, sc) || numAt(l, 'opacity', lt, { scene: sc }) < 0.5) return;
        if (l.type === 'text') {
          const c = valueAt(l, 'color', lt, { scene: sc });
          if (typeof c === 'string' && c.startsWith('#') && hexToRgb(c)[3] < 0.5) return;
          if (!/[\p{L}\p{N}]/u.test(l.props.content)) return;
          // an entrance in progress (letters still rising) is not at rest
          if (lt < textEntryEnd(l)) return;
          // the ink, not the line box: each line's cap band (0.75 em) — stacked lines with a tight leading do not touch
          const { rect: r, matrix } = worldRect(l, lt, sc, th.charWidth);
          const em = l.props.fontSize * Math.hypot(matrix[2], matrix[3]);
          const lines = Math.max(1, l.props.content.split('\n').length);
          const pitch = (r.y1 - r.y0) / lines;
          const pad = Math.max(0, (pitch - 0.75 * em) / 2);
          for (let k = 0; k < lines; k++)
            texts.push({ text: l.props.content.replace(/\s+/g, ' ').trim(), rect: { x0: r.x0, x1: r.x1, y0: r.y0 + k * pitch + pad, y1: r.y0 + (k + 1) * pitch - pad }, who: l.name, path: `scenes[${si}].layers[${li}]`, em: l.props.fontSize * Math.hypot(matrix[2], matrix[3]), parent: l.parent ?? '' });
        } else if (l.type === 'procedural' && BUILTIN_PROCEDURALS[l.props.fn]?.draw) {
          const { matrix } = worldRect(l, lt, sc, th.charWidth);
          const w = l.props.width;
          const h = l.props.height;
          const toFrame = (x: number, y: number) => apply(matrix, -l.anchorX * w + x, -l.anchorY * h + y);
          for (const p of proceduralTexts(l, lt * (l.props.speed ?? 1), fps, th.charWidth)) {
            const pts = [toFrame(p.rect.x0, p.rect.y0), toFrame(p.rect.x1, p.rect.y0), toFrame(p.rect.x1, p.rect.y1), toFrame(p.rect.x0, p.rect.y1)];
            texts.push({ text: p.text, rect: { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) }, who: `${l.name} (${l.props.fn})`, path: `scenes[${si}].layers[${li}]` });
          }
        }
      });
      const now = new Set<string>();
      const nowTouch = new Set<string>();
      for (let i = 0; i < texts.length; i++)
        for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i];
          const b = texts[j];
          if (a.text === b.text || a.path === b.path && !a.who.includes('(')) continue;
          const small = Math.min(rectArea(a.rect), rectArea(b.rect));
          if (small <= 0) continue;
          if (overlap(a.rect, b.rect) < 0.25 * small) {
            // text-touching: two text layers stacked with the ink bands closer than a quarter of the smaller line height
            // (and sharing a column): labels glued together, not touching by accident of a card behind them
            if (!a.em || !b.em || a.path === b.path || a.parent !== b.parent) continue;
            // the same size: lines of one headline block (kinetic words stacked with a tight lead) — the leading is the design
            if (Math.abs(a.em - b.em) < 0.1 * Math.max(a.em, b.em)) continue;
            const shared = Math.min(a.rect.x1, b.rect.x1) - Math.max(a.rect.x0, b.rect.x0);
            const narrow = Math.min(a.rect.x1 - a.rect.x0, b.rect.x1 - b.rect.x0);
            const gap = Math.max(a.rect.y0, b.rect.y0) - Math.min(a.rect.y1, b.rect.y1);
            if (shared < 0.3 * narrow || gap >= 0.25 * Math.min(a.em, b.em)) continue;
            const tk = [a.text, b.text].sort().join('|');
            if (nowTouch.has(tk)) continue;
            nowTouch.add(tk);
            const th2 = touches.get(tk);
            if (th2) {
              th2.n++;
              th2.best = Math.max(th2.best, th2.n);
            } else
              touches.set(tk, { n: 1, best: 1, issue: {
                rule: 'text-touching', severity: 'warn', path: b.path, layer: b.who, time: r2(sc.start + t),
                message: `"${a.text.slice(0, 30)}" (${a.who}) e "${b.text.slice(0, 30)}" (${b.who}) ficam grudados a partir de ${fmt(sc.start + t)}: folga menor que ¼ da altura da linha`,
                fix: 'Dê ao menos meia linha de folga entre os dois (afaste a posição ou reduza o tamanho de um) ou junte-os num só texto com quebra de linha.',
              } });
            continue;
          }
          const key = [a.text, b.text].sort().join('|');
          if (now.has(key)) continue;
          now.add(key);
          const hit = hits.get(key);
          if (hit) {
            hit.n++;
            hit.best = Math.max(hit.best, hit.n);
          } else
            hits.set(key, { n: 1, best: 1, issue: {
              rule: 'text-collision', severity: 'warn', path: b.path, layer: b.who, time: r2(sc.start + t),
              message: `"${a.text.slice(0, 30)}" (${a.who}) e "${b.text.slice(0, 30)}" (${b.who}) se sobrepõem a partir de ${fmt(sc.start + t)}: texto sobre texto`,
              fix: 'Afaste os dois (posição, tamanho ou quebra de linha); num gráfico, mude o rótulo da linha de base ou desligue o valor das barras que coincidem com ela.',
            } });
        }
      // a collision must persist (2 samples in a row, ~0.5 s): a run breaks when the pair stops overlapping
      for (const [k, h] of hits) if (!now.has(k)) h.n = 0;
      for (const [k, h] of touches) if (!nowTouch.has(k)) h.n = 0;
    }
    for (const h of hits.values()) if (h.best >= 2) issues.push(h.issue);
    for (const h of touches.values()) if (h.best >= 2) issues.push(h.issue);
  });
}

/**
 * text-crossfade (blind round 3: "texto-fantasma em crossfade", 3.75 s): two different text layers in the same place,
 * both half-faded (opacity × color alpha 0.3–0.7) for 3 frames or more — the two states of a crossfade fused into a
 * ghost. Inside an html layer, `review` measures the same thing on the page.
 */
function ruleTextCrossfade({ project, th, issues }: Ctx) {
  const { fps } = project.settings;
  project.scenes.forEach((sc, si) => {
    const texts = sc.layers.map((l, li) => ({ l, li })).filter(({ l }) => l.type === 'text' && isShown(l) && /[\p{L}\p{N}]/u.test(l.props.content));
    if (texts.length < 2) return;
    const run = new Map<string, { n: number; t: number }>();
    const done = new Set<string>();
    for (let f = 0; f / fps < sc.duration; f++) {
      const t = f / fps;
      const half = texts
        .map(({ l, li }) => {
          const lt = t - l.start;
          if (lt < 0 || lt >= windowEnd(l, sc)) return null;
          const c = valueAt(l, 'color', lt, { scene: sc });
          const a = numAt(l, 'opacity', lt, { scene: sc }) * (typeof c === 'string' && c.startsWith('#') ? hexToRgb(c)[3] : 1);
          return a >= 0.3 && a <= 0.7 ? { l, li, rect: worldRect(l, lt, sc, th.charWidth).rect } : null;
        })
        .filter((x): x is { l: Layer; li: number; rect: Rect } => !!x);
      const now = new Set<string>();
      for (let i = 0; i < half.length; i++)
        for (let j = i + 1; j < half.length; j++) {
          const a = half[i];
          const b = half[j];
          if (a.l.type !== 'text' || b.l.type !== 'text' || a.l.props.content.trim() === b.l.props.content.trim()) continue;
          const small = Math.min(rectArea(a.rect), rectArea(b.rect));
          if (small <= 0 || overlap(a.rect, b.rect) < 0.25 * small) continue;
          const key = `${a.li}|${b.li}`;
          now.add(key);
          const r = run.get(key) ?? { n: 0, t };
          r.n++;
          run.set(key, r);
          if (r.n >= 3 && !done.has(key)) {
            done.add(key);
            issues.push({
              rule: 'text-crossfade', severity: 'warn', path: `scenes[${si}].layers[${b.li}]`, layer: b.l.name, time: r2(sc.start + r.t),
              message: `"${a.l.name}" e "${b.l.name}" ficam um sobre o outro, os dois meio transparentes, a partir de ${fmt(sc.start + r.t)}: o crossfade lê como texto fantasma`,
              fix: 'Troque o crossfade no lugar por uma troca rápida (≤ 0,15 s), por swap (textAnim.swap) ou por um movimento (um sai, o outro entra deslizando), sem fundir os dois textos.',
            });
          }
        }
      for (const k of [...run.keys()]) if (!now.has(k)) run.delete(k);
    }
  });
}

/** a counter's digits stop changing at ~85% of its duration (expoOut: a 4-digit total is within 1 unit there) */
const COUNTER_ARRIVES = 0.85;

/**
 * chart-sync (blind round 3, app 4.2–6.5 s: the bars full while the total still read R$ 754): a chart.counter and a
 * chart.bars in the same scene, shown together, whose ends are 0.6 s or more apart — the total arriving after the bars
 * stopped (or before they grew) reads as wrong data. Bars end at delay + (n − 1) × stagger + grow.
 */
function ruleChartSync({ project, issues }: Ctx) {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  project.scenes.forEach((sc, si) => {
    const procs = sc.layers.map((l, li) => ({ l, li })).filter(({ l }) => l.type === 'procedural' && isShown(l));
    const ends = (fn: string) =>
      procs
        .filter(({ l }) => l.type === 'procedural' && l.props.fn === fn)
        .map(({ l, li }) => {
          const pl = l as Extract<Layer, { type: 'procedural' }>;
          const p = resolveParams(BUILTIN_PROCEDURALS[fn]?.params, (pl.props.params ?? {}) as Record<string, unknown>);
          const speed = pl.props.speed ?? 1;
          const local =
            fn === 'chart.bars'
              ? num(p.delay, 0) + Math.max(0, (Array.isArray(p.values) ? p.values.length : 0) - 1) * num(p.stagger, 0.12) + num(p.grow, 0.7)
              : num(p.delay, 0.1) + num(p.duration, 1.6) * COUNTER_ARRIVES;
          return { l: pl, li, end: pl.start + local / Math.max(1e-6, speed) };
        });
    for (const b of ends('chart.bars'))
      for (const c of ends('chart.counter')) {
        // both on screen when the later one ends
        const t = Math.max(b.end, c.end);
        if (t >= b.l.start + windowEnd(b.l, sc) || t >= c.l.start + windowEnd(c.l, sc)) continue;
        const gap = c.end - b.end;
        if (Math.abs(gap) < 0.6) continue;
        issues.push({
          rule: 'chart-sync', severity: 'warn', path: `scenes[${si}].layers[${c.li}].props.params`, layer: c.l.name, time: r2(sc.start + Math.min(b.end, c.end)),
          message: gap > 0
            ? `o contador "${c.l.name}" chega ao valor final ${r2(gap)} s depois de as barras de "${b.l.name}" pararem: barras cheias com o total ainda contando lê como dado errado`
            : `o contador "${c.l.name}" chega ao valor final ${r2(-gap)} s antes de as barras de "${b.l.name}" terminarem: o total pronto com as barras ainda crescendo lê como dado errado`,
          fix: `Termine os dois juntos: no contador, delay = start + delay do gráfico e duration ≈ (n − 1) × stagger + grow das barras (as barras assentam em ${fmt(sc.start + b.end)}).`,
        });
      }
  });
}

// ---------- variables (v1.3): {{var.x}} must point at a declared variable; a declared one should be used ----------

function ruleVariables(raw: Project, { issues }: Ctx) {
  const refs = variableRefs(raw);
  const declared = raw.variables ?? {};
  for (const [name, n] of refs) {
    if (name in declared) continue;
    const near = Object.keys(declared).find((k) => k.toLowerCase() === name.toLowerCase());
    issues.push({
      rule: 'variable-unknown',
      severity: 'warn',
      path: 'variables',
      message: `o projeto usa {{var.${name}}} (${n}×), mas a variável não existe — o texto sai com as chaves`,
      fix: near ? `o nome é sensível a maiúsculas: use {{var.${near}}}` : `declare "${name}" em project.variables (ou troque a referência por uma variável existente)`,
    });
  }
  for (const name of Object.keys(declared)) {
    if (refs.has(name)) continue;
    issues.push({
      rule: 'variable-unused',
      severity: 'info',
      path: `variables.${name}`,
      message: `a variável "${name}" está declarada e nada a usa`,
      fix: `escreva {{var.${name}}} no texto/cor/imagem que ela deve controlar, ou apague a variável`,
    });
  }
}

// ---------- the director's motion spec (v1.4): motion-spec.json, checked ----------

interface SpecLayer {
  layer: Layer;
  scene: Scene;
}
type Resolved = { found: SpecLayer[] } | { state: 'fail' | 'unverified'; detail: string; fix?: string };

const specKey = (s: string) => s.trim().toLowerCase();

/** the scene layers a spec item names: by id, or by name (ignoring case and outer spaces) */
function resolveSpecLayer(project: Project, ref: string): Resolved {
  const key = specKey(ref);
  const found: SpecLayer[] = [];
  const names: string[] = [];
  const ids: string[] = [];
  each(project, (layer, scene) => {
    names.push(layer.name);
    ids.push(layer.id);
    if (layer.id === ref || specKey(layer.name) === key) found.push({ layer, scene });
  });
  if (found.length) return { found };
  const hit = (l: { id?: unknown; name?: unknown }) => l.id === ref || (typeof l.name === 'string' && specKey(l.name) === key);
  if ((project.comps ?? []).some((c) => c.layers.some(hit)) || (project.components ?? []).some((c) => c.layers.some(hit)))
    return { state: 'unverified', detail: `"${ref}": camada dentro de composição: meça a camada que a contém` };
  return {
    state: 'fail',
    detail: `camada "${ref}" não existe${didYouMean(ref, [...names, ...ids].filter(Boolean))}`,
    fix: 'use o nome ou o id exato de uma camada das cenas (project_read lista as camadas)',
  };
}

/** a procedural draws its own content: where it "appears" cannot be read from the JSON */
const PROCEDURAL_UNVERIFIED = 'o procedural desenha o próprio conteúdo: confira na folha';

/** the first instant (film seconds, every 1/fps) any of the layers is on screen whole — Infinity when never */
function firstOnScreen(project: Project, found: SpecLayer[], th: LintThresholds): number {
  const { width, height, fps, durationSec } = project.settings;
  const frame = { width, height };
  let first = Infinity;
  for (const { layer, scene } of found) {
    const s0 = scene.start + layer.start;
    const stop = Math.min(durationSec, s0 + windowEnd(layer, scene));
    for (let k = Math.max(0, Math.ceil(s0 * fps - 1e-6)); k / fps < stop && k / fps < first; k++) {
      if (!onScreen(layer, scene, Math.max(0, k / fps - s0), frame, th.charWidth)) continue;
      first = k / fps;
      break;
    }
  }
  return first;
}

type Outcome = Pick<SpecResult, 'state' | 'detail' | 'fix' | 'time'>;

/** How far the layer's box leaves the frame (px, the worst sample) while it is visible in [from, to] film seconds. */
function worstExit(project: Project, found: SpecLayer[], th: LintThresholds, from: number, to: number): { px: number; time: number } | null {
  const { width: W, height: H, fps } = project.settings;
  let worst: { px: number; time: number } | null = null;
  for (const { layer, scene } of found) {
    if (!isShown(layer)) continue;
    const s0 = scene.start + layer.start;
    const wEnd = s0 + windowEnd(layer, scene);
    for (let k = Math.max(0, Math.ceil(Math.max(s0, from) * fps - 1e-6)); k / fps <= to + 1e-9 && k / fps < wEnd - 1e-9; k++) {
      const lt = Math.max(0, k / fps - s0);
      if (worldOpacity(layer, scene, lt) <= 0.05) continue;
      const r = worldRect(layer, lt, scene, th.charWidth).rect;
      if (rectArea(r) <= 0) continue;
      const px = Math.max(0, -r.x0, r.x1 - W, -r.y0, r.y1 - H);
      if (!worst || px > worst.px + 1e-9) worst = { px, time: k / fps };
    }
  }
  return worst;
}

/** The largest stretch of [start, end] without motion: of the named layer's, or (no layer) of the film as pacing weighs it. */
function largestStill(project: Project, th: LintThresholds, start: number, end: number, names: Set<string> | null): { gap: number; from: number } {
  const STEP = 1 / 30;
  const motions = pacingMotions(project, th.charWidth).filter((m) => !names || names.has(m.layer));
  const moving = (t: number) => {
    let sum = 0;
    for (const m of motions) if (m.from - STEP / 2 <= t && t <= m.to + STEP / 2 && (names ? true : (sum += m.salience) >= th.pacingSalience)) return true;
    return false;
  };
  let best = { gap: 0, from: start };
  let from: number | null = null;
  const n = Math.ceil((end - start) / STEP - 1e-9);
  for (let i = 0; i <= n; i++) {
    const t = Math.min(end, start + i * STEP);
    if (!moving(t)) from ??= t;
    else if (from !== null) {
      if (t - from > best.gap + 1e-9) best = { gap: t - from, from };
      from = null;
    }
  }
  if (from !== null && end - from > best.gap + 1e-9) best = { gap: end - from, from };
  return best;
}

function runSpecCheck(project: Project, check: SpecCheck, th: LintThresholds): Outcome {
  const { fps } = project.settings;
  const one = (ref: string): Resolved => {
    const r = resolveSpecLayer(project, ref);
    if (!('found' in r)) return r;
    const real = r.found.filter((f) => f.layer.type !== 'procedural');
    return real.length ? { found: real } : { state: 'unverified', detail: `"${ref}": ${PROCEDURAL_UNVERIFIED}` };
  };

  if (check.appearsBy) {
    const { layer: ref, t } = check.appearsBy;
    const r = one(ref);
    if (!('found' in r)) return r;
    const at = firstOnScreen(project, r.found, th);
    if (at <= t + 1e-6) return { state: 'pass', detail: `"${ref}" aparece inteiro em ${fmt(at)} (pedido: até ${fmt(t)})`, time: r2(at) };
    const target = fmt(Math.max(0, t - Math.max(2 / fps, 0.1)));
    const folga = Math.max(2 / fps, 0.1).toFixed(2);
    const fix = `pouse "${ref}" até ${target} (folga ${folga} s): start/delay menores ou entrada mais curta`;
    if (!Number.isFinite(at))
      return { state: 'fail', detail: `"${ref}" nunca fica visível de verdade (opacidade > 0,5, dentro do quadro, letras já entradas); pedido: até ${fmt(t)}`, fix, time: 0 };
    return { state: 'fail', detail: `"${ref}" só aparece inteiro em ${fmt(at)} (pedido: até ${fmt(t)})`, fix, time: r2(at) };
  }

  if (check.before) {
    const { layer: ref, other } = check.before;
    const a = one(ref);
    if (!('found' in a)) return a;
    const b = one(other);
    if (!('found' in b)) return b;
    const ta = firstOnScreen(project, a.found, th);
    const tb = firstOnScreen(project, b.found, th);
    if (Number.isFinite(ta) && (!Number.isFinite(tb) || ta < tb - 1 / fps + 1e-6))
      return { state: 'pass', detail: `"${ref}" aparece em ${fmt(ta)}, antes de "${other}" (${Number.isFinite(tb) ? fmt(tb) : 'nunca'})`, time: r2(ta) };
    const detail = Number.isFinite(ta)
      ? `"${ref}" aparece em ${fmt(ta)}, não antes de "${other}" (${fmt(tb)})`
      : `"${ref}" nunca fica visível de verdade, então não aparece antes de "${other}"`;
    return {
      state: 'fail', detail, time: r2(Number.isFinite(ta) ? ta : 0),
      fix: Number.isFinite(tb)
        ? `faça "${ref}" entrar antes de ${fmt(tb - 1 / fps)} (start/delay menores) ou atrase "${other}"`
        : `traga "${ref}" para o quadro (opacidade > 0,5, dentro do quadro)`,
    };
  }

  if (check.staysInFrame) {
    const { layer: ref, start, end } = check.staysInFrame;
    const r = resolveSpecLayer(project, ref);
    if (!('found' in r)) return r;
    const w = worstExit(project, r.found, th, start ?? 0, end ?? Infinity);
    if (!w) return { state: 'unverified', detail: `"${ref}" não fica visível na janela pedida: nada a medir` };
    const px = Math.round(w.px);
    if (w.px <= 2) return { state: 'pass', detail: `"${ref}" fica dentro do quadro`, time: r2(w.time) };
    if (w.px < 8) return { state: 'pass', detail: `toca a borda (${px} px em ${fmt(w.time)})`, time: r2(w.time) };
    return {
      state: 'fail', detail: `"${ref}" sai do quadro em ${px} px (${fmt(w.time)})`, time: r2(w.time),
      fix: `traga "${ref}" para dentro do quadro em ${fmt(w.time)}: x/y menores ou a camada menor${start === undefined && end === undefined ? '; se ela entra ou sai de cena de propósito, limite a janela com start/end' : ''}`,
    };
  }

  const { start, end, layer: ref, maxStill = 1 } = check.keepsMoving!;
  let names: Set<string> | null = null;
  if (ref !== undefined) {
    const r = resolveSpecLayer(project, ref);
    if (!('found' in r)) return r;
    names = new Set(r.found.map((f) => f.layer.name));
  }
  const { gap, from } = largestStill(project, th, start, Math.min(end, project.settings.durationSec), names);
  const who = ref !== undefined ? `"${ref}" fica sem movimento` : 'o filme fica sem movimento';
  if (gap <= maxStill + 1e-6) return { state: 'pass', detail: `maior vão sem movimento: ${gap.toFixed(2)} s (pedido: até ${maxStill} s)`, time: r2(from) };
  return {
    state: 'fail', time: r2(from),
    detail: `${who} por ${gap.toFixed(2)} s entre ${fmt(from)} e ${fmt(from + gap)} (pedido: até ${maxStill} s)`,
    fix: `ponha um movimento perto de ${fmt(from + gap / 2)} (meio do vão): uma entrada mais cedo, um push-in lento ou corte o trecho`,
  };
}

/**
 * Checks the director's spec against the project. Each item gives pass, fail or unverified (what the JSON cannot show:
 * a layer inside a composition or a component, the content a procedural draws). Layers are named by id or name.
 */
export function checkMotionSpec(project: Project, spec: MotionSpec, thresholds?: Partial<LintThresholds>): SpecResult[] {
  const p = resolveVariables(project);
  projection = { width: p.settings.width, height: p.settings.height, perspective: p.settings.perspective };
  current = p;
  return runSpec(p, spec, { ...DEFAULT_THRESHOLDS, ...thresholds });
}

function runSpec(project: Project, spec: MotionSpec, th: LintThresholds): SpecResult[] {
  return spec.checks.map((check) => ({ id: specId(check), kind: specKind(check), ...runSpecCheck(project, check, th) }));
}

/**
 * motion-spec: every failing item of the spec is a warn (`motion-spec.json#<id>`); an unreadable or invalid file is one
 * error. The spec comes from `opts.spec`, else from `<dir>/motion-spec.json` when the file exists (it is optional).
 */
function ruleMotionSpec({ project, th, issues, dir }: Ctx, opts: LintOptions) {
  let spec = opts.spec;
  if (spec === undefined) {
    const file = dir ? joinPath(dir, 'motion-spec.json') : '';
    if (!file || !fs.existsSync(file)) return;
    const bad = (why: string) =>
      issues.push({
        rule: 'motion-spec', severity: 'error', path: 'motion-spec.json', time: 0,
        message: `motion-spec.json inválido: ${why}`,
        fix: 'corrija o arquivo: { "checks": [ { "id"?, "why"?, e uma só de appearsBy | before | staysInFrame | keepsMoving } ] } (até 50 itens, tempos em segundos do filme)',
      });
    let json: unknown;
    try {
      json = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    } catch (e) {
      return void bad(`JSON malformado (${e instanceof Error ? e.message : String(e)})`);
    }
    const parsed = parseMotionSpec(json);
    if ('error' in parsed) return void bad(parsed.error);
    spec = parsed.spec;
  }
  if (!spec?.checks.length) return;
  for (const r of runSpec(project, spec, th)) {
    if (r.state !== 'fail') continue;
    issues.push({
      rule: 'motion-spec', severity: 'warn', path: `motion-spec.json#${r.id}`, time: r.time,
      message: r.detail,
      fix: r.fix ?? 'ajuste a animação ou o item em motion-spec.json',
    });
  }
}
