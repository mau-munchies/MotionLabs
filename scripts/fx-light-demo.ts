/**
 * Light & VFX demo (v1.1, 16:9): the `edgeGlow` neon panel with a `sheen` sweeping its title, a `bloom` that makes the
 * bright parts glow (no stacked blurred circles), and three lights mixed with the linear `add` blend.
 * Fixed project of the pixel regression (scripts/regress.ts).
 *   node bin/motionlabs.mjs run scripts/fx-light-demo.ts [out-dir] [--no-render]
 */
import path from 'node:path';
import { createProject, ease, fx, kf, layer, project, renderVideo, scene, stopEngine, textAnim, writeProject } from '../src/node';

const dir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'projects/fx-light-demo.motion');
const render = !process.argv.includes('--no-render');
const W = 1920;
const H = 1080;
const BG = '#07080C';
const CYAN = '#3EC5FF';
const VIOLET = '#8E6CFF';

// 1 — neon: a dark panel whose edge lights up (cyan → violet), the title gets a sheen
const neon = scene('Neon', 3, [
  layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: BG }),
  layer.rect({
    name: 'Painel', x: W / 2, y: H / 2, width: 1100, height: 440, radius: 64, color: '#11131A',
    effects: [fx.edgeGlow({ name: 'neon', color: CYAN, color2: VIOLET, width: 36, intensity: 0, inner: 0.3, outer: 1.1 })],
    keys: { 'effects.neon.intensity': [kf(0.2, 0, ease.expoOut), kf(0.9, 1.2)], scale: [kf(0, 0.94, ease.expoOut), kf(0.7, 1, ease.inOut), kf(3, 1.05)] },
  }),
  layer.text('Luz de verdade', {
    // a light blue title: a sheen is light ADDED, so on pure white it has nothing left to brighten
    name: 'Título', x: W / 2, y: H / 2, size: 120, weight: 800, color: '#8FA2FF', animate: textAnim.rise({ delay: 0.3, stagger: 0.03 }),
    effects: [fx.sheen({ name: 'brilho', at: 1.3, duration: 0.9, width: 160, intensity: 1.4 })],
    keys: { scale: [kf(0.7, 1, ease.inOut), kf(3, 1.05)] },
  }),
  // the title settles at ~1 s: the line under it arrives right after, so the opening never sits still (hook-static)
  layer.text('bloom · glow · sheen', {
    name: 'Apoio', x: W / 2, y: H / 2 + 135, size: 84, weight: 700, color: '#C9D2FF', animate: textAnim.words({ delay: 1.0, stagger: 0.1 }),
  }),
]);

// 2 — bloom: a sun and a word bright enough to bleed light, the bloom rising
const glow = scene('Bloom', 3, [
  layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: BG }),
  layer.ellipse({
    name: 'Sol', x: 640, y: H / 2, width: 300, height: 300, color: '#FF6A10',
    effects: [fx.bloom({ name: 'luz', threshold: 0.15, intensity: 0, radius: 180, scales: 5 })],
    keys: { 'effects.luz.intensity': [kf(0.1, 0, ease.out), kf(1.1, 2.4), kf(2.0, 1.8, ease.inOut), kf(2.9, 2.8)], scale: [kf(0, 0.9, ease.inOut), kf(3, 1.12)] },
  }),
  layer.text('BLOOM', {
    name: 'Palavra', x: 1250, y: H / 2, size: 200, weight: 900, color: '#FFFFFF',
    effects: [fx.bloom({ name: 'luz', threshold: 0.5, intensity: 0.6, radius: 90, scales: 4, color: VIOLET })],
    keys: { 'effects.luz.intensity': [kf(0.6, 0.6, ease.inOut), kf(1.6, 1.6), kf(2.6, 0.8)], x: [kf(0, 1300, ease.expoOut), kf(3, 1220)] },
  }),
]);

// 3 — three lights added in linear light (white where all meet), a sheen on the pill under them
const lights = scene('Adição', 3, [
  layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: BG }),
  ...([['Vermelho', '#FF2A2A', -150, -80], ['Verde', '#2AFF5A', 150, -80], ['Azul', '#2A6BFF', 0, 170]] as const).map(([name, color, dx, dy], i) =>
    layer.ellipse({
      name, x: W / 2 + dx, y: H / 2 - 60 + dy, width: 460, height: 460, color, blend: 'add',
      // the lights slide together: where they overlap the colors add up (white in the middle)
      keys: { scale: [kf(0.1 + i * 0.15, 0, ease.expoOut), kf(0.8 + i * 0.15, 1)], x: [kf(0.9, W / 2 + dx * 1.3, ease.inOut), kf(2.9, W / 2 + dx * 0.75)],
        y: [kf(0.9, H / 2 - 60 + dy * 1.3, ease.inOut), kf(2.9, H / 2 - 60 + dy * 0.75)] },
    })),
  layer.rect({
    name: 'Pílula', x: W / 2, y: 930, width: 520, height: 110, radius: 55, color: '#1C1E24',
    effects: [fx.edgeGlow({ color: CYAN, width: 18, intensity: 0.9, inner: 0.2 }), fx.sheen({ name: 'brilho', at: 1.4, duration: 0.8, angle: 0, width: 120 })],
  }),
]);

const p = project({ name: 'Luz e VFX', aspect: '16:9', fps: 30, background: BG, scenes: [neon, glow, lights] });
createProject(dir, { name: p.name, aspect: '16:9', overwrite: true });
writeProject(dir, p);
console.log(`projeto → ${dir}`);
if (render) {
  const out = await renderVideo(dir, path.join(dir, 'exports', 'fx-light-demo.mp4'));
  console.log(`vídeo → ${out.outPath}`);
  await stopEngine();
}
