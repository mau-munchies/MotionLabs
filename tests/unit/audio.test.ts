import { describe, expect, it } from 'vitest';
import { analyzeSamples, encodeWav, rmsEnvelope } from '../../src/audio/analyze';
import { rand } from '../../src/model/ml';

const SR = 22050;

/** Click track: short decaying 2 kHz bursts on every beat (accent on the bar), optional seeded noise. */
function clickTrack(bpm: number, seconds: number, offset = 0, noise = 0, seed = 1): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  const period = 60 / bpm;
  for (let b = 0; offset + b * period < seconds; b++) {
    const start = Math.round((offset + b * period) * SR);
    const amp = b % 4 === 0 ? 0.9 : 0.6;
    for (let k = 0; k < SR * 0.03 && start + k < out.length; k++) out[start + k] += amp * Math.exp(-k / (SR * 0.006)) * Math.sin((2 * Math.PI * 2000 * k) / SR);
  }
  if (noise > 0) for (let i = 0; i < out.length; i++) out[i] += noise * (rand(seed, i) * 2 - 1);
  return out;
}

/** A little "song": kick on beats, hats on off-beats, a bass drone (onsets are not just clean clicks). */
function groove(bpm: number, seconds: number, offset: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  const period = 60 / bpm;
  for (let i = 0; i < out.length; i++) out[i] = 0.15 * Math.sin((2 * Math.PI * 55 * i) / SR);
  for (let b = 0; offset + b * period < seconds; b++) {
    const kick = Math.round((offset + b * period) * SR);
    for (let k = 0; k < SR * 0.12 && kick + k < out.length; k++) {
      const f = 120 * Math.exp(-k / (SR * 0.03)) + 45;
      out[kick + k] += 0.8 * Math.exp(-k / (SR * 0.05)) * Math.sin((2 * Math.PI * f * k) / SR);
    }
    const hat = Math.round((offset + (b + 0.5) * period) * SR);
    for (let k = 0; k < SR * 0.02 && hat + k < out.length; k++) out[hat + k] += 0.25 * Math.exp(-k / (SR * 0.004)) * (rand(7, hat + k) * 2 - 1);
  }
  return out;
}

describe('audio analysis', () => {
  it('detects 120 BPM (±0.5) and the first beat on a click track', () => {
    const a = analyzeSamples(clickTrack(120, 20, 0.25), SR);
    expect(Math.abs(a.bpm - 120)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(a.offset - 0.25)).toBeLessThan(0.008);
    expect(a.confidence).toBeGreaterThan(0.5);
    expect(a.duration).toBe(20);
  });

  it('handles other tempos, noise and a groove with off-beat hats', () => {
    for (const bpm of [97, 128, 140]) {
      const a = analyzeSamples(clickTrack(bpm, 20, 0.1, 0.05, bpm), SR);
      expect(Math.abs(a.bpm - bpm), `click ${bpm}`).toBeLessThanOrEqual(0.5);
    }
    const g = analyzeSamples(groove(110, 20, 0.4), SR);
    expect(Math.abs(g.bpm - 110)).toBeLessThanOrEqual(0.5);
    const period = 60 / 110;
    // phase must land on the kicks (not the hats), modulo one beat
    const d = Math.abs(((g.offset - 0.4) % period + period) % period);
    expect(Math.min(d, period - d)).toBeLessThan(0.012);
  });

  it('no detectable beat: silence, a drone, noise, too short (QA P2-12/13)', () => {
    const sine = new Float32Array(SR * 10);
    for (let i = 0; i < sine.length; i++) sine[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / SR);
    const noise = new Float32Array(SR * 10);
    for (let i = 0; i < noise.length; i++) noise[i] = 0.3 * (rand(5, i) * 2 - 1);
    for (const [name, s] of [['silence', new Float32Array(SR * 10)], ['sine', sine], ['noise', noise], ['1 s of clicks', clickTrack(120, 1)]] as const) {
      const a = analyzeSamples(s, SR);
      expect(a.hasBeat, name).toBe(false);
      expect(a.confidence, name).toBeLessThan(0.3);
    }
    // a few beats is weak evidence; a few bars is strong
    expect(analyzeSamples(clickTrack(126, 2), SR).confidence).toBeLessThan(analyzeSamples(clickTrack(126, 8), SR).confidence);
    expect(analyzeSamples(clickTrack(126, 8), SR)).toMatchObject({ hasBeat: true });
  });

  it('a click on the very first sample gives offset 0, not one period later (QA P3-26)', () => {
    const a = analyzeSamples(clickTrack(120, 10), SR);
    expect(a.offset).toBe(0);
    expect(a.hasBeat).toBe(true);
  });

  it('is deterministic', () => {
    const s = groove(100, 10, 0.2);
    expect(analyzeSamples(s, SR)).toEqual(analyzeSamples(s, SR));
  });

  it('envelope is normalized and sampled at the requested rate', () => {
    const s = new Float32Array(SR * 2);
    for (let i = SR; i < 2 * SR; i++) s[i] = 0.5 * Math.sin(i / 10);
    const env = rmsEnvelope(s, SR, 50);
    expect(env).toHaveLength(100);
    expect(Math.max(...env)).toBe(1);
    expect(env[10]).toBe(0);
    expect(env[80]).toBeGreaterThan(0.9);
  });

  it('encodes a 16-bit WAV header', () => {
    const w = encodeWav(new Float32Array([0, 1, -1]), 8000);
    expect(new TextDecoder().decode(w.slice(0, 4))).toBe('RIFF');
    expect(w.length).toBe(44 + 6);
    const v = new DataView(w.buffer);
    expect(v.getUint32(24, true)).toBe(8000);
    expect(v.getInt16(46, true)).toBe(32767);
  });
});

