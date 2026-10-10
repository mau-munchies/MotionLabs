import { easingFn } from '../model/easing';
import { isLayerActive, layerLocalTime, sceneAt } from '../model/project';
import { evaluatedLayer, keyframesFor, lerpColor, resolveLayer, type EvalContext } from '../model/interpolate';
import { drawComposited, needsCompositing, type RenderEnv } from './compositor';
import { depthOrder, usesPerspective, projectPose, rasterPose4, apply4, project3, warpPlane } from './space3d';
import { htmlKey, htmlSvg } from './htmlLayer';
import { drawModel, modelLocalCorners } from './modelLayer';
import { compositeSamples, shutterTime } from './motionBlur';
import { canonicalPath } from '../model/props';
import { resolveVariables } from '../model/variables';
import { applyGrade, gradeIsNeutral } from '../model/lut';
import { makeApi, resolveParams, resolveProcedural, runProcedural } from '../procedural/runtime';
import { componentTime, expandComponent, resolveComponent } from '../components/runtime';
import { drawTextOnPath } from './textPath';
import { drawVector } from './vector';
import { videoFrameCount, videoFrameIndex, videoSourceTime } from './video';
import type { BlendMode, Comp, Layer, Project, Scene, TextAnimator } from '../model/schema';
import { rankCount, splitUnits, unitRanks, unitState } from '../model/textAnimator';
import { animatorActive, caretVisible, scrambleGlyph, swapState, swapStep, typedCount } from '../model/textAnimatorLive';
import { assets as defaultAssets, type AssetRegistry } from './assets';
import {
  activeCamera,
  applyTextStyle,
  cameraView,
  getMeasureCtx,
  fillLineRange,
  layerBox,
  planePadding,
  layerPose,
  layoutText,
  lineOffset,
  prefixWidth,
  RIPPLE_DURATION,
  runAt,
  textOrigin,
  type Box,
  type Ctx,
  type TextLayout,
} from './geometry';

const RIPPLE_EASE = easingFn({ type: 'easeOut' });

/**
 * Draws one frame. Output depends only on (project, timeSec) and the already-loaded assets:
 * no clocks, no unseeded randomness, no accumulated state. Used by preview and export.
 * `scale` maps project pixels to canvas pixels.
 */
export function renderFrame(
  project: Project,
  timeSec: number,
  ctx: Ctx,
  scale: number,
  registry: AssetRegistry = defaultAssets,
): void {
  project = resolveVariables(project); // {{var.x}} → values (same object when there are no variables)
  const { width, height, background } = project.settings;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  const scene = sceneAt(project, timeSec);
  renderLayers(ctx, scene, timeSec, { project, depth: 0, lut: (id) => registry.getLut(id) }, registry);
  ctx.restore();
  applyFrameGrade(ctx, project, registry);
}

/** settings.grade: basic correction + LUT over the whole finished frame (deterministic byte math, CPU canvas). */
function applyFrameGrade(ctx: Ctx, project: Project, registry: AssetRegistry) {
  const g = project.settings.grade;
  if (!g) return;
  const params = { ...g, lut: g.lut ? registry.getLut(g.lut) : null };
  if (gradeIsNeutral(params)) return;
  const { width, height } = ctx.canvas;
  const img = ctx.getImageData(0, 0, width, height);
  applyGrade(img.data, params);
  ctx.putImageData(img, 0, 0);
}

/** Draws every active layer of a scene (or of a composition, as a pseudo-scene) at absolute time t. */
/**
 * Counts save()/restore() on a context (instance-level wrappers, installed once), so a layer that throws
 * mid-draw can be unwound to exactly the state it started from.
 */
function trackDepth(ctx: Ctx): { depth: number } {
  const c = ctx as Ctx & { __ml?: { depth: number } };
  if (c.__ml) return c.__ml;
  const state = { depth: 0 };
  const save = ctx.save.bind(ctx);
  const restore = ctx.restore.bind(ctx);
  ctx.save = () => {
    state.depth++;
    save();
  };
  ctx.restore = () => {
    if (state.depth > 0) state.depth--;
    restore();
  };
  c.__ml = state;
  return state;
}

/** settings.autoMotionBlur: does the layer move fast in this frame? (its own transform over one frame) */
function movesFast(layer: Layer, localT: number, fps: number, scene: Scene): boolean {
  if (layer.type === 'camera' || layer.type === 'null') return false;
  const ctx = { scene };
  const a = resolveLayer(layer, localT, ctx);
  const b = resolveLayer(layer, localT + 1 / fps, ctx);
  const sa = a.scale * Math.max(Math.abs(a.scaleX), Math.abs(a.scaleY)), sb = b.scale * Math.max(Math.abs(b.scaleX), Math.abs(b.scaleY));
  return Math.hypot(b.x - a.x, b.y - a.y) > 6 || Math.abs(b.rotation - a.rotation) > 2 || Math.abs(sb - sa) > 0.03 * Math.max(Math.abs(sa), 1e-6);
}

function cameraBlurs(scene: Scene, absT: number): boolean {
  const hit = activeCamera(scene, absT - scene.start);
  return !!hit?.cam.props.motionBlur;
}

