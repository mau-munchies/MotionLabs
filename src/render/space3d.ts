import { parentLocalTime } from '../model/parenting';
/**
 * 3D planes (plano v1.1, item 4A). A layer with rotationX / rotationY / z (or a parent that has them) is drawn flat
 * into an offscreen buffer in its own local space, then warped onto the frame through its 4×4 world matrix and a
 * perspective view — with a mesh of affine triangles on the Canvas 2D (CPU raster: deterministic, the same pixels in
 * the preview and the export). No intersections between planes: a run of consecutive 3D layers is drawn far → near.
 */
import { numAt, resolveLayer, type EvalContext } from '../model/interpolate';
import { keyframesFor } from '../model/interpolate';
import { activeCamera, cameraView, cursorPosition, cursorPressScale } from './geometry';
import { isLayerActive, layerLocalTime } from '../model/project';
import type { Layer, Scene } from '../model/schema';

type Ctx = CanvasRenderingContext2D;
/** column-major 4×4 */
export type Mat4 = Float64Array;

const PATHS_3D = ['rotationX', 'rotationY', 'z'] as const;

export function mat4(): Mat4 {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}
export function mul4(a: Mat4, b: Mat4): Mat4 {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
export function apply4(m: Mat4, x: number, y: number, z = 0): [number, number, number] {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

/** does the layer itself use 3D (a non-zero value, keyframes or expressions on rotationX / rotationY / z)? */
function own3D(l: Layer): boolean {
  if (l.type === 'model') return true; // a 3D model is always drawn in perspective
  return PATHS_3D.some((p) => (l[p] ?? 0) !== 0 || !!keyframesFor(l, p) || !!l.expressions?.[p]);
}

/** the layer or any parent is 3D */
export function is3D(layer: Layer, scene: Scene | undefined, depth = 0): boolean {
  if (own3D(layer)) return true;
  if (!layer.parent || !scene || depth > 16) return false;
  const p = scene.layers.find((l) => l.id === layer.parent);
  return !!p && p.id !== layer.id && is3D(p, scene, depth + 1);
}

/** The active 3D camera also projects ordinary layers; HUD layers keep their existing path. */
export function usesPerspective(layer: Layer, t: number, scene: Scene): boolean {
  return layer.type !== 'camera' && (is3D(layer, scene) || ((layer.parallax ?? 1) !== 0 && activeCamera(scene, layer.start + t)?.cam.props.mode === '3d'));
}

export interface ProjectionSettings { width: number; height: number; perspective?: number }

/** World to the camera's coordinates. Camera rotations orbit its x/y/z target; dolly changes eye distance. */
export function cameraProjection(layer: Layer, t: number, scene: Scene, settings: ProjectionSettings) {
  const ctx = { scene }, cx = settings.width / 2, cy = settings.height / 2;
  const baseF = settings.perspective ?? defaultFocal(settings.width);
  const hit = activeCamera(scene, layer.start + t), p = layer.parallax ?? 1;
  if (!hit || hit.cam.props.mode !== '3d' || p === 0 || layer.type === 'camera') {
    return { matrix: mat4(), view: { cx, cy, f: baseF }, post: cameraView(layer, t, ctx) };
  }
  const cam = hit.cam, ct = hit.localT, r = resolveLayer(cam, ct, ctx);
  const at = (key: string) => numAt(cam, 'props.' + key, ct, ctx);
  const fov = Math.max(1, Math.min(179, at('fov')));
  const lens = settings.width / (2 * Math.tan(fov * Math.PI / 360));
  const f = baseF * Math.pow(lens / baseF, p) * Math.pow(Math.max(1e-4, r.scale), p);
  const distance = Math.max(1, baseF - at('dolly') * p);
  const x = -at('orbitX') * p * Math.PI / 180, y = -at('orbitY') * p * Math.PI / 180, z = -r.rotation * p * Math.PI / 180;
  const X = mat4(); X[5] = Math.cos(x); X[6] = Math.sin(x); X[9] = -Math.sin(x); X[10] = Math.cos(x);
  const Y = mat4(); Y[0] = Math.cos(y); Y[2] = -Math.sin(y); Y[8] = Math.sin(y); Y[10] = Math.cos(y);
  const Z = mat4(); Z[0] = Math.cos(z); Z[1] = Math.sin(z); Z[4] = -Math.sin(z); Z[5] = Math.cos(z);
  const target = mat4(); target[12] = -(cx + (r.x - cx) * p); target[13] = -(cy + (r.y - cy) * p); target[14] = -numAt(cam, 'z', ct, ctx) * p;
  const eye = mat4(); eye[12] = cx; eye[13] = cy; eye[14] = distance - f;
  return { matrix: mul4(eye, mul4(Z, mul4(X, mul4(Y, target)))), view: { cx, cy, f }, post: null };
}

/** One projection shared by renderer, overlays, picking and gesture inversion. */
export function projectPose(layer: Layer, t: number, scene: Scene, settings: ProjectionSettings, world = pose4(layer, t, { scene })) {
  const camera = cameraProjection(layer, t, scene, settings);
  return { ...camera, matrix: mul4(camera.matrix, world) };
}

/** T(x, y, z) · Rx · Ry · Rz · S(sx, sy) — the 2D rotation and scale act in the plane first, then the tilts */
function own4(layer: Layer, localT: number, ctx: EvalContext): Mat4 {
  const r = resolveLayer(layer, localT, ctx);
  const rx = (numAt(layer, 'rotationX', localT, ctx) * Math.PI) / 180;
  const ry = (numAt(layer, 'rotationY', localT, ctx) * Math.PI) / 180;
  const rz = (r.rotation * Math.PI) / 180;
  const z = numAt(layer, 'z', localT, ctx);
  const [x, y] = layer.type === 'cursor' ? cursorPosition(layer.props, localT, [r.x, r.y]) : [r.x, r.y];
  const press = layer.type === 'cursor' ? cursorPressScale(layer.props, localT) : 1;
  const sx = r.scale * r.scaleX * press, sy = r.scale * r.scaleY * press;
  const T = mat4(); T[12] = x; T[13] = y; T[14] = z;
  const X = mat4(); X[5] = Math.cos(rx); X[6] = Math.sin(rx); X[9] = -Math.sin(rx); X[10] = Math.cos(rx);
  const Y = mat4(); Y[0] = Math.cos(ry); Y[2] = -Math.sin(ry); Y[8] = Math.sin(ry); Y[10] = Math.cos(ry);
  const Z = mat4(); Z[0] = Math.cos(rz); Z[1] = Math.sin(rz); Z[4] = -Math.sin(rz); Z[5] = Math.cos(rz);
  const S = mat4(); S[0] = sx; S[5] = sy;
  return mul4(T, mul4(X, mul4(Y, mul4(Z, S))));
}

/** local → world 4×4, through the parent chain (parents inherit like in 2D: position, rotations, scale) */
export function pose4(layer: Layer, localT: number, ctx: EvalContext, depth = 0): Mat4 {
  const m = own4(layer, localT, ctx);
  if (!layer.parent || !ctx.scene || depth > 16) return m;
  const p = ctx.scene.layers.find((l) => l.id === layer.parent);
  if (!p || p.id === layer.id) return m;
  return mul4(pose4(p, parentLocalTime(layer, p, localT), { ...ctx, depth: (ctx.depth ?? 0) + 1 }, depth + 1), m);
}

/** The cursor raster includes its press animation; the outer warp must not apply it twice. */
export function rasterPose4(layer: Layer, t: number, ctx: EvalContext): Mat4 {
  return pose4(layer.type === 'cursor' ? { ...layer, props: { ...layer.props, clicks: [] } } : layer, t, ctx);
}

export interface View3D {
  /** eye looks at (cx, cy); focal length f in px; + z goes away */
  cx: number;
  cy: number;
  f: number;
}
export const defaultFocal = (w: number) => w * (2666.67 / 1920);

/** world point → screen (perspective divide), and its depth (bigger = farther) */
export function project3(v: View3D, p: [number, number, number]): [number, number, number] {
  const k = v.f / Math.max(1, v.f + p[2]);
  return [v.cx + (p[0] - v.cx) * k, v.cy + (p[1] - v.cy) * k, p[2]];
}

/** 3×3 homography h (row-major, h[8] = 1) taking (x, y) → (X, Y), from 4 point pairs (DLT, 8×8 solve) */
function homography(from: number[][], to: number[][]): number[] | null {
  const A: number[][] = [];
  for (let k = 0; k < 4; k++) {
    const [x, y] = from[k], [X, Y] = to[k];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y, X]);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y, Y]);
  }
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-12) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...Array.from({ length: 8 }, (_, r) => A[r][8] / A[r][r]), 1];
}

