// Phase 5 · P7 (audio): ducking, keyframed volume, loudness normalization, sfx peak alignment.
import { describe, expect, it } from 'vitest';
import { alignedTiming, clipVolumeAt, duckGain, DUCKING_DEFAULTS, ENVELOPE_RATE, gainEnvelope, peakTime } from '../../src/audio/envelope';
import { audioMix, parseLoudnorm, withLoudnorm, loudnessMeasureArgs } from '../../src/audio/mix';
import { audioTrack, ease, kf, layer, project, scene } from '../../src/sdk';
import type { AudioClip, Project } from '../../src/model/schema';

const clip = (o: Partial<AudioClip> & { id: string }): AudioClip => ({ assetId: 'a', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, ...o });
const base = (audio: AudioClip[], extra: Partial<Project> = {}) =>
  ({ settings: { durationSec: 10 }, scenes: [], assets: [{ id: 'a', type: 'audio', relativePath: 'assets/a.wav', duration: 20 }], audio, ...extra }) as unknown as Project;
const floor = 10 ** (-10 / 20);

describe('envelope (pure)', () => {
  it('duckGain: full depth while a voice plays, smooth ramps before (attack) and after (release)', () => {
    const spans: [number, number][] = [[2, 4]];
    expect(duckGain(3, spans, DUCKING_DEFAULTS)).toBeCloseTo(floor, 6);
    expect(duckGain(1, spans, DUCKING_DEFAULTS)).toBe(1);
    expect(duckGain(5, spans, DUCKING_DEFAULTS)).toBe(1);
    const mid = duckGain(4 + DUCKING_DEFAULTS.release / 2, spans, DUCKING_DEFAULTS);
    expect(mid).toBeGreaterThan(floor);
    expect(mid).toBeLessThan(1);
    expect(duckGain(2 - DUCKING_DEFAULTS.attack / 2, spans, DUCKING_DEFAULTS)).toBeLessThan(1);
  });

  it('clipVolumeAt: keyframes (with easing) replace the static volume', () => {
    const c = clip({ id: 'm', volume: 0.5, keyframes: { volume: [kf(0, 0, ease.linear), kf(2, 1)] } });
    expect(clipVolumeAt(c, 1)).toBeCloseTo(0.5, 6);
    expect(clipVolumeAt(c, 5)).toBe(1);
    expect(clipVolumeAt(clip({ id: 's', volume: 0.7 }), 3)).toBe(0.7);
  });

  it('alignedTiming / peakTime: the loudest moment lands on start; what falls before 0 is trimmed from the file', () => {
    expect(alignedTiming({ start: 2, offset: 0 }, 0.3)).toEqual({ start: 1.7, offset: 0 });
    const early = alignedTiming({ start: 0.1, offset: 0 }, 0.3);
    expect(early.start).toBe(0);
    expect(early.offset).toBeCloseTo(0.2, 9);
    expect(peakTime({ rate: 10, values: [0, 0.2, 0.9, 0.3, 1, 0.1] }, 0)).toBe(0.4);
    expect(peakTime({ rate: 10, values: [0, 0.2, 0.9, 0.3, 0.1] }, 0)).toBe(0.2);
  });

  it('gainEnvelope samples volume × ducking at ENVELOPE_RATE', () => {
    const env = gainEnvelope(clip({ id: 'm', volume: 0.8 }), 0, 6, [[2, 4]], DUCKING_DEFAULTS);
    expect(env.length).toBe(6 * ENVELOPE_RATE + 1);
    expect(env[0]).toBeCloseTo(0.8, 6);
    expect(env[3 * ENVELOPE_RATE]).toBeCloseTo(0.8 * floor, 5);
  });
});