/** Layers that failed to draw, by id → message (the editor shows them; export logs them). */
export const layerErrors = new Map<string, string>();
const errorListeners = new Set<() => void>();
/** Subscribe to changes of layerErrors (returns the unsubscribe). */
export function onLayerErrors(cb: () => void): () => void {
  errorListeners.add(cb);
  return () => void errorListeners.delete(cb);
}
/** Records (msg) or clears (null) a layer's drawing error; notifies listeners only on change. */
export function reportLayerError(id: string, msg: string | null) {
  if ((layerErrors.get(id) ?? null) === msg) return;
  if (msg === null) layerErrors.delete(id);
  else layerErrors.set(id, msg);
  for (const cb of errorListeners) cb();
}

const FLAT_PATHS = new Set(['x', 'y', 'rotation', 'scale', 'scaleX', 'scaleY', 'rotationX', 'rotationY', 'z']);

/**
 * A 3D layer: drawn flat (no position/rotation/scale, no parent/camera) into a buffer in its local space, at the
 * resolution it shows, then warped onto the frame through its 4×4 pose and the perspective view (space3d.ts).
 */
function draw3DLayer(ctx: Ctx, layer: Layer, localT: number, scene: Scene, env: RenderEnv, registry: AssetRegistry, size: { w: number; h: number }) {
  if (layer.type === 'model') return drawModelLayer(ctx, layer, localT, scene, env, registry, size);
  const ectx: EvalContext = { scene };
  const r = resolveLayer(layer, localT, ectx);
  if (r.opacity <= 0) return;
  const box = layerBox(evaluatedLayer(layer, localT, ectx), getMeasureCtx(), r, localT);
  const pad = planePadding(evaluatedLayer(layer, localT, ectx), box);
  const lx = box.x - pad, ly = box.y - pad, lw = box.w + 2 * pad, lh = box.h + 2 * pad;
  // The flat cursor draws its press animation once; its ripple stays unpressed in the same plane.
  const { matrix: m, view, post } = projectPose(layer, localT, scene, { width: size.w, height: size.h, perspective: env.project.settings.perspective }, rasterPose4(layer, localT, ectx));
  // resolution: current pixel scale × how much the plane is magnified on screen (longest projected edge / local edge)
  const T = ctx.getTransform();
  const pxScale = Math.hypot(T.a, T.b);
  const P = [[lx, ly], [lx + lw, ly], [lx + lw, ly + lh], [lx, ly + lh]].map(([x, y]) => project3(view, apply4(m, x, y)));
  const mag = Math.max(...[0, 1, 2, 3].map((i) => Math.hypot(P[(i + 1) % 4][0] - P[i][0], P[(i + 1) % 4][1] - P[i][1]) / (i % 2 ? lh : lw)));
  const k = Math.min(Math.max(pxScale * mag, 0.25), 3, 4096 / Math.max(lw, lh));
  const buf = document.createElement('canvas');
  buf.width = Math.max(1, Math.ceil(lw * k));
  buf.height = Math.max(1, Math.ceil(lh * k));
  const bctx = buf.getContext('2d', { willReadFrequently: true })!; // CPU raster: deterministic
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  bctx.setTransform(k, 0, 0, k, -lx * k, -ly * k);
  const keep = <T,>(rec: Record<string, T> | undefined) => (rec ? Object.fromEntries(Object.entries(rec).filter(([p]) => !FLAT_PATHS.has(canonicalPath(p)))) : rec);
  const flat = {
    ...layer, parent: null, parallax: 0, x: 0, y: 0, rotation: 0, scale: 1, scaleX: 1, scaleY: 1, rotationX: 0, rotationY: 0, z: 0,
    motionPath: null, motionBlur: false, blendMode: undefined, keyframes: keep(layer.keyframes)!, expressions: keep(layer.expressions),
    // Cursor paths set world/parent position; they must not translate the local raster a second time.
    ...(layer.type === 'cursor' ? { props: { ...layer.props, points: [] } } : {}),
  } as Layer;
  if (needsCompositing(flat)) {
    drawComposited(bctx, flat, evaluatedLayer(flat, localT, ectx), localT, scene, env, (c, l, lt) => drawLayer(c, l, lt, registry, ectx, env, true), null);
  } else {
    drawLayer(bctx, flat, localT, registry, ectx, env);
  }
  ctx.save();
  if (layer.blendMode && layer.blendMode !== 'normal') ctx.globalCompositeOperation = COMPOSITE[layer.blendMode];
  warpPlane(ctx, buf, buf.width, buf.height, lx, ly, k, m, view, post);
  ctx.restore();
}

/**
 * A model layer: rasterized straight into the frame (model3d/raster.ts). Effects, mattes and echo go through the
 * compositor in screen space (masks too, in the layer's 2D space); the blend mode applies to the finished raster.
 */
