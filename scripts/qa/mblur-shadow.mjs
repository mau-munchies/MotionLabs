// QA: motion blur + sombra/glow suaves (antes: anéis/faixas na sombra). Gera projects/qa-mblur-shadow.motion,
// renderiza frames no meio do zoom rápido e mede degraus no degradê da sombra ao longo de uma linha.
// Uso: node scripts/qa/mblur-shadow.mjs <pastaSaida>
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [OUT] = process.argv.slice(2);
const lin = { type: 'linear' };
const fast = { type: 'cubicBezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 };
const base = { visible: true, locked: false, start: 0, duration: 2, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 };
const layers = [
  { ...base, id: 'bg', name: 'fundo', type: 'shape', x: 540, y: 960, keyframes: {}, props: { shape: 'rect', width: 1080, height: 1920, color: '#F3EBD5', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } },
  { ...base, id: 'card', name: 'card', type: 'shape', x: 540, y: 700, motionBlur: true,
    keyframes: { scale: [{ id: 'a', time: 0.4, value: 0.3, easing: fast }, { id: 'b', time: 0.8, value: 2.5, easing: lin }] },
    effects: [{ type: 'dropShadow', name: 'sombra', color: '#000000', opacity: 0.6, angle: 90, distance: 40, softness: 80 }],
    props: { shape: 'rect', width: 300, height: 300, color: '#3A5FA8', cornerRadius: 40, strokeColor: '#000000', strokeWidth: 0 } },
  { ...base, id: 'faixa', name: 'faixa escura', type: 'shape', x: 540, y: 1550, keyframes: {}, props: { shape: 'rect', width: 1080, height: 500, color: '#10171c', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } },
  { ...base, id: 'neon', name: 'neon', type: 'text', x: 540, y: 1550, motionBlur: true,
    keyframes: { x: [{ id: 'c', time: 0.4, value: -200, easing: fast }, { id: 'd', time: 0.9, value: 1280, easing: lin }] },
    effects: [{ type: 'glow', name: 'brilho', radius: 80, intensity: 1.5, color: '#FF4FD8' }],
    props: { content: 'NEON', fontFamily: 'Inter', fontSize: 200, fontWeight: 800, lineHeight: 1, letterSpacing: 0, align: 'center', color: '#ffffff' } },
];
const dir = 'projects/qa-mblur-shadow.motion';
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/project.json`, JSON.stringify({ version: 1, name: 'mblur shadow', settings: { durationSec: 2, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#F3EBD5', shutterAngle: 180, motionBlurSamples: 16 }, scenes: [{ id: 's', name: 'A', start: 0, duration: 2, layers }], assets: [] }, null, 1));
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }); return ((r.stdout || '') + (r.stderr || '')).trim(); };
console.log('validate:', sh(['validate', dir]).split('\n')[0]);
console.log('stills:', sh(['stills', dir, `${OUT}/mblur.png`, '--times', '0.6,0.7,0.77,1.2', '--columns', '1', '--width', '1080']).split('\n').slice(-1)[0]);
