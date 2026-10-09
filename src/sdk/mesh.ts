/**
 * Procedural 3D models for `model` layers: primitives (box, sphere, cylinder, torus, torus knot, lathe), transforms and a
 * GLB writer (glTF 2.0 binary, base color textures embedded as PNG). No dependencies; pure, so the same code runs in Node
 * and the browser.
 *   const glb = mesh.toGlb([mesh.part(mesh.torusKnot(), { color: '#E8B04A', metallic: 1, roughness: 0.3 })]);
 *   fs.writeFileSync('joia.glb', glb); importAssets(dir, ['joia.glb']);
 * Units: arbitrary (the layer's `fit` scales the model into its box); +y is up, +z toward the viewer (glTF).
 */
import { cssLinear } from '../render/model3d/mesh';
import { box, cylinder, lathe, merge, sphere, texture, torus, torusKnot, transform, type Geometry, type MeshTexture } from '../render/model3d/primitives';

export type { Geometry, MeshTexture };

export interface MaterialSpec {
  name?: string;
  /** base color (sRGB, like every color of the project) */
  color?: string;
  opacity?: number;
  metallic?: number;
  roughness?: number;
  emissive?: string;
  doubleSided?: boolean;
  texture?: MeshTexture;
}

export interface MeshPartSpec {
  geometry: Geometry;
  material: MaterialSpec;
}

// ---------- GLB writer ----------
function linearColor(color: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!color) return fallback;
  const c = cssLinear(color);
  if (!c) throw new Error(`mesh: cor inválida "${color}"`);
  return c;
}

/** glTF 2.0 binary with one node, one mesh and one primitive per part */
function toGlb(parts: MeshPartSpec[]): Uint8Array {
  if (!parts.length) throw new Error('mesh.toGlb: nenhuma parte');
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const bufferViews: Record<string, unknown>[] = [], accessors: Record<string, unknown>[] = [];
  const images: Record<string, unknown>[] = [], textures: Record<string, unknown>[] = [], samplers: Record<string, unknown>[] = [], materials: Record<string, unknown>[] = [];
  const addView = (bytes: Uint8Array, target?: number) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes);
    offset += bytes.length;
    return bufferViews.length - 1;
  };
  const addAccessor = (data: number[], type: 'VEC2' | 'VEC3' | 'SCALAR', index = false) => {
    const n = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1;
    const arr = index ? Uint32Array.from(data) : Float32Array.from(data);
    const view = addView(new Uint8Array(arr.buffer), index ? 34963 : 34962);
    const acc: Record<string, unknown> = { bufferView: view, componentType: index ? 5125 : 5126, count: data.length / n, type };
    if (type === 'VEC3' && !index) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < data.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], arr[i + k]); max[k] = Math.max(max[k], arr[i + k]); }
      Object.assign(acc, { min, max });
    }
    accessors.push(acc);
    return accessors.length - 1;
  };
  const primitives = parts.map(({ geometry: g, material: m }, i) => {
    const nV = g.positions.length / 3;
    if (!Number.isInteger(nV) || g.indices.length % 3) throw new Error(`mesh.toGlb: parte ${i} com tamanhos inválidos`);
    if (g.normals && g.normals.length !== nV * 3) throw new Error(`mesh.toGlb: parte ${i}: normals precisa de 3 valores por vértice`);
    if (g.uvs && g.uvs.length !== nV * 2) throw new Error(`mesh.toGlb: parte ${i}: uvs precisa de 2 valores por vértice`);
    const attributes: Record<string, number> = { POSITION: addAccessor(g.positions, 'VEC3') };
    if (g.normals) attributes.NORMAL = addAccessor(g.normals, 'VEC3');
    if (g.uvs) attributes.TEXCOORD_0 = addAccessor(g.uvs, 'VEC2');
    const indices = addAccessor(g.indices, 'SCALAR', true);
    const [r, gg, b] = linearColor(m.color, [0.8, 0.8, 0.8]);
    const pbr: Record<string, unknown> = { baseColorFactor: [r, gg, b, m.opacity ?? 1], metallicFactor: m.metallic ?? 0, roughnessFactor: m.roughness ?? 0.5 };
    if (m.texture) {
      const view = addView(encodePng(m.texture.width, m.texture.height, m.texture.rgba));
      images.push({ bufferView: view, mimeType: 'image/png' });
      const wrap = m.texture.wrap === 'clamp' ? 33071 : m.texture.wrap === 'mirror' ? 33648 : 10497;
      samplers.push({ magFilter: 9729, minFilter: 9729, wrapS: wrap, wrapT: wrap });
      textures.push({ source: images.length - 1, sampler: samplers.length - 1 });
      pbr.baseColorTexture = { index: textures.length - 1 };
    }
    materials.push({
      name: m.name ?? `material ${i}`, pbrMetallicRoughness: pbr,
      ...(m.emissive ? { emissiveFactor: linearColor(m.emissive, [0, 0, 0]) } : {}),
      ...(m.doubleSided ? { doubleSided: true } : {}),
      ...((m.opacity ?? 1) < 1 ? { alphaMode: 'BLEND' } : {}),
    });
    return { attributes, indices, material: materials.length - 1, mode: 4 };
  });
  const json = {
    asset: { version: '2.0', generator: 'motionlabs sdk mesh' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives }],
    accessors, bufferViews, buffers: [{ byteLength: offset }], materials,
    ...(images.length ? { images, textures, samplers } : {}),
  };
  const bin = new Uint8Array(offset + ((4 - (offset % 4)) % 4));
  let o = 0;
  for (const c of chunks) { bin.set(c, o); o += c.length; }
  let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (jsonBytes.length % 4)) % 4;
  if (jpad) { const p = new Uint8Array(jsonBytes.length + jpad).fill(0x20); p.set(jsonBytes); jsonBytes = p; }
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(jsonBytes, 20);
  const b0 = 20 + jsonBytes.length;
  dv.setUint32(b0, bin.length, true); dv.setUint32(b0 + 4, 0x004e4942, true); out.set(bin, b0 + 8);
  return out;
}

