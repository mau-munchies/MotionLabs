/**
 * 3D models demo (v1.1 item 4B, 9:16): every model is made here in code — nothing downloaded.
 *   1. a perfume bottle (lathe + label texture + metal cap, ~10k triangles) on a turntable, the key light sweeping;
 *   2. a 50k-triangle gold torus knot under an orbiting 3D camera, a 3D card behind it (depth order with planes);
 *   3. a wooden crate written as OBJ + MTL + PNG (the .mtl and texture are found next to the .obj on import).
 *   node bin/motionlabs.mjs run scripts/model-demo.ts [out-dir] [--no-render]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProject, ease, encodePng, importAssets, importGlb, kf, layer, mesh, project, renderVideo, scene, stopEngine, textAnim, writeProject } from '../src/node';
import type { MeshGeometry } from '../src/node';

const dir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'projects/model-demo.motion');
const render = !process.argv.includes('--no-render');
const W = 1080;
const H = 1920;
const BG = '#0E0D12';
const GOLD = '#E8B04A';

createProject(dir, { name: 'Modelos 3D', aspect: '9:16', overwrite: true });

// ---------- 1. perfume bottle ----------
/** rounded-shoulder profile [radius, y], bottom → top */
function bottleProfile(): [number, number][] {
  const pts: [number, number][] = [[0, -1]];
  const corner = (cx: number, cy: number, r: number, a0: number, a1: number, n: number) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  corner(0.5, -0.88, 0.12, -Math.PI / 2, 0, 10); // bottom edge
  pts.push([0.62, 0.3]);
  corner(0.42, 0.3, 0.2, 0, Math.PI / 2, 12); // shoulder
  pts.push([0.2, 0.55], [0.17, 0.6], [0.17, 0.72], [0, 0.72]);
  return pts;
}
const label = mesh.texture(512, 256, (u, v) => {
  // glass above and below, a cream label in the middle with a thin gold line and a darker band
  if (v < 0.3 || v > 0.78) return [34, 92, 96];
  if (Math.abs(v - 0.36) < 0.006 || Math.abs(v - 0.72) < 0.006) return [222, 170, 74];
  // a gold diamond on the front (u = 0 faces the viewer at rotationY 0): the turn reads
  if (Math.min(u, 1 - u) * 4 + Math.abs(v - 0.55) * 7 < 0.16) return [214, 160, 64];
  const band = v > 0.5 && v < 0.6 ? 0.82 : 1;
  const grain = 0.97 + 0.03 * Math.sin(u * 900);
  return [246 * band * grain, 238 * band * grain, 222 * band * grain];
});
const body = mesh.lathe(bottleProfile(), 160);
const cap = mesh.transform(mesh.cylinder(0.24, 0.26, 0.42, 96), { translate: [0, 0.93, 0] });
const capTop = mesh.transform(mesh.sphere(0.24, 64, 16), { translate: [0, 1.14, 0], scale: [1, 0.25, 1] });
const bottleParts = [
  mesh.part(body, { name: 'vidro', color: '#FFFFFF', roughness: 0.18, texture: label }),
  mesh.part(mesh.merge(cap, capTop), { name: 'tampa', color: GOLD, metallic: 1, roughness: 0.28 }),
];
const bottle = importGlb(dir, 'frasco', mesh.toGlb(bottleParts));

// ---------- 2. gold knot (50k triangles) ----------
const knotGeo = mesh.torusKnot(0.5, 0.15, 2, 3, 1000, 25);
const knot = importGlb(dir, 'joia', mesh.toGlb([mesh.part(knotGeo, { name: 'ouro', color: GOLD, metallic: 1, roughness: 0.32 })]));

// ---------- 3. crate as OBJ + MTL + PNG ----------
function objText(g: MeshGeometry, material: string, lib: string): string {
  const out = [`# caixote gerado pelo scripts/model-demo.ts`, `mtllib ${lib}`];
  for (let i = 0; i < g.positions.length; i += 3) out.push(`v ${g.positions[i]} ${g.positions[i + 1]} ${g.positions[i + 2]}`);
  // OBJ texture v grows upward
  for (let i = 0; i < g.uvs!.length; i += 2) out.push(`vt ${g.uvs![i]} ${1 - g.uvs![i + 1]}`);
  out.push(`usemtl ${material}`);
  for (let i = 0; i < g.indices.length; i += 3) {
    const [a, b, c] = [g.indices[i] + 1, g.indices[i + 1] + 1, g.indices[i + 2] + 1];
    out.push(`f ${a}/${a} ${b}/${b} ${c}/${c}`); // no normals: the renderer computes them (hard edges on a box)
  }
  return out.join('\n') + '\n';
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'model-demo-'));
const planks = mesh.texture(256, 256, (u, v) => {
  const plank = Math.floor(v * 4);
  const edge = Math.min(v * 4 - plank, 1 - (v * 4 - plank)) < 0.04 || u < 0.06 || u > 0.94;
  const tone = [0.92, 1, 0.88, 0.96][plank];
  const grain = 0.9 + 0.1 * Math.sin(u * 60 + Math.sin(v * 40 + plank) * 2);
  return edge ? [70, 44, 26] : [176 * tone * grain, 120 * tone * grain, 70 * tone * grain];
});
fs.writeFileSync(path.join(tmp, 'madeira.png'), encodePng(planks.width, planks.height, planks.rgba));
fs.writeFileSync(path.join(tmp, 'caixote.mtl'), 'newmtl Madeira\nKd 1 1 1\nNs 20\nmap_Kd madeira.png\n');
fs.writeFileSync(path.join(tmp, 'caixote.obj'), objText(mesh.box(1, 1, 1), 'Madeira', 'caixote.mtl'));
const [crate] = importAssets(dir, [path.join(tmp, 'caixote.obj')]); // brings caixote.mtl and madeira.png along
fs.rmSync(tmp, { recursive: true, force: true });

