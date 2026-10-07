/**
 * Visual check of the built-in component library (9:16), including stretched instances (2× duration must keep the
 * entrance and exit timing and only slow the middle).
 *   node bin/motionlabs.mjs run scripts/components-library-demo.ts [out-dir]
 *   node bin/motionlabs.mjs stills projects/components-library.motion <png> --every 0.5
 */
import path from 'node:path';
import { createProject, layer, project, scene, writeProject } from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'projects/components-library.motion');
const BG = '#101826';
const label = (text: string, y: number, x = 540) => layer.text(text, { x, y, size: 30, weight: 700, color: '#8A93A6' });
const c = (ref: string, o: Parameters<typeof layer.component>[1] = {}) => layer.component(ref, o);

createProject(dir, { name: 'Biblioteca de componentes', aspect: '9:16', overwrite: true });

const scenes = [
  scene('Interface', 4, [
    label('cta-button', 70), c('cta-button', { x: 540, y: 300, scale: 0.9 }),
    label('toggle-switch', 560), c('toggle-switch', { x: 540, y: 690, duration: 2.6 }),
    label('progress-bar', 900), c('progress-bar', { x: 540, y: 1030 }),
    label('loader · ring / dots / bar', 1230),
    c('loader', { x: 200, y: 1480, scale: 0.55, params: { style: 'ring' } }),
    c('loader', { x: 540, y: 1480, scale: 0.55, params: { style: 'dots', label: 'Gerando…' } }),
    c('loader', { x: 880, y: 1480, scale: 0.55, params: { style: 'bar', label: 'Enviando' } }),
  ]),
  scene('Avisos e selos', 4, [
    label('toast', 70), c('toast', { x: 540, y: 220, scale: 0.95 }),
    label('ios-notification', 420), c('ios-notification', { x: 540, y: 600, scale: 0.95, duration: 3.6 }),
    label('sticker-badge', 900, 270), c('sticker-badge', { x: 270, y: 1200, scale: 0.8 }),
    label('price-tag', 900, 790), c('price-tag', { x: 790, y: 1200, scale: 0.6 }),
    label('countdown (3)', 1480), c('countdown', { x: 540, y: 1700, scale: 0.4, params: { from: 3 }, duration: 4 }),
  ]),
  scene('Mídia', 4.5, [
    label('phone-frame (sem imagem: placeholder)', 60), c('phone-frame', { x: 540, y: 960, scale: 0.85 }),
  ]),
  scene('Antes/depois e logo', 4.5, [
    label('before-after', 60), c('before-after', { x: 540, y: 520, scale: 0.68 }),
    label('logo-sting', 1000), c('logo-sting', { x: 540, y: 1440, scale: 0.78 }),
  ]),
  scene('Social', 4.5, [
    label('review-card', 70), c('review-card', { x: 540, y: 400, scale: 1 }),
    label('ticker', 780), c('ticker', { x: 540, y: 920 }),
    label('captions · karaoke', 1200), c('captions', { x: 540, y: 1460, scale: 0.95 }),
  ]),
  scene('Legendas · estilos', 4.2, [
    ...(['pop', 'box', 'typewriter', 'minimal'] as const).flatMap((style, i) => [
      label(`captions · ${style}`, 120 + i * 450),
      c('captions', { x: 540, y: 300 + i * 450, scale: 0.7, params: { style, text: 'Cada palavra no tempo certo, do jeito que o vídeo pede.' } }),
    ]),
  ]),
  scene('Listas', 4.5, [
    label('comparison', 60), c('comparison', { x: 540, y: 560, scale: 0.82 }),
    label('timeline', 1080), c('timeline', { x: 540, y: 1480, scale: 0.55 }),
  ]),
  scene('Cursor e contagem', 6.2, [
    layer.rect({ x: 540, y: 960, width: 900, height: 1500, radius: 60, color: '#1B2640' }),
    label('demo-cursor (sobre uma tela)', 140),
    layer.rect({ x: 324, y: 614, width: 400, height: 110, radius: 30, color: '#2A3550' }),
    layer.rect({ x: 778, y: 883, width: 400, height: 110, radius: 30, color: '#2A3550' }),
    layer.rect({ x: 540, y: 1498, width: 600, height: 130, radius: 65, color: '#FF7A45' }),
    c('demo-cursor', { x: 540, y: 960, duration: 6.2 }),
    c('countdown', { x: 540, y: 1150, scale: 0.35, start: 0, duration: 6.2 }),
  ]),
  scene('Esticados (1× vs 2×)', 8, [
    label('lower-third 1× (4 s)', 80), c('lower-third', { x: 540, y: 260, scale: 1, duration: 4 }),
    label('lower-third 2× (8 s): entrada e saída iguais, meio mais longo', 480), c('lower-third', { x: 540, y: 660, scale: 1, duration: 8 }),
    label('toast 1× (3 s)', 900), c('toast', { x: 540, y: 1040, scale: 0.9, duration: 3 }),
    label('toast 2× (6 s)', 1250), c('toast', { x: 540, y: 1390, scale: 0.9, duration: 6 }),
    label('sticker-badge 2× (6 s)', 1590), c('sticker-badge', { x: 540, y: 1760, scale: 0.4, duration: 6 }),
  ]),
];

const p = project({ name: 'Biblioteca de componentes', aspect: '9:16', background: BG, scenes });
writeProject(dir, p);
console.log(`ok: ${dir} (${scenes.length} cenas, ${p.settings.durationSec}s)`);
