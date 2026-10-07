/**
 * Video-as-a-layer demo (9:16): two generated clips (ffmpeg) — a full-bleed background with a slow push and a title,
 * then a rounded "video card" whose time is remapped into slow motion. The first clip's audio goes into the MP4.
 *   node bin/motionlabs.mjs run scripts/video-demo.ts [out-dir] [--no-render]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createProject, ease, fx, importAssets, kf, layer, mask, motion, prepareVideoFrames, project, renderVideo, scene, stopEngine, textAnim, writeProject,
} from '../src/node';

const dir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'projects/video-demo.motion');
const render = !process.argv.includes('--no-render');
const W = 1080;
const H = 1920;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-video-demo-'));
const ff = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
};
// a soft moving gradient with a low pad tone, and a game-of-life pattern without audio (both cheap to generate)
const bgClip = path.join(tmp, 'fundo.mp4');
ff('-f', 'lavfi', '-i', 'gradients=s=540x960:r=30:d=4:speed=0.03:c0=0x14213D:c1=0x3A1C4A:c2=0x0E3B43:c3=0xC28A0A:n=4', '-f', 'lavfi', '-i', 'sine=frequency=196:duration=4',
  '-af', 'volume=0.25,afade=t=in:d=0.5,afade=t=out:st=3.3:d=0.7', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', bgClip);
const cardClip = path.join(tmp, 'vida.mp4');
ff('-f', 'lavfi', '-i', 'life=s=160x90:mold=10:r=30:ratio=0.12:death_color=#3A5FA8:life_color=#F2C14E:seed=7', '-t', '4',
  '-vf', 'scale=640:360:flags=neighbor', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', cardClip);

createProject(dir, { name: 'Demo vídeo como camada', aspect: '9:16', overwrite: true });
const [bg, card] = importAssets(dir, [bgClip, cardClip]);
for (const r of await prepareVideoFrames(dir, [bg, card])) if (r.error) throw new Error(r.error);

const cardW = 920;
const cardH = Math.round((cardW * 360) / 640);
const p = project({
  name: 'Demo vídeo como camada', aspect: '9:16', assets: [bg, card],
  scenes: [
    scene('Fundo em vídeo', 2.6, [
      layer.video(bg, { name: 'Clipe de fundo', x: W / 2, y: H / 2, cover: { width: W, height: H }, keys: motion.kenBurns(W / 2, H / 2, 2.6, 1.1, 0, -40) }),
      layer.text('Vídeo é\numa camada', { x: W / 2, y: H * 0.42, size: 150, weight: 800, color: '#F5EFE2', lineHeight: 1.05, animate: textAnim.rise({ delay: 0.2 }) }),
      layer.text('corte · velocidade · máscara · áudio', { x: W / 2, y: H * 0.58, size: 52, weight: 600, color: '#F2C14E', animate: textAnim.words({ delay: 0.9 }) }),
    ]),
    scene('Card com câmera lenta', 3.6, [
      layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: '#FAF9F5' }),
      layer.video(card, {
        name: 'Card de vídeo', x: W / 2, y: H * 0.44, width: cardW, duration: 3.6,
        masks: [mask.rect({ width: cardW, height: cardH, roundness: 48, name: 'canto' })],
        effects: [fx.dropShadow({ color: '#211812', opacity: 0.3, softness: 40, distance: 18, name: 'sombra' })],
        // time remap: plays normally, eases into slow motion, then holds the last frame
        timeRemap: [kf(0, 0.5, ease.linear), kf(1, 1.5, ease.expoOut), kf(2.4, 1.9)],
        keys: { scale: [kf(0, 0.85, ease.expoOut), kf(0.6, 1)], opacity: [kf(0, 0, ease.expoOut), kf(0.3, 1)] },
      }),
      layer.text('time remap: câmera lenta', { x: W / 2, y: H * 0.7, size: 60, weight: 700, color: '#211C17', animate: textAnim.rise({ delay: 0.5 }) }),
    ]),
  ],
});
writeProject(dir, p);
console.log(`projeto: ${dir}`);
if (render) {
  const out = path.join(dir, 'exports', 'video-demo.mp4');
  const r = await renderVideo(dir, out, (f, t) => process.stdout.write(`\r${f}/${t}`));
  console.log(`\nMP4: ${r.outPath} (${r.seconds.toFixed(1)} s)${r.warnings?.length ? `\n${r.warnings.join('\n')}` : ''}`);
}
await stopEngine();
