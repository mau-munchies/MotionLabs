/**
 * Example: color grading — a `.cube` LUT on the whole frame (settings.grade) and on a single layer (fx.lut).
 *   node bin/motionlabs.mjs run examples/lut-demo.ts [out-dir]
 * The LUT here is generated (teal & orange); a real one exported from Resolve/Premiere imports the same way.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProject, importAssets, readProject, writeProject, project, scene, layer, kf, ease, fx, frameSize } from '../src/node';
import { cubeFromFn } from '../src/model/lut';

const dir = path.resolve(process.argv[2] ?? 'projects/lut-demo.motion');
const { width: W, height: H } = frameSize('9:16');

// teal & orange: shadows toward teal, highlights toward orange, a touch more contrast
const tealOrange = cubeFromFn(17, (r, g, b) => {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const k = (y - 0.5) * 2; // −1 shadows … 1 highlights
  const c = (v: number) => Math.min(1, Math.max(0, (v - 0.5) * 1.12 + 0.5));
  return [c(r + 0.06 * k), c(g + 0.01 * k), c(b - 0.07 * k)];
}, 'Teal & Orange (Motionlabs)');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lut-'));
const cubeFile = path.join(tmp, 'teal-orange.cube');
fs.writeFileSync(cubeFile, tealOrange);
// a second, "cold" LUT used only on one layer
const coldFile = path.join(tmp, 'frio.cube');
fs.writeFileSync(coldFile, cubeFromFn(9, (r, g, b) => [r * 0.85, g * 0.95, Math.min(1, b * 1.1 + 0.05)], 'Frio'));

createProject(dir, { name: 'LUT demo', aspect: '9:16', overwrite: true });
const [teal, cold] = importAssets(dir, [cubeFile, coldFile]);
fs.rmSync(tmp, { recursive: true, force: true });

const s1 = scene('Grade', 3, [
  layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#2B3A55' }),
  layer.ellipse({ x: 300, y: 620, width: 520, height: 520, color: '#F4C27A' }),
  layer.rect({ x: 760, y: 1180, width: 520, height: 520, radius: 60, color: '#6FB7C9', keys: { rotation: [kf(0, -8, ease.inOut), kf(3, 8)] } }),
  layer.text('GRADE', { x: W / 2, y: 1580, size: 210, font: 'Anton', color: '#F5EFE2' }),
  // this layer gets its own cold LUT on top of the frame grade
  layer.rect({ name: 'frio', x: 300, y: 1180, width: 300, height: 300, radius: 150, color: '#E0786A', effects: [fx.lut(cold.id, 1)] }),
]);

const p = project({ name: 'LUT demo', aspect: '9:16', scenes: [s1], assets: readProject(dir).assets, grade: { lut: teal.id, lutAmount: 0.9, exposure: 0.1, saturation: 1.05 } });
writeProject(dir, p);
console.log(`LUT demo → ${dir}`);
