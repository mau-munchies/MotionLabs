/**
 * Wavefront OBJ + MTL → MeshData. Faces of any size (fans), v / v/vt / v//vn / v/vt/vn with negative indices,
 * `usemtl` groups, `mtllib` libraries; MTL Kd / d / Tr / Ns / Ks / Ke / map_Kd (+ the PBR extension Pr / Pm).
 * OBJ is y-up and counter-clockwise like glTF; its texture v grows upward, so v is flipped (glTF: v = 0 at the top).
 * Faces without normals get computed ones (crease 60°).
 */
import { MeshBuilder, defaultMaterial, srgbToLinear, type MeshData, type MeshMaterial, type TextureSource } from './mesh';
import { ModelFormatError } from './glb';

/** `mtllib` names referenced by an OBJ (in order, deduplicated) */
export function objMaterialLibs(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/^[ \t]*mtllib[ \t]+(.+?)[ \t]*$/gm)) {
    // names may contain spaces; several libraries per line are separated by spaces only when each ends in .mtl
    const names = /\.mtl\s+\S/i.test(m[1]) ? m[1].split(/\s+(?=\S+\.mtl\b)/i) : [m[1]];
    for (const n of names) if (n && !out.includes(n)) out.push(n.trim());
  }
  return out;
}

/** texture file names (`map_Kd`) referenced by an MTL */
export function mtlTextureNames(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/^[ \t]*map_Kd[ \t]+(.+?)[ \t]*$/gim)) {
    const name = mapName(m[1]);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/** the file of a map statement: options (-o 0 0 0, -bm 1, -clamp on…) come before it */
function mapName(rest: string): string {
  const tok = rest.trim().split(/\s+/);
  const takes: Record<string, number> = { '-blendu': 1, '-blendv': 1, '-bm': 1, '-boost': 1, '-cc': 1, '-clamp': 1, '-imfchan': 1, '-mm': 2, '-o': 3, '-s': 3, '-t': 3, '-texres': 1 };
  let i = 0;
  while (i < tok.length && tok[i].startsWith('-') && takes[tok[i].toLowerCase()] !== undefined) {
    const n = takes[tok[i].toLowerCase()];
    i++;
    // -o / -s / -t take 1 to 3 numbers
    for (let k = 0; k < n && i < tok.length && (k === 0 || /^-?[\d.]+$/.test(tok[i])); k++) i++;
  }
  return tok.slice(i).join(' ').replace(/\\/g, '/');
}

export interface ParsedMtl {
  materials: Map<string, MeshMaterial & { map?: string; clamp?: boolean }>;
}

export function parseMtl(text: string): ParsedMtl {
  const materials: ParsedMtl['materials'] = new Map();
  let cur: (MeshMaterial & { map?: string; clamp?: boolean }) | null = null;
  let ns: number | null = null, ks = 0;
  const finish = () => {
    if (!cur) return;
    // Blinn exponent → roughness (≈ the usual √(2 / (Ns + 2))), when there is no PBR roughness (Pr)
    if (ns !== null && cur.roughness === -1) cur.roughness = Math.min(1, Math.max(0.03, Math.sqrt(2 / (ns + 2))));
    if (cur.roughness === -1) cur.roughness = ks > 0 ? 0.5 : 0.8;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [key0, ...rest] = line.split(/\s+/);
    const key = key0.toLowerCase();
    const nums = rest.map(Number);
    if (key === 'newmtl') {
      finish();
      cur = { ...defaultMaterial(), name: rest.join(' '), roughness: -1 };
      ns = null;
      ks = 0;
      materials.set(cur.name, cur);
      continue;
    }
    if (!cur) continue;
    const rgb = () => [srgbToLinear(nums[0] ?? 0), srgbToLinear(nums[1] ?? nums[0] ?? 0), srgbToLinear(nums[2] ?? nums[0] ?? 0)] as [number, number, number];
    switch (key) {
      case 'kd': { const [r, g, b] = rgb(); cur.color = [r, g, b, cur.color[3]]; break; }
      case 'd': cur.color[3] = clamp01(nums[0]); break;
      case 'tr': cur.color[3] = clamp01(1 - nums[0]); break;
      case 'ns': ns = nums[0]; break;
      case 'ks': ks = Math.max(nums[0] || 0, nums[1] || 0, nums[2] || 0); break;
      case 'ke': cur.emissive = rgb(); break;
      case 'pr': cur.roughness = clamp01(nums[0]); break;
      case 'pm': cur.metallic = clamp01(nums[0]); break;
      case 'map_kd': {
        cur.map = mapName(line.slice(key0.length));
        cur.clamp = /-clamp\s+on/i.test(line);
        break;
      }
    }
  }
  finish();
  for (const m of materials.values()) if (m.color[3] < 1) m.alphaMode = 'BLEND';
  return { materials };
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);

/**
 * OBJ text → mesh. `mtl(name)` returns the text of a `mtllib` (or null when it was not found: the default material is
 * used). Texture files stay names (`TextureSource.kind = 'file'`), resolved by whoever loads the bytes.
 */
export function parseObj(text: string, mtl: (name: string) => string | null = () => null): MeshData {
  const v: number[] = [], vt: number[] = [], vn: number[] = [];
  const materials: MeshMaterial[] = [];
  const textures: TextureSource[] = [];
  const textureOf = new Map<string, number>();
  const known = new Map<string, MeshMaterial & { map?: string; clamp?: boolean }>();
  const matIndex = new Map<string, number>();
  for (const lib of objMaterialLibs(text)) {
    const src = mtl(lib);
    if (src) for (const [k, m] of parseMtl(src).materials) known.set(k, m);
  }
  const materialFor = (name: string | null): number => {
    const key = name ?? '';
    if (matIndex.has(key)) return matIndex.get(key)!;
    const m = (name !== null && known.get(name)) || { ...defaultMaterial(), name: name ?? 'default' };
    const { map, clamp, ...base } = m as MeshMaterial & { map?: string; clamp?: boolean };
    let tex: number | null = null;
    if (map) {
      if (!textureOf.has(map)) {
        const wrap = clamp ? 'clamp' : 'repeat';
        textures.push({ kind: 'file', name: map, wrapS: wrap, wrapT: wrap });
        textureOf.set(map, textures.length - 1);
      }
      tex = textureOf.get(map)!;
    }
    materials.push({ ...base, color: [...base.color] as MeshMaterial['color'], texture: tex });
    matIndex.set(key, materials.length - 1);
    return materials.length - 1;
  };

  // groups by material: corners (v, vt, vn) → vertex index per group
  interface Group { material: number; pos: number[]; uv: number[]; nor: number[]; idx: number[]; ids: Map<string, number>; hasUV: boolean; allNormals: boolean }
  const groups: Group[] = [];
  let group: Group | null = null;
  const useGroup = (name: string | null) => {
    const material = materialFor(name);
    group = groups.find((g) => g.material === material) ?? null;
    if (!group) {
      group = { material, pos: [], uv: [], nor: [], idx: [], ids: new Map(), hasUV: false, allNormals: true };
      groups.push(group);
    }
  };
  let lineNo = 0;
  for (const raw of text.split(/\r?\n/)) {
    lineNo++;
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const sp = line.indexOf(' ');
    const key = sp < 0 ? line : line.slice(0, sp);
    const rest = sp < 0 ? '' : line.slice(sp + 1).trim();
    if (key === 'v') {
      const n = rest.split(/\s+/).map(Number);
      v.push(n[0] || 0, n[1] || 0, n[2] || 0);
    } else if (key === 'vt') {
      const n = rest.split(/\s+/).map(Number);
      vt.push(n[0] || 0, 1 - (n[1] || 0));
    } else if (key === 'vn') {
      const n = rest.split(/\s+/).map(Number);
      vn.push(n[0] || 0, n[1] || 0, n[2] || 0);
    } else if (key === 'usemtl') {
      useGroup(rest);
    } else if (key === 'f') {
      if (!group) useGroup(null);
      const g = group!;
      const corners = rest.split(/\s+/).map((c) => {
        const [a, b, n] = c.split('/');
        const ref = (s: string | undefined, len: number) => {
          if (!s) return -1;
          const i = parseInt(s, 10);
          if (!Number.isFinite(i) || i === 0) throw new ModelFormatError(`OBJ linha ${lineNo}: índice inválido "${c}"`);
          const k = i < 0 ? len + i : i - 1;
          if (k < 0 || k >= len) throw new ModelFormatError(`OBJ linha ${lineNo}: índice fora do intervalo "${c}"`);
          return k;
        };
        const pi = ref(a, v.length / 3), ti = ref(b, vt.length / 2), ni = ref(n, vn.length / 3);
        const id = `${pi}/${ti}/${ni}`;
        let vi = g.ids.get(id);
        if (vi === undefined) {
          vi = g.pos.length / 3;
          g.ids.set(id, vi);
          g.pos.push(v[pi * 3], v[pi * 3 + 1], v[pi * 3 + 2]);
          g.uv.push(ti >= 0 ? vt[ti * 2] : 0, ti >= 0 ? vt[ti * 2 + 1] : 0);
          g.nor.push(ni >= 0 ? vn[ni * 3] : 0, ni >= 0 ? vn[ni * 3 + 1] : 0, ni >= 0 ? vn[ni * 3 + 2] : 0);
          if (ti >= 0) g.hasUV = true;
          if (ni < 0) g.allNormals = false;
        }
        return vi;
      });
      for (let i = 2; i < corners.length; i++) g.idx.push(corners[0], corners[i - 1], corners[i]);
    }
  }
  const builder = new MeshBuilder();
  for (const g of groups) {
    builder.add(Float32Array.from(g.pos), g.allNormals ? Float32Array.from(g.nor) : null, g.hasUV ? Float32Array.from(g.uv) : null, Uint32Array.from(g.idx), g.material);
  }
  const mesh = builder.build(materials, textures);
  if (!mesh.indices.length) throw new ModelFormatError('o OBJ não tem faces (linhas "f")');
  return mesh;
}
