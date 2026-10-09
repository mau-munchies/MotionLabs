import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseGlb, ModelFormatError } from '../../src/render/model3d/glb';
import { parseObj, objMaterialLibs, mtlTextureNames } from '../../src/render/model3d/obj';
import { cornerNormals, decodedTexture, type MeshData } from '../../src/render/model3d/mesh';
import { rasterize, type RasterParams, type ShadeParams } from '../../src/render/model3d/raster';
import { encodePng, mesh } from '../../src/sdk/mesh';

const W = 200, H = 200;
/** glTF → engine (x, −y, −z) scaled by s, centered at (tx, ty, tz) */
const mv = (s: number, tx = W / 2, ty = H / 2, tz = 0, ry = 0) => {
  // T · Ry (engine) · diag(s, −s, −s)
  const c = Math.cos((ry * Math.PI) / 180), sn = Math.sin((ry * Math.PI) / 180);
  return [s * c, 0, -s * sn, 0, 0, -s, 0, 0, -s * sn, 0, -s * c, 0, tx, ty, tz, 1];
};
/** plain shading: white ambient only (flat color = base color) */
const unlit: ShadeParams = { sky: [1, 1, 1], ground: [1, 1, 1], up: [0, -1, 0], lights: [], rim: [0, 0, 0], rimPower: 3, specular: 0, exposure: 1, flat: false, cull: true };
const params = (m: MeshData, over: Partial<RasterParams> = {}): RasterParams => ({
  mesh: m, textures: [], modelView: mv(100), f: 2666.67 * (W / 1920) * 4, cx: W / 2, cy: H / 2, screen: [1, 0, 0, 1, 0, 0],
  clip: { x0: 0, y0: 0, x1: W, y1: H }, ss: 2, shade: unlit, ...over,
});
const glbMesh = (...parts: Parameters<typeof mesh.toGlb>[0]) => parseGlb(mesh.toGlb(parts));
/** pixel (x, y) of a raster result in canvas coordinates (0 outside) */
const px = (r: NonNullable<ReturnType<typeof rasterize>>, x: number, y: number) => {
  if (x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) return [0, 0, 0, 0];
  const o = ((y - r.y) * r.w + (x - r.x)) * 4;
  return [...r.rgba.slice(o, o + 4)];
};
/** a unit quad facing the viewer (+z in glTF), at depth z (glTF), color */
const quad = (z: number, color: string, size = 1) => mesh.part({
  positions: [-size / 2, -size / 2, z, size / 2, -size / 2, z, size / 2, size / 2, z, -size / 2, size / 2, z],
  indices: [0, 1, 2, 0, 2, 3],
}, { color, roughness: 1 });

