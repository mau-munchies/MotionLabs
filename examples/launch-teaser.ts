/**
 * Example: a 6-second 9:16 teaser built with the SDK.
 *   npx tsx examples/launch-teaser.ts [out-dir]
 * Then: npx motionlabs stills <out-dir>   and   npx motionlabs render <out-dir>
 */
import path from 'node:path';
import {
  createProject,
  importSvgString,
  writeProject,
  project,
  scene,
  layer,
  kf,
  ease,
  textAnim,
  motion,
  mergeKeys,
  transitions,
  svg,
  frameSize,
} from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'examples/out/launch-teaser.motion');
const { width: W, height: H } = frameSize('9:16');
const INK = '#14213D';
const CREAM = '#FFF4E0';
const ORANGE = '#FF7A45';
const MINT = '#7BDCB5';

createProject(dir, { name: 'Launch teaser', aspect: '9:16', overwrite: true });
const burst = importSvgString(dir, 'burst', svg.starburst(ORANGE));
const wave = importSvgString(dir, 'wave', svg.waveStrip(MINT));

const s1 = scene('Pergunta', 2, [
  layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: CREAM }),
  layer.text('READY\nFOR IT?', {
    x: W / 2, y: 900, size: 190, weight: 800, color: INK, lineHeight: 0.95,
    animate: textAnim.rise({ delay: 0.1, out: textAnim.exitUp() }),
  }),
  layer.image(burst, { x: 820, y: 520, width: 220, keys: mergeKeys(motion.popIn(0.4, 0.6, -60), motion.spin(2, 60)) }),
  transitions.circle({ color: INK, width: W, height: H }),
]);

const s2 = scene('Promessa', 2, [
  layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: INK }),
  layer.image(wave, { x: W / 2, y: H - 140, width: 2160, keys: mergeKeys(motion.slideIn(W / 2, H - 140, 0, 300, 0, 0.5), motion.scrollX(W / 2 + 270, 2, -540)) }),
  layer.text('Faster.', { x: W / 2, y: 760, size: 170, weight: 800, color: MINT, animate: textAnim.pop({ delay: 0.05 }) }),
  layer.text('Simpler.', { x: W / 2, y: 960, size: 170, weight: 800, color: CREAM, animate: textAnim.pop({ delay: 0.3 }) }),
  layer.text('Yours.', { x: W / 2, y: 1160, size: 170, weight: 800, color: ORANGE, animate: textAnim.pop({ delay: 0.55 }) }),
  transitions.bar({ color: CREAM, width: W, height: H }),
]);

const s3 = scene('Assinatura', 2, [
  layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: CREAM }),
  layer.text('Launching soon', { x: W / 2, y: 880, size: 110, weight: 800, color: INK, animate: textAnim.words({ delay: 0.1 }) }),
  layer.rect({ x: W / 2 - 230, y: 1080, width: 460, height: 120, radius: 60, color: ORANGE, anchorX: 0, keys: motion.growX(0.5, 0.45, ease.backOut) }),
  layer.text('Join the list', { x: W / 2, y: 1080, size: 60, weight: 700, color: CREAM, animate: textAnim.center({ delay: 0.7 }) }),
  layer.cursor({ points: [{ time: 0.6, x: 900, y: 1500 }, { time: 1.3, x: 600, y: 1100 }], clicks: [1.45], size: 70, color: INK, rippleColor: ORANGE }),
]);

const p = project({ name: 'Launch teaser', aspect: '9:16', background: CREAM, scenes: [s1, s2, s3], assets: [burst, wave] });
writeProject(dir, p);
console.log(`ok: ${dir} (${p.settings.durationSec}s)`);

