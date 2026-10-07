// QA: grade de camadas vetoriais com valores extremos → validate + stills. Uso: node scripts/qa/vector-extremes.mjs <saida.png> [soCaso]
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [out, only] = process.argv.slice(2);
const k = (t, v) => ({ id: 'k' + t + '_' + Math.random().toString(36).slice(2, 6), time: t, value: v, easing: { type: 'linear' } });
const circ = (n = 'c', r = 60) => ({ type: 'ellipse', name: n, width: r * 2, height: r * 2 });
const fill = { type: 'fill', name: 'f', color: '#E8643A' };
const stroke = { type: 'stroke', name: 's', color: '#7FD6B5', width: 6 };
const sq = (n) => ({ vertices: [[-50, -50], [50, -50], [50, 50], [-50, 50]], inTangents: Array(4).fill([0, 0]), outTangents: Array(4).fill([0, 0]), closed: true, ...n });
const emptyPath = { vertices: [], inTangents: [], outTangents: [], closed: true };
let nested = { type: 'group', name: 'leaf', items: [circ('e', 40), fill] };
for (let i = 0; i < 30; i++) nested = { type: 'group', name: 'n' + i, rotation: 3, items: [nested] };
const cases = {
  'trim start>end': { items: [circ(), { type: 'trim', name: 't', start: 80, end: 20 }, stroke] },
  'trim offset 1e6 deg': { items: [circ(), { type: 'trim', name: 't', start: 0, end: 30, offset: 1e6 }, stroke] },
  'trim individual frac': { items: [circ('a', 30), { type: 'rect', name: 'b', width: 100, height: 60 }, { type: 'trim', name: 't', start: 10, end: 65, offset: 33.3, mode: 'individual' }, stroke] },
  'trim anim <0 >100': { items: [circ(), { type: 'trim', name: 't', start: 0, end: 50 }, stroke], keyframes: { 'props.items.t.end': [k(0, -50), k(4, 250)] } },
  'repeater offset 2.5 above': { items: [{ type: 'rect', name: 'r', width: 20, height: 60 }, fill, { type: 'repeater', name: 'rp', copies: 5, offset: 2.5, x: 25, scale: 0.9, startOpacity: 1, endOpacity: 0.2, composite: 'above' }] },
  'repeater copies 2.7 + anim neg': { items: [{ type: 'rect', name: 'r', width: 20, height: 60 }, fill, { type: 'repeater', name: 'rp', copies: 2.7, x: 30 }], keyframes: { 'props.items.rp.copies': [k(0, -5), k(4, 8.5)] } },
  'repeater scale neg': { items: [circ(), fill, { type: 'repeater', name: 'rp', copies: 6, scale: -1.2, rotation: 30 }] },
  'roundCorners 1e6': { items: [{ type: 'polystar', name: 'p', points: 5, outerRadius: 70, innerRadius: 30 }, { type: 'roundCorners', name: 'rc', radius: 1e6 }, fill] },
  'puckerBloat ±1000': { items: [{ type: 'rect', name: 'r', width: 100, height: 100 }, { type: 'puckerBloat', name: 'pb', amount: 1000 }, fill, { type: 'rect', name: 'r2', width: 60, height: 60 }, { type: 'puckerBloat', name: 'pb2', amount: -1000 }, stroke] },
  'twist 1e5': { items: [{ type: 'rect', name: 'r', width: 120, height: 40 }, { type: 'twist', name: 'tw', angle: 1e5 }, fill] },
  'zigZag ridges 1e5': { items: [circ(), { type: 'zigZag', name: 'z', size: 10, ridges: 1e5 }, stroke] },
  'zigZag ridges 0 neg size': { items: [circ(), { type: 'zigZag', name: 'z', size: -20, ridges: 0 }, stroke] },
  'wiggle detail 50 size 1e4': { items: [circ(), { type: 'wiggle', name: 'w', size: 1e4, detail: 50, speed: 100 }, stroke] },
  'polystar points 3.5': { items: [{ type: 'polystar', name: 'p', points: 3.5, outerRadius: 70, innerRadius: 30 }, fill] },
  'polystar points 1e6': { items: [{ type: 'polystar', name: 'p', points: 1e6, outerRadius: 70, innerRadius: 30 }, fill] },
  'polystar anim points <3': { items: [{ type: 'polystar', name: 'p', points: 5, outerRadius: 70, innerRadius: 30 }, fill], keyframes: { 'props.items.p.points': [k(0, 0), k(4, 10)] } },
  'path tangents mismatch': { items: [{ type: 'path', name: 'pa', paths: [sq({ inTangents: [[0, 0]], outTangents: [] })] }, fill] },
  'path 1 vertex closed': { items: [{ type: 'path', name: 'pa', paths: [{ vertices: [[0, 0]], inTangents: [[0, 0]], outTangents: [[0, 0]], closed: true }] }, stroke] },
  'path empty + trim + rc': { items: [{ type: 'path', name: 'pa', paths: [emptyPath] }, { type: 'trim', name: 't', end: 50 }, { type: 'roundCorners', name: 'rc', radius: 10 }, stroke] },
  'morph 0→N vertices': { items: [{ type: 'path', name: 'pa', paths: [sq()], keys: [{ id: 'a', time: 0, paths: [emptyPath] }, { id: 'b', time: 2, paths: [sq()] }] }, fill] },
  'morph same time keys': { items: [{ type: 'path', name: 'pa', paths: [sq()], keys: [{ id: 'a', time: 1, paths: [sq()] }, { id: 'b', time: 1, paths: [sq({ vertices: [[0, -60], [60, 0], [0, 60], [-60, 0]] })] }] }, fill] },
  'morph index 4→3': { items: [{ type: 'path', name: 'pa', morph: 'index', paths: [sq()], keys: [{ id: 'a', time: 0, paths: [sq()] }, { id: 'b', time: 2, paths: [{ vertices: [[0, -60], [60, 40], [-60, 40]], inTangents: Array(3).fill([0, 0]), outTangents: Array(3).fill([0, 0]), closed: true }] }] }, fill] },
  'dash zeros / huge': { items: [circ(), { ...stroke, dash: [0, 0] }, { type: 'rect', name: 'r', width: 80, height: 80 }, { ...stroke, name: 's2', dash: [1e9, 1], dashOffset: -1e9 }] },
  'gradient zero-len / r=0': { items: [{ type: 'rect', name: 'r', width: 100, height: 100 }, { type: 'fill', name: 'f', color: '#fff', gradient: { kind: 'linear', x1: 0, y1: 0, x2: 0, y2: 0, stops: [{ offset: 0, color: '#f00' }, { offset: 1, color: '#00f' }] } }, circ('c2', 30), { type: 'fill', name: 'f2', color: '#fff', gradient: { kind: 'radial', x1: 0, y1: 0, r: 0, stops: [{ offset: 0, color: '#ff0' }, { offset: 1, color: '#0f0' }] } }] },
  'gradient stops unordered/bad': { items: [{ type: 'rect', name: 'r', width: 120, height: 120 }, { type: 'fill', name: 'f', color: '#fff', gradient: { kind: 'linear', x1: -60, y1: 0, x2: 60, y2: 0, stops: [{ offset: 1, color: '#00f' }, { offset: 0, color: 'notacolor' }, { offset: 0.5, color: '#0f08' }] } }] },
  'group scale 0 + 30 nested': { items: [{ type: 'group', name: 'g0', scale: 0, items: [{ type: 'ellipse', name: 'e', width: 50, height: 50 }, { type: 'fill', name: 'f', color: '#fff' }] }, nested] },
};
const skip = (process.env.SKIP || '').split('|');
const entries = Object.entries(cases).filter(([n]) => (!only || n === only) && !skip.includes(n));
const cols = 4, cell = 270;
const layers = entries.map(([name, c], i) => ({ id: 'v' + i, name, type: 'vector', visible: true, locked: false, start: 0, duration: 4, x: cell / 2 + (i % cols) * cell, y: cell / 2 + Math.floor(i / cols) * cell,
  anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: c.keyframes || {}, props: { items: c.items } }));
const rows = Math.ceil(entries.length / cols);
const p = { version: 1, name: 'qa vector extremes', settings: { durationSec: 4, aspect: '9:16', width: cols * cell, height: rows * cell + ((rows * cell) % 2), fps: 30, background: '#10171c' },
  scenes: [{ id: 'sc', name: 'A', start: 0, duration: 4, layers }], assets: [] };
const dir = `projects/qa-vector-extremes${only ? '-one' : ''}.motion`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
const run = (args) => { const t = Date.now(); try { return `exit0 ${Date.now() - t}ms: ` + execFileSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 240000 }).trim(); } catch (e) { return `exit${e.status ?? 'TIMEOUT'} ${Date.now() - t}ms: ` + ((e.stdout || '') + (e.stderr || '')).trim().slice(0, 1500); } };
console.log(entries.map(([n], i) => `${i}:${n}`).join(' | '));
console.log('VALIDATE', run(['validate', dir]));
if (out) console.log('STILLS', run(['stills', dir, out, '--times', '0,1,2.2,3.9', '--columns', '4', '--width', String((cols * cell) / 2)]));