describe('audio SDK + mix', () => {
  it('beat grid helpers', { timeout: 30_000 }, async () => {
    const { beat, bar, onBeats, snapToBeat, beatPulse, envelopeValues } = await import('../../src/sdk');
    const g = { bpm: 120, offset: 0.25, beatsPerBar: 4 };
    expect(beat(0, g)).toBe(0.25);
    expect(beat(3, g)).toBe(1.75);
    expect(bar(1, g)).toBe(2.25);
    expect(snapToBeat(1.1, g)).toBe(1.25);
    expect(snapToBeat(1.1, g, 2)).toBe(1);
    expect(onBeats(g, { to: 2 })).toEqual([0.25, 0.75, 1.25, 1.75]);
    expect(onBeats(g, { from: 1, to: 4.5, every: 2 })).toEqual([1.25, 2.25, 3.25, 4.25]);
    expect(onBeats(g, { to: 4.3, only: [0] })).toEqual([0.25, 2.25, 4.25]);
    expect(onBeats(g, { to: 1, nudge: -1 / 30, layerStart: 0.2 }).map((t) => Math.round(t * 1000))).toEqual([17, 517]);
    const pulse = beatPulse(g, { to: 1, peak: 1.2 });
    expect(pulse.scale.filter((k) => k.value === 1.2).map((k) => k.time)).toEqual([0.25, 0.75]);
    expect(envelopeValues({ envelope: { rate: 10, values: [0, 1, 0.5, 0.5] } }, { from: 0, duration: 0.3, rate: 10 })).toEqual([0, 0.75, 0.5]); // endpoints included, like audio.waveform reads them
  });

  it('project() takes audio, beat and markers; audio clip must point at an audio asset', { timeout: 30_000 }, async () => {
    const { project, scene, layer, audioTrack } = await import('../../src/sdk');
    const { validateProject } = await import('../../src/node/io');
    const song = { id: 'as_song', originalName: 'song.mp3', relativePath: 'assets/song.mp3', type: 'audio' as const, hash: 'h', duration: 30 };
    const p = project({
      name: 'a', aspect: '9:16', assets: [song], audio: [audioTrack(song, { fadeOut: 1, volume: 0.8 })], beat: { bpm: 124 }, markers: [{ time: 1, label: 'drop' }],
      scenes: [scene('s', 2, [layer.text('x')])],
    });
    expect(p.settings.beat).toEqual({ bpm: 124, offset: 0, beatsPerBar: 4 });
    expect(p.audio[0]).toMatchObject({ assetId: 'as_song', volume: 0.8, fadeOut: 1, start: 0 });
    expect(p.markers[0]).toMatchObject({ time: 1, label: 'drop' });
    expect(validateProject(JSON.parse(JSON.stringify(p)))).toMatchObject({ ok: true });
    expect(() => project({ name: 'a', audio: [audioTrack('as_nope')], scenes: [scene('s', 1, [layer.text('x')])] })).toThrow(/as_nope/);
  });

  it('audioMix builds the ffmpeg filter; nothing to mix → null (export command unchanged)', { timeout: 30_000 }, async () => {
    const { audioMix, audioOutputArgs } = await import('../../src/audio/mix');
    const base = { settings: { durationSec: 10 }, scenes: [], assets: [{ id: 'a', type: 'audio', relativePath: 'assets/a.wav' }, { id: 'i', type: 'image', relativePath: 'x.png' }] } as never;
    expect(audioMix({ ...(base as object), audio: [] } as never, '/p', () => 5)).toBeNull();
    expect(audioMix({ ...(base as object), audio: [{ id: 'c', assetId: 'i', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 }] } as never, '/p', () => 5)).toBeNull();
    const m = audioMix(
      { ...(base as object), audio: [
        { id: 'c1', assetId: 'a', start: 0, offset: 1, volume: 1, fadeIn: 0.5, fadeOut: 1, duration: undefined },
        { id: 'c2', assetId: 'a', start: 8, offset: 0, volume: 0.5, fadeIn: 0, fadeOut: 0 },
        { id: 'c3', assetId: 'a', start: 12, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
        { id: 'c4', assetId: 'a', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, muted: true },
      ] } as never,
      '/p',
      () => 5,
    )!;
    expect(m.clips.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(m.inputs.filter((x) => x === '-i')).toHaveLength(2);
    expect(m.filter).toContain('[1:a]atrim=start=1:duration=4,');
    expect(m.filter).toContain('afade=t=out:st=3:d=1');
    expect(m.filter).toContain('[2:a]atrim=start=0:duration=2,');
    expect(m.filter).toContain('adelay=8000:all=1');
    expect(m.filter).toMatch(/amix=inputs=2:duration=longest:normalize=0,apad\[aout\]$/); // padded to the video length
    const single = audioMix({ ...(base as object), audio: [{ id: 'c', assetId: 'a', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 }] } as never, '/p', () => 1)!;
    expect(single.filter).toMatch(/\[a0\]apad\[aout\]$/); // 1 s of audio in a 10 s video still lasts 10 s (QA P3-28)
    expect(audioOutputArgs(10)).toEqual(['-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-t', '10']);
  });
});

describe('soundtrack problems are never silent (QA P2-17)', () => {
  it('validation: audio clip must point at an existing audio asset', { timeout: 30_000 }, async () => {
    const { validateProject } = await import('../../src/node/io');
    const { newProject } = await import('../../src/model/project');
    const p = newProject('a') as unknown as Record<string, unknown> & { assets: unknown[]; audio: unknown[] };
    p.assets.push({ id: 'as_img', originalName: 'x.png', relativePath: 'assets/x.png', type: 'image', hash: 'h', width: 1, height: 1 });
    p.audio.push({ id: 'c1', assetId: 'as_none', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 });
    p.audio.push({ id: 'c2', assetId: 'as_img', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 });
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok).toBe(false);
    const issues = (r as { issues: { path: string; message: string }[] }).issues;
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'audio[0].assetId', message: expect.stringContaining('as_none') }),
        expect.objectContaining({ path: 'audio[1].assetId', message: expect.stringContaining('não áudio') }),
      ]),
    );
  });

  it('audioMix warns about every requested track it leaves out', { timeout: 30_000 }, async () => {
    const { audioMix } = await import('../../src/audio/mix');
    const assets = [{ id: 'a', type: 'audio', relativePath: 'assets/a.wav' }, { id: 'bad', type: 'audio', relativePath: '../../etc/x.wav' }];
    const clip = (o: object) => ({ id: 'c', assetId: 'a', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, ...o });
    const warnings: string[] = [];
    const m = audioMix(
      { settings: { durationSec: 4 }, scenes: [], assets, audio: [clip({ start: 9 }), clip({ assetId: 'bad' }), clip({ assetId: 'gone' }), clip({ offset: 7 }), clip({ muted: true })] } as never,
      '/p',
      () => 5,
      (w) => warnings.push(w),
    );
    expect(m).toBeNull();
    expect(warnings).toHaveLength(5);
    expect(warnings[0]).toMatch(/audio\[0\].*depois do fim/);
    expect(warnings[1]).toMatch(/audio\[1\].*caminho de asset/);
    expect(warnings[2]).toMatch(/audio\[2\].*inexistente/);
    expect(warnings[3]).toMatch(/audio\[3\].*passa do fim do arquivo/);
    expect(warnings[4]).toMatch(/nenhuma trilha audível/);
    const quiet: string[] = [];
    expect(audioMix({ settings: { durationSec: 4 }, scenes: [], assets, audio: [] } as never, '/p', () => 5, (w) => quiet.push(w))).toBeNull();
    expect(quiet).toEqual([]); // no soundtrack requested → nothing to say
  });
});

