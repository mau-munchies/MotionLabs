import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeSamples, encodeWavStereo } from '../../src/audio/analyze';
import { SR, stereo } from '../../src/audio/gen/dsp';
import { integratedLoudness, truePeak } from '../../src/audio/gen/loudness';
import { generateMusic, musicPlan, MUSIC_STYLES, parseKey, STYLE_INFO } from '../../src/audio/gen/music';
import { generateSfx, SFX_KINDS } from '../../src/audio/gen/sfx';
import { beatCuts, musicAsset, sfxAsset } from '../../src/node/audioGen';
import { createProject, readProject, writeProject } from '../../src/node';

const mono = (l: Float32Array, r: Float32Array) => {
  const m = new Float32Array(l.length);
  for (let i = 0; i < m.length; i++) m[i] = (l[i] + r[i]) / 2;
  return m;
};
const rms = (a: Float32Array, t0: number, t1: number) => {
  let s = 0;
  const i0 = Math.round(t0 * SR);
  const i1 = Math.round(t1 * SR);
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, i1 - i0));
};
const db = (v: number) => 20 * Math.log10(v);

describe('loudness meter (BS.1770)', () => {
  it('a 1 kHz sine at −20 dBFS in both channels reads −20 LUFS', () => {
    const b = stereo(SR * 3);
    for (let i = 0; i < b.l.length; i++) b.l[i] = b.r[i] = 0.1 * Math.sin((2 * Math.PI * 1000 * i) / SR);
    expect(integratedLoudness(b)).toBeCloseTo(-20, 0);
    expect(db(truePeak(b))).toBeCloseTo(-20, 0);
  });
  it('silence is −Infinity', () => {
    expect(integratedLoudness(stereo(SR))).toBe(-Infinity);
  });
});

describe('generateMusic', () => {
  for (const style of MUSIC_STYLES) {
    it(`${style}: −14 LUFS, true peak ≤ −1 dBTP, the engine's detector finds its tempo, final hit + tail`, () => {
      const m = generateMusic({ style, duration: 12, seed: 5 });
      expect(m.left.length).toBe(12 * SR);
      expect(m.left.every(Number.isFinite) && m.right.every(Number.isFinite)).toBe(true);
      expect(integratedLoudness({ l: m.left, r: m.right })).toBeGreaterThan(-14.5);
      expect(integratedLoudness({ l: m.left, r: m.right })).toBeLessThan(-13.5);
      expect(db(truePeak({ l: m.left, r: m.right }))).toBeLessThanOrEqual(-0.99);
      const a = analyzeSamples(mono(m.left, m.right), SR);
      expect(a.hasBeat).toBe(true);
      expect(Math.abs(a.bpm - STYLE_INFO[style].bpm[0])).toBeLessThan(1);
      // the grid starts with the audio, the final hit is on a beat, at least 1.1 s before the end
      expect(m.offset).toBe(0);
      const beats = m.resolveAt / (60 / m.bpm);
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(0.01); // resolveAt is rounded to the ms
      expect(m.resolveAt).toBeLessThanOrEqual(12 - 1.1 + 1e-6);
      // the tail rings out: louder right after the hit than in the last 150 ms, silent at the very end
      const mm = mono(m.left, m.right);
      expect(rms(mm, m.resolveAt, m.resolveAt + 0.3)).toBeGreaterThan(rms(mm, 12 - 0.15, 12) * 3);
      expect(Math.abs(mm[mm.length - 1])).toBeLessThan(1e-3);
      expect(m.sections.map((s) => s.name)).toEqual(m.drop > 0 ? ['intro', 'drop', 'final'] : ['drop', 'final']);
    }, 60_000);
  }

  it('is deterministic (same seed = same samples, same WAV bytes) and the seed changes it', () => {
    const a = generateMusic({ style: 'tech', duration: 6, seed: 9 });
    const b = generateMusic({ style: 'tech', duration: 6, seed: 9 });
    const c = generateMusic({ style: 'tech', duration: 6, seed: 10 });
    expect(Buffer.from(encodeWavStereo(a.left, a.right, SR)).equals(Buffer.from(encodeWavStereo(b.left, b.right, SR)))).toBe(true);
    expect(Buffer.from(encodeWavStereo(a.left, a.right, SR)).equals(Buffer.from(encodeWavStereo(c.left, c.right, SR)))).toBe(false);
  }, 60_000);

  it('a long piece has an intro and a drop; bpm and key are honored', () => {
    const m = generateMusic({ style: 'corporate', duration: 30, bpm: 100, key: 'G major', seed: 1 });
    expect(m.bpm).toBe(100);
    expect(m.key).toBe('G major');
    expect(m.drop).toBeGreaterThan(0);
    expect(m.drop).toBeCloseTo(2 * 2.4, 6); // ≥ 10 bars before the final hit: a 2-bar intro
    expect(generateMusic({ style: 'corporate', duration: 12, bpm: 100, seed: 1 }).drop).toBeCloseTo(2.4, 6); // 4–9 bars: 1 bar
  }, 60_000);

  it('refuses bad options with clear messages', () => {
    expect(() => generateMusic({ style: 'tech', duration: 8, bpm: 300 })).toThrow(/fora da faixa/);
    expect(() => generateMusic({ style: 'tech', duration: 1 })).toThrow(/entre 2 e 600/);
    expect(() => generateMusic({ style: 'jazz' as 'tech', duration: 8 })).toThrow(/estilo de trilha desconhecido/);
    expect(() => generateMusic({ style: 'tech', duration: 8, key: 'H minor' })).toThrow(/tonalidade inválida/);
  });

  it('parses keys', () => {
    expect(parseKey('Am')).toMatchObject({ root: 9, minor: true, name: 'A minor' });
    expect(parseKey('F# major')).toMatchObject({ root: 6, minor: false });
    expect(parseKey('Bb')).toMatchObject({ root: 10, minor: false, name: 'Bb major' });
    expect(parseKey('c menor')).toMatchObject({ root: 0, minor: true });
  });
});