describe('GLB (glTF 2.0 binary)', () => {
  it('round-trips the SDK writer: geometry, materials, embedded PNG texture, bounds', () => {
    const tex = mesh.texture(4, 4, (u, v) => (u < 0.5) !== (v < 0.5) ? [255, 0, 0] : [0, 0, 255]);
    const m = glbMesh(mesh.part(mesh.box(2, 1, 1), { color: '#FF8000', metallic: 0.5, roughness: 0.25, texture: tex }), mesh.part(mesh.sphere(0.5, 8, 4), { color: '#00FF00' }));
    expect(m.indices.length / 3).toBe(12 + mesh.triangles(mesh.sphere(0.5, 8, 4)));
    expect(m.materials).toHaveLength(3); // two + the fallback
    expect(m.materials[0].color[0]).toBeCloseTo(1, 5);
    expect(m.materials[0].color[1]).toBeCloseTo(0.2158605, 4); // sRGB 0x80 → linear
    expect(m.materials[0].metallic).toBe(0.5);
    expect(m.materials[0].texture).toBe(0);
    expect(m.textures[0]).toMatchObject({ kind: 'embedded', mime: 'image/png' });
    expect(m.min).toEqual([-1, -0.5, -0.5]);
    expect(m.max).toEqual([1, 0.5, 0.5]);
    expect(m.uvs).not.toBeNull();
    // triangles keep their material
    expect(m.triMaterial[0]).toBe(0);
    expect(m.triMaterial[m.triMaterial.length - 1]).toBe(1);
  });

  it('applies node transforms (TRS, nested) and flips the winding of mirrored nodes', () => {
    const base = mesh.toGlb([quad(0, '#ffffff')]);
    // rewrite the JSON: node 0 has a child node 1 with the mesh; translations add up; node 1 mirrored on x
    const dv = new DataView(base.buffer);
    const jlen = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(base.subarray(20, 20 + jlen)));
    json.nodes = [{ translation: [10, 0, 0], children: [1] }, { mesh: 0, translation: [0, 5, 0], scale: [-1, 1, 1] }];
    let jb = new TextEncoder().encode(JSON.stringify(json));
    const pad = (4 - (jb.length % 4)) % 4;
    const jp = new Uint8Array(jb.length + pad).fill(0x20); jp.set(jb); jb = jp;
    const bin = base.subarray(20 + jlen);
    const out = new Uint8Array(20 + jb.length + bin.length);
    out.set(base.subarray(0, 12)); new DataView(out.buffer).setUint32(8, out.length, true);
    new DataView(out.buffer).setUint32(12, jb.length, true); new DataView(out.buffer).setUint32(16, 0x4e4f534a, true);
    out.set(jb, 20); out.set(bin, 20 + jb.length);
    const m = parseGlb(out);
    expect(m.min[0]).toBeCloseTo(9.5); expect(m.max[0]).toBeCloseTo(10.5);
    expect(m.min[1]).toBeCloseTo(4.5); expect(m.max[1]).toBeCloseTo(5.5);
    // still counter-clockwise seen from +z
    const [a, b, c] = [m.indices[0], m.indices[1], m.indices[2]].map((i) => [m.positions[i * 3], m.positions[i * 3 + 1]]);
    expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(0);
  });

  it('refuses what it cannot read with a clear message', () => {
    expect(() => parseGlb(new Uint8Array(20))).toThrow(ModelFormatError);
    const glb = mesh.toGlb([quad(0, '#fff')]);
    const dv = new DataView(glb.buffer);
    const jlen = dv.getUint32(12, true);
    const txt = new TextDecoder().decode(glb.subarray(20, 20 + jlen)).replace('"asset"', '"extensionsRequired":["KHR_draco_mesh_compression"],"asset"');
    const jb = new TextEncoder().encode(txt + ' '.repeat((4 - ((txt.length) % 4)) % 4));
    const out = new Uint8Array(20 + jb.length + glb.length - 20 - jlen);
    out.set(glb.subarray(0, 12)); out.set(jb, 20); out.set(glb.subarray(20 + jlen), 20 + jb.length);
    new DataView(out.buffer).setUint32(12, jb.length, true); new DataView(out.buffer).setUint32(16, 0x4e4f534a, true);
    new DataView(out.buffer).setUint32(8, out.length, true);
    expect(() => parseGlb(out)).toThrow(/compressão não suportada/);
  });
});

describe('OBJ + MTL', () => {
  const mtl = `newmtl Tinta\nKd 1 0.5 0\nNs 90\nmap_Kd -s 1 1 1 tex/madeira.png\nnewmtl Vidro\nKd 0.2 0.4 1\nd 0.5\n`;
  const obj = `mtllib cena.mtl\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nusemtl Tinta\nf 1/1 2/2 3/3 4/4\nusemtl Vidro\nf -4 -2 -1\n`;
  it('lists the libraries and textures it needs', () => {
    expect(objMaterialLibs(obj)).toEqual(['cena.mtl']);
    expect(mtlTextureNames(mtl)).toEqual(['tex/madeira.png']);
  });
  it('triangulates faces, resolves negative indices, flips v, reads materials, computes normals', () => {
    const m = parseObj(obj, (n) => (n === 'cena.mtl' ? mtl : null));
    expect(m.indices.length / 3).toBe(3);
    expect(m.materials.map((x) => x.name)).toEqual(['Tinta', 'Vidro']);
    expect(m.materials[0].texture).toBe(0);
    expect(m.textures[0]).toMatchObject({ kind: 'file', name: 'tex/madeira.png' });
    expect(m.materials[0].color[1]).toBeCloseTo(0.2140, 3); // Kd is sRGB
    expect(m.materials[1].alphaMode).toBe('BLEND');
    expect(m.materials[1].color[3]).toBe(0.5);
    // vertex with vt (0, 0) → v = 1 (bottom of the image)
    const i0 = m.indices[0];
    expect(m.uvs![i0 * 2 + 1]).toBe(1);
    // flat square in z = 0: normals point to +z
    for (let i = 0; i < m.normals.length; i += 3) expect(m.normals[i + 2]).toBeCloseTo(1);
  });
  it('without its .mtl the model still loads (default material)', () => {
    const m = parseObj(obj);
    expect(m.materials.every((x) => x.texture === null)).toBe(true);
  });
  it('reports bad indices with the line', () => {
    expect(() => parseObj('v 0 0 0\nf 1 2 3\n')).toThrow(/linha 2/);
  });
});