function drawModelLayer(ctx: Ctx, layer: Layer, localT: number, scene: Scene, env: RenderEnv, registry: AssetRegistry, size: { w: number; h: number }) {
  // a phone's live screen: the composition rendered at the size asked (CPU canvas, like every buffer: deterministic)
  const screen = (comp: Comp, ct: number, w: number, h: number) => {
    const buf = document.createElement('canvas');
    buf.width = w;
    buf.height = h;
    const bctx = buf.getContext('2d', { willReadFrequently: true })!;
    bctx.setTransform(w / comp.width, 0, 0, h / comp.height, 0, 0);
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    renderLayers(bctx, compScene(comp), ct, { ...env, depth: env.depth + 1 }, registry, { w: comp.width, h: comp.height });
    return bctx.getImageData(0, 0, w, h).data;
  };
  const flat = { ...layer, motionBlur: false, blendMode: undefined } as Layer;
  ctx.save();
  if (layer.blendMode && layer.blendMode !== 'normal') ctx.globalCompositeOperation = COMPOSITE[layer.blendMode];
  if (needsCompositing(flat)) {
    drawComposited(ctx, flat, evaluatedLayer(flat, localT, { scene }), localT, scene, env, (c, _l, lt) => drawModel(c, layer, lt, scene, env, registry, size, screen), null);
  } else {
    drawModel(ctx, layer, localT, scene, env, registry, size, screen);
  }
  ctx.restore();
}

/** Automatic blur measures projected corner travel, including parent and camera motion. */
/** largest on-screen move of the plane's corners over one frame, in px (autoMotionBlur: > 6 blurs) */
function moved3D(layer: Layer, t: number, scene: Scene, env: RenderEnv, size: { w: number; h: number }): number {
  const ectx = { scene };
  const corners = (u: number) => {
    const box = layerBox(evaluatedLayer(layer, u, ectx), getMeasureCtx(), resolveLayer(layer, u, ectx), u);
    const { matrix, view, post: camera } = projectPose(layer, u, scene, { width: size.w, height: size.h, perspective: env.project.settings.perspective });
    return [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]].map(([x, y]) => {
      const [px, py] = project3(view, apply4(matrix, x, y));
      return camera ? [camera[0] * px + camera[2] * py + camera[4], camera[1] * px + camera[3] * py + camera[5]] : [px, py];
    });
  };
  const a = corners(t), b = corners(t + 1 / env.project.settings.fps);
  return Math.max(...a.map(([x, y], i) => Math.hypot(b[i][0] - x, b[i][1] - y)));
}

function draw3DWithBlur(ctx: Ctx, layer: Layer, t: number, scene: Scene, env: RenderEnv, registry: AssetRegistry, size: { w: number; h: number }) {
  const settings = env.project.settings;
  const auto = layer.motionBlur === undefined && settings.autoMotionBlur === true ? moved3D(layer, t, scene, env, size) : 0;
  const blur = layer.motionBlur === true || (layer.motionBlur !== false && (
    ((layer.parallax ?? 1) !== 0 && cameraBlurs(scene, scene.start + layer.start + t)) || auto > 6));
  const shutter = (settings.shutterAngle ?? 180) / 360;
  const span = blur ? shutter / settings.fps : 0;
  if (!span && layer.blendMode !== 'add') return draw3DLayer(ctx, layer, t, scene, env, registry, size);
  const plain = { ...layer, blendMode: undefined };
  // an automatic blur on a very fast move (a plane flying in from z 1400) gets samples ≤ ~4 px apart, up to 32 —
  // 8 samples spread over 100+ px read as sharp copies, not a trail (QA v1.1 R-6)
  const base = settings.motionBlurSamples ?? 8;
  const n = span ? (auto > 6 ? Math.min(32, Math.max(base, Math.ceil((auto * shutter) / 4))) : base) : 1;
  compositeSamples(ctx, t, span, n,
    (target, at) => draw3DLayer(target, plain, at, scene, env, registry, size),
    layer.blendMode === 'add' ? 'add' : layer.blendMode ? COMPOSITE[layer.blendMode] : 'source-over',
    shutterRegion(ctx, layer, t, span, n, scene, env, size, registry));
}

/**
 * Device-pixel box that every blur sample of a 3D layer can paint: the plane's padded box (the same padding
 * draw3DLayer rasterizes, so halos and effects fit) projected at each sample time, unioned. null = whole canvas
 * (a sample behind the eye, or nothing measurable).
 */
function shutterRegion(ctx: Ctx, layer: Layer, t: number, span: number, n: number, scene: Scene, env: RenderEnv, size: { w: number; h: number }, registry: AssetRegistry) {
  const ectx = { scene };
  const T = ctx.getTransform();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const at = n > 1 ? shutterTime(t, span, i, n) : t;
    const evaluated = evaluatedLayer(layer, at, ectx);
    const anchor = resolveLayer(layer, at, ectx);
    const box = layerBox(evaluated, getMeasureCtx(), anchor, at);
    const pad = Math.max(48, 0.2 * Math.max(box.w, box.h));
    const { matrix, view, post } = projectPose(layer, at, scene, { width: size.w, height: size.h, perspective: env.project.settings.perspective });
    // a model: the 8 corners of its fitted mesh (it is not flat); unknown while loading → whole canvas
    const corners = evaluated.type === 'model' ? modelLocalCorners(evaluated, registry, anchor) : null;
    if (evaluated.type === 'model' && !corners) return undefined;
    const pts: [number, number, number][] = corners ?? [[box.x - pad, box.y - pad, 0], [box.x + box.w + pad, box.y - pad, 0], [box.x + box.w + pad, box.y + box.h + pad, 0], [box.x - pad, box.y + box.h + pad, 0]];
    for (const [x, y, z] of pts) {
      const w = apply4(matrix, x, y, z);
      if (view.f + w[2] < 1) return undefined;
      let [px, py] = project3(view, w);
      if (post) [px, py] = [post[0] * px + post[2] * py + post[4], post[1] * px + post[3] * py + post[5]];
      const dx = T.a * px + T.c * py + T.e, dy = T.b * px + T.d * py + T.f;
      x0 = Math.min(x0, dx); y0 = Math.min(y0, dy); x1 = Math.max(x1, dx); y1 = Math.max(y1, dy);
    }
  }
  if (!Number.isFinite(x0)) return undefined;
  return { x: x0 - 2, y: y0 - 2, w: x1 - x0 + 4, h: y1 - y0 + 4 };
}