describe('generateSfx', () => {
  for (const kind of SFX_KINDS)
    it(`${kind}: finite, ≤ −1 dBTP, peak where alignPeak expects it, deterministic`, () => {
      const s = generateSfx(kind, { seed: 3, brightness: 0.7 });
      expect(s.left.every(Number.isFinite) && s.right.every(Number.isFinite)).toBe(true);
      expect(db(truePeak({ l: s.left, r: s.right }))).toBeLessThanOrEqual(-0.99);
      const u = s.peakAt / s.duration;
      if (kind === 'riser') expect(u).toBeGreaterThan(0.9);
      else if (kind === 'whoosh' || kind === 'swoosh') expect(u).toBeGreaterThan(0.35), expect(u).toBeLessThan(0.8);
      else expect(u).toBeLessThan(0.2);
      const again = generateSfx(kind, { seed: 3, brightness: 0.7 });
      expect(Array.from(again.left)).toEqual(Array.from(s.left));
    });
  it('refuses out-of-range duration/brightness/pitch and unknown kinds (no silent clamping)', () => {
    expect(() => generateSfx('click', { duration: 9 })).toThrow(/duração entre 0.015 e 0.3 s/);
    expect(() => generateSfx('whoosh', { brightness: 3 })).toThrow(/brightness entre 0 e 1/);
    expect(() => generateSfx('pop', { pitch: 40 })).toThrow(/pitch/);
    expect(generateSfx('click', { duration: 0.3 }).duration).toBeCloseTo(0.3, 3);
    expect(() => generateSfx('boom' as 'pop')).toThrow(/efeito desconhecido/);
  });
});