describe('audioMix: envelopes only where needed', () => {
  it('ducking: the music gets a gain envelope (amultiply), the voice keeps its plain volume', () => {
    const m = audioMix(
      base([clip({ id: 'music', volume: 0.9 }), clip({ id: 'voice', role: 'voice', start: 2, duration: 3 })], { audioMix: { ducking: { amount: -10, attack: 0.08, release: 0.35 } } }),
      '/p',
      () => 20,
      undefined,
      { envDir: '/tmp/env' },
    )!;
    expect(m.files).toHaveLength(2);
    expect(m.envelopes).toHaveLength(1);
    expect(m.inputs.slice(-8)).toEqual(['-f', 'f32le', '-ar', String(ENVELOPE_RATE), '-ac', '1', '-i', m.envelopes[0].file]);
    expect(m.filter).toContain('[3:a]aresample=48000,pan=stereo|c0=c0|c1=c0[e0]');
    expect(m.filter).toContain('[c0][e0]amultiply[a0]');
    expect(m.filter).toContain('[2:a]atrim=start=0:duration=3,asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=1,adelay=2000:all=1[a1]');
    expect(m.envelopes[0].data[3 * ENVELOPE_RATE]).toBeCloseTo(0.9 * floor, 5);
    expect(m.envelopes[0].data[9 * ENVELOPE_RATE]).toBeCloseTo(0.9, 5);
  });

  it('no keyframes and no ducking: the exact command as before (static volume, no envelope)', () => {
    const m = audioMix(base([clip({ id: 'music', volume: 0.9 }), clip({ id: 'voice', role: 'voice', start: 2 })]), '/p', () => 20)!;
    expect(m.envelopes).toEqual([]);
    expect(m.filter).not.toContain('amultiply');
    expect(m.filter).toContain('volume=0.9');
  });

  it('keyframed volume: envelope with the curve; the delay comes after the multiply (envelope in clip time)', () => {
    const m = audioMix(base([clip({ id: 'm', start: 1, keyframes: { volume: [kf(0, 0, ease.linear), kf(2, 1)] } })]), '/p', () => 20, undefined, { envDir: '/e' })!;
    expect(m.filter).toContain('[c0][e0]amultiply,adelay=1000:all=1[a0]');
    expect(m.envelopes[0].data[ENVELOPE_RATE]).toBeCloseTo(0.5, 5);
  });

  it('alignPeak: shifts the start by the peak; without analysis it plays unaligned and says so', () => {
    const sfx = clip({ id: 'whoosh', role: 'sfx', start: 3, alignPeak: true });
    const m = audioMix(base([sfx]), '/p', () => 20, undefined, { peak: () => 0.4 })!;
    expect(m.filter).toContain('adelay=2600:all=1');
    const warnings: string[] = [];
    const n = audioMix(base([sfx]), '/p', () => 20, (w) => warnings.push(w))!;
    expect(n.filter).toContain('adelay=3000:all=1');
    expect(warnings.join()).toMatch(/alignPeak/);
  });
});

describe('loudness (two-pass loudnorm)', () => {
  const stderr = `[Parsed_loudnorm_0 @ 0x1]\n{\n\t"input_i" : "-21.30",\n\t"input_tp" : "-4.10",\n\t"input_lra" : "6.20",\n\t"input_thresh" : "-31.60",\n\t"output_i" : "-14.02",\n\t"target_offset" : "0.02"\n}\n`;
  it('parses the measure and inserts the linear second pass before the padding', () => {
    const m = parseLoudnorm(stderr)!;
    expect(m).toEqual({ input_i: -21.3, input_tp: -4.1, input_lra: 6.2, input_thresh: -31.6, target_offset: 0.02 });
    expect(parseLoudnorm('no json here')).toBeNull();
    const mix = audioMix(base([clip({ id: 'm' })]), '/p', () => 20)!;
    const ln = withLoudnorm(mix, -14, m);
    expect(ln.filter).toMatch(/\[a0\]anull\[amixed\];\[amixed\]loudnorm=I=-14:TP=-1\.5:LRA=11:measured_I=-21\.3:.*linear=true,aresample=48000,apad\[aout\]$/);
    const args = loudnessMeasureArgs(mix, 10, -14);
    expect(args.slice(0, 8)).toEqual(['-hide_banner', '-nostats', '-f', 'lavfi', '-t', '0.1', '-i', 'anullsrc=r=48000:cl=stereo']); // input 0 = the video pipe's place
    expect(args.join(' ')).toMatch(/\[aout\]atrim=duration=10,loudnorm=I=-14:TP=-1\.5:LRA=11:print_format=json\[lm\] -map \[lm\] -f null -$/);
  });
});