function renderLayers(ctx: Ctx, scene: Scene, t: number, env: RenderEnv, registry: AssetRegistry, size = { w: env.project.settings.width, h: env.project.settings.height }) {
  const track = trackDepth(ctx);
  for (const original of depthOrder(scene, t, { width: size.w, height: size.h, perspective: env.project.settings.perspective })) {
    const localT = layerLocalTime(scene, original, t);
    if (!isLayerActive(original, localT)) continue;
    if (original.type !== 'camera' && original.type !== 'null' && usesPerspective(original, localT, scene)) {
      const depth = track.depth;
      try {
        draw3DWithBlur(ctx, original, localT, scene, env, registry, size);
        if (layerErrors.get(original.id)?.startsWith('render: ')) reportLayerError(original.id, null);
      } catch (e) {
        while (track.depth > depth) ctx.restore();
        const msg = `render: ${(e as Error).message}`;
        if (layerErrors.get(original.id) !== msg) console.error(`camada "${original.name}" (${original.id}) não foi desenhada: ${msg}`);
        reportLayerError(original.id, msg);
      }
      continue;
    }
    // a blurring camera blurs every layer that follows it (the samples see the camera move)
    const blurs = !original.motionBlur && original.motionBlur !== false && original.type !== 'camera' && (
      ((original.parallax ?? 1) !== 0 && cameraBlurs(scene, scene.start + original.start + localT)) ||
      (env.project.settings.autoMotionBlur === true && movesFast(original, localT, env.project.settings.fps, scene)));
    const layer = blurs ? { ...original, motionBlur: true } : original;
    const depth = track.depth;
    const alpha = ctx.globalAlpha;
    const op = ctx.globalCompositeOperation;
    try {
      if (needsCompositing(layer)) {
        const ectx: EvalContext = { scene };
        const evaluated = evaluatedLayer(layer, localT, ectx);
        const blend = layer.blendMode && layer.blendMode !== 'normal' ? COMPOSITE[layer.blendMode] : null;
        drawComposited(ctx, layer, evaluated, localT, scene, env, (c, l, lt) => drawLayer(c, l, lt, registry, ectx, env, true), blend);
      } else {
        drawLayer(ctx, layer, localT, registry, { scene }, env);
      }
      // (procedurals/components report their own errors as placeholders; only clear what this catch set)
      if (layerErrors.get(layer.id)?.startsWith('render: ')) reportLayerError(layer.id, null);
    } catch (e) {
      // one broken layer (bad data that slipped past validation, a buggy procedural) must not kill the frame
      while (track.depth > depth) ctx.restore();
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = op;
      ctx.filter = 'none';
      const msg = `render: ${(e as Error).message}`;
      if (layerErrors.get(layer.id) !== msg) console.error(`camada "${layer.name}" (${layer.id}) não foi desenhada: ${msg}`);
      reportLayerError(layer.id, msg);
    }
  }
}

/** A composition as a pseudo-scene starting at 0. */
function compScene(comp: Comp): Scene {
  return { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers };
}

function drawComp(ctx: Ctx, source: Layer, layer: Extract<Layer, { type: 'comp' }>, box: Box, localT: number, env: RenderEnv, registry: AssetRegistry) {
  const comp = env.project.comps?.find((c) => c.id === layer.props.compId);
  if (!comp || env.depth > 6) {
    drawPlaceholder(ctx, box, comp ? 'Precomp aninhada demais' : 'Composição ausente');
    return;
  }
  const fps = env.project.settings.fps;
  // time remap: keyframed props.time wins; otherwise play at `speed`
  let ct = keyframesFor(source, 'props.time') || source.expressions?.['props.time'] ? layer.props.time : localT * layer.props.speed;
  if (layer.props.loop) ct = ((ct % comp.duration) + comp.duration) % comp.duration;
  else ct = Math.min(Math.max(0, ct), comp.duration - 1 / fps);
  drawCompAt(ctx, comp, ct, box, env, registry);
}

/** A component instance: its params expand into a composition, its time maps through protectIn/Out. */
function drawComponent(ctx: Ctx, source: Layer, layer: Extract<Layer, { type: 'component' }>, box: Box, localT: number, env: RenderEnv, registry: AssetRegistry) {
  let comp: Comp;
  let mod;
  try {
    mod = resolveComponent(env.project, layer.props.ref);
    const fail = !mod ? `Componente desconhecido: ${layer.props.ref}` : env.depth > 6 ? 'Componente aninhado demais' : null;
    if (fail) {
      reportLayerError(source.id, fail);
      return drawPlaceholder(ctx, box, fail);
    }
    comp = expandComponent(mod!, layer.props.ref, layer.props.params, { duration: source.duration });
  } catch (e) {
    reportLayerError(source.id, (e as Error).message);
    return drawPlaceholder(ctx, box, (e as Error).message);
  }
  reportLayerError(source.id, null);
  const fps = env.project.settings.fps;
  const ct = Math.min(componentTime(mod!, source.duration, localT), comp.duration - 1 / fps);
  drawCompAt(ctx, comp, Math.max(0, ct), box, env, registry);
}

