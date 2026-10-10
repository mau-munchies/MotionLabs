/**
 * `model` layers (plano v1.1, item 4B): a GLB / OBJ mesh drawn by the CPU rasterizer (model3d/raster.ts) through the
 * same 3D pipeline as the planes — pose4 (parents, lag), the 3D camera (projectPose), the 2D camera (post) and the
 * canvas transform — so it lines up with 3D planes and sorts by depth with them. Output depends only on
 * (project, time) and the loaded asset.
 */
import { evaluatedLayer, resolveLayer, type EvalContext } from '../model/interpolate';
import type { Comp, Layer, Scene } from '../model/schema';
import type { AssetRegistry } from './assets';
import type { RenderEnv } from './compositor';
import { layerBox, getMeasureCtx, type Ctx } from './geometry';
import { PHONE_SCREEN, builtinMesh, builtinModel } from './model3d/builtin';
import { cssLinear, decodedTexture, type MeshData, type Vec3 } from './model3d/mesh';
import type { LoadedModel } from './modelAssets';
import { rasterize, type DirLight } from './model3d/raster';
import { apply4, cameraProjection, mul4, project3, projectPose, rasterPose4, type Mat4 } from './space3d';

type ModelLayer = Extract<Layer, { type: 'model' }>;

/** supersampling per axis (2 → 4 samples per pixel) */
export const MODEL_SS = 2;

/** model space → the layer's local space: centered in its box, scaled by `fit`, glTF y-up/z-toward-viewer flipped */
export function modelFit(layer: ModelLayer, mesh: Pick<MeshData, 'min' | 'max'>, anchor?: { anchorX: number; anchorY: number }): Mat4 {
  const box = layerBox(layer, getMeasureCtx(), anchor);
  const ex = Math.max(1e-9, mesh.max[0] - mesh.min[0]), ey = Math.max(1e-9, mesh.max[1] - mesh.min[1]);
  const fit = layer.props.fit ?? 'contain';
  const s = fit === 'none' ? 1 : fit === 'cover' ? Math.max(box.w / ex, box.h / ey) : Math.min(box.w / ex, box.h / ey);
  const c = [(mesh.min[0] + mesh.max[0]) / 2, (mesh.min[1] + mesh.max[1]) / 2, (mesh.min[2] + mesh.max[2]) / 2];
  const m = new Float64Array(16);
  m[0] = s; m[5] = -s; m[10] = -s; m[15] = 1;
  m[12] = box.x + box.w / 2 - s * c[0];
  m[13] = box.y + box.h / 2 + s * c[1];
  m[14] = s * c[2];
  return m;
}

/** the 8 corners of the fitted model in the layer's local space (motion-blur region), or null while it loads */
export function modelLocalCorners(layer: ModelLayer, registry: AssetRegistry, anchor?: { anchorX: number; anchorY: number }): [number, number, number][] | null {
  const mesh = !layer.props.assetId && layer.props.shape ? builtinMesh(layer.props.shape) : registry.getModel(layer.props.assetId)?.mesh;
  if (!mesh) return null;
  const F = modelFit(layer, mesh, anchor);
  const { min, max } = mesh;
  const out: [number, number, number][] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]])
    out.push([F[0] * x + F[12], F[5] * y + F[13], F[10] * z + F[14]]);
  return out;
}

/**
 * How big the phone screen shows on the canvas, in device px: the longest of its horizontal / vertical projected edges.
 * Behind the eye: the full canvas size (never a 0-size texture).
 */
function screenPixelSize(modelView: Mat4, view: { f: number; cx: number; cy: number }, screen: readonly number[]): { w: number; h: number } {
  const S = PHONE_SCREEN, z = 0.05; // the screen panel sits on the front face (depth 0.1)
  const pts = [[-S.w / 2, S.h / 2], [S.w / 2, S.h / 2], [S.w / 2, -S.h / 2], [-S.w / 2, -S.h / 2]].map(([x, y]) => {
    const w = apply4(modelView, x, y, z);
    if (view.f + w[2] < 1) return null;
    const [qx, qy] = project3(view, w);
    return [screen[0] * qx + screen[2] * qy + screen[4], screen[1] * qx + screen[3] * qy + screen[5]];
  });
  if (pts.some((q) => !q)) return { w: 2048, h: 2048 };
  const len = (a: number, b: number) => Math.hypot(pts[b]![0] - pts[a]![0], pts[b]![1] - pts[a]![1]);
  return { w: Math.max(len(0, 1), len(3, 2)), h: Math.max(len(0, 3), len(1, 2)) };
}

/** a light's direction (toward the light) in world space: azimuth 0 = from the camera side, elevation 90 = above */
export function lightDirection(azimuthDeg: number, elevationDeg: number): Vec3 {
  const az = (azimuthDeg * Math.PI) / 180, el = (elevationDeg * Math.PI) / 180;
  return [Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

const rot = (m: ArrayLike<number>, v: Vec3): Vec3 => {
  const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2], y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2], z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2];
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};
const lin = (color: string, k: number): Vec3 => {
  const c = cssLinear(color) ?? [1, 1, 1];
  return [c[0] * k, c[1] * k, c[2] * k];
};

