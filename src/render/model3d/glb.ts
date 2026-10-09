/**
 * glTF 2.0 binary (.glb) → MeshData. Own parser, no dependencies: the default scene's node tree is flattened (node
 * matrix or TRS), triangles / strips / fans of every mesh primitive, POSITION / NORMAL / TEXCOORD_0, basic
 * pbrMetallicRoughness materials (base color factor + texture, metallic, roughness, emissive, alpha mode, double sided)
 * and embedded PNG/JPEG images. Not supported (an error says so): Draco/meshopt compression, sparse accessors, external
 * .bin files. Skins, morph targets and animations are ignored (the model is drawn in its rest pose).
 */
import { MeshBuilder, defaultMaterial, type MeshData, type MeshMaterial, type TextureSource, type Wrap } from './mesh';

interface GltfAccessor { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; sparse?: unknown }
interface GltfBufferView { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }
interface GltfPrimitive { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; extensions?: Record<string, unknown> }
interface GltfNode { children?: number[]; mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }
interface GltfTextureInfo { index: number; texCoord?: number }
interface Gltf {
  asset?: { version?: string };
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { primitives: GltfPrimitive[] }[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  buffers?: { byteLength: number; uri?: string }[];
  materials?: {
    name?: string;
    pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: GltfTextureInfo; metallicFactor?: number; roughnessFactor?: number };
    emissiveFactor?: number[];
    alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND';
    alphaCutoff?: number;
    doubleSided?: boolean;
    extensions?: Record<string, { emissiveStrength?: number }>;
  }[];
  textures?: { source?: number; sampler?: number }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  samplers?: { wrapS?: number; wrapT?: number }[];
  extensionsRequired?: string[];
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export class ModelFormatError extends Error {}

/** Is this a GLB (magic "glTF")? */
export function isGlb(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
}

export function parseGlb(input: ArrayBuffer | Uint8Array): MeshData {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (!isGlb(bytes)) throw new ModelFormatError('não é um arquivo GLB (glTF binário): cabeçalho "glTF" ausente');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new ModelFormatError(`GLB versão ${version} não suportada (só glTF 2.0)`);
  const total = Math.min(dv.getUint32(8, true), bytes.length);
  let json: Gltf | null = null;
  let bin: Uint8Array | null = null;
  for (let off = 12; off + 8 <= total;) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const chunk = bytes.subarray(off + 8, Math.min(total, off + 8 + len));
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk)) as Gltf;
    else if (type === 0x004e4942 && !bin) bin = chunk;
    off += 8 + len + ((4 - (len % 4)) % 4);
  }
  if (!json) throw new ModelFormatError('GLB sem o bloco JSON');
  return gltfToMesh(json, bin);
}