/** Renders a composition at time ct into the box, at the resolution it is shown. */
function drawCompAt(ctx: Ctx, comp: Comp, ct: number, box: Box, env: RenderEnv, registry: AssetRegistry) {
  // render at the resolution it will be shown (current pixel scale × drawn size / comp size)
  const m = ctx.getTransform();
  const px = Math.hypot(m.a, m.b) * Math.max(box.w / comp.width, box.h / comp.height);
  const w = Math.max(1, Math.ceil(comp.width * px));
  const h = Math.max(1, Math.ceil(comp.height * px));
  const buf = document.createElement('canvas');
  buf.width = w;
  buf.height = h;
  const bctx = buf.getContext('2d', { willReadFrequently: true })!; // CPU raster: deterministic (see compositor)
  bctx.setTransform(px, 0, 0, px, 0, 0);
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  renderLayers(bctx, compScene(comp), ct, { ...env, depth: env.depth + 1 }, registry, { w: comp.width, h: comp.height });
  ctx.drawImage(buf, box.x, box.y, box.w, box.h);
}

const COMPOSITE: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken',
  lighten: 'lighten', 'color-dodge': 'color-dodge', 'color-burn': 'color-burn', 'hard-light': 'hard-light',
  'soft-light': 'soft-light', difference: 'difference', exclusion: 'exclusion', hue: 'hue',
  saturation: 'saturation', color: 'color', luminosity: 'luminosity', add: 'lighter',
};