describe('normals', () => {
  it('keep hard edges on a cube and are smooth on a sphere', () => {
    const cube = mesh.box();
    const c = cornerNormals(Float32Array.from(cube.positions), null, Uint32Array.from(cube.indices));
    for (let i = 0; i < c.normals.length; i += 3) {
      const n = [c.normals[i], c.normals[i + 1], c.normals[i + 2]].map(Math.abs).sort();
      expect(n[2]).toBeCloseTo(1); // axis-aligned: no averaging across the 90° edges
    }
    const s = mesh.sphere(1, 24, 12);
    const sp = cornerNormals(Float32Array.from(s.positions), null, Uint32Array.from(s.indices));
    let worst = 1;
    for (let i = 0; i < sp.normals.length; i += 3) {
      const p = [sp.positions[i], sp.positions[i + 1], sp.positions[i + 2]];
      const l = Math.hypot(...p);
      worst = Math.min(worst, (p[0] * sp.normals[i] + p[1] * sp.normals[i + 1] + p[2] * sp.normals[i + 2]) / l);
    }
    expect(worst).toBeGreaterThan(0.99); // radial
  });
});

describe('rasterizer', () => {
  it('draws a front face with its base color and antialiased edges', () => {
    const r = rasterize(params(glbMesh(quad(0, '#ff0000'))))!;
    expect(px(r, 100, 100)).toEqual([255, 0, 0, 255]);
    expect(px(r, 5, 5)[3]).toBe(0);
    // quad 1 unit × 100 px, a little smaller by perspective (z 0 = on the plane: exactly 100 px) → edges at 50 and 150
    expect(px(r, 50, 100)[3]).toBe(255);
    expect(px(r, 49, 100)[3]).toBe(0);
    // an edge through pixel centers: half covered
    const half = rasterize(params(glbMesh(quad(0, '#ff0000')), { modelView: mv(100, 100.5, 100.5) }))!;
    expect(px(half, 50, 100)[3]).toBe(128);
  });

  it('culls back faces (unless told not to) and keeps the nearest surface (z-buffer)', () => {
    const turned = params(glbMesh(quad(0, '#ff0000')), { modelView: mv(100, 100, 100, 0, 180) });
    expect(rasterize(turned)).toBeNull();
    const shown = rasterize({ ...turned, shade: { ...unlit, cull: false } })!;
    expect(px(shown, 100, 100)).toEqual([255, 0, 0, 255]);
    // near (glTF +z = toward the viewer) red, far blue; both orders draw red on top
    for (const parts of [[quad(0.5, '#ff0000'), quad(-0.5, '#0000ff', 2)], [quad(-0.5, '#0000ff', 2), quad(0.5, '#ff0000')]]) {
      const r = rasterize(params(glbMesh(...parts)))!;
      expect(px(r, 100, 100)).toEqual([255, 0, 0, 255]);
      expect(px(r, 100, 20)).toEqual([0, 0, 255, 255]);
    }
  });

  it('is deterministic and samples textures bilinearly with perspective', () => {
    const tex = mesh.texture(2, 2, (u, v) => (u < 0.5) !== (v < 0.5) ? [255, 255, 255] : [0, 0, 0]);
    const glb = mesh.toGlb([mesh.part(mesh.box(), { color: '#ffffff', roughness: 1, texture: { ...tex, wrap: 'clamp' } })]);
    const m = parseGlb(glb);
    const tx = decodedTexture(2, 2, Uint8Array.from(tex.rgba), 'clamp', 'clamp');
    const p = params(m, { textures: [tx], modelView: mv(100, 100, 100, 0, 30) });
    const a = rasterize(p)!, b = rasterize(p)!;
    expect(Buffer.from(a.rgba).equals(Buffer.from(b.rgba))).toBe(true);
    // both checker colors appear, and gray in between (bilinear)
    let dark = 0, light = 0, mid = 0;
    for (let i = 0; i < a.rgba.length; i += 4) {
      if (a.rgba[i + 3] < 255) continue;
      if (a.rgba[i] < 30) dark++; else if (a.rgba[i] > 225) light++; else mid++;
    }
    expect(dark).toBeGreaterThan(100);
    expect(light).toBeGreaterThan(100);
    expect(mid).toBeGreaterThan(100);
  });

  it('lights: a sphere lit from the right is brighter on its right; rim brightens the silhouette', () => {
    const m = glbMesh(mesh.part(mesh.sphere(0.5, 48, 24), { color: '#808080', roughness: 1 }));
    const lit: ShadeParams = { ...unlit, sky: [0, 0, 0], ground: [0, 0, 0], lights: [{ dir: [1, 0, 0], color: [1, 1, 1] }] };
    const r = rasterize(params(m, { shade: lit }))!;
    expect(px(r, 140, 100)[0]).toBeGreaterThan(px(r, 60, 100)[0] + 50);
    const rim = rasterize(params(m, { shade: { ...lit, lights: [], rim: [1, 1, 1], rimPower: 2 } }))!;
    expect(px(rim, 148, 100)[0]).toBeGreaterThan(px(rim, 100, 100)[0] + 80);
  });

  it('clips triangles crossing the near plane instead of dropping or exploding them', () => {
    // a long floor from far behind the camera to far ahead
    const floor = mesh.part({ positions: [-1, 0, 50, 1, 0, 50, 1, 0, -50, -1, 0, -50], indices: [0, 1, 2, 0, 2, 3] }, { color: '#00ff00', doubleSided: true });
    const p = params(glbMesh(floor), { modelView: mv(100, 100, 130, 0) });
    const r = rasterize(p)!;
    expect(r).not.toBeNull();
    expect(r.w).toBeLessThanOrEqual(W);
    expect(r.h).toBeLessThanOrEqual(H);
    expect([...r.rgba].every(Number.isFinite)).toBe(true);
    expect(px(r, 100, 199)[1]).toBe(255); // the part in front of the eye reaches the bottom of the frame
  });

  it('meets the budget: ~50k triangles at 1080p', () => {
    const knot = mesh.torusKnot(0.5, 0.15, 2, 3, 1000, 25);
    expect(mesh.triangles(knot)).toBe(50_000);
    const m = glbMesh(mesh.part(knot, { color: '#E8B04A', metallic: 0.8, roughness: 0.35 }));
    const lit: ShadeParams = { ...unlit, sky: [0.5, 0.5, 0.5], ground: [0.1, 0.1, 0.1], lights: [{ dir: [-0.5, -0.6, -0.62], color: [1, 1, 1] }, { dir: [0.7, -0.2, -0.68], color: [0.3, 0.3, 0.35] }], rim: [0.3, 0.3, 0.3] };
    const t0 = performance.now();
    const r = rasterize({ ...params(m), modelView: mv(900, 960, 540, 0, 20), f: 2666.67, cx: 960, cy: 540, clip: { x0: 0, y0: 0, x1: 1920, y1: 1080 }, shade: lit });
    const ms = performance.now() - t0;
    expect(r).not.toBeNull();
    console.log(`model3d: 50k triângulos, 1080p, SS 2×2 → ${ms.toFixed(0)} ms (${r!.w}×${r!.h} px)`);
    // the budget is 1.5 s per frame; the guard is looser so a machine busy with other jobs does not fail it
    expect(ms).toBeLessThan(4000);
  });
});