/**
 * Warps `src` (whose pixel (i, j) is local point (ox + i/scale, oy + j/scale)) onto `ctx` through world matrix `m`,
 * view `v` and the 2D `post` matrix (scene camera). A plane in perspective is exactly a homography, so every
 * destination pixel samples the source through the inverse map (bilinear, premultiplied alpha) — no mesh seams.
 * Pure JS arithmetic on the CPU: deterministic. The result goes through drawImage, so the context's globalAlpha and
 * composite operation (blend mode) still apply.
 */
export function warpPlane(ctx: Ctx, src: HTMLCanvasElement, sw: number, sh: number, ox: number, oy: number, scale: number,
  m: Mat4, v: View3D, post: [number, number, number, number, number, number] | null) {
  // source pixel (i, j) → world: affine in (i, j). World → screen: X·d = f·Wx + cx·Wz, Y·d = f·Wy + cy·Wz, d = f + Wz.
  // So source → screen is one exact projective map (no corner fitting), valid wherever d > 0 (in front of the eye).
  const lin = (r: number) => [m[r] / scale, m[4 + r] / scale, m[r] * ox + m[4 + r] * oy + m[12 + r]];
  const [wx, wy, wz] = [lin(0), lin(1), lin(2)];
  const dz = [wz[0], wz[1], wz[2] + v.f]; // d(i, j) = f + Wz
  const Hp = [
    [v.f * wx[0] + v.cx * wz[0], v.f * wx[1] + v.cx * wz[1], v.f * wx[2] + v.cx * wz[2]],
    [v.f * wy[0] + v.cy * wz[0], v.f * wy[1] + v.cy * wz[1], v.f * wy[2] + v.cy * wz[2]],
    dz,
  ];
  // then the scene camera (2D) and the canvas transform: one affine G
  const T = ctx.getTransform();
  const P = post ?? [1, 0, 0, 1, 0, 0];
  const G = [
    [T.a * P[0] + T.c * P[1], T.a * P[2] + T.c * P[3], T.a * P[4] + T.c * P[5] + T.e],
    [T.b * P[0] + T.d * P[1], T.b * P[2] + T.d * P[3], T.b * P[4] + T.d * P[5] + T.f],
    [0, 0, 1],
  ];
  const H = G.map((row) => [0, 1, 2].map((c) => row[0] * Hp[0][c] + row[1] * Hp[1][c] + row[2] * Hp[2][c]));
  const inv = invert3(H); // device → source pixel
  if (!inv) return;
  // the part of the plane in front of the eye: the source rectangle clipped by d(i, j) ≥ NEAR (no plane is dropped
  // whole because one edge crosses the eye; a plane flying through the camera is cut, like a near clipping plane)
  const NEAR = 1;
  const depth = (i: number, j: number) => dz[0] * i + dz[1] * j + dz[2];
  const poly = clipPolygon([[0, 0], [sw, 0], [sw, sh], [0, sh]], (p) => depth(p[0], p[1]) - NEAR);
  if (poly.length < 3) return;
  const dst = poly.map(([i, j]) => {
    const q = H[2][0] * i + H[2][1] * j + H[2][2];
    return [(H[0][0] * i + H[0][1] * j + H[0][2]) / q, (H[1][0] * i + H[1][1] * j + H[1][2]) / q];
  });
  const W = ctx.canvas.width, Hc = ctx.canvas.height;
  const x0 = Math.max(0, Math.floor(Math.min(...dst.map((d) => d[0])) - 1)), x1 = Math.min(W, Math.ceil(Math.max(...dst.map((d) => d[0])) + 1));
  const y0 = Math.max(0, Math.floor(Math.min(...dst.map((d) => d[1])) - 1)), y1 = Math.min(Hc, Math.ceil(Math.max(...dst.map((d) => d[1])) + 1));
  const bw = x1 - x0, bh = y1 - y0;
  if (!(bw > 0 && bh > 0)) return;
  const sd = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sw, sh).data;
  const out = new ImageData(bw, bh);
  const od = out.data;
  const [[h0, h1, h2], [h3, h4, h5], [h6, h7, h8]] = inv;
  for (let py = 0; py < bh; py++) {
    const Y = y0 + py + 0.5;
    for (let px = 0; px < bw; px++) {
      const X = x0 + px + 0.5;
      const q = h6 * X + h7 * Y + h8;
      if (q === 0) continue;
      const su = (h0 * X + h1 * Y + h2) / q, sv = (h3 * X + h4 * Y + h5) / q;
      if (depth(su, sv) < NEAR) continue; // this pixel would see the part of the plane behind the eye
      const u = su - 0.5, w = sv - 0.5;
      if (u <= -1 || w <= -1 || u >= sw || w >= sh) continue;
      const iu = Math.floor(u), iw = Math.floor(w), fu = u - iu, fw = w - iw;
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < 4; k++) {
        const cx = iu + (k & 1), cy = iw + (k >> 1);
        if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;
        const wt = (k & 1 ? fu : 1 - fu) * (k >> 1 ? fw : 1 - fw);
        const o = (cy * sw + cx) * 4, al = sd[o + 3] * wt;
        r += sd[o] * al; g += sd[o + 1] * al; b += sd[o + 2] * al; a += al;
      }
      if (a <= 0) continue;
      const o = (py * bw + px) * 4;
      od[o] = r / a; od[o + 1] = g / a; od[o + 2] = b / a; od[o + 3] = a;
    }
  }
  const tmp = document.createElement('canvas');
  tmp.width = bw;
  tmp.height = bh;
  tmp.getContext('2d', { willReadFrequently: true })!.putImageData(out, 0, 0); // CPU raster: deterministic
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(tmp, x0, y0);
  ctx.restore();
}