function drawLayer(
  ctx: Ctx,
  source: Layer,
  localT: number,
  registry: AssetRegistry,
  ectx: EvalContext,
  env: RenderEnv,
  /** set by the compositor, which applies the blend mode itself */
  noBlend = false,
) {
  if (source.type === 'null' || source.type === 'camera') return; // controllers are never drawn
  const { r, matrix } = layerPose(source, localT, ectx);
  if (r.opacity <= 0) return;
  // props with their animated values (width, fontSize, colors…)
  const layer = evaluatedLayer(source, localT, ectx);
  const blend = !noBlend && source.blendMode && source.blendMode !== 'normal' ? COMPOSITE[source.blendMode] : null;
  // multiply, so the compositor (echo, motion blur) can fade a whole layer; at top level this is 1
  const baseAlpha = ctx.globalAlpha;
  if (blend) {
    ctx.save();
    ctx.globalCompositeOperation = blend;
  }

  // click ripples are drawn unrotated/unscaled under the cursor
  if (layer.type === 'cursor') {
    for (const click of layer.props.clicks) {
      const d = localT - click.time;
      if (d < 0 || d >= RIPPLE_DURATION) continue;
      const q = d / RIPPLE_DURATION;
      const radius = layer.props.size * (0.25 + 1.1 * RIPPLE_EASE(q));
      ctx.save();
      ctx.globalAlpha = baseAlpha * r.opacity * (1 - q) * 0.9;
      ctx.strokeStyle = layer.props.rippleColor;
      ctx.lineWidth = Math.max(2, layer.props.size * 0.08);
      ctx.beginPath();
      ctx.arc(matrix[4], matrix[5], radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = baseAlpha * r.opacity * (1 - q) * 0.25;
      ctx.fillStyle = layer.props.rippleColor;
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.globalAlpha = baseAlpha * r.opacity;
  ctx.transform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
  const box = layerBox(layer, ctx, r, localT);

  switch (layer.type) {
    case 'comp':
      drawComp(ctx, source, layer, box, localT, env, registry);
      break;
    case 'procedural':
      drawProcedural(ctx, source, layer, box, localT, env);
      break;
    case 'component':
      drawComponent(ctx, source, layer, box, localT, env, registry);
      break;
    case 'vector':
      drawVector(ctx, layer.props.items, localT);
      break;
    case 'html': {
      // raster at the resolution it shows (current pixel scale, in 0.25 steps so a slow zoom reuses rasters)
      const T = ctx.getTransform();
      const p = layer.props;
      // …but within what the browser can rasterize: past ~8k px a side or ~32 Mpx the SVG image decodes blank, so a
      // huge or very zoomed layer gets a slightly softer raster instead of nothing (QA: Orvo document at 6k px tall)
      const kMax = Math.min(8192 / Math.max(p.width, p.height), Math.sqrt(32e6 / (p.width * p.height)));
      const k = Math.min(kMax, Math.max(0.25, Math.min(4, Math.ceil(Math.hypot(T.a, T.b) * 4) / 4)));
      const img = registry.htmlImage(source.id, htmlKey(source.id, p, k), () => htmlSvg(p, k, env.project, registry));
      if (img) ctx.drawImage(img, box.x, box.y, box.w, box.h);
      break;
    }
    case 'text': {
      const p = layer.props;
      if (p.onPath && p.onPath.path.vertices.length > 1) {
        applyTextStyle(ctx, p);
        ctx.fillStyle = r.color;
        drawTextOnPath(ctx, p, r.color, localT, layer.duration);
        break;
      }
      const t = layoutText(ctx, p);
      // the line box (with box: 'ink' the layer box is the ink's, and the lines sit around it)
      const tb = textOrigin(t, box);
      applyTextStyle(ctx, p);
      ctx.fillStyle = r.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const lineX = (i: number) => {
        const lw = t.widths[i];
        return p.align === 'left' ? tb.x : p.align === 'right' ? tb.x + tb.w - lw : tb.x + (tb.w - lw) / 2;
      };
      if (animatorActive(p.animator)) {
        // swap: the words, each laid out on its own, keep the layer text's alignment edge; the swap in progress goes
        // from the previous word to the next (the first one from the layer's own text)
        const sw = p.animator.swap;
        const step = sw ? swapStep(sw, p.content, localT) : null;
        const anim = step && sw ? { ...p.animator, swap: { ...sw, at: step.at, to: step.to } } : p.animator;
        const placed = (s: string): SwapTarget => {
          const tB = layoutText(ctx, { ...p, content: s, spans: null, box: 'line' });
          const x = tb.x + (p.align === 'left' ? 0 : p.align === 'right' ? tb.w - tB.width : (tb.w - tB.width) / 2);
          const bB = { x, y: tb.y + (tb.h - tB.height) / 2, w: tB.width, h: tB.height };
          return { t: tB, box: bB, lineX: (i) => bB.x + lineOffset(tB, i, p.align) };
        };
        const wordColor = sw?.color ?? r.color;
        if (step && step.index > 0) {
          const from = placed(step.from);
          drawAnimatedText(ctx, anim, from.t, from.box, from.lineX, p.fontSize, localT, layer.duration, wordColor, 'from');
        } else drawAnimatedText(ctx, anim, t, tb, lineX, p.fontSize, localT, layer.duration, r.color, null);
        if (step) {
          const to = placed(step.to);
          drawAnimatedText(ctx, anim, to.t, to.box, to.lineX, p.fontSize, localT, layer.duration, wordColor, 'in');
        }
      } else {
        t.lines.forEach((line, i) => fillLineRange(ctx, t, i, 0, line.length, lineX(i), tb.y + (i + 0.5) * t.lineHeightPx));
      }
      break;
    }
    case 'shape': {
      const p = layer.props;
      ctx.beginPath();
      if (p.shape === 'ellipse') {
        ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2);
      } else {
        const rad = Math.min(p.cornerRadius, box.w / 2, box.h / 2);
        ctx.roundRect(box.x, box.y, box.w, box.h, rad);
      }
      ctx.fillStyle = r.color;
      ctx.fill();
      if (p.strokeWidth > 0) {
        ctx.strokeStyle = p.strokeColor;
        ctx.lineWidth = p.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case 'image': {
      const entry = registry.getImage(layer.props.assetId);
      if (entry?.status === 'ok') ctx.drawImage(entry.img, box.x, box.y, box.w, box.h);
      else drawPlaceholder(ctx, box, entry?.status === 'loading' ? 'Carregando…' : 'Asset ausente');
      break;
    }
    case 'video': {
      const asset = env.project.assets.find((a) => a.id === layer.props.assetId && a.type === 'video');
      if (!asset?.fps || !asset.duration) {
        drawPlaceholder(ctx, box, asset ? 'Vídeo sem metadados (reimporte)' : 'Vídeo ausente');
        break;
      }
      const remapped = Boolean(keyframesFor(source, 'props.time') || source.expressions?.['props.time']);
      const t = videoSourceTime(layer.props, remapped, localT, asset.duration);
      const frame = registry.videoFrame(asset, videoFrameIndex(t, asset.fps, videoFrameCount(asset.duration, asset.fps)));
      if (frame.img) ctx.drawImage(frame.img, box.x, box.y, box.w, box.h);
      else if (frame.status === 'missing') drawPlaceholder(ctx, box, 'Frame do vídeo indisponível');
      break;
    }
    case 'cursor': {
      const p = layer.props;
      const s = p.size;
      if (p.style === 'touch') {
        // a fingertip: a translucent pad with a soft shadow that presses (shrinks) on each tap — mobile, not a mouse
        let press = 0;
        for (const c of p.clicks) {
          const d = localT - c.time;
          if (d > -0.12 && d < 0.3) press = Math.max(press, d < 0 ? 1 + d / 0.12 : 1 - d / 0.3);
        }
        const rad = s * 0.42 * (1 - 0.22 * press);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = s * 0.25;
        ctx.shadowOffsetY = s * 0.06;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fill();
        ctx.restore();
        ctx.lineWidth = s * 0.05;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.42, 0, Math.PI * 2);
        ctx.globalAlpha *= 0.65;
        ctx.fillStyle = r.color;
        ctx.fill();
      } else if (p.style === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();
        ctx.lineWidth = s * 0.06;
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.stroke();
      } else {
        // classic arrow pointer, tip at (0,0), drawn in a 0..1 unit box scaled by size
        const pts: [number, number][] = [
          [0, 0], [0, 0.86], [0.2, 0.68], [0.34, 0.98], [0.47, 0.93], [0.33, 0.63], [0.6, 0.63],
        ];
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * s, y * s) : ctx.lineTo(x * s, y * s)));
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.lineWidth = s * 0.07;
        ctx.strokeStyle = r.color.toLowerCase() === '#ffffff' ? '#111111' : '#ffffff';
        ctx.stroke();
        ctx.fillStyle = r.color;
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
  if (blend) ctx.restore();
}

interface SwapTarget {
  t: TextLayout;
  box: Box;
  lineX: (line: number) => number;
}

/**
 * Draws text unit by unit (letter, word or line). Each unit is placed where it sits in the full line
 * (measured by prefix width, so kerning and letter spacing are kept) and transformed around its own center.
 * Typing hides the characters not typed yet (and draws the caret), scramble swaps characters for seeded random
 * glyphs centered on their slot, swap moves the old text out (`swap` null: the layer's own text; 'from': an earlier
 * word of a swap list) and the new one in (`swap` 'in': the new word). Swap words skip the entrance/typing/scramble.
 */
function drawAnimatedText(
  ctx: Ctx,
  animator: TextAnimator,
  t: TextLayout,
  box: Box,
  lineX: (line: number) => number,
  fontSize: number,
  localT: number,
  layerDuration: number,
  color: string,
  swap: 'in' | 'from' | null,
) {
  const anim = swap ? { ...animator, in: null, typing: null, scramble: null } : animator;
  const sw = anim.swap;
  const role = swap === 'in' ? 'in' : sw && localT >= sw.at ? 'out' : null;
  const typing = anim.typing;
  const scramble = anim.scramble;
  const content = t.lines.join('\n');
  const typed = typing ? typedCount(typing, content, localT) : Infinity;
  const units = splitUnits(t.lines, anim.unit);
  // text-order index of each unit's first non-space character (typing and scramble count characters)
  const charStart: number[] = [];
  let nChars = 0;
  for (const u of units) {
    charStart.push(nChars);
    for (const ch of u.text) if (ch.trim()) nChars++;
  }
  // canvas filter lengths ignore the transform: scale blur by the current pixel scale
  const m = ctx.getTransform();
  const pxScale = Math.hypot(m.a, m.b);
  const ranks = unitRanks(units.length, anim.order, anim.seed);
  const steps = rankCount(ranks);
  const lh = t.lineHeightPx;
  const baseAlpha = ctx.globalAlpha;
  let k = 0;
  t.lines.forEach((line, li) => {
    const cy = box.y + (li + 0.5) * lh;
    ctx.save();
    if (anim.clip) {
      // generous vertical padding keeps accents and descenders visible at rest
      const pad = fontSize * 0.22;
      ctx.beginPath();
      ctx.rect(-1e5, box.y + li * lh - pad, 2e5, lh + pad * 2);
      ctx.clip();
    }
    const x0 = lineX(li);
    while (k < units.length && units[k].line === li) {
      const u = units[k];
      const c0 = charStart[k];
      const rank = ranks[k];
      const st = unitState(anim, rank, steps, localT, layerDuration, k, units.length);
      k++;
      const sws = role && sw ? swapState(sw, rank, localT, role) : null;
      const opacity = st.opacity * (sws ? sws.opacity : 1);
      const dy = st.dy + (sws ? sws.dy : 0);
      if (opacity <= 0 || st.scale === 0) continue;
      // clip reveals: a unit still a whole line away is hidden by definition — the band's padding (kept for accents
      // and descenders at rest) let the top of tall glyphs peek in as a 1–2 px dot before the word started
      if (anim.clip && Math.abs(dy) >= 0.999) continue;
      // typing: nothing of this unit typed yet
      if (c0 >= typed) continue;
      const before = t.runs ? prefixWidth(ctx, t, li, u.start) : ctx.measureText(line.slice(0, u.start)).width;
      const w = (t.runs ? prefixWidth(ctx, t, li, u.start + u.text.length) : ctx.measureText(line.slice(0, u.start + u.text.length)).width) - before;
      ctx.save();
      ctx.globalAlpha = baseAlpha * opacity;
      const fill = (rc: string | null) => (st.colorAmount > 0 && st.color ? lerpColor(rc ?? color, st.color, st.colorAmount) : (rc ?? color));
      if (st.colorAmount > 0 && st.color) ctx.fillStyle = lerpColor(color, st.color, st.colorAmount);
      else if (swap) ctx.fillStyle = color;
      const blurPx = st.blur * fontSize * pxScale * st.scale;
      if (blurPx > 0.05) ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
      // spread pushes units away from (or toward) the line center, like animated tracking
      const ux = x0 + before + w / 2;
      const spread = st.spread ? (ux - (x0 + t.widths[li] / 2)) * st.spread : 0;
      ctx.translate(ux + spread + st.dx * lh, cy + dy * lh);
      if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      const nHere = [...u.text].filter((ch) => ch.trim()).length;
      if (!scramble && c0 + nHere <= typed) {
        // the whole unit as it is (the common case)
        if (t.runs) fillLineRange(ctx, t, li, u.start, u.start + u.text.length, -w / 2, 0, fill);
        else ctx.fillText(u.text, -w / 2, 0);
      } else {
        // character by character: typed ones only; scrambling ones as a random glyph centered on the real one's slot
        let off = u.start;
        let ci = c0;
        for (const ch of u.text) {
          const len = ch.length;
          const at = off;
          off += len;
          if (!ch.trim()) continue;
          const idx = ci++;
          if (idx >= typed) break;
          const sx = (t.runs ? prefixWidth(ctx, t, li, at) : ctx.measureText(line.slice(0, at)).width) - before - w / 2;
          const g = scramble ? scrambleGlyph(scramble, anim.seed, rank, idx, localT, ch) : { ch, settled: true };
          if (g.ch === null) continue;
          if (g.settled) {
            if (t.runs) fillLineRange(ctx, t, li, at, at + len, sx, 0, fill);
            else ctx.fillText(ch, sx, 0);
            continue;
          }
          const run = runAt(t, li, at);
          const font = ctx.font;
          const style = ctx.fillStyle;
          if (run) ctx.font = run.font;
          const slot = (t.runs ? prefixWidth(ctx, t, li, at + len) : ctx.measureText(line.slice(0, at + len)).width) - before - w / 2 - sx;
          ctx.fillStyle = scramble?.color ?? fill(run?.color ?? null);
          ctx.fillText(g.ch, sx + (slot - ctx.measureText(g.ch).width) / 2, 0);
          ctx.font = font;
          ctx.fillStyle = style;
        }
      }
      ctx.restore();
    }
    ctx.restore();
  });
  // the caret: after the last typed character, on its line (at the start of the text before the first one)
  if (typing?.caret && caretVisible(typing, content, localT)) {
    let li = 0;
    let at = 0;
    if (typed > 0 && Number.isFinite(typed)) {
      let n = 0;
      outer: for (let i = 0; i < t.lines.length; i++) {
        let off = 0;
        for (const ch of t.lines[i]) {
          off += ch.length;
          if (ch.trim() && ++n === typed) {
            li = i;
            at = off;
            break outer;
          }
        }
      }
    }
    const cw = typing.caret.width ?? Math.max(2, fontSize * 0.06);
    const caretH = fontSize * 0.95;
    const x = lineX(li) + (at ? prefixWidth(ctx, t, li, at) + fontSize * 0.04 : 0);
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    ctx.fillStyle = typing.caret.color ?? color;
    ctx.fillRect(x, box.y + (li + 0.5) * lh - caretH / 2, cw, caretH);
    ctx.restore();
  }
}

/** Time the procedural code sees: keyframed/expression "props.time" wins, otherwise layer time × speed. */
export function proceduralTime(source: Layer, layer: Extract<Layer, { type: 'procedural' }>, localT: number) {
  return keyframesFor(source, 'props.time') || source.expressions?.['props.time'] ? layer.props.time : localT * layer.props.speed;
}

function drawProcedural(ctx: Ctx, source: Layer, layer: Extract<Layer, { type: 'procedural' }>, box: Box, localT: number, env: RenderEnv) {
  const p = layer.props;
  let mod;
  try {
    mod = resolveProcedural(env.project, p.fn);
  } catch (e) {
    reportLayerError(source.id, (e as Error).message);
    drawPlaceholder(ctx, box, (e as Error).message);
    return;
  }
  if (!mod) {
    reportLayerError(source.id, `Procedural desconhecido: ${p.fn}`);
    drawPlaceholder(ctx, box, `Procedural desconhecido: ${p.fn}`);
    return;
  }
  const api = makeApi({
    t: proceduralTime(source, layer, localT),
    duration: source.duration,
    fps: env.project.settings.fps,
    w: p.width,
    h: p.height,
    seed: p.seed,
    params: resolveParams(mod.params, p.params),
  });
  ctx.save();
  ctx.translate(box.x, box.y);
  if (p.clip) {
    ctx.beginPath();
    ctx.rect(0, 0, p.width, p.height);
    ctx.clip();
  }
  try {
    runProcedural(ctx, mod, api, (c, items) => drawVector(c as Ctx, items, api.t));
  } catch (e) {
    ctx.restore();
    const msg = `Erro no procedural ${p.fn}: ${(e as Error).message}`;
    reportLayerError(source.id, msg);
    drawPlaceholder(ctx, box, msg);
    return;
  }
  ctx.restore();
  reportLayerError(source.id, null);
}

function drawPlaceholder(ctx: Ctx, box: Box, label: string) {
  ctx.fillStyle = '#3a3f4b';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.strokeStyle = '#555b69';
  ctx.lineWidth = 6;
  for (let x = -box.h; x < box.w; x += 28) {
    ctx.beginPath();
    ctx.moveTo(box.x + x, box.y + box.h);
    ctx.lineTo(box.x + x + box.h, box.y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffb4a8';
  const size = Math.max(10, Math.min(36, box.w / 14));
  ctx.font = `600 ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // wrap long messages (errors) to the box width instead of cutting them at both sides
  const lines: string[] = [];
  let line = '';
  for (const word of label.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > box.w * 0.9) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const lh = size * 1.25;
  const shown = lines.slice(0, Math.max(1, Math.floor((box.h * 0.9) / lh)));
  shown.forEach((l, i) => ctx.fillText(l, box.x + box.w / 2, box.y + box.h / 2 + (i - (shown.length - 1) / 2) * lh));
}