/** RGBA pixels of a composition at time t, drawn at w × h (the renderer provides it: a phone's live screen) */
export type CompPixels = (comp: Comp, t: number, w: number, h: number) => Uint8ClampedArray | null;

/**
 * Draws a model layer onto ctx (whose transform maps project px → device px). Throws when the asset cannot be drawn.
 * `compPixels` draws the live screen of a phone (props.screen).
 */
export function drawModel(ctx: Ctx, source: Layer, localT: number, scene: Scene, env: RenderEnv, registry: AssetRegistry, size: { w: number; h: number },
  compPixels?: CompPixels) {
  if (source.type !== 'model') return;
  const ectx: EvalContext = { scene };
  const r = resolveLayer(source, localT, ectx);
  if (r.opacity <= 0) return;
  const layer = evaluatedLayer(source, localT, ectx) as ModelLayer;
  const p = layer.props;
  let mesh: MeshData, textures: LoadedModel['textures'];
  if (!p.assetId && p.shape) {
    mesh = builtinModel(p.shape, p);
    textures = [];
  } else {
    const asset = env.project.assets.find((a) => a.id === p.assetId);
    if (!asset) throw new Error(p.assetId ? `modelo ausente: asset ${p.assetId} não está no projeto` : 'camada model sem modelo: informe assetId ou shape');
    if (asset.type !== 'model') throw new Error(`o asset ${asset.id} é ${asset.type}, não um modelo 3D (.glb/.obj)`);
    const model = registry.model(p.assetId);
    if (model.status === 'loading') return; // renderLoaded waits for it (a miss was counted)
    if (model.status === 'missing') throw new Error(`modelo ${asset.originalName}: ${model.error ?? 'não carregou'}`);
    ({ mesh, textures } = model.data!);
  }

  const settings = { width: size.w, height: size.h, perspective: env.project.settings.perspective };
  const { matrix, view, post } = projectPose(source, localT, scene, settings, rasterPose4(source, localT, ectx));
  const modelView = mul4(matrix, modelFit(layer, mesh, r)); // the screen keeps the same bounds: builtin geometry is fixed
  // lights are fixed in the world: turn them with the 3D camera (its matrix is rigid)
  const cam = cameraProjection(source, localT, scene, settings).matrix;
  const lights: DirLight[] = p.lights.filter((l) => l.intensity > 0).map((l) => ({ dir: rot(cam, lightDirection(l.azimuth, l.elevation)), color: lin(l.color, l.intensity) }));
  const T = ctx.getTransform();
  const P = post ?? [1, 0, 0, 1, 0, 0];
  const screen = [
    T.a * P[0] + T.c * P[1], T.b * P[0] + T.d * P[1], T.a * P[2] + T.c * P[3], T.b * P[2] + T.d * P[3],
    T.a * P[4] + T.c * P[5] + T.e, T.b * P[4] + T.d * P[5] + T.f,
  ] as const;
  // a phone's live screen: the composition drawn this frame at the size the screen shows, as its texture
  if (!p.assetId && p.shape === 'celular' && p.screen) {
    const comp = env.project.comps?.find((c) => c.id === p.screen);
    if (!comp) throw new Error(`tela do celular: composição inexistente "${p.screen}"`);
    const px = screenPixelSize(modelView, view, screen);
    const tw = Math.max(48, Math.min(Math.round(comp.width * 1.5), Math.ceil(Math.max(px.w, px.h * (comp.width / comp.height)))));
    const th = Math.max(1, Math.round((tw * comp.height) / comp.width));
    const d = comp.duration, ct = ((localT % d) + d) % d;
    const data = env.depth < 6 && compPixels ? compPixels(comp, ct, tw, th) : null;
    if (data) {
      mesh = builtinModel(p.shape, p, 0);
      textures = [decodedTexture(tw, th, data, 'clamp', 'clamp')];
    }
  }
  const out = rasterize({
    mesh, textures, modelView, f: view.f, cx: view.cx, cy: view.cy, screen,
    clip: { x0: 0, y0: 0, x1: ctx.canvas.width, y1: ctx.canvas.height }, ss: MODEL_SS,
    shade: {
      sky: lin(p.skyColor, p.ambient), ground: lin(p.groundColor, p.ambient), up: rot(cam, [0, -1, 0]), lights,
      rim: lin(p.rimColor, p.rim), rimPower: p.rimPower, specular: p.specular, exposure: p.exposure, flat: p.flatShading, cull: p.cull,
    },
  });
  if (!out) return;
  const img = new ImageData(out.rgba, out.w, out.h);
  const tmp = document.createElement('canvas');
  tmp.width = out.w;
  tmp.height = out.h;
  tmp.getContext('2d', { willReadFrequently: true })!.putImageData(img, 0, 0); // CPU raster: deterministic
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= r.opacity;
  ctx.drawImage(tmp, out.x, out.y);
  ctx.restore();
}
