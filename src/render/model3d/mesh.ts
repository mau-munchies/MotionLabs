/**
 * Triangle meshes of `model` layers (plano v1.1, item 4B). Pure data + math (no DOM): parsed from GLB / OBJ+MTL,
 * drawn by the CPU rasterizer (raster.ts). Model space follows glTF: +x right, +y up, +z toward the viewer, front faces
 * counter-clockwise; all node transforms are already applied (one flat list of triangles).
 */
import { parseColor } from '../../vector/color';

export type Vec3 = [number, number, number];

/** a CSS color (#hex, rgb(), hsl(), name) → linear rgb 0..1, or null when it is not a color */
export function cssLinear(color: string): Vec3 | null {
  const c = parseColor(color);
  return c ? [srgbToLinear(c.r / 255), srgbToLinear(c.g / 255), srgbToLinear(c.b / 255)] : null;
}

export interface MeshMaterial {
  name: string;
  /** base color × alpha, LINEAR light (glTF baseColorFactor; MTL Kd converted from sRGB) */
  color: [number, number, number, number];
  /** index into MeshData.textures (base color, sRGB), or null */
  texture: number | null;
  metallic: number;
  roughness: number;
  /** linear emissive color (added after lighting) */
  emissive: Vec3;
  doubleSided: boolean;
  alphaMode: 'OPAQUE' | 'MASK' | 'BLEND';
  alphaCutoff: number;
  /** shows its color/texture as is (a screen, KHR_materials_unlit): no diffuse or rim light, only the glass highlights */
  unlit?: boolean;
}

/** Where a texture's bytes come from: embedded in the file (GLB) or a file next to it (OBJ/MTL `map_Kd`). */
export type TextureSource =
  | { kind: 'embedded'; mime: string; bytes: Uint8Array; wrapS: Wrap; wrapT: Wrap }
  | { kind: 'file'; name: string; wrapS: Wrap; wrapT: Wrap };
export type Wrap = 'repeat' | 'clamp' | 'mirror';

export interface MeshData {
  /** xyz per vertex, model space */
  positions: Float32Array;
  /** unit normal per vertex (always present: computed when the file has none) */
  normals: Float32Array;
  /** uv per vertex (glTF convention: v = 0 at the top of the image), or null */
  uvs: Float32Array | null;
  /** 3 vertex indices per triangle */
  indices: Uint32Array;
  /** material index per triangle */
  triMaterial: Uint16Array;
  materials: MeshMaterial[];
  textures: TextureSource[];
  min: Vec3;
  max: Vec3;
}

/** A decoded texture: RGBA bytes (sRGB, not premultiplied); the sampler converts to linear light through a 256-entry table. */
export interface DecodedTexture {
  width: number;
  height: number;
  /** sRGB bytes, straight alpha — 4 per texel (a quarter of the memory of floats: a live phone screen is ~1M texels) */
  rgba: Uint8Array | Uint8ClampedArray;
  wrapS: Wrap;
  wrapT: Wrap;
}

export const defaultMaterial = (): MeshMaterial => ({
  name: 'default', color: [0.8, 0.8, 0.8, 1], texture: null, metallic: 0, roughness: 0.5, emissive: [0, 0, 0],
  doubleSided: false, alphaMode: 'OPAQUE', alphaCutoff: 0.5,
});

// ---------- sRGB ↔ linear (tables: same numbers in every run) ----------
export const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
/** linear 0..1 quantized to 4096 steps → sRGB byte */
const LIN_STEPS = 4096;
export const LINEAR_TO_SRGB = new Uint8Array(LIN_STEPS + 1);
for (let i = 0; i <= LIN_STEPS; i++) {
  const c = i / LIN_STEPS;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB[i] = Math.round(Math.min(1, Math.max(0, s)) * 255);
}
export function linearToSrgbByte(c: number): number {
  return LINEAR_TO_SRGB[c <= 0 ? 0 : c >= 1 ? LIN_STEPS : Math.round(c * LIN_STEPS)];
}
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** RGBA bytes (sRGB, straight alpha) as a texture (kept as they are: no per-frame conversion) */
export function decodedTexture(width: number, height: number, rgba: Uint8ClampedArray | Uint8Array, wrapS: Wrap = 'repeat', wrapT: Wrap = 'repeat'): DecodedTexture {
  if (rgba.length < width * height * 4) throw new Error(`textura ${width}×${height}: faltam bytes`);
  return { width, height, rgba, wrapS, wrapT };
}

export function boundsOf(positions: Float32Array): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}

/**
 * Normals for triangles that have none: one per triangle corner, the area-weighted average of the faces around that
 * position whose angle to this face is under `creaseDeg` — a sphere comes out smooth, a cube keeps its hard edges.
 * Positions are welded by exact value (OBJ/GLB often duplicate a vertex per uv seam). Returns un-indexed arrays
 * (3 vertices per triangle).
 */
