// QA: camada de vídeo — grade de casos de borda em projects/qa-video.motion (assets já importados).
// Cada célula mostra o relógio (testsrc: contador de segundos) ou outro vídeo; legenda com o esperado.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [png] = process.argv.slice(2);
const DIR = 'projects/qa-video.motion';
const p = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
const id = (n) => p.assets.find((a) => a.originalName === n).id;
const base = { visible: true, locked: false, start: 0, duration: 4, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const W = 320, H = 240, cols = 3;
const cells = [
  ['rate 1', { assetId: id('relogio.mp4') }],
  ['rate 8 (sem loop)', { assetId: id('relogio.mp4'), playbackRate: 8 }],
  ['rate 0.1', { assetId: id('relogio.mp4'), playbackRate: 0.1 }],
  ['trimIn 3.9 (perto do fim)', { assetId: id('relogio.mp4'), trimIn: 3.9 }],
  ['loop + trimIn 3', { assetId: id('relogio.mp4'), trimIn: 3, loop: true }],
  ['remap 0→100 s', { assetId: id('relogio.mp4') }, { 'props.time': [{ id: 'r0', time: 0, value: 0, easing: { type: 'linear' } }, { id: 'r1', time: 4, value: 100, easing: { type: 'linear' } }] }],
  ['rotacionado (meta 90°)', { assetId: id('rotacionado.mp4'), w: 640, h: 360 }],
  ['vfr', { assetId: id('vfr.mp4') }],
  ['webm alfa sobre verde', { assetId: id('alfa.webm'), w: 240, h: 240 }],
  ['5 min trimIn 290 loop', { assetId: id('longo5min.mp4'), trimIn: 290, loop: true }],
  ['mesmo vídeo A', { assetId: id('relogio.mp4') }],
  ['mesmo vídeo B trim 2', { assetId: id('relogio.mp4'), trimIn: 2 }],
];
const layers = [];
cells.forEach(([label, v, keys], i) => {
  const x = 180 + (i % cols) * 360, y = 200 + Math.floor(i / cols) * 400;
  const { w = W, h = H, ...props } = v;
  if (label.startsWith('webm')) layers.push({ ...base, id: `bg${i}`, name: 'verde', type: 'shape', x, y, props: { shape: 'rect', width: 300, height: 300, color: '#2E7D32', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } });
  layers.push({ ...base, id: `v${i}`, name: label, type: 'video', x, y, keyframes: keys || {}, props: { width: w * (W / Math.max(w, W)), height: h * (W / Math.max(w, W)), trimIn: 0, playbackRate: 1, loop: false, volume: 1, muted: false, time: 0, ...props } });
  layers.push({ ...base, id: `t${i}`, name: `rótulo ${i}`, type: 'text', x, y: y + 150, props: { content: label, fontFamily: 'Inter', fontSize: 26, fontWeight: 700, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' } });
});
// vídeo dentro de uma comp
p.comps = [{ id: 'cv', name: 'comp com vídeo', width: 400, height: 300, duration: 4, layers: [{ ...base, id: 'cvv', name: 'vid', type: 'video', x: 200, y: 150, props: { assetId: id('relogio.mp4'), width: 320, height: 240, trimIn: 0, playbackRate: 1, loop: false, volume: 1, muted: false, time: 0 } }] }];
layers.push({ ...base, id: 'comp', name: 'comp', type: 'comp', x: 540, y: 1780, props: { compId: 'cv', width: 400, height: 300, time: 0, speed: 1, loop: false } });
p.scenes = [{ id: 's', name: 'A', start: 0, duration: 4, layers }];
p.settings.durationSec = 4;
writeFileSync(`${DIR}/project.json`, JSON.stringify(p, null, 1));
const sh = (args) => { try { return execFileSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }).trim(); } catch (e) { return 'ERRO: ' + ((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 4).join(' / '); } };
console.log('validate:', sh(['validate', DIR]).split('\n')[0]);
console.log('lint:', sh(['lint', DIR]).split('\n')[0]);
if (png) console.log('stills:', sh(['stills', DIR, png, '--times', '0.2,1.2,2.5,3.9', '--columns', '2', '--width', '540']));
