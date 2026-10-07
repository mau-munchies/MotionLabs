// QA: componentes ruins em project.components e instâncias-limite → validate + stills (com timeout).
// Uso: node scripts/qa/component-bad.mjs <pastaSaidaPng> [soCaso]
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [S, only] = process.argv.slice(2);
const base = { visible: true, locked: false, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const inst = (ref, o = {}) => ({ id: 'i1', name: ref, type: 'component', ...base, start: 0, duration: 3, x: 540, y: 960, props: { ref, params: {}, width: 600, height: 300, ...o.props }, ...o.layer });
const rect = (o = {}) => ({ id: 'r', name: 'r', type: 'shape', x: 300, y: 150, props: { shape: 'rect', width: 500, height: 200, color: '#E8643A', cornerRadius: 20, strokeColor: '#000000', strokeWidth: 0 }, ...o });
const text = (content, o = {}) => ({ id: 't', name: 't', type: 'text', x: 300, y: 150, props: { content, fontFamily: 'Inter', fontSize: 60, fontWeight: 700, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' }, ...o });
const def = (name, layers, o = {}) => ({ name, width: 600, height: 300, duration: 2, protectIn: 0.5, protectOut: 0.5, params: { titulo: { type: 'string', default: 'Olá' }, cor: { type: 'color', default: '#3A5FA8' } }, layers, ...o });
// movimento de entrada nos primeiros 0.5 s e de saída nos últimos 0.5 s (para checar protectIn/Out ao esticar)
const mover = rect({ keyframes: { x: [{ id: 'a', time: 0, value: -300, easing: { type: 'linear' } }, { id: 'b', time: 0.5, value: 300, easing: { type: 'linear' } }, { id: 'c', time: 1.5, value: 300, easing: { type: 'linear' } }, { id: 'd', time: 2, value: 900, easing: { type: 'linear' } }] } });
const cases = {
  'ok baseline': { components: [def('qa.card', [rect({ props: { ...rect().props, color: '{{params.cor}}' } }), text('{{params.titulo}} mundo')])], layer: inst('qa.card', { props: { params: { titulo: 'Oi', cor: '#7FD6B5' } } }) },
  'placeholder não declarado': { components: [def('qa.card', [text('{{params.naoexiste}}')])], layer: inst('qa.card') },
  'placeholder malformado': { components: [def('qa.card', [text('{{ params.titulo }'), rect({ props: { ...rect().props, color: '{{params.cor' } })])], layer: inst('qa.card') },
  'param com hífen': { components: [def('qa.card', [rect({ props: { ...rect().props, color: '{{params.cor-1}}' } })], { params: { 'cor-1': { type: 'color', default: '#f00' } } })], layer: inst('qa.card') },
  'placeholder tipo errado (string em x)': { components: [def('qa.card', [rect({ x: '{{params.titulo}}' })])], layer: inst('qa.card') },
  'auto-recursão': { components: [def('qa.loop', [rect(), { id: 'c', name: 'eu', type: 'component', x: 300, y: 150, props: { ref: 'qa.loop', params: {}, width: 300, height: 150 } }])], layer: inst('qa.loop') },
  'recursão mútua A→B→A': { components: [def('qa.a', [{ id: 'c', name: 'b', type: 'component', x: 300, y: 150, props: { ref: 'qa.b', params: {}, width: 300, height: 150 } }]), def('qa.b', [rect(), { id: 'c', name: 'a', type: 'component', x: 300, y: 150, props: { ref: 'qa.a', params: {}, width: 300, height: 150 } }])], layer: inst('qa.a') },
  'link para fora do template': { components: [def('qa.card', [rect({ expressions: { x: { type: 'link', layer: 'fundo_da_cena', prop: 'x' } } })])], layer: inst('qa.card') },
  'parent ciclo no template': { components: [def('qa.card', [rect({ id: 'p1', parent: 'p2' }), rect({ id: 'p2', parent: 'p1' })])], layer: inst('qa.card') },
  'template vazio': { components: [def('qa.card', [])], layer: inst('qa.card') },
  'protect > duração': { components: [def('qa.card', [mover], { protectIn: 5, protectOut: 5 })], layer: inst('qa.card') },
  'param de instância tipo errado': { components: [def('qa.card', [text('{{params.titulo}}')])], layer: inst('qa.card', { props: { params: { titulo: 42, cor: 'azul' } } }) },
  'ref inexistente': { layer: inst('nao.existe') },
  'esticado 2s→10s (protect 0.5/0.5)': { components: [def('qa.card', [mover])], layer: inst('qa.card', { layer: { duration: 10 } }), times: '0.25,0.5,5,9.5,9.75' },
  'espremido 2s→0.6s': { components: [def('qa.card', [mover])], layer: inst('qa.card', { layer: { duration: 0.6 } }), times: '0.1,0.3,0.5' },
};
const run = (args, timeout) => { const t0 = Date.now(); try { const o = execFileSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout }); return `exit0 ${Date.now() - t0}ms: ${o.trim().split('\n')[0]}`; } catch (e) { return `exit${e.status ?? 'KILLED'} ${Date.now() - t0}ms: ${((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 3).join(' / ').slice(0, 400)}`; } };
for (const [name, c] of Object.entries(cases)) {
  if (only && name !== only) continue;
  const slug = name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '');
  const dur = c.layer.duration;
  const p = { version: 1, name: 'qa comp', settings: { durationSec: dur, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' },
    scenes: [{ id: 'sc', name: 'A', start: 0, duration: dur, layers: [{ ...rect({ id: 'fundo_da_cena', name: 'fundo', x: 540, y: 1700 }), ...base, start: 0, duration: dur }, c.layer] }],
    assets: [], ...(c.components ? { components: c.components } : {}) };
  const dir = `projects/qa-comp-${slug}.motion`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
  console.log(`## ${name}\n  validate: ${run(['validate', dir], 60000)}`);
  if (S) console.log(`  stills:   ${run(['stills', dir, `${S}/comp-${slug}.png`, '--times', c.times || '0.25,1,2', '--width', '270'], 90000)}`);
}
