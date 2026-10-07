/**
 * Visual check of the built-in procedural library (9:16): 5 scenes × 4 procedurals in a 2×2 grid, labelled.
 *   node bin/motionlabs.mjs run scripts/procedural-library-demo.ts [out-dir]
 *   node bin/motionlabs.mjs stills projects/procedural-library.motion <png> --every 0.5
 */
import path from 'node:path';
import { createProject, layer, project, scene, writeProject, type LayerSpec } from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'projects/procedural-library.motion');
const W = 1080;
const H = 1920;
const CW = W / 2;
const CH = H / 2;
const DUR = 2.5;
const BG = '#101826';

function cell(i: number, fn: string, params: Record<string, unknown> = {}): LayerSpec[] {
  const cx = (i % 2) * CW + CW / 2;
  const cy = Math.floor(i / 2) * CH + CH / 2;
  return [
    layer.rect({ name: `fundo ${fn}`, x: cx, y: cy, width: CW - 16, height: CH - 16, radius: 28, color: '#18233A' }),
    layer.procedural(fn, { x: cx, y: cy + 30, width: CW - 60, height: CH - 120, params, clip: true }),
    layer.text(fn, { x: cx, y: cy - CH / 2 + 52, size: 34, weight: 700, color: '#E6EDF3' }),
  ];
}

const sheets: [string, [string, Record<string, unknown>?][]][] = [
  ['Partículas', [['particles.confetti'], ['particles.field'], ['particles.sparkle'], ['particles.burst', { speed: 700 }]]],
  ['Campos', [['flow.field'], ['space.starfield'], ['gradient.mesh'], ['waves.lines']]],
  ['Formas', [['audio.waveform'], ['grid.dots'], ['shape.blob'], ['shape.ripple']]],
  ['Dados', [['map.route'], ['chart.bars'], ['chart.line'], ['chart.pie']]],
  ['Texto e textura', [['chart.counter', { size: 110, prefix: 'R$ ' }], ['texture.halftone'], ['texture.ascii'], ['code.typing', { fontSize: 22 }]]],
];

createProject(dir, { name: 'Biblioteca procedural', aspect: '9:16', overwrite: true });
const scenes = sheets.map(([name, list]) => scene(name, DUR, list.flatMap(([fn, params], i) => cell(i, fn, params))));
const p = project({ name: 'Biblioteca procedural', aspect: '9:16', background: BG, scenes });
writeProject(dir, p);
console.log(`ok: ${dir} (${scenes.length} cenas, ${p.settings.durationSec}s)`);
void H;