export function cornerNormals(positions: Float32Array, uvs: Float32Array | null, indices: Uint32Array, creaseDeg = 60) {
  const nTri = indices.length / 3;
  const face = new Float64Array(nTri * 3);
  for (let t = 0; t < nTri; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    face[t * 3] = uy * vz - uz * vy;
    face[t * 3 + 1] = uz * vx - ux * vz;
    face[t * 3 + 2] = ux * vy - uy * vx;
  }
  // weld: position key → list of triangles touching it
  const keyOf = new Map<string, number>();
  const weld = new Uint32Array(positions.length / 3);
  for (let v = 0; v < weld.length; v++) {
    const k = `${positions[v * 3]},${positions[v * 3 + 1]},${positions[v * 3 + 2]}`;
    let id = keyOf.get(k);
    if (id === undefined) keyOf.set(k, (id = keyOf.size));
    weld[v] = id;
  }
  const count = new Uint32Array(keyOf.size + 1);
  for (let i = 0; i < indices.length; i++) count[weld[indices[i]] + 1]++;
  for (let i = 1; i < count.length; i++) count[i] += count[i - 1];
  const fill = count.slice(0, keyOf.size);
  const around = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) around[fill[weld[indices[i]]]++] = (i / 3) | 0;

  const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);
  const unit = (t: number): Vec3 => {
    const x = face[t * 3], y = face[t * 3 + 1], z = face[t * 3 + 2], l = Math.hypot(x, y, z);
    return l > 0 ? [x / l, y / l, z / l] : [0, 0, 0];
  };
  const outP = new Float32Array(nTri * 9), outN = new Float32Array(nTri * 9);
  const outUV = uvs ? new Float32Array(nTri * 6) : null;
  const outI = new Uint32Array(nTri * 3);
  for (let t = 0; t < nTri; t++) {
    const own = unit(t);
    for (let c = 0; c < 3; c++) {
      const v = indices[t * 3 + c], w = weld[v], o = t * 3 + c;
      let nx = 0, ny = 0, nz = 0;
      for (let k = count[w]; k < count[w + 1]; k++) {
        const f = around[k];
        const u = unit(f);
        if (f !== t && u[0] * own[0] + u[1] * own[1] + u[2] * own[2] < cosCrease) continue;
        nx += face[f * 3]; ny += face[f * 3 + 1]; nz += face[f * 3 + 2];
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      outN[o * 3] = nx / l; outN[o * 3 + 1] = ny / l; outN[o * 3 + 2] = nz / l;
      outP[o * 3] = positions[v * 3]; outP[o * 3 + 1] = positions[v * 3 + 1]; outP[o * 3 + 2] = positions[v * 3 + 2];
      if (outUV && uvs) { outUV[o * 2] = uvs[v * 2]; outUV[o * 2 + 1] = uvs[v * 2 + 1]; }
      outI[o] = o;
    }
  }
  return { positions: outP, normals: outN, uvs: outUV, indices: outI };
}

/** Accumulates mesh parts (one per glTF primitive / OBJ material group) into one MeshData. */
export class MeshBuilder {
  private pos: Float32Array[] = [];
  private nor: Float32Array[] = [];
  private uv: (Float32Array | null)[] = [];
  private idx: Uint32Array[] = [];
  private mat: number[] = [];
  private vertices = 0;

  /** normals null → computed (crease 60°); uvs null → none for this part */
  add(positions: Float32Array, normals: Float32Array | null, uvs: Float32Array | null, indices: Uint32Array, material: number) {
    if (!indices.length) return;
    let p = positions, n = normals, u = uvs, ix = indices;
    if (!n) ({ positions: p, normals: n, uvs: u, indices: ix } = cornerNormals(positions, uvs, indices));
    else n = normalizeAll(n);
    const off = this.vertices;
    this.pos.push(p);
    this.nor.push(n);
    this.uv.push(u);
    this.idx.push(off ? ix.map((i) => i + off) : ix);
    this.mat.push(material);
    this.vertices += p.length / 3;
  }

  build(materials: MeshMaterial[], textures: TextureSource[]): MeshData {
    const nV = this.vertices;
    const positions = new Float32Array(nV * 3), normals = new Float32Array(nV * 3);
    const anyUV = this.uv.some(Boolean);
    const uvs = anyUV ? new Float32Array(nV * 2) : null;
    const nI = this.idx.reduce((s, a) => s + a.length, 0);
    const indices = new Uint32Array(nI), triMaterial = new Uint16Array(nI / 3);
    let v = 0, i = 0;
    for (let k = 0; k < this.pos.length; k++) {
      positions.set(this.pos[k], v * 3);
      normals.set(this.nor[k], v * 3);
      if (uvs && this.uv[k]) uvs.set(this.uv[k]!, v * 2);
      indices.set(this.idx[k], i);
      triMaterial.fill(this.mat[k], i / 3, (i + this.idx[k].length) / 3);
      v += this.pos[k].length / 3;
      i += this.idx[k].length;
    }
    const mats = materials.length ? materials : [defaultMaterial()];
    for (let t = 0; t < triMaterial.length; t++) if (triMaterial[t] >= mats.length) triMaterial[t] = 0;
    return { positions, normals, uvs, indices, triMaterial, materials: mats, textures, ...boundsOf(positions) };
  }
}

function normalizeAll(n: Float32Array): Float32Array {
  const out = new Float32Array(n.length);
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    out[i] = n[i] / l; out[i + 1] = n[i + 1] / l; out[i + 2] = n[i + 2] / l;
  }
  return out;
}