/** inverse of a 3×3 matrix (rows), null when singular (a plane seen exactly edge-on) */
function invert3(a: number[][]): number[][] | null {
  const [[p, q, r], [s, t, u], [x, y, z]] = a;
  const c0 = t * z - u * y, c1 = u * x - s * z, c2 = s * y - t * x;
  const det = p * c0 + q * c1 + r * c2;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const k = 1 / det;
  return [
    [c0 * k, (r * y - q * z) * k, (q * u - r * t) * k],
    [c1 * k, (p * z - r * x) * k, (r * s - p * u) * k],
    [c2 * k, (q * x - p * y) * k, (p * t - q * s) * k],
  ];
}

/** Sutherland–Hodgman against one half-plane: keeps the points where f(p) ≥ 0 */
function clipPolygon(poly: number[][], f: (p: number[]) => number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** the topmost ancestor that is 3D (the layer itself when no parent is) */
/**
 * The 3D group a layer sorts with: the outermost perspective ancestor, posed at the group's own time. The children's
 * `lag` is left out — it is a motion trail and must not change the stacking (QA v1.1 R-1: a delayed card hid behind
 * its panel while the group flew in); children of a group keep the timeline order among themselves.
 */
function planeRoot(l: Layer, scene: Scene, t: number): { layer: Layer; time: number } {
  let cur = l;
  for (let d = 0; d < 16 && cur.parent; d++) {
    const p = scene.layers.find((x) => x.id === cur.parent);
    if (!p || p.id === cur.id || !usesPerspective(p, layerLocalTime(scene, p, t), scene)) break;
    cur = p;
  }
  return { layer: cur, time: layerLocalTime(scene, cur, t) };
}

/**
 * Draw order of a scene: runs of consecutive layers of the SAME kind are drawn far → near (stable):
 * - real 3D layers (own or inherited rotationX/rotationY/z) sort among themselves, by their 3D group's depth;
 * - plain layers that are in perspective only because the scene camera is 3D sort among themselves (an orbit puts them
 *   at different depths).
 * A change of kind (a backdrop followed by a 3D group, a title over 3D cards) and any non-perspective layer keep the
 * timeline order; nulls and cameras (never drawn) do not end a run.
 */
export function depthOrder(scene: Scene, t: number, settings?: ProjectionSettings): Layer[] {
  const out: Layer[] = [];
  let run: { l: Layer; z: number }[] = [];
  let runKind: '3d' | 'camera' | null = null;
  /** nulls/cameras met inside a run: kept after it (they are not drawn; the timeline order around them is kept) */
  let held: Layer[] = [];
  const flush = () => {
    run.sort((a, b) => b.z - a.z);
    for (const r of run) out.push(r.l);
    out.push(...held);
    run = [];
    held = [];
    runKind = null;
  };
  for (const l of scene.layers) {
    if (l.type === 'null' || l.type === 'camera') {
      if (run.length) held.push(l);
      else out.push(l);
      continue;
    }
    const lt = layerLocalTime(scene, l, t);
    const kind = is3D(l, scene) ? '3d' : usesPerspective(l, lt, scene) ? 'camera' : null;
    if (!kind) {
      flush();
      out.push(l);
      continue;
    }
    if (kind !== runKind) flush();
    runKind = kind;
    const root = planeRoot(l, scene, t);
    const world = pose4(root.layer, root.time, { scene });
    const projection = settings ? projectPose(l, lt, scene, settings, world) : null;
    const z = projection ? apply4(projection.matrix, 0, 0)[2] + projection.view.f : apply4(world, 0, 0)[2];
    run.push({ l, z: isLayerActive(l, lt) ? z : 0 });
  }
  flush();
  return out;
}


export type Point2 = [number, number];
export interface PlaneMap {
  project(x: number, y: number): Point2 | null;
  unproject(x: number, y: number): Point2 | null;
}

/** Exact screen ↔ local-plane map. Reject singular/edge-on planes and points behind the eye. */
export function planeMap(matrix: Mat4, view: View3D, post: [number, number, number, number, number, number] | null = null): PlaneMap {
  const m = new Float64Array(matrix);
  const { f, cx, cy } = view;
  const project = (x: number, y: number): Point2 | null => {
    const p = apply4(m, x, y);
    if (f + p[2] < 1) return null;
    const [sx, sy] = project3(view, p);
    const q: Point2 = post ? [post[0] * sx + post[2] * sy + post[4], post[1] * sx + post[3] * sy + post[5]] : [sx, sy];
    return q.every(Number.isFinite) ? q : null;
  };
  return { project, unproject(x, y) {
    if (post) {
      const det = post[0] * post[3] - post[1] * post[2];
      if (Math.abs(det) < 1e-12) return null;
      const px = x - post[4], py = y - post[5];
      x = (post[3] * px - post[2] * py) / det;
      y = (-post[1] * px + post[0] * py) / det;
    }
    const X = x - cx, Y = y - cy;
    const a = f * m[0] - X * m[2], b = f * m[4] - X * m[6];
    const c = f * m[1] - Y * m[2], d = f * m[5] - Y * m[6];
    const u = X * (f + m[14]) - f * (m[12] - cx);
    const v = Y * (f + m[14]) - f * (m[13] - cy);
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-10 * Math.max(1, Math.abs(a * d), Math.abs(b * c))) return null;
    const q: Point2 = [(u * d - b * v) / det, (a * v - u * c) / det];
    return q.every(Number.isFinite) && project(...q) ? q : null;
  } };
}
