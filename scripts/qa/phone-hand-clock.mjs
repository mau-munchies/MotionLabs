// QA: phone-hand (lados, tons de pele, manga, polegar, still), countdown mode 'clock' (válido e inválido) e chart.bars labelSize.
// Gera projects/qa-phonehand*.motion / qa-clock*.motion, valida e renderiza folhas. Uso: node scripts/qa/phone-hand-clock.mjs <saida>
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [S] = process.argv.slice(2);
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const base = { visible: true, locked: false, start: 0, duration: 4, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const comp = (id, ref, x, y, params, w, h, extra = {}) => ({ ...base, id, name: id, type: 'component', x, y, props: { ref, params, width: w, height: h }, ...extra });
const label = (id, x, y, t) => ({ ...base, id: `l-${id}`, name: `l-${id}`, type: 'text', x, y, props: { content: t, fontFamily: 'Inter', fontSize: 30, fontWeight: 700, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' } });
const grid = (cells, cw, ch, cols) => cells.flatMap(([id, ref, params], i) => { const x = cw / 2 + (i % cols) * cw, y = ch / 2 + Math.floor(i / cols) * ch; return [comp(id, ref, x, y, params, cw * 0.95, ch * 0.9), label(id, x, y + ch * 0.47, id)]; });
const projects = {
  phonehand: { w: 1080, h: 1920, dur: 4, layers: grid([
    ['direita', 'phone-hand', {}], ['esquerda', 'phone-hand', { side: 'left' }], ['pele-escura', 'phone-hand', { skin: '#5A3825', sleeve: '#222222' }],
    ['pele-clara', 'phone-hand', { skin: '#F3D1B5', sleeve: '#E8643A' }], ['polegar-recolhido', 'phone-hand', { thumb: 0 }], ['still', 'phone-hand', { still: true }],
  ], 540, 640, 2) },
  'phonehand-ruim': { w: 1080, h: 1920, dur: 4, layers: [comp('x', 'phone-hand', 540, 960, { side: 'cima', skin: 'azul', thumb: 5 }, 1080, 1920)] },
  clock: { w: 1080, h: 1920, dur: 6, layers: grid([
    ['dd-hh-mm-ss', 'countdown', { mode: 'clock', clock: '02:14:30:05' }], ['hh-mm-ss', 'countdown', { mode: 'clock', clock: '01:00:03' }],
    ['perto-de-zero', 'countdown', { mode: 'clock', clock: '00:00:00:03' }], ['zero', 'countdown', { mode: 'clock', clock: '00:00:00:00' }],
    ['numeros', 'countdown', {}], ['so-segundos-90', 'countdown', { mode: 'clock', clock: '90' }],
  ], 540, 640, 2) },
  'clock-ruim': { w: 1080, h: 1920, dur: 6, layers: grid([['impossivel', 'countdown', { mode: 'clock', clock: '99:99:99:99' }], ['lixo', 'countdown', { mode: 'clock', clock: 'abc' }]], 540, 960, 2) },
  'chart-labelsize': { w: 1080, h: 1920, dur: 3, layers: [0, 24, 60, 200].map((ls, i) => ({ ...base, duration: 3, id: `c${i}`, name: `labelSize ${ls}`, type: 'procedural', x: 540, y: 240 + i * 460, props: { fn: 'chart.bars', seed: 1, width: 900, height: 400, params: { labels: 'Jan|Fev|Mar|Abr|Mai', showValues: true, labelSize: ls } } })) },
};
for (const [name, p] of Object.entries(projects)) {
  const dir = `projects/qa-${name}.motion`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify({ version: 1, name, settings: { durationSec: p.dur, aspect: '9:16', width: p.w, height: p.h, fps: 30, background: '#10171c' }, scenes: [{ id: 's', name: 'A', start: 0, duration: p.dur, layers: p.layers.map((l) => ({ ...l, duration: p.dur })) }], assets: [] }, null, 1));
  const v = sh(['validate', dir]);
  console.log(`## ${name}\n   validate: ${v.out.split('\n').slice(0, 4).join(' / ').slice(0, 400)}`);
  if (v.ok && S) { const t = p.dur === 6 ? '0.5,2,4,5.8' : '0.4,1.5,2.5,3.6'; console.log('   stills: ' + sh(['stills', dir, `${S}/${name}.png`, '--times', p.dur === 3 ? '2.5' : t, '--columns', p.dur === 3 ? '1' : '4', '--width', p.dur === 3 ? '540' : '360']).out.split('\n').slice(-1)[0].slice(0, 160)); }
}
