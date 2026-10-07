/**
 * Visual proof of the vector SDK on the real renderer (9:16).
 *   node bin/motionlabs.mjs run scripts/vector-sdk-demo.ts [out-dir] [logo.svg]
 *   node bin/motionlabs.mjs stills projects/vector-sdk-demo.motion <png> --every 0.25
 */
import fs from 'node:fs';
import path from 'node:path';
import { createProject, ease, kf, layer, project, scene, v, vectorLayerFromSvg, writeProject } from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'projects/vector-sdk-demo.motion');
const logo = process.argv[3] ??
  'C:/Users/desen/AppData/Local/Temp/claude/d--Motionlabs/e3a88c54-d3e4-4801-8bed-fea0fe6af172/scratchpad/figma2/logo-full.svg';

const PAPER = '#F5EFE2';
const INK = '#2F4C34';
const YELLOW = '#FBC751';
const CORAL = '#E8643A';
const BLUE = '#3A5FA8';
const COL = [200, 540, 880];
const ROW = [250, 640, 1010];

const label = (text: string, x: number, y: number) =>
  layer.text(text, { x, y: y + 165, size: 30, weight: 600, color: INK, opacity: 0.7 });

createProject(dir, { name: 'Vector SDK demo', aspect: '9:16', overwrite: true });

const layers = [
  // row 1 — ring + check, arrow, burst
  layer.vector([
    v.ring(110, { width: 16, color: INK, draw: { at: 0.2, duration: 0.9 } }),
    v.check(120, { color: CORAL, width: 18, draw: { at: 0.9, duration: 0.5 } }),
  ], { name: 'ring + check', x: COL[0], y: ROW[0] }),
  label('ring · check', COL[0], ROW[0]),

  layer.vector([v.arrow([-130, 70], [120, -60], { bend: 0.35, width: 10, color: BLUE, draw: { at: 0.4, duration: 1 } })],
    { name: 'arrow', x: COL[1], y: ROW[0] }),
  label('arrow (bend)', COL[1], ROW[0]),

  layer.vector([
    v.burst({ rays: 12, radius: 50, length: 70, width: 10, color: CORAL, draw: { at: 0.3, duration: 0.9 } }),
    v.burst({ name: 'burst2', rays: 12, radius: 40, length: 40, width: 8, color: YELLOW, draw: { at: 1.6, duration: 0.9 } }),
  ], { name: 'burst', x: COL[2], y: ROW[0], rotation: 15 }),
  label('burst', COL[2], ROW[0]),

  // row 2 — line draw of a smooth wave (dashed copy behind)
  layer.vector([
    v.path(Array.from({ length: 9 }, (_, i) => [-440 + i * 110, i % 2 ? -70 : 70] as [number, number]), { name: 'guide', smooth: 1 }),
    v.stroke(INK, 3, { name: 'guideStroke', opacity: 0.25, dash: [10, 12] }),
    v.lineDraw(v.shape.points(Array.from({ length: 9 }, (_, i) => [-440 + i * 110, i % 2 ? -70 : 70]), { smooth: 1 }), {
      name: 'wave', color: v.linearGradient([YELLOW, CORAL, BLUE], { x1: -440, x2: 440 }), width: 14, at: 0.5, duration: 1.4,
    }),
  ], { name: 'wave', x: 540, y: ROW[1] }),
  label('lineDraw (gradient stroke)', 540, ROW[1] - 40),

  // row 3 — morph, linear gradient, radial gradient + gradient stroke
  layer.vector([
    v.morph([
      { time: 0.4, shape: v.shape.circle(95) },
      { time: 1.4, shape: v.shape.rect(170, 170, 18), easing: ease.backOut },
      { time: 2.4, shape: v.shape.star(5, 105, 48) },
      { time: 3.4, shape: v.shape.circle(95) },
    ], { name: 'blob' }),
    v.fill(INK),
  ], { name: 'morph', x: COL[0], y: ROW[2] }),
  label('morph', COL[0], ROW[2]),

  layer.vector([
    v.rect(220, 220, { roundness: 36 }),
    v.fill(v.linearGradient([YELLOW, CORAL], { x1: -110, y1: -110, x2: 110, y2: 110 })),
  ], { name: 'linear gradient', x: COL[1], y: ROW[2], keys: { rotation: [kf(0, -8, ease.inOut), kf(4, 8)] } }),
  label('linear gradient', COL[1], ROW[2]),

  layer.vector([
    v.circle(100),
    v.fill(v.radialGradient([[0, '#FFFFFF'], [0.55, YELLOW], [1, CORAL]], { cx: -30, cy: -30, r: 140 })),
    v.group('starG', [
      v.star(6, 70, 40, { innerRoundness: 30 }),
      v.stroke(v.linearGradient([BLUE, INK], { y1: -70, y2: 70, x1: 0, x2: 0 }), 8),
    ], { rotation: 0 }),
  ], { name: 'radial gradient', x: COL[2], y: ROW[2], keys: { 'props.items.starG.rotation': [kf(0, 0, ease.inOut), kf(4, 120)] } }),
  label('radial + stroke grad.', COL[2], ROW[2]),
];

if (fs.existsSync(logo)) {
  layers.push(
    vectorLayerFromSvg(logo, { name: 'Logo', x: 540, y: 1520, fit: { width: 520, height: 560 }, draw: { at: 1.0, duration: 2, width: 3 } }),
    label('vectorLayerFromSvg · draw (trim individual)', 540, 1690),
  );
} else console.warn(`logo não encontrada: ${logo}`);

const p = project({
  name: 'Vector SDK demo',
  aspect: '9:16',
  background: PAPER,
  scenes: [scene('Vetores', 4, layers)],
});
writeProject(dir, p);
console.log(`ok: ${dir} (${p.settings.durationSec}s, ${layers.length} camadas)`);
