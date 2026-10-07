/**
 * Example: a 5 s 9:16 hook — "ERRO 404" breaks up in two glitch hits (fx.glitch effect on the text + the fx.glitch
 * procedural overlay on the same moments), then resolves into a clean title.
 *   node bin/motionlabs.mjs run examples/glitch-demo/build.ts [out-dir]
 * Then: node bin/motionlabs.mjs lint <out-dir> · stills <out-dir> · render <out-dir>
 */
import path from 'node:path';
import { createProject, ease, frameSize, fx, kf, layer, motion, project, scene, textAnim, writeProject } from '../../src/node';

const dir = path.resolve(process.argv[2] ?? 'examples/out/glitch-demo.motion');
const { width: W, height: H } = frameSize('9:16');
const full = { x: W / 2, y: H / 2, width: W, height: H };

// the error card lives 0.15–2.35 s; its two hits are in layer time (effects and procedurals both use layer time)
const ERR_START = 0.15;
const HITS = [0.55, 1.5];
const ERR_END = 2.35;

const error = layer.text('ERRO 404', {
  name: 'erro', x: W / 2, y: 860, size: 200, font: 'Anton', color: '#FFFFFF', start: ERR_START, duration: ERR_END - ERR_START,
  animate: textAnim.pop({ stagger: 0.03 }),
  effects: [fx.glitch({ times: HITS, duration: 0.24, amount: 0.12, rgbSplit: 18, slices: 8, seed: 4 })],
  // a last, harder break as it leaves
  keys: { ...motion.fadeOut(ERR_END - ERR_START - 0.18, 0.18), scaleX: [kf(1.9, 1, ease.expoIn), kf(2.2, 1.25)] },
});
const sub = layer.text('página não encontrada', {
  name: 'erro · legenda', x: W / 2, y: 1030, size: 46, weight: 600, font: 'JetBrains Mono', color: '#FF5C7A',
  start: ERR_START + 0.25, duration: ERR_END - ERR_START - 0.25,
  effects: [fx.glitch({ times: HITS.map((t) => t - 0.25), duration: 0.24, amount: 0.08, rgbSplit: 10, seed: 9 })],
  keys: { ...motion.fadeIn(0, 0.2), ...motion.fadeOut(ERR_END - ERR_START - 0.25 - 0.18, 0.18) },
});

// the resolve: a clean title and a support line, no glitch
const title = layer.text('Seu site\nnão cai mais.', {
  name: 'título', x: W / 2, y: 900, size: 120, weight: 700, font: 'Space Grotesk', color: '#FFFFFF', lineHeight: 1.05,
  start: ERR_END - 0.05, animate: textAnim.rise({ stagger: 0.025 }),
});
const line = layer.text('monitoramento 24/7 · alerta em 30 s', {
  name: 'apoio', x: W / 2, y: 1150, size: 44, weight: 500, font: 'Inter', color: '#B9C2FF', start: ERR_END + 0.3,
  keys: { ...motion.fadeIn(0, 0.35), y: [kf(0, 1180, ease.expoOut), kf(0.5, 1150)] },
});

const hook = scene('Hook', 5, [
  layer.procedural('bg.gradient-noise', { name: 'fundo', ...full, params: { colors: ['#1A0710', '#0B1026'], angle: 120 } }),
  error,
  sub,
  title,
  line,
  // finishing on top: glitch artifacts on the same hits (absolute time = ERR_START + hit), then grain over everything
  layer.procedural('fx.glitch', {
    name: 'glitch · artefatos', ...full, blend: 'screen', start: ERR_START, duration: ERR_END - ERR_START,
    params: { times: HITS, every: 0, duration: 0.24, intensity: 0.9 },
  }),
  layer.procedural('texture.grain', { name: 'grão', ...full, blend: 'overlay', params: { amount: 0.26 } }),
]);

createProject(dir, { name: 'Glitch 404', aspect: '9:16', overwrite: true });
const p = project({ name: 'Glitch 404', aspect: '9:16', background: '#0B1026', scenes: [hook] });
writeProject(dir, p);
console.log(`ok: ${dir} (${p.settings.durationSec}s, ${hook.layers.length} camadas)`);
