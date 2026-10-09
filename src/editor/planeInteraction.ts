import { parentLocalTime } from '../model/parenting';
import { evaluatedLayer, numAt, resolveLayer } from '../model/interpolate';
import { canonicalPath } from '../model/props';
import type { Layer, Project, Scene } from '../model/schema';
import { apply, getMeasureCtx, invert, layerBox, layerPose, parentMatrix, planePadding, type Mat } from '../render/geometry';
import { apply4, usesPerspective, mat4, planeMap, pose4, project3, rasterPose4, projectPose, type Mat4, type PlaneMap, type Point2 } from '../render/space3d';
import { assets } from '../render/assets';
import { modelLocalCorners } from '../render/modelLayer';

function projectedMap(layer: Layer, t: number, scene: Scene, settings: Project['settings'], world?: Mat4): PlaneMap {
  const { matrix, view, post } = projectPose(layer, t, scene, settings, world);
  return planeMap(matrix, view, post);
}

/**
 * A model layer is a volume, not its box: the screen rectangle around its 8 projected corners (the fitted mesh's
 * bounds), or null while the model loads / when a corner is behind the eye.
 */
function modelEnvelope(layer: Layer, t: number, scene: Scene, settings: Project['settings']): Point2[] | null {
  if (layer.type !== 'model') return null;
  const ctx = { scene };
  const local = modelLocalCorners(evaluatedLayer(layer, t, ctx) as typeof layer, assets, resolveLayer(layer, t, ctx));
  if (!local) return null;
  const { matrix, view, post } = projectPose(layer, t, scene, settings);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, z] of local) {
    const w = apply4(matrix, x, y, z);
    if (view.f + w[2] < 1) return null;
    let [px, py] = project3(view, w);
    if (post) [px, py] = [post[0] * px + post[2] * py + post[4], post[1] * px + post[3] * py + post[5]];
    x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
  }
  return Number.isFinite(x0) ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : null;
}

export function planeInteraction(layer: Layer, t: number, scene: Scene, settings: Project['settings']) {
  const ctx = { scene };
  const map = projectedMap(layer, t, scene, settings);
  const envelope = modelEnvelope(layer, t, scene, settings);
  if (envelope) {
    const [[x0, y0], , [x1, y1]] = envelope;
    return { map, corners: envelope, hit: (x: number, y: number, padding = 0) => x >= x0 - padding && x <= x1 + padding && y >= y0 - padding && y <= y1 + padding };
  }
  const box = layerBox(evaluatedLayer(layer, t, ctx), getMeasureCtx(), resolveLayer(layer, t, ctx), t);
  const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]].map(([x, y]) => map.project(x, y));
  // The renderer discards a plane if its padded source crosses the eye plane.
  const pad = planePadding(evaluatedLayer(layer, t, ctx), box);
  const rasterMap = layer.type === 'cursor' ? projectedMap(layer, t, scene, settings, rasterPose4(layer, t, ctx)) : map;
  const visible = [[box.x - pad, box.y - pad], [box.x + box.w + pad, box.y - pad], [box.x + box.w + pad, box.y + box.h + pad], [box.x - pad, box.y + box.h + pad]]
    .every(([x, y]) => rasterMap.project(x, y));
  const valid = visible && corners.every(p => p !== null) && !!map.unproject(...corners[0]!);
  return { map, corners: valid ? corners as Point2[] : [], hit(x: number, y: number, padding = 0) {
    if (!valid) return false;
    const p = map.unproject(x, y);
    if (!p) return false;
    if (p[0] >= box.x && p[0] <= box.x + box.w && p[1] >= box.y && p[1] <= box.y + box.h) return true;
    // Tolerance in screen pixels, independent of perspective/scale.
    return (corners as Point2[]).some((a, i) => {
      const b = corners[(i + 1) % 4]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy) <= padding;
    });
  } };
}

/** Freeze the plane in which scale and in-plane rotation act, before Rz and S. */
export function transformPlane(layer: Layer, t: number, scene: Scene, settings: Project['settings']): PlaneMap {
  const remove = new Set(['rotation', 'scale', 'scaleX', 'scaleY']);
  const keys = <T,>(r: Record<string, T> | undefined) => r && Object.fromEntries(Object.entries(r).filter(([p]) => !remove.has(canonicalPath(p))));
  const flat = { ...layer, rotation: 0, scale: 1, scaleX: 1, scaleY: 1, keyframes: keys(layer.keyframes)!, expressions: keys(layer.expressions) } as Layer;
  return projectedMap(layer, t, scene, settings, pose4(flat, t, { scene }));
}

/** Freeze the translation plane through the grabbed point, so it follows the mouse even with a tilted parent. */
export function movePlane(layer: Layer, t: number, scene: Scene, settings: Project['settings'], mouse: Point2): PlaneMap | null {
  const own = planeInteraction(layer, t, scene, settings).map.unproject(...mouse);
  if (!own) return null;
  const grab = apply4(pose4({ ...layer, parent: null }, t, { scene }), ...own);
  const parent = scene.layers.find(l => l.id === layer.parent);
  const m = parent ? pose4(parent, parentLocalTime(layer, parent, t), { scene }) : mat4();
  for (let i = 0; i < 3; i++) m[12 + i] += m[8 + i] * grab[2];
  return projectedMap(layer, t, scene, settings, m);
}

/** A shared map for vector coordinates; preserve the existing affine path for 2D. */
export function contentPlane(layer: Layer, t: number, scene: Scene, settings: Project['settings']): PlaneMap {
  if (!usesPerspective(layer, t, scene)) return affinePlane(layerPose(layer, t, { scene }).matrix);
  return projectedMap(layer, t, scene, settings);
}

export function affinePlane(matrix: Mat): PlaneMap {
  const inv = invert(matrix);
  const valid = Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) > 1e-12;
  return { project: (x, y) => valid ? apply(matrix, x, y) : null, unproject: (x, y) => valid ? apply(inv, x, y) : null };
}

/** Vector groups act inside the layer's plane, before the perspective divide. */
export function composePlane(map: PlaneMap, local: Mat): PlaneMap {
  const group = affinePlane(local);
  return {
    project(x, y) { const p = group.project(x, y); return p && map.project(...p); },
    unproject(x, y) { const p = map.unproject(x, y); return p && group.unproject(...p); },
  };
}

/** A motion path controls x/y in the parent's plane at the layer's current z. */
export function positionPlane(layer: Layer, t: number, scene: Scene, settings: Project['settings']): PlaneMap {
  if (!usesPerspective(layer, t, scene)) return affinePlane(parentMatrix(layer, t, { scene }));
  const parent = scene.layers.find(l => l.id === layer.parent);
  const m = parent ? pose4(parent, parentLocalTime(layer, parent, t), { scene }) : mat4();
  const z = numAt(layer, 'z', t, { scene });
  for (let i = 0; i < 3; i++) m[12 + i] += m[8 + i] * z;
  return projectedMap(layer, t, scene, settings, m);
}

/** Break outlines at invisible points instead of connecting across the eye plane. */
export function projectedLines(points: (Point2 | null)[], scale = 1): string[] {
  const lines: string[] = [];
  let current: string[] = [];
  for (const p of points) {
    if (p) current.push(p.map(v => v * scale).join(','));
    else if (current.length) { lines.push(current.join(' ')); current = []; }
  }
  if (current.length) lines.push(current.join(' '));
  return lines;
}
