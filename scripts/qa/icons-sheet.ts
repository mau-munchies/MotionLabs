// QA ícones: folha com todos os icon.* (traço e sólido, em 96 px e em 24 px) para revisão visual.
// Uso: node bin/motionlabs.mjs run scripts/qa/icons-sheet.ts [pastaDoProjeto]  → depois: motionlabs stills <pasta> folha.png --times 0
import { icon, layer, project, scene } from '../../src/sdk';
import { writeProject } from '../../src/node';

const ICON_NAMES = icon.names;

const dir = process.argv[2] ?? 'projects/qa-icons.motion';
const W = 1920, H = 1080;
const cols = 10;
const cell = 185;
const layers = [layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: '#14161C' })];
ICON_NAMES.forEach((n, i) => {
  const x = 110 + (i % cols) * cell;
  const y = 90 + Math.floor(i / cols) * 330;
  layers.push(icon.layer(n, { x, y, size: 96, color: '#F4F6FB' }));
  layers.push(icon.layer(n, { x, y: y + 130, size: 96, color: '#FBC751', style: 'solid' }));
  layers.push(icon.layer(n, { x: x + 70, y: y + 215, size: 24, color: '#8FA2FF' }));
  layers.push(layer.text(n, { x, y: y + 260, size: 22, weight: 600, color: '#9AA0AE' }));
});
// cena 2: grandes, para ver curvas e pontas
const big = [layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: '#14161C' }),
  icon.bolt({ x: 300, y: 540, size: 360, color: '#FBC751', style: 'solid' }), icon.heart({ x: 760, y: 540, size: 360, color: '#E8435A', style: 'solid' }),
  icon.chartUp({ x: 1220, y: 540, size: 360, color: '#7BDCB5', stroke: 1.5 }), icon.wifi({ x: 1660, y: 540, size: 360, color: '#F4F6FB' })];
writeProject(dir, project({ name: 'ícones', aspect: '16:9', scenes: [scene('ícones', 1, layers), scene('grandes', 1, big)] }));
console.log(`${ICON_NAMES.length} ícones → ${dir}`);
