/**
 * Beat-synced demo (9:16): a synthetic 124 BPM groove is imported (→ analysis), the beat grid comes from the
 * analysis, and everything moves on the beat. Exports the MP4 with the soundtrack.
 *   node bin/motionlabs.mjs run scripts/audio-demo.ts [out-dir] [--no-render]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  audioTrack, bar, beat, beatPulse, createProject, ease, encodeWav, envelopeValues, importAssets, kf, layer, mergeKeys, motion, onBeats,
  project, readAnalysis, renderVideo, scene, stopEngine, synthBeat, textAnim, v, writeProject,
} from '../src/node';

const dir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'projects/audio-demo.motion');
const render = !process.argv.includes('--no-render');
const SECONDS = 8;

createProject(dir, { name: 'Demo áudio + batida', aspect: '9:16', overwrite: true });
const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-groove-')), 'groove-124.wav');
const { samples, sampleRate } = synthBeat({ bpm: 124, seconds: SECONDS, offset: 0.3 });
fs.writeFileSync(wav, encodeWav(samples, sampleRate));
const [song] = importAssets(dir, [wav]);
const analysis = readAnalysis(dir, song);
if (!analysis) throw new Error('análise não encontrada (o ffmpeg está no PATH?)');
if (!analysis.hasBeat) throw new Error(`a análise não achou batida (confiança ${analysis.confidence})`);
const grid = { bpm: analysis.bpm, offset: analysis.offset, beatsPerBar: analysis.beatsPerBar };
console.log(`análise: ${grid.bpm} BPM · 1º tempo ${grid.offset}s · confiança ${analysis.confidence}`);

const W = 1080;
const H = 1920;
const colors = ['#14213D', '#3A1C4A', '#0E3B43', '#40210F'];
const bars = Math.floor((SECONDS - grid.offset) / (60 / grid.bpm) / grid.beatsPerBar);

// background: hard color change on every bar
const bg = layer.rect({
  name: 'fundo', x: W / 2, y: H / 2, width: W, height: H, color: colors[0],
  keys: { color: Array.from({ length: bars + 1 }, (_, i) => kf(Math.max(0, bar(i, grid) - 1 / 30), colors[i % colors.length], ease.hold)) },
});

// bouncing ball: lands on every beat (squash), rises on the off-beats
const ballKeys: ReturnType<typeof kf>[] = [kf(0, 1300, ease.expoIn)];
for (const t of onBeats(grid, { to: SECONDS })) ballKeys.push(kf(t, 1500, ease.expoOut), kf(t + 60 / grid.bpm / 2, 1180, ease.expoIn));
const ball = layer.ellipse({
  name: 'bola', x: W / 2, y: 1500, width: 150, height: 150, color: '#FBC751', anchorY: 1,
  keys: mergeKeys({ y: ballKeys }, ...onBeats(grid, { to: SECONDS }).map((t) => motion.squash(t, 0.18))),
});

// bursts on every other beat, one frame early
const bursts = onBeats(grid, { to: SECONDS - 0.5, every: 2, nudge: -1 / 30 }).map((t, i) =>
  layer.procedural('particles.burst', {
    name: `explosão ${i + 1}`, x: W / 2, y: 1420, width: W, height: 1200, start: Math.max(0, t), duration: 1.2, seed: i + 1,
    params: { count: 50, speed: 1100, gravity: 900, colors: ['#FBC751', '#FF7A45', '#7BDCB5', '#ffffff'] },
  }),
);

// ring that completes once per bar
const ringEnds: ReturnType<typeof kf>[] = [];
for (let i = 0; i < bars; i++) ringEnds.push(kf(bar(i, grid), 0, ease.linear), kf(bar(i + 1, grid) - 1 / 60, 100, ease.hold));
const ring = layer.vector([v.ring(170, { name: 'anel', width: 22, color: '#7BDCB5' })], { name: 'compasso', x: W / 2, y: 640, keys: { 'props.items.anel.items.trim.end': ringEnds } });

const title = layer.text(`${Math.round(grid.bpm)} BPM`, {
  name: 'bpm', x: W / 2, y: 640, size: 110, weight: 900, color: '#FFF4E0', animate: textAnim.pop({ delay: grid.offset }),
  keys: beatPulse(grid, { to: SECONDS, peak: 1.12 }),
});
const label = layer.text('tudo no tempo da música', { name: 'legenda', x: W / 2, y: 900, size: 46, weight: 600, color: '#FFF4E0', opacity: 0.8, start: beat(4, grid) - 0.2, keys: motion.fadeIn(0, 0.4) });

const wave = layer.procedural('audio.waveform', {
  name: 'onda', x: W / 2, y: 1750, width: 900, height: 180,
  params: { values: envelopeValues(analysis, { from: 0, duration: SECONDS }), bars: 56, style: 'mirror', color: '#7BDCB5', color2: '#FBC751' },
});

const p = project({
  name: 'Demo áudio + batida', aspect: '9:16', background: colors[0], assets: [song],
  audio: [audioTrack(song, { fadeOut: 0.6 })], beat: grid, markers: [{ time: bar(1, grid), label: 'compasso 2' }],
  scenes: [scene('Batida', SECONDS, [bg, wave, ring, ball, ...bursts, title, label])],
});
writeProject(dir, p);
console.log(`ok: ${dir} (${p.settings.durationSec}s)`);
if (render) {
  const r = await renderVideo(dir, path.join(dir, 'exports', 'audio-demo.mp4'));
  console.log(`MP4: ${r.outPath} (${r.seconds.toFixed(1)}s de render)`);
  await stopEngine();
}
