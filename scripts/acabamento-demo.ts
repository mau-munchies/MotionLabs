/**
 * Review project for the "finishing" procedurals over a real scene (9:16): a digital look (gradient background, light
 * leaks, glitch on the title hits, film grain), a print look (warm gradient, paper, halftone, soft grain) and the
 * digital scene again WITHOUT finishing, for an A/B. Writes the project only; render it to review:
 *   node bin/motionlabs.mjs run scripts/acabamento-demo.ts [out-dir]
 *   node bin/motionlabs.mjs stills examples/projects/acabamento-demo.motion <folha.png> --every 0.5
 */
import path from 'node:path';
import { createProject, ease, kf, layer, motion, project, scene, textAnim, v, writeProject } from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'examples/projects/acabamento-demo.motion');
const W = 1080;
const H = 1920;
const D = 4;
const full = { x: W / 2, y: H / 2, width: W, height: H };
const HITS = [0.9, 2.5]; // the title lands / the subtitle snaps in: the glitch hits on those frames

function digitalContent() {
  return [
    layer.vector([v.circle(330, { name: 'halo' }), v.fill('#7B5CFF', { name: 'cor', opacity: 0.35 })], { name: 'halo', x: W / 2, y: 820, keys: { scale: [kf(0, 0.6, ease.expoOut), kf(1.2, 1)] } }),
    layer.text('LANÇAMENTO', {
      name: 'título', x: W / 2, y: 820, size: 170, font: 'Anton', color: '#FFFFFF', start: HITS[0] - 0.35,
      animate: textAnim.rise({ stagger: 0.03 }),
      // a slow push-in keeps the scene alive after the title lands (pacing: the extras that enter later are small)
      keys: { scale: [kf(0.6, 1, ease.linear), kf(D - HITS[0] + 0.35, 1.07)] },
    }),
    layer.text('o novo app chega hoje', {
      name: 'apoio', x: W / 2, y: 1010, size: 54, weight: 600, font: 'Inter', color: '#CFC8FF', start: HITS[1] - 0.2,
      keys: { ...motion.fadeIn(0, 0.25), y: [kf(0, 1060, ease.expoOut), kf(0.4, 1010)] },
    }),
    layer.rect({ name: 'botão', x: W / 2, y: 1400, width: 520, height: 120, radius: 60, color: '#FFFFFF', start: 2.6, keys: motion.fadeIn(0, 0.3) }),
    layer.text('Baixar agora', { name: 'botão · texto', x: W / 2, y: 1400, size: 48, weight: 700, color: '#0B1026', start: 2.6, keys: motion.fadeIn(0, 0.3) }),
  ];
}

const background = (colors: string[], o: { type?: 'linear' | 'radial'; angle?: number; drift?: number } = {}) =>
  layer.procedural('bg.gradient-noise', { name: 'fundo', ...full, params: { colors, type: o.type ?? 'linear', angle: o.angle ?? 135, drift: o.drift ?? 0 } });

const digital = scene('Digital', D, [
  background(['#0B1026', '#2A1446', '#0E3B43'], { drift: 4 }),
  ...digitalContent(),
  // finishing: always the last layers, covering the frame
  layer.procedural('light.leaks', { name: 'luz', ...full, blend: 'screen', opacity: 0.7 }),
  layer.procedural('fx.glitch', { name: 'glitch', ...full, blend: 'screen', params: { times: HITS, every: 0 } }),
  layer.procedural('texture.grain', { name: 'grão', ...full, blend: 'overlay' }),
]);

const print = scene('Impresso', D, [
  background(['#F6E7CF', '#F2C9A0'], { type: 'radial' }),
  layer.vector([v.circle(260, { name: 'sol' }), v.fill('#E2552D', { name: 'cor' })], { name: 'sol', x: W / 2, y: 760, keys: { scale: [kf(0, 0.85, ease.expoOut), kf(1, 1)] } }),
  // a slow push-in keeps the print scene alive after the entrance
  layer.text('Verão', { name: 'título', x: W / 2, y: 1160, size: 200, weight: 900, font: 'Playfair Display', color: '#2B1B12', animate: textAnim.words(),
    keys: { scale: [kf(0, 1, ease.linear), kf(D, 1.08)] } }),
  layer.text('edição limitada · 2026', { name: 'apoio', x: W / 2, y: 1340, size: 52, font: 'DM Serif Display', color: '#5A3A28', start: 0.8, keys: motion.fadeIn(0, 0.5) }),
  layer.procedural('texture.paper', { name: 'papel', ...full, blend: 'multiply', opacity: 0.9 }),
  layer.procedural('texture.halftone-overlay', { name: 'retícula', ...full, blend: 'multiply' }),
  layer.procedural('texture.grain', { name: 'grão', ...full, blend: 'soft-light', params: { amount: 0.22 } }),
]);

// the same digital scene with no finishing at all, to compare
const raw = scene('Sem acabamento', D, [
  layer.rect({ name: 'fundo liso', ...full, color: '#1A1636' }),
  ...digitalContent(),
]);

createProject(dir, { name: 'Acabamento (revisão)', aspect: '9:16', overwrite: true });
const p = project({ name: 'Acabamento (revisão)', aspect: '9:16', background: '#0B1026', scenes: [digital, print, raw] });
writeProject(dir, p);
console.log(`ok: ${dir} — ${p.scenes.map((s) => `${s.name} (${s.layers.length} camadas)`).join(' · ')}`);