const allAssets = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).assets;
const backdrop = (top: string) => layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: top, parallax: 0 });

// 1 — the bottle turns on a turntable while the key light sweeps across it
const s1 = scene('Frasco', 4, [
  backdrop(BG),
  layer.ellipse({ name: 'Sombra', x: W / 2, y: 1330, width: 520, height: 70, color: '#00000088', effects: [] }),
  layer.model(bottle, {
    name: 'Frasco', x: W / 2, y: 900, size: 820, rim: 0.45, rimColor: '#9FE6E0',
    lights: [{ azimuth: -70, elevation: 35, intensity: 1.2, color: '#FFF1DE' }, { azimuth: 60, elevation: 5, intensity: 0.3, color: '#CFE0FF' }],
    rotationX: -8,
    keys: {
      rotationY: [kf(0, -40, ease.linear), kf(4, 140)],
      'props.lights.key.azimuth': [kf(0, -70, ease.inOut), kf(4, 10)],
      scale: [kf(0, 0.85, ease.expoOut), kf(1.2, 1)],
    },
  }),
  layer.text('Essência', { name: 'Título', x: W / 2, y: 1520, size: 120, weight: 800, color: '#F4EDE0', animate: textAnim.rise({ delay: 0.5, stagger: 0.04 }) }),
  layer.text('frasco gerado em código', { name: 'Legenda', x: W / 2, y: 1650, size: 58, weight: 500, color: '#9C968C', animate: textAnim.rise({ delay: 0.9 }) }),
]);

// 2 — a 50k-triangle knot, a 3D camera orbiting, a card behind it sorting by depth
const s2 = scene('Joia', 4, [
  backdrop('#120E08'),
  layer.camera({ name: 'Câmera', mode: '3d', fov: 40, keys: { orbitY: [kf(0, -25, ease.inOut), kf(4, 25)], orbitX: [kf(0, 10, ease.inOut), kf(4, -6)] } }),
  layer.rect({ name: 'Cartão', x: W / 2, y: H / 2 - 40, width: 760, height: 1100, radius: 48, color: '#2A2014', z: 500 }),
  layer.model(knot, {
    name: 'Joia', x: W / 2, y: H / 2 - 40, size: 860, rim: 0.3, ambient: 0.6, skyColor: '#FFE7B8', groundColor: '#3A2A14',
    keys: { rotationY: [kf(0, 0, ease.linear), kf(4, 120)], rotationX: [kf(0, 20, ease.inOut), kf(4, -10)] },
  }),
  layer.text('50 mil triângulos', { name: 'Título', x: W / 2, y: 1640, size: 76, weight: 800, color: '#F7D58B', parallax: 0, animate: textAnim.rise({ delay: 0.3 }) }),
]);

// 3 — the OBJ crate drops in and settles, parented to a null that tilts
const s3 = scene('Caixote', 4.2, [
  backdrop('#16130F'),
  layer.null({ id: 'base', name: 'Base', x: W / 2, y: 960, keys: { rotationY: [kf(0, -30, ease.inOut), kf(3, 30)] } }),
  layer.model(crate, {
    name: 'Caixote', parent: 'base', x: 0, y: 0, size: 520, rotationX: -18, flatShading: true,
    keys: { y: [kf(0, -900, ease.bounce(2, 0.35)), kf(1.1, 0)], rotation: [kf(0, -12, ease.expoOut), kf(1.1, 0)] },
  }),
  layer.text('OBJ + MTL + textura', { name: 'Título', x: W / 2, y: 1500, size: 72, weight: 800, color: '#F1E2CF', animate: textAnim.rise({ delay: 0.8 }) }),
]);

const p = project({ name: 'Modelos 3D', aspect: '9:16', fps: 30, background: BG, scenes: [s1, s2, s3], assets: allAssets });
writeProject(dir, p);
console.log(`projeto → ${dir} (${mesh.triangles(body) + mesh.triangles(cap) + mesh.triangles(capTop)} + ${mesh.triangles(knotGeo)} + 12 triângulos)`);
if (render) {
  const out = await renderVideo(dir, path.join(dir, 'exports', 'model-demo.mp4'));
  console.log(`vídeo → ${out.outPath}`);
  await stopEngine();
}