describe('schema + SDK', () => {
  it('audioTrack role/keys/alignPeak, project audioMix/loudness validate', async () => {
    const { validateProject } = await import('../../src/node/io');
    const song = { id: 'as_song', originalName: 'song.mp3', relativePath: 'assets/song.mp3', type: 'audio' as const, hash: 'h', duration: 30 };
    const vo = { ...song, id: 'as_vo', relativePath: 'assets/vo.wav' };
    const p = project({
      name: 'a', aspect: '9:16', assets: [song, vo], loudness: -14, audioMix: { ducking: { amount: -12 } },
      audio: [audioTrack(song, { keys: { volume: [kf(2, 1), kf(0, 0.2)] } }), audioTrack(vo, { role: 'voice', start: 1 }), audioTrack(vo, { role: 'sfx', start: 0.5, alignPeak: true })],
      scenes: [scene('s', 3, [layer.text('x')])],
    });
    expect(p.audio[0].keyframes?.volume?.map((k) => k.time)).toEqual([0, 2]); // sorted
    expect(p.audioMix).toEqual({ ducking: { amount: -12, attack: 0.08, release: 0.35 } });
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok).toBe(true);
    expect(v.ok && v.project.settings.loudness).toBe(-14);
    expect(v.ok && v.project.audio[2]).toMatchObject({ role: 'sfx', alignPeak: true });
  });
});

describe('ducking follows where the voice/sfx actually sounds (active region from the analysis)', () => {
  it('activeRegion: first → last envelope value at ≥ 10% of the max; triggerSpan maps it into the clip, in project time', async () => {
    const { activeRegion, triggerSpan } = await import('../../src/audio/envelope');
    expect(activeRegion({ rate: 10, values: [0, 0.02, 0.5, 1, 0.4, 0.05, 0, 0, 0, 0] })).toEqual([0.2, 0.5]);
    expect(activeRegion({ rate: 10, values: [0, 0, 0] })).toBeNull();
    // clip plays file 0.1 → 1.1 s from project 3 s: the sound at file 0.2–0.5 s is project 3.1–3.4 s
    const span = triggerSpan({ start: 3, offset: 0.1, dur: 1 }, [0.2, 0.5])!;
    expect(span[0]).toBeCloseTo(3.1, 9);
    expect(span[1]).toBeCloseTo(3.4, 9);
    expect(triggerSpan({ start: 3, offset: 0, dur: 1 }, undefined)).toEqual([3, 4]); // no analysis: the whole clip
    expect(triggerSpan({ start: 3, offset: 0, dur: 1 }, null)).toBeNull(); // silent file: never ducks
    expect(triggerSpan({ start: 3, offset: 0.6, dur: 1 }, [0.2, 0.5])).toBeNull(); // the sound was trimmed away
  });

  it('a whoosh with a silent tail ducks the music only around its sound', () => {
    const audio = [clip({ id: 'music' }), clip({ id: 'whoosh', role: 'sfx', start: 2, duration: 3 })];
    const ducking = { audioMix: { ducking: { amount: -10, attack: 0.08, release: 0.35 } } };
    const whole = audioMix(base(audio, ducking), '/p', () => 20, undefined, { envDir: '/e' })!;
    const trimmed = audioMix(base(audio, ducking), '/p', () => 20, undefined, { envDir: '/e', activeRegion: () => [0, 0.4] })!;
    const at = (m: typeof whole, t: number) => m.envelopes[0].data[Math.round(t * ENVELOPE_RATE)];
    expect(at(whole, 2.2)).toBeCloseTo(floor, 4);
    expect(at(trimmed, 2.2)).toBeCloseTo(floor, 4);
    expect(at(whole, 4)).toBeCloseTo(floor, 4); // the whole 3 s clip
    expect(at(trimmed, 4)).toBe(1); // back after 2.4 s + release
  });
});

describe('lint: volume keyframes outside the clip (QA P3-58)', () => {
  it('keys past the clip length warn; when nothing reachable is above 0 the clip is called silent', async () => {
    const { lintProject } = await import('../../src/node/lint');
    const song = { id: 'as_song', originalName: 'song.mp3', relativePath: 'assets/song.mp3', type: 'audio' as const, hash: 'h', duration: 30 };
    const issues = (keys: [number, number][]) =>
      lintProject(project({ name: 'k', aspect: '9:16', assets: [song], scenes: [scene('s', 10, [layer.text('x')])],
        audio: [audioTrack(song, { duration: 1, keys: { volume: keys.map(([t, v]) => kf(t, v, ease.linear)) } })] })).filter((i) => i.rule === 'audio-keyframes');
    expect(issues([[5, 0], [30, 1]])).toEqual([expect.objectContaining({ severity: 'warn', path: 'audio[0].keyframes.volume', message: expect.stringMatching(/0–1 s\): 5 s, 30 s nunca tocam — o clipe fica mudo/) })]);
    expect(issues([[0, 1], [5, 0]])[0].message).not.toMatch(/mudo/);
    expect(issues([[0, 0], [1, 1]])).toEqual([]);
  });
});
