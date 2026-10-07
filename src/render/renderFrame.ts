import { easingFn } from '../model/easing';
import { isLayerActive, layerLocalTime, sceneAt } from '../model/project';
import { evaluatedLayer, keyframesFor, lerpColor, type EvalContext } from '../model/interpolate';
import { drawComposited, needsCompositing, type RenderEnv } from './compositor';
import { applyGrade, gradeIsNeutral } from '../model/lut';
import { makeApi, resolveParams, resolveProcedural, runProcedural } from '../procedural/runtime';
import { componentTime, expandComponent, resolveComponent } from '../components/runtime';
import { drawTextOnPath } from './textPath';
import { drawVector } from './vector';
import { videoFrameCount, videoFrameIndex, videoSourceTime } from './video';
import type { BlendMode, Comp, Layer, Project, Scene, TextAnimator } from '../model/schema';
import { rankCount, splitUnits, unitRanks, unitState } from '../model/textAnimator';
import { assets as defaultAssets, type AssetRegistry } from './assets';
import {
  activeCamera,
  applyTextStyle,
  layerBox,
  layerPose,
  layoutText,
  RIPPLE_DURATION,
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

function renderLayers(ctx: Ctx, scene: Scene, t: number, env: RenderEnv, registry: AssetRegistry) {
  const track = trackDepth(ctx);
  for (const original of scene.layers) {
    const localT = layerLocalTime(scene, original, t);
    if (!isLayerActive(original, localT)) continue;
    // a blurring camera blurs every layer that follows it (the samples see the camera move)
    const layer = !original.motionBlur && (original.parallax ?? 1) !== 0 && original.type !== 'camera' && cameraBlurs(scene, scene.start + original.start + localT)
      ? { ...original, motionBlur: true }
      : original;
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
  renderLayers(bctx, compScene(comp), ct, { ...env, depth: env.depth + 1 }, registry);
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
    case 'text': {
      const p = layer.props;
      if (p.onPath && p.onPath.path.vertices.length > 1) {
        applyTextStyle(ctx, p);
        ctx.fillStyle = r.color;
        drawTextOnPath(ctx, p, r.color, localT, layer.duration);
        break;
      }
      const t = layoutText(ctx, p);
      applyTextStyle(ctx, p);
      ctx.fillStyle = r.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const lineX = (i: number) => {
        const lw = t.widths[i];
        return p.align === 'left' ? box.x : p.align === 'right' ? box.x + box.w - lw : box.x + (box.w - lw) / 2;
      };
      if (p.animator && (p.animator.in || p.animator.out || p.animator.selector)) {
        drawAnimatedText(ctx, p.animator, t, box, lineX, p.fontSize, localT, layer.duration, r.color);
      } else {
        t.lines.forEach((line, i) => ctx.fillText(line, lineX(i), box.y + (i + 0.5) * t.lineHeightPx));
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

/**
 * Draws text unit by unit (letter, word or line). Each unit is placed where it sits in the full line
 * (measured by prefix width, so kerning and letter spacing are kept) and transformed around its own center.
 */
function drawAnimatedText(
  ctx: Ctx,
  anim: TextAnimator,
  t: TextLayout,
  box: Box,
  lineX: (line: number) => number,
  fontSize: number,
  localT: number,
  layerDuration: number,
  color: string,
) {
  const units = splitUnits(t.lines, anim.unit);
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
      const st = unitState(anim, ranks[k], steps, localT, layerDuration, k, units.length);
      k++;
      if (st.opacity <= 0 || st.scale === 0) continue;
      // clip reveals: a unit still a whole line away is hidden by definition — the band's padding (kept for accents
      // and descenders at rest) let the top of tall glyphs peek in as a 1–2 px dot before the word started
      if (anim.clip && Math.abs(st.dy) >= 0.999) continue;
      const before = ctx.measureText(line.slice(0, u.start)).width;
      const w = ctx.measureText(line.slice(0, u.start + u.text.length)).width - before;
      ctx.save();
      ctx.globalAlpha = baseAlpha * st.opacity;
      if (st.colorAmount > 0 && st.color) ctx.fillStyle = lerpColor(color, st.color, st.colorAmount);
      const blurPx = st.blur * fontSize * pxScale * st.scale;
      if (blurPx > 0.05) ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
      // spread pushes units away from (or toward) the line center, like animated tracking
      const ux = x0 + before + w / 2;
      const spread = st.spread ? (ux - (x0 + t.widths[li] / 2)) * st.spread : 0;
      ctx.translate(ux + spread + st.dx * lh, cy + st.dy * lh);
      if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      ctx.fillText(u.text, -w / 2, 0);
      ctx.restore();
    }
    ctx.restore();
  });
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