describe('PNG writer', () => {
  it('writes valid zlib data with the right pixels', () => {
    const rgba = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => (i * 37) & 255);
    const png = encodePng(3, 2, rgba);
    expect([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
    const idat = png.indexOf(0x49, 33); // after IHDR
    const len = new DataView(png.buffer).getUint32(idat - 4);
    const raw = inflateSync(png.subarray(idat + 4, idat + 4 + len));
    expect(raw.length).toBe(2 * (3 * 4 + 1));
    expect([...raw.subarray(1, 13)]).toEqual([...rgba.subarray(0, 12)]);
  });
});

describe('importAssets (models)', () => {
  it('brings the .mtl and texture an .obj names, records refs and triangles; refuses broken files; validates the layer', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { createProject, importAssets, validateProject } = await import('../../src/node/io');
    const { layer, project, scene } = await import('../../src/sdk');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-model-import-'));
    const src = path.join(tmp, 'src');
    fs.mkdirSync(path.join(src, 'tex'), { recursive: true });
    fs.writeFileSync(path.join(src, 'cubo.obj'), 'mtllib cubo.mtl\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nusemtl M\nf 1 2 3 4\n');
    fs.writeFileSync(path.join(src, 'cubo.mtl'), 'newmtl M\nKd 1 1 1\nmap_Kd tex/cor.png\n');
    fs.writeFileSync(path.join(src, 'tex', 'cor.png'), encodePng(1, 1, [255, 0, 0, 255]));
    fs.writeFileSync(path.join(src, 'ruim.glb'), 'glTF? não');
    const dir = path.join(tmp, 'p.motion');
    createProject(dir, { name: 'p' });
    const [obj] = importAssets(dir, [path.join(src, 'cubo.obj')]);
    const all = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).assets as { id: string; type: string; refs?: Record<string, string> }[];
    const mtl = all.find((a) => a.type === 'material')!, png = all.find((a) => a.type === 'image')!;
    expect(obj).toMatchObject({ type: 'model', triangles: 2, refs: { 'cubo.mtl': mtl.id } });
    expect(mtl.refs).toEqual({ 'tex/cor.png': png.id });
    expect(() => importAssets(dir, [path.join(src, 'ruim.glb')])).toThrow(/Modelo 3D inválido \(ruim\.glb\)/);
    const p = project({ name: 'p', assets: all as never, scenes: [scene('s', 1, [layer.model(obj, { x: 960, y: 540 }), layer.model(png.id, { x: 100, y: 100 })])] });
    const r = validateProject(p);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/é image, não um modelo 3D/);
  });
});