// ---------- PNG (stored deflate: no compressor needed, valid everywhere) ----------
const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c >>> 0;
}
function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** RGBA bytes → a PNG file (bytes), e.g. textures for OBJ/MTL models written in code */
export function encodePng(width: number, height: number, rgba: ArrayLike<number>): Uint8Array {
  if (rgba.length !== width * height * 4) throw new Error(`PNG: esperado ${width * height * 4} bytes RGBA, veio ${rgba.length}`);
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let i = 0; i < width * 4; i++) raw[y * (width * 4 + 1) + 1 + i] = rgba[y * width * 4 + i];
  }
  // zlib: header, stored blocks of up to 65535 bytes, adler32
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  z[0] = 0x78; z[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const s = b * 65535, len = Math.min(65535, raw.length - s);
    z[o++] = b === blocks - 1 ? 1 : 0;
    z[o++] = len & 0xff; z[o++] = len >> 8; z[o++] = ~len & 0xff; z[o++] = (~len >> 8) & 0xff;
    z.set(raw.subarray(s, s + len), o);
    o += len;
  }
  let a = 1, bsum = 0;
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; bsum = (bsum + a) % 65521; }
  const adler = ((bsum << 16) | a) >>> 0;
  z[o++] = adler >>> 24; z[o++] = (adler >>> 16) & 0xff; z[o++] = (adler >>> 8) & 0xff; z[o++] = adler & 0xff;
  const chunk = (type: string, data: Uint8Array) => {
    const c = new Uint8Array(12 + data.length);
    const dv = new DataView(c.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i);
    c.set(data, 8);
    dv.setUint32(8 + data.length, crc32(c, 4, 8 + data.length));
    return c;
  };
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, width); hv.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
}

/** 3D models made in code for `layer.model`: primitives, transforms, procedural textures and the .glb writer. */
export const mesh = {
  /** box of width × height × depth (model units), centered, with uvs per face */
  box,
  /** UV sphere of radius r (segments around, rings top to bottom) */
  sphere,
  /** cylinder or cone (radius top, radius bottom, height, segments, caps) along +y */
  cylinder,
  /** ring of radius `radius` and tube radius `tube` in the xz plane */
  torus,
  /** (p, q) torus knot — segments × sides × 2 triangles (1000 × 25 = 50k) */
  torusKnot,
  /** surface of revolution around +y from a profile of [radius, y] points, bottom to top (bottles, vases, cups) */
  lathe,
  /** a copy scaled, rotated (degrees, x → y → z) and translated */
  transform,
  /** several geometries as one (same material) */
  merge,
  /** procedural texture: fn(u, v) → [r, g, b] or [r, g, b, a] bytes, v = 0 at the top */
  texture,
  /** one part of a model: a geometry and its material */
  part: (geometry: Geometry, material: MaterialSpec = {}): MeshPartSpec => ({ geometry, material }),
  /** the parts as a .glb file (bytes): write it and import it with importAssets */
  toGlb,
  /** triangles of a geometry */
  triangles: (g: Geometry) => g.indices.length / 3,
};