function gltfToMesh(g: Gltf, bin: Uint8Array | null): MeshData {
  const unsupported = (g.extensionsRequired ?? []).filter((e) => !['KHR_materials_emissive_strength', 'KHR_texture_transform', 'KHR_materials_unlit'].includes(e));
  if (unsupported.length) {
    const comp = unsupported.some((e) => /draco|meshopt/i.test(e));
    throw new ModelFormatError(`${comp ? 'compressão' : 'extensão'} não suportada: ${unsupported.join(', ')}${comp ? ' — exporte o GLB sem compressão' : ''}`);
  }
  const buffers = (g.buffers ?? []).map((b, i) => {
    if (b.uri) {
      const m = /^data:[^;,]*(;base64)?,(.*)$/s.exec(b.uri);
      if (!m) throw new ModelFormatError(`buffer externo (${b.uri}) não suportado: use um GLB com tudo embutido`);
      return m[1] ? base64(m[2]) : new TextEncoder().encode(decodeURIComponent(m[2]));
    }
    if (i === 0 && bin) return bin;
    throw new ModelFormatError(`buffer ${i} ausente no GLB`);
  });
  const view = (i: number): { bytes: Uint8Array; stride?: number } => {
    const bv = g.bufferViews?.[i];
    if (!bv) throw new ModelFormatError(`bufferView ${i} inexistente`);
    const buf = buffers[bv.buffer];
    if (!buf) throw new ModelFormatError(`buffer ${bv.buffer} inexistente`);
    const start = bv.byteOffset ?? 0;
    if (start + bv.byteLength > buf.length) throw new ModelFormatError(`bufferView ${i} passa do fim do buffer`);
    return { bytes: buf.subarray(start, start + bv.byteLength), stride: bv.byteStride };
  };
  /** accessor → plain float array (normalized integers mapped to 0..1 / −1..1) */
  const read = (i: number): { data: Float64Array; n: number; count: number } => {
    const a = g.accessors?.[i];
    if (!a) throw new ModelFormatError(`accessor ${i} inexistente`);
    if (a.sparse) throw new ModelFormatError('accessors esparsos (sparse) não suportados');
    const n = COMPONENTS[a.type], size = BYTES[a.componentType];
    if (!n || !size) throw new ModelFormatError(`accessor ${i}: tipo ${a.type}/${a.componentType} inválido`);
    const out = new Float64Array(a.count * n);
    if (a.bufferView === undefined) return { data: out, n, count: a.count };
    const { bytes, stride } = view(a.bufferView);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const step = stride || n * size, base = a.byteOffset ?? 0;
    if (a.count && base + (a.count - 1) * step + n * size > bytes.length) throw new ModelFormatError(`accessor ${i} passa do fim do bufferView`);
    for (let e = 0; e < a.count; e++)
      for (let c = 0; c < n; c++) {
        const o = base + e * step + c * size;
        let v: number;
        switch (a.componentType) {
          case 5126: v = dv.getFloat32(o, true); break;
          case 5125: v = dv.getUint32(o, true); break;
          case 5123: v = dv.getUint16(o, true); if (a.normalized) v /= 65535; break;
          case 5122: v = dv.getInt16(o, true); if (a.normalized) v = Math.max(v / 32767, -1); break;
          case 5121: v = dv.getUint8(o); if (a.normalized) v /= 255; break;
          default: v = dv.getInt8(o); if (a.normalized) v = Math.max(v / 127, -1);
        }
        out[e * n + c] = v;
      }
    return { data: out, n, count: a.count };
  };

  // textures (base color only), shared by index
  const textures: TextureSource[] = [];
  const texIndex = new Map<number, number>();
  const texture = (info: GltfTextureInfo | undefined): number | null => {
    if (!info || (info.texCoord ?? 0) !== 0) return null;
    if (texIndex.has(info.index)) return texIndex.get(info.index)!;
    const t = g.textures?.[info.index];
    const img = t?.source !== undefined ? g.images?.[t.source] : undefined;
    if (!img) return null;
    const s = t?.sampler !== undefined ? g.samplers?.[t.sampler] : undefined;
    const wrap = (w: number | undefined): Wrap => (w === 33071 ? 'clamp' : w === 33648 ? 'mirror' : 'repeat');
    let src: TextureSource;
    if (img.bufferView !== undefined) {
      src = { kind: 'embedded', mime: img.mimeType ?? sniffMime(view(img.bufferView).bytes), bytes: view(img.bufferView).bytes, wrapS: wrap(s?.wrapS), wrapT: wrap(s?.wrapT) };
    } else if (img.uri && img.uri.startsWith('data:')) {
      const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(img.uri);
      if (!m) return null;
      const bytes = m[2] ? base64(m[3]) : new TextEncoder().encode(decodeURIComponent(m[3]));
      src = { kind: 'embedded', mime: m[1] || sniffMime(bytes), bytes, wrapS: wrap(s?.wrapS), wrapT: wrap(s?.wrapT) };
    } else if (img.uri) {
      src = { kind: 'file', name: decodeURIComponent(img.uri), wrapS: wrap(s?.wrapS), wrapT: wrap(s?.wrapT) };
    } else return null;
    textures.push(src);
    texIndex.set(info.index, textures.length - 1);
    return textures.length - 1;
  };

  const materials: MeshMaterial[] = (g.materials ?? []).map((m, i) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    const f = pbr.baseColorFactor ?? [1, 1, 1, 1];
    const e = m.emissiveFactor ?? [0, 0, 0];
    const strength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
    return {
      name: m.name ?? `material ${i}`,
      color: [f[0], f[1], f[2], f[3] ?? 1],
      texture: texture(pbr.baseColorTexture),
      metallic: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      emissive: [e[0] * strength, e[1] * strength, e[2] * strength],
      doubleSided: !!m.doubleSided,
      alphaMode: m.alphaMode ?? 'OPAQUE',
      alphaCutoff: m.alphaCutoff ?? 0.5,
    };
  });
  const fallback = materials.length;
  materials.push(defaultMaterial());

  const builder = new MeshBuilder();
  const visit = (ni: number, parent: number[], depth: number) => {
    const node = g.nodes?.[ni];
    if (!node || depth > 64) return;
    const world = mul(parent, local(node));
    if (node.mesh !== undefined) {
      for (const prim of g.meshes?.[node.mesh]?.primitives ?? []) addPrimitive(prim, world);
    }
    for (const c of node.children ?? []) visit(c, world, depth + 1);
  };
  const addPrimitive = (prim: GltfPrimitive, world: number[]) => {
    const mode = prim.mode ?? 4;
    if (mode !== 4 && mode !== 5 && mode !== 6) return; // points / lines: nothing to shade
    if (prim.extensions && Object.keys(prim.extensions).some((k) => /draco|meshopt/i.test(k)))
      throw new ModelFormatError('compressão Draco/meshopt não suportada — exporte o GLB sem compressão');
    if (prim.attributes.POSITION === undefined) return;
    const pos = read(prim.attributes.POSITION);
    const nv = pos.count;
    const positions = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      const [x, y, z] = [pos.data[v * 3], pos.data[v * 3 + 1], pos.data[v * 3 + 2]];
      positions[v * 3] = world[0] * x + world[4] * y + world[8] * z + world[12];
      positions[v * 3 + 1] = world[1] * x + world[5] * y + world[9] * z + world[13];
      positions[v * 3 + 2] = world[2] * x + world[6] * y + world[10] * z + world[14];
    }
    let normals: Float32Array | null = null;
    if (prim.attributes.NORMAL !== undefined) {
      const nm = normalMatrix(world), src = read(prim.attributes.NORMAL).data;
      normals = new Float32Array(nv * 3);
      for (let v = 0; v < nv; v++) {
        const [x, y, z] = [src[v * 3], src[v * 3 + 1], src[v * 3 + 2]];
        normals[v * 3] = nm[0] * x + nm[3] * y + nm[6] * z;
        normals[v * 3 + 1] = nm[1] * x + nm[4] * y + nm[7] * z;
        normals[v * 3 + 2] = nm[2] * x + nm[5] * y + nm[8] * z;
      }
    }
    const uvs = prim.attributes.TEXCOORD_0 !== undefined ? Float32Array.from(read(prim.attributes.TEXCOORD_0).data) : null;
    let list: number[] | Float64Array = prim.indices !== undefined ? read(prim.indices).data : Float64Array.from({ length: nv }, (_, i) => i);
    if (mode === 5 || mode === 6) list = unstrip(list, mode);
    const tris = Math.floor(list.length / 3);
    const indices = new Uint32Array(tris * 3);
    // a mirrored node (negative determinant) flips the winding: keep front faces counter-clockwise
    const flip = det3(world) < 0;
    for (let t = 0, k = 0; t < tris; t++) {
      const a = list[t * 3], b = list[t * 3 + 1], c = list[t * 3 + 2];
      if (a >= nv || b >= nv || c >= nv) throw new ModelFormatError('índice de vértice fora do intervalo');
      indices[k++] = a;
      indices[k++] = flip ? c : b;
      indices[k++] = flip ? b : c;
    }
    builder.add(positions, normals, uvs, indices, prim.material ?? fallback);
  };

  const sceneIx = g.scene ?? 0;
  const roots = g.scenes?.[sceneIx]?.nodes ?? rootNodes(g);
  for (const r of roots) visit(r, IDENTITY, 0);
  const mesh = builder.build(materials, textures);
  if (!mesh.indices.length) throw new ModelFormatError('o GLB não tem triângulos na cena');
  return mesh;
}

