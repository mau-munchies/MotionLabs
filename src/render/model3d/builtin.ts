/**
 * Built-in shapes of `model` layers (props.shape, no asset): product-like objects made from the procedural primitives,
 * so a recipe or an agent gets a 3D hero without importing a file. Geometry is built once per shape (cached); the
 * materials come from the layer's animatable props (color, accentColor, finish) on every frame.
 */
import type { ModelShape } from '../../model/schema';
import { MeshBuilder, cssLinear, defaultMaterial, type MeshData, type MeshMaterial } from './mesh';
import { box, cylinder, lathe, merge, roundedPanel, roundedRing, roundedSlab, slabFace, sphere, torus, torusKnot, transform, type Geometry } from './primitives';

/** materials: 0 = body (props.color), 1 = accent (props.accentColor: cap, lid, band, stone, camera), 2 = screen, 3 = black glass */
export const MAT = { body: 0, accent: 1, screen: 2, glass: 3 } as const;

/** the phone's screen: the size of a phone-frame screen comp (564 × 1204), in model units */
export const PHONE_SCREEN = { w: 0.94, h: 0.94 / (564 / 1204), r: 0.11 };

/** a phone: rounded body with a soft edge, black glass front, the screen panel, the island, the camera block */
function phone(): [Geometry, number][] {
  const S = PHONE_SCREEN;
  const W = S.w + 0.1, H = S.h + 0.12, D = 0.1, R = 0.16;
  const face = slabFace(W, H, D, R);
  const half = D / 2;
  const top = S.h / 2;
  const out: [Geometry, number][] = [
    [roundedSlab(W, H, D, R), MAT.body],
    [roundedPanel(face.w, face.h, face.r, -half, true), MAT.body],
    // the black glass is a bezel around the screen (not a panel under it: no hidden overdraw in the depth buffer)
    [roundedRing(face, S, half), MAT.glass],
    // the screen, its uv 0..1 = the screen comp
    [roundedPanel(S.w, S.h, S.r, half), MAT.screen],
    // the island at the top of the screen
    [transform(roundedPanel(0.25, 0.07, 0.035, half + 0.004), { translate: [0, top - 0.075, 0] }), MAT.glass],
    // side buttons
    [transform(box(0.02, 0.2, 0.03), { translate: [W / 2 + 0.002, top - 0.45, 0] }), MAT.accent],
    [transform(box(0.02, 0.13, 0.03), { translate: [-W / 2 - 0.002, top - 0.38, 0] }), MAT.accent],
    [transform(box(0.02, 0.13, 0.03), { translate: [-W / 2 - 0.002, top - 0.56, 0] }), MAT.accent],
  ];
  // the camera block on the back (top left seen from behind = top right seen from the front)
  const bx = W / 2 - 0.27, by = H / 2 - 0.27, bz = -half - 0.012;
  out.push([transform(merge(roundedSlab(0.4, 0.4, 0.024, 0.11, 0.8), roundedPanel(slabFace(0.4, 0.4, 0.024, 0.11, 0.8).w, slabFace(0.4, 0.4, 0.024, 0.11, 0.8).h, slabFace(0.4, 0.4, 0.024, 0.11, 0.8).r, -0.012, true)),
    { translate: [bx, by, bz] }), MAT.accent]);
  for (const [lx, ly] of [[0.08, 0.08], [0.08, -0.08], [-0.08, 0.08]] as const)
    out.push([transform(cylinder(0.062, 0.062, 0.03, 40), { rotate: [90, 0, 0], translate: [bx + lx, by + ly, bz - 0.024] }), MAT.glass]);
  return out;
}

