// QA: phone-frame com screenComp (comp animada, proporção diferente, inexistente, recursiva) e chart.bars com
// labels/showValues/delay em casos de borda. Gera projects/qa-phone-chart*.motion, valida e renderiza folhas.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [S] = process.argv.slice(2);
const base = { visible: true, locked: false, start: 0, duration: 4, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const lin = { type: 'linear' };
const rect = (id, x, y, w, h, color, keys = {}) => ({ ...base, id, name: id, type: 'shape', x, y, keyframes: keys, props: { shape: 'rect', width: w, height: h, color, cornerRadius: 24, strokeColor: '#000000', strokeWidth: 0 } });
const text = (id, x, y, content, size, color = '#ffffff') => ({ ...base, id, name: id, type: 'text', x, y, props: { content, fontFamily: 'Inter', fontSize: size, fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color } });
const tela = { id: 'tela', name: 'Tela app', width: 564, height: 1204, duration: 4, layers: [rect('fundo', 282, 602, 564, 1204, '#F3EBD5'), rect('card', 282, 400, 460, 300, '#E8643A', { y: [{ id: 'a', time: 0, value: 1300, easing: { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 } }, { id: 'b', time: 1, value: 400, easing: lin }] }), text('titulo', 282, 800, 'Seu app\nem ação', 64, '#14213D')] };
const quadrada = { id: 'quadrada', name: 'Comp quadrada', width: 1080, height: 1080, duration: 4, layers: [rect('q', 540, 540, 1080, 1080, '#3A5FA8'), text('qt', 540, 540, 'QUADRADA', 120)] };
const comp = (id, x, y, params, w = 540, h = 960) => ({ ...base, id, name: id, type: 'component', x, y, props: { ref: 'phone-frame', params, width: w, height: h } });
const recursiva = { id: 'rec', name: 'Comp com celular', width: 564, height: 1204, duration: 4, layers: [{ ...base, id: 'dentro', name: 'dentro', type: 'component', x: 282, y: 602, props: { ref: 'phone-frame', params: { screenComp: 'rec' }, width: 564, height: 1004 } }] };
const proc = (id, x, y, params) => ({ ...base, id, name: id, type: 'procedural', x, y, props: { fn: 'chart.bars', seed: 1, width: 480, height: 400, params } });
const projects = {
  phone: { comps: [tela, quadrada], layers: [comp('animada', 270, 500, { screenComp: 'tela' }), comp('quadrada', 810, 500, { screenComp: 'quadrada' }), comp('imagem-e-comp', 270, 1450, { screenComp: 'tela', screen: '' }), comp('sem-tela', 810, 1450, {})] },
  'phone-inexistente': { comps: [], layers: [comp('x', 540, 960, { screenComp: 'nao-existe' })] },
  'phone-recursivo': { comps: [recursiva], layers: [comp('x', 540, 960, { screenComp: 'rec' })] },
  chart: { comps: [], layers: [
    proc('labels-menos', 270, 260, { labels: 'Jan|Fev', showValues: true }),
    proc('labels-mais', 810, 260, { values: [10, 20], labels: 'Jan|Fev|Mar|Abr|Mai', showValues: true }),
    proc('rotulo-longo', 270, 720, { labels: 'Janeiro de 2026 muito longo|Fev|😀🎉|Mar|Abr', showValues: true, prefix: 'R$ ' }),
    proc('negativos', 810, 720, { values: [-20, 50, -80, 30], labels: 'A|B|C|D', showValues: true }),
    proc('max-menor', 270, 1180, { values: [40, 72, 55, 90, 64], max: 30, showValues: true }),
    proc('delay-maior', 810, 1180, { delay: 10, labels: 'A|B|C|D|E', showValues: true }),
    proc('vazio', 270, 1640, { values: [], labels: 'A|B', showValues: true }),
    proc('decimais', 810, 1640, { values: [0.333333, 1234567.891, 0.5], showValues: true, prefix: 'US$ ' }),
  ] },
};
const sh = (args) => { try { return execFileSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }).trim(); } catch (e) { return 'ERRO: ' + ((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 4).join(' / '); } };
for (const [name, { comps, layers }] of Object.entries(projects)) {
  const dir = `projects/qa-${name}.motion`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify({ version: 1, name, settings: { durationSec: 4, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' }, scenes: [{ id: 's', name: 'A', start: 0, duration: 4, layers }], assets: [], comps }, null, 1));
  const v = sh(['validate', dir]);
  console.log(`## ${name}\n  validate: ${v.split('\n').slice(0, 3).join(' / ').slice(0, 400)}`);
  if (!v.startsWith('ERRO') && S) console.log('  stills: ' + sh(['stills', dir, `${S}/pc-${name}.png`, '--times', '0.3,1.2,2.5,3.8', '--columns', '4', '--width', '300']).slice(0, 200));
}
