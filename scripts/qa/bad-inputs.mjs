// QA: gera projetos inválidos/limítrofes em projects/qa-bad-*.motion e roda `validate` em cada um.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = () => ({ version: 1, name: 'qa', settings: { durationSec: 2, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#ffffff' },
  scenes: [{ id: 'sc1', name: 'A', start: 0, duration: 2, layers: [] }], assets: [] });
const L = (o) => ({ id: 'a', name: 'a', type: 'shape', visible: true, locked: false, start: 0, duration: 2, x: 540, y: 960, anchorX: .5, anchorY: .5,
  scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, props: { shape: 'rect', width: 100, height: 100, color: '#ff0000', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 }, ...o });
const k = (t, v, e = { type: 'linear' }) => ({ id: 'k' + t + Math.random().toString(36).slice(2, 5), time: t, value: v, easing: e });
const cases = {
  'parent-cycle': [L({ id: 'a', parent: 'b' }), L({ id: 'b', parent: 'a' })],
  'parent-self': [L({ id: 'a', parent: 'a' })],
  'link-cycle': [L({ id: 'a', expressions: { x: { type: 'link', layer: 'b', prop: 'x' } } }), L({ id: 'b', expressions: { x: { type: 'link', layer: 'a', prop: 'x' } } })],
  'link-self': [L({ id: 'a', expressions: { x: { type: 'link', layer: 'a', prop: 'y' } } })],
  'link-cross-prop-cycle': [L({ id: 'a', expressions: { x: { type: 'link', layer: 'b', prop: 'y' } } }), L({ id: 'b', expressions: { y: { type: 'link', layer: 'a', prop: 'x' } } })],
  'link-missing-layer': [L({ id: 'a', expressions: { x: { type: 'link', layer: 'zzz', prop: 'x' } } })],
  'link-bad-prop': [L({ id: 'a', expressions: { x: { type: 'link', layer: 'b', prop: 'props.naoexiste' } } }), L({ id: 'b' })],
  'bad-path': [L({ keyframes: { 'props.naoexiste': [k(0, 1), k(1, 2)] } })],
  'animate-start': [L({ keyframes: { start: [k(0, 1), k(1, 2)] } })],
  'color-as-number': [L({ keyframes: { color: [k(0, 5), k(1, 6)] } })],
  'number-as-color': [L({ keyframes: { x: [k(0, '#ff0000'), k(1, '#00ff00')] } })],
  'wiggle-on-color': [L({ expressions: { color: { type: 'wiggle', freq: 1, amp: 5 } } })],
  'loop-one-key': [L({ keyframes: { x: [k(0, 1)] }, expressions: { x: { type: 'loop', mode: 'cycle' } } })],
  'same-time-keys': [L({ keyframes: { x: [k(0, 100), k(0, 500), k(1, 900)] } })],
  'nan-value': [L({ x: 'NaN' })],
  'inf-scale': [L({ scale: 1e308 * 10 })],
  'negative-duration': [L({ duration: -1 })],
  'zero-duration': [L({ duration: 0 })],
  'odd-width': null,
  'motionpath-plus-xkeys': [L({ keyframes: { x: [k(0, 1), k(1, 2)] }, motionPath: { autoOrient: false, points: [{ id: 'p0', time: 0, x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, easing: { type: 'linear' } }, { id: 'p1', time: 1, x: 100, y: 100, inX: 0, inY: 0, outX: 0, outY: 0, easing: { type: 'linear' } }] } })],
  'motionpath-one-point': [L({ motionPath: { autoOrient: true, points: [{ id: 'p0', time: 0, x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, easing: { type: 'linear' } }] } })],
  'loop-on-motionpath': [L({ expressions: { x: { type: 'loop', mode: 'cycle' } }, motionPath: { autoOrient: false, points: [{ id: 'p0', time: 0, x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, easing: { type: 'linear' } }, { id: 'p1', time: 1, x: 100, y: 100, inX: 0, inY: 0, outX: 0, outY: 0, easing: { type: 'linear' } }] } })],
  'bad-blend': [L({ blendMode: 'foo' })],
  'dup-layer-ids': [L({ id: 'a' }), L({ id: 'a' })],
  'vector-dup-names': [L({ type: 'vector', props: { items: [{ type: 'ellipse', name: 'x', width: 10, height: 10 }, { type: 'rect', name: 'x', width: 10, height: 10 }, { type: 'fill', name: 'f', color: '#000' }] } })],
  'vector-dot-name': [L({ type: 'vector', props: { items: [{ type: 'ellipse', name: 'a.b', width: 10, height: 10 }, { type: 'fill', name: 'f', color: '#000' }] } })],
  'vector-bad-kpath': [L({ type: 'vector', props: { items: [{ type: 'ellipse', name: 'c', width: 10, height: 10 }, { type: 'fill', name: 'f', color: '#000' }] }, keyframes: { 'props.items.zz.width': [k(0, 1), k(1, 2)] } })],
  'vector-unknown-item': [L({ type: 'vector', props: { items: [{ type: 'blob', name: 'c' }] } })],
  'vector-empty-path': [L({ type: 'vector', props: { items: [{ type: 'path', name: 'p', paths: [] }, { type: 'fill', name: 'f', color: '#000' }] } })],
  'repeater-huge': [L({ type: 'vector', props: { items: [{ type: 'ellipse', name: 'c', width: 10, height: 10 }, { type: 'fill', name: 'f', color: '#000' }, { type: 'repeater', name: 'r', copies: 1e9 }] } })],
  'bad-color': [L({ props: { shape: 'rect', width: 100, height: 100, color: 'red', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } })],
};
let out = [];
for (const [name, layers] of Object.entries(cases)) {
  const p = base();
  if (name === 'odd-width') p.settings.width = 1081; else p.scenes[0].layers = layers;
  const dir = `projects/qa-bad-${name}.motion`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
  let r;
  try { r = 'EXIT0: ' + execFileSync('node', ['bin/motionlabs.mjs', 'validate', dir], { encoding: 'utf8', stdio: 'pipe', timeout: 60000 }); }
  catch (e) { r = `EXIT${e.status}: ` + (e.stdout || '') + (e.stderr || ''); }
  out.push(`### ${name}\n${r.trim().split('\n').slice(0, 6).join('\n')}`);
}
console.log(out.join('\n'));