/** material 0 = body (props.color), material 1 = accent (props.accentColor: cap, lid, band, stone) */
function parts(shape: ModelShape): [Geometry, Geometry | null] | [Geometry, number][] {
  switch (shape) {
    case 'celular':
      return phone();
    case 'frasco': {
      const pts: [number, number][] = [[0, -1]];
      const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number) => {
        for (let i = 0; i <= n; i++) pts.push([cx + r * Math.cos(a0 + ((a1 - a0) * i) / n), cy + r * Math.sin(a0 + ((a1 - a0) * i) / n)]);
      };
      arc(0.5, -0.88, 0.12, -Math.PI / 2, 0, 8);
      pts.push([0.62, 0.3]);
      arc(0.42, 0.3, 0.2, 0, Math.PI / 2, 10);
      pts.push([0.2, 0.55], [0.17, 0.6], [0.17, 0.72], [0, 0.72]);
      const cap = merge(transform(cylinder(0.24, 0.26, 0.42, 64), { translate: [0, 0.93, 0] }), transform(sphere(0.24, 48, 12), { translate: [0, 1.14, 0], scale: [1, 0.25, 1] }));
      return [lathe(pts, 96), cap];
    }
    case 'lata': {
      // a can: body with a necked top; lid and bottom rim in the accent (metal)
      const body = lathe([[0, -0.92], [0.42, -0.92], [0.5, -0.84], [0.5, 0.78], [0.44, 0.9], [0, 0.9]], 96);
      const lid = merge(transform(torus(0.43, 0.035, 96, 12), { translate: [0, 0.93, 0] }), transform(torus(0.44, 0.03, 96, 12), { translate: [0, -0.93, 0] }));
      return [body, lid];
    }
    case 'caixa': {
      // a package: a box with a band around the middle
      return [box(1.1, 1.4, 0.55), box(1.13, 0.22, 0.58)];
    }
    case 'esfera':
      return [sphere(0.5, 96, 48), null];
    case 'joia':
      return [torusKnot(0.5, 0.14, 2, 3, 512, 20), null];
    case 'anel': {
      const band = transform(torus(0.5, 0.09, 128, 24), { rotate: [90, 0, 0] });
      // the stone sits on top of the ring, facing the viewer
      const stone = transform(sphere(0.2, 32, 16), { translate: [0, 0.62, 0], scale: [1, 0.85, 1] });
      return [band, stone];
    }
  }
}

const cache = new Map<ModelShape, MeshData>();

export function builtinMesh(shape: ModelShape): MeshData {
  let m = cache.get(shape);
  if (!m) {
    const list = parts(shape);
    const b = new MeshBuilder();
    const add = (g: Geometry, mat: number) => b.add(Float32Array.from(g.positions), g.normals ? Float32Array.from(g.normals) : null,
      g.uvs ? Float32Array.from(g.uvs) : null, Uint32Array.from(g.indices), mat);
    if (Array.isArray(list[0])) for (const [g, mat] of list as [Geometry, number][]) add(g, mat);
    else {
      const [body, accent] = list as [Geometry, Geometry | null];
      add(body, MAT.body);
      if (accent) add(accent, MAT.accent);
    }
    m = b.build([defaultMaterial(), defaultMaterial(), defaultMaterial(), defaultMaterial()], []);
    cache.set(shape, m);
  }
  return m;
}

const FINISH: Record<string, { metallic: number; roughness: number }> = {
  brilhante: { metallic: 0, roughness: 0.16 },
  fosco: { metallic: 0, roughness: 0.75 },
  metal: { metallic: 1, roughness: 0.3 },
};

/**
 * The shape with this frame's materials. `screen`: texture index of the phone's screen (null = screen off, black);
 * it is unlit — it shows its pixels as they are, with only the glass highlights on top.
 */
export function builtinModel(shape: ModelShape, p: { color: string; accentColor: string; finish: string }, screen: number | null = null): MeshData {
  const mesh = builtinMesh(shape);
  const c = cssLinear(p.color) ?? [0.8, 0.8, 0.8], a = cssLinear(p.accentColor) ?? [0.8, 0.6, 0.2];
  const f = FINISH[p.finish] ?? FINISH.brilhante;
  const body: MeshMaterial = { ...defaultMaterial(), name: 'corpo', color: [c[0], c[1], c[2], 1], ...f };
  const accent: MeshMaterial = { ...defaultMaterial(), name: 'detalhe', color: [a[0], a[1], a[2], 1], metallic: 1, roughness: p.finish === 'fosco' ? 0.45 : 0.28 };
  const display: MeshMaterial = { ...defaultMaterial(), name: 'tela', color: screen === null ? [0.004, 0.004, 0.006, 1] : [1, 1, 1, 1], texture: screen, roughness: 0.08, unlit: true };
  const glass: MeshMaterial = { ...defaultMaterial(), name: 'vidro', color: [0.005, 0.005, 0.007, 1], roughness: 0.08 };
  return { ...mesh, materials: [body, accent, display, glass] };
}