function rootNodes(g: Gltf): number[] {
  const child = new Set((g.nodes ?? []).flatMap((n) => n.children ?? []));
  return (g.nodes ?? []).map((_, i) => i).filter((i) => !child.has(i));
}

function unstrip(list: ArrayLike<number>, mode: number): number[] {
  const out: number[] = [];
  for (let i = 2; i < list.length; i++) {
    if (mode === 6) out.push(list[0], list[i - 1], list[i]);
    else if (i % 2 === 0) out.push(list[i - 2], list[i - 1], list[i]);
    else out.push(list[i - 1], list[i - 2], list[i]);
  }
  return out;
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** column-major 4×4 product a·b */
function mul(a: number[], b: number[]): number[] {
  const o = new Array<number>(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

function local(n: GltfNode): number[] {
  if (n.matrix && n.matrix.length === 16) return n.matrix.slice();
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const xx = qx * qx, yy = qy * qy, zz = qz * qz, xy = qx * qy, xz = qx * qz, yz = qy * qz, wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function det3(m: number[]): number {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}

/** inverse transpose of the upper 3×3 (column-major 3×3 out) — normals stay perpendicular under any scale */
export function normalMatrix(m: ArrayLike<number>): number[] {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  // cofactor matrix = det · inverse transpose (the scale does not matter: normals are renormalized)
  const out = [e * i - f * h, f * g - d * i, d * h - e * g, h * c - i * b, i * a - g * c, g * b - h * a, b * f - c * e, c * d - a * f, a * e - b * d];
  const det = a * out[0] + b * out[1] + c * out[2];
  return det < 0 ? out.map((v) => -v) : out;
}

function sniffMime(b: Uint8Array): string {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  return 'application/octet-stream';
}

function base64(s: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(s.replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(s, 'base64'));
}

