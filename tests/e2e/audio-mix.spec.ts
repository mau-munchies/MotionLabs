// Phase 5 · P7: the soundtrack mix with real ffmpeg — keyframed volume, music ducking under a voice, an sfx whose
// peak lands on its start, and −14 LUFS normalization. Each sound is a pure tone at its own frequency, so the
// exported MP4 can be measured per sound (Goertzel) without separating anything.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeWav } from '../../src/audio/analyze';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');
const cli = (...args: string[]) => execFileSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
const SR = 16000;

function tone(seconds: number, freq: number, amp: number, gate?: (t: number) => number): Uint8Array {
  const s = new Float32Array(Math.round(seconds * 48000));
  for (let i = 0; i < s.length; i++) {
    const t = i / 48000;
    s[i] = amp * Math.sin(2 * Math.PI * freq * t) * (gate ? gate(t) : 1);
  }
  return encodeWav(s, 48000);
}

/** magnitude of `freq` in [t0, t1) of mono samples (Goertzel) */
function level(x: Float32Array, freq: number, t0: number, t1: number): number {
  const a = Math.round(t0 * SR);
  const b = Math.round(t1 * SR);
  const k = 2 * Math.cos((2 * Math.PI * freq) / SR);
  let s1 = 0;
  let s2 = 0;
  for (let i = a; i < b; i++) {
    const s0 = x[i] + k * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.sqrt(s1 * s1 + s2 * s2 - k * s1 * s2) / (b - a);
}
const db = (r: number) => 20 * Math.log10(r);

test('audio mix: keyframed volume, ducking under voice, sfx peak on its start, −14 LUFS', async () => {
  test.setTimeout(300_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-mix-'));
  const dir = path.join(tmp, 'mix.motion');
  const music = path.join(tmp, 'music.wav');
  const voice = path.join(tmp, 'voice.wav');
  const sfx = path.join(tmp, 'sfx.wav');
  fs.writeFileSync(music, tone(4, 440, 0.3));
  fs.writeFileSync(voice, tone(1, 3000, 0.3));
  // a 20 ms burst at 0.3 s of a 1 s file: the peak alignPeak must put on the clip start
  fs.writeFileSync(sfx, tone(1, 1500, 0.8, (t) => (t >= 0.29 && t < 0.31 ? 1 : 0)));

  cli('init', dir, '--aspect', '1:1', '--duration', '4', '--force');
  const assets = JSON.parse(cli('assets', dir, music, voice, sfx, '--json')) as { id: string; originalName: string }[];
  const id = (name: string) => assets.find((a) => a.originalName === name)!.id;
  const file = path.join(dir, 'project.json');
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const lin = { type: 'linear' };
  p.audio = [
    { id: 'm', assetId: id('music.wav'), start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, keyframes: { volume: [{ id: 'k1', time: 0, value: 0, easing: lin }, { id: 'k2', time: 0.5, value: 1, easing: lin }] } },
    { id: 'v', assetId: id('voice.wav'), role: 'voice', start: 1.5, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
    { id: 's', assetId: id('sfx.wav'), role: 'sfx', start: 3.6, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, alignPeak: true },
  ];
  p.audioMix = { ducking: { amount: -10, attack: 0.08, release: 0.35 } };
  p.settings.loudness = -14;
  fs.writeFileSync(file, JSON.stringify(p, null, 2));

  const out = path.join(tmp, 'mix.mp4');
  const r = JSON.parse(cli('render', dir, out, '--json')) as { loudness?: { target: number; before: number; after: number | null }; warnings: string[] };
  expect(r.warnings).toEqual([]);
  // loudness: measured before, normalized after (loudnorm linear: within ~1 LU of the target)
  expect(r.loudness?.target).toBe(-14);
  expect(Math.abs(r.loudness!.after! + 14)).toBeLessThan(1.5);
  expect(fs.existsSync(`${out}.mix`)).toBe(false); // gain envelopes removed

  const pcm = spawnSync('ffmpeg', ['-v', 'error', '-i', out, '-ac', '1', '-ar', String(SR), '-f', 'f32le', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
  const x = new Float32Array(pcm.stdout.buffer.slice(pcm.stdout.byteOffset, pcm.stdout.byteOffset + pcm.stdout.byteLength));
  // keyframed volume: silent at the start, full by 0.5 s
  const full = level(x, 440, 0.9, 1.3);
  expect(db(level(x, 440, 0, 0.08) / full)).toBeLessThan(-12);
  // ducking: the music sits ~10 dB lower while the voice plays, and comes back after the release
  expect(db(level(x, 440, 1.7, 2.3) / full)).toBeGreaterThan(-11.5);
  expect(db(level(x, 440, 1.7, 2.3) / full)).toBeLessThan(-8.5);
  // back after the voice's release (2.85 s), before the sfx (also a trigger) starts pulling it down at ~3.22 s
  expect(Math.abs(db(level(x, 440, 2.9, 3.2) / full))).toBeLessThan(1);
  expect(level(x, 3000, 1.7, 2.3)).toBeGreaterThan(level(x, 3000, 0.5, 1.0) * 10);
  // alignPeak: the 1.5 kHz burst lands on 3.6 s (not 3.9 s)
  let best = 0;
  let at = 0;
  for (let t = 3.2; t < 3.98; t += 0.005) {
    const v = level(x, 1500, t, t + 0.01);
    if (v > best) [best, at] = [v, t + 0.005];
  }
  expect(Math.abs(at - 3.6)).toBeLessThan(0.03);
});