describe('beat grid in the timeline (pure)', () => {
  it('beatLines and snapTime', { timeout: 30_000 }, async () => {
    const { beatLines, snapTime } = await import('../../src/audio/beat');
    const grid = { bpm: 120, offset: 0.25, beatsPerBar: 4 };
    const lines = beatLines(grid, 2.5, 80);
    expect(lines.map((l) => l.t)).toEqual([0.25, 0.75, 1.25, 1.75, 2.25]);
    expect(lines.filter((l) => l.bar).map((l) => l.t)).toEqual([0.25, 2.25]);
    expect(beatLines(grid, 2.5, 10).every((l) => l.bar)).toBe(true); // beats hidden when too dense
    expect(beatLines(undefined, 2.5, 80)).toEqual([]);
    const p = { settings: { fps: 30, beat: grid } } as never;
    expect(snapTime(1.23, 0, p, true, 80)).toBeCloseTo(1.25, 9); // within 8 px of the beat
    expect(snapTime(1.1, 0, p, true, 80)).toBeCloseTo(1.1, 9); // too far → frame snap
    expect(snapTime(0.23, 1, p, true, 80)).toBeCloseTo(0.25, 9); // base offsets (keyframe in a layer at 1 s)
    expect(snapTime(1.23, 0, p, false, 80)).toBeCloseTo(37 / 30, 9); // magnet off
  });
});