describe('musicAsset / sfxAsset (project)', () => {
  it('imports the WAV, replaces the previous generated track, sets the beat grid, loudness and markers; sfx lands with alignPeak', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-audiogen-'));
    try {
      const proj = path.join(dir, 'p.motion');
      createProject(proj, { aspect: '9:16', duration: 10 });
      const a = musicAsset(proj, { style: 'tech', seed: 2 });
      const b = musicAsset(proj, { style: 'lofi', seed: 2 });
      const p = readProject(proj);
      expect(a.asset.type).toBe('audio');
      expect(p.audio.filter((c) => !c.role || c.role === 'music').map((c) => c.assetId)).toEqual([b.asset.id]);
      expect(p.settings.beat).toEqual({ bpm: 82, offset: 0, beatsPerBar: 4 });
      expect(p.settings.loudness).toBe(-14);
      expect(p.markers.filter((m) => m.label === 'final').length).toBe(1);
      expect(fs.existsSync(path.join(proj, b.asset.relativePath))).toBe(true);
      const s = sfxAsset(proj, 'whoosh', { at: 4 });
      const clip = readProject(proj).audio.find((c) => c.id === s.clip!.id)!;
      expect(clip).toMatchObject({ role: 'sfx', start: 4, alignPeak: true });
      // without `at`, only the asset
      expect(sfxAsset(proj, 'pop').clip).toBeNull();
      // a sound after the end is refused (it would never play)
      expect(() => sfxAsset(proj, 'pop', { at: 12 })).toThrow(/passa do fim do vídeo/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

/** time of the strongest attack in [a, b]: the biggest rise of 5 ms log energy over the 40 ms before it */
function attackAt(l: Float32Array, r: Float32Array, a: number, b: number): number {
  const hop = Math.round(SR * 0.005);
  const e: number[] = [];
  for (let i = 0; i + hop <= l.length; i += hop) {
    let s = 0;
    for (let k = i; k < i + hop; k++) s += l[k] * l[k] + r[k] * r[k];
    e.push(10 * Math.log10(s / hop + 1e-10));
  }
  let best = -Infinity, at = -1;
  for (let j = Math.max(8, Math.floor(a / 0.005)); j <= Math.min(e.length - 1, Math.ceil(b / 0.005)); j++) {
    const rise = e[j] - Math.max(...e.slice(j - 8, j));
    if (rise > best) [best, at] = [rise, j];
  }
  return at * 0.005;
}

describe('moment sync (dropAt / resolveAt)', () => {
  const FRAME = 1 / 30;
  for (const style of ['tech', 'lofi', 'cinematic'] as const) {
    it(`${style}: the drop and the final chord attack on the asked seconds (± 1 frame), on a fitted grid`, () => {
      const m = generateMusic({ style, duration: 9, dropAt: 2.6, resolveAt: 6.5 });
      expect([m.drop, m.resolveAt]).toEqual([2.6, 6.5]);
      const [, min, max] = STYLE_INFO[style].bpm;
      expect(m.bpm).toBeGreaterThanOrEqual(min);
      expect(m.bpm).toBeLessThanOrEqual(max);
      const beat = 60 / m.bpm;
      // the drop is a downbeat of the grid, the final a whole number of beats after it
      const bars = (2.6 - m.offset) / (beat * 4);
      expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-4);
      const beats = (6.5 - 2.6) / beat;
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-4);
      expect(Math.round(m.bpm * 1e4) / 1e4).toBe(m.bpm);
      expect(Math.abs(attackAt(m.left, m.right, 2.45, 2.75) - 2.6)).toBeLessThanOrEqual(FRAME);
      expect(Math.abs(attackAt(m.left, m.right, 6.35, 6.65) - 6.5)).toBeLessThanOrEqual(FRAME);
      expect(m.lufs).toBeCloseTo(-14, 0);
    }, 60_000);
  }

  it('one moment alone keeps the style tempo and shifts the grid onto it; bad moments are refused', () => {
    const d = generateMusic({ style: 'tech', duration: 8, dropAt: 3.3 });
    expect(d.bpm).toBe(124);
    expect(d.drop).toBe(3.3);
    expect(Math.abs(((3.3 - d.offset) / ((60 / 124) * 4)) % 1)).toBeLessThan(1e-6);
    const r = generateMusic({ style: 'corporate', duration: 8, resolveAt: 6.1 });
    expect(r.bpm).toBe(108);
    expect(r.resolveAt).toBe(6.1);
    expect(() => generateMusic({ style: 'tech', duration: 8, dropAt: 7.5 })).toThrow(/dropAt 7.5 s/);
    expect(() => generateMusic({ style: 'tech', duration: 8, resolveAt: 7.8 })).toThrow(/resolveAt 7.8 s/);
    expect(() => generateMusic({ style: 'tech', duration: 8, dropAt: 2, resolveAt: 6.1, bpm: 124 })).toThrow(/número inteiro de batidas/);
  }, 60_000);

  it('musicAsset: "scene:<id>" is that scene start; settings.beat gets the offset; the markers sit on the moments', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-audiogen-'));
    try {
      const proj = path.join(dir, 'p.motion');
      createProject(proj, { aspect: '9:16', duration: 9 });
      const p0 = readProject(proj);
      // three scenes: 0–2.6 hook, 2.6–6.5 reveal, 6.5–9 cta
      const base = p0.scenes[0];
      p0.scenes = [
        { ...base, id: 'hook', name: 'Hook', start: 0, duration: 2.6, layers: [] },
        { ...base, id: 'reveal', name: 'Revelação', start: 2.6, duration: 3.9, layers: [] },
        { ...base, id: 'cta', name: 'CTA', start: 6.5, duration: 2.5, layers: [] },
      ];
      writeProject(proj, p0);
      const r = musicAsset(proj, { style: 'tech', dropAt: 'scene:reveal', resolveAt: 'scene:CTA' });
      const p = readProject(proj);
      expect([r.music.drop, r.music.resolveAt]).toEqual([2.6, 6.5]);
      expect(p.settings.beat).toEqual({ bpm: r.music.bpm, offset: r.music.offset, beatsPerBar: 4 });
      expect(p.markers.filter((m) => m.label === 'drop' || m.label === 'final').map((m) => m.time)).toEqual([2.6, 6.5]);
      // the cuts already sit on the grid: beat-cuts leaves them alone
      expect(beatCuts(proj).cuts).toEqual([]);
      expect(() => musicAsset(proj, { dropAt: 'scene:nada' })).toThrow(/dropAt: cena "nada" não existe/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('musicPlan (timing before the project exists)', () => {
  it('gives exactly the tempo, grid, drop, final and sections that generateMusic uses with the same options', () => {
    const cases = [
      { style: 'tech', duration: 15 },
      { style: 'lofi', duration: 9, bpm: 76, key: 'Am', seed: 4 },
      { style: 'corporate', duration: 12, dropAt: 2.6, resolveAt: 8.6 },
      { style: 'trap', duration: 10, resolveAt: 7.4 },
    ] as const;
    for (const c of cases) {
      const plan = musicPlan({ ...c });
      const m = generateMusic({ ...c });
      expect(plan).toEqual({
        style: m.style, bpm: m.bpm, beat: 60 / m.bpm, barSec: 240 / m.bpm, offset: m.offset, key: m.key, seed: m.seed, duration: c.duration,
        drop: m.drop, resolveAt: m.resolveAt, sections: m.sections,
      });
    }
    expect(musicPlan({ style: 'tech', duration: 15 })).toMatchObject({ bpm: 124, offset: 0, drop: 1.935, resolveAt: 13.548 });
    expect(() => musicPlan({ style: 'tech', duration: 1 })).toThrow(/duração da trilha/);
  }, 120_000);

  it('musicAsset with the same options writes the planned grid and markers', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-audiogen-'));
    try {
      const proj = path.join(dir, 'p.motion');
      createProject(proj, { aspect: '9:16', duration: 12 });
      const plan = musicPlan({ style: 'corporate', duration: 12, dropAt: 2.6, resolveAt: 8.6 });
      musicAsset(proj, { style: 'corporate', dropAt: 2.6, resolveAt: 8.6 });
      const p = readProject(proj);
      expect(p.settings.beat).toEqual({ bpm: plan.bpm, offset: plan.offset, beatsPerBar: 4 });
      expect(p.markers.filter((m) => m.label === 'drop' || m.label === 'final').map((m) => m.time)).toEqual([plan.drop, plan.resolveAt]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
