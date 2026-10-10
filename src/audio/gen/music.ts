/**
 * Built-in music generator (pure, deterministic: same options = same samples). Five styles, each with its tempo,
 * key, progression and instruments; the piece has an intro, a drop (riser into it) and a final hit on the tonic that
 * resolves before the end of the video, the tail ringing out until `duration`. Mastered to −14 LUFS, true peak ≤ −1 dBTP.
 * The beat grid is exact (first beat at 0), so `settings.beat` = { bpm, offset: 0, beatsPerBar: 4 }.
 */
import { SR, addStereo, filterStereo, highpass, pick, pingPong, pumpEnvelope, applyGain, reverb, saturate, stereo, type Stereo } from './dsp';
import { bass808, bell, clap, crash, ep, hat, keys, kick, pad, pluck, shaker, snare, softBass, strings, synthBass, timpani, vinyl } from './instruments';
import { master } from './loudness';
import { generateSfx } from './sfx';

export const MUSIC_STYLES = ['lofi', 'tech', 'corporate', 'trap', 'cinematic'] as const;
export type MusicStyle = (typeof MUSIC_STYLES)[number];

export const STYLE_INFO: Record<MusicStyle, { what: string; bpm: [number, number, number]; key: string; use: string }> = {
  lofi: { what: 'lo-fi suave: Rhodes com sétimas, bateria abafada com swing, chiado de vinil', bpm: [82, 70, 95], key: 'F major', use: 'lifestyle, depoimento, app calmo, café' },
  tech: { what: 'eletrônico pop/tech: bumbo 4/4, palmas, baixo no contratempo, arpejo com delay, pad bombeando', bpm: [124, 112, 132], key: 'A minor', use: 'SaaS, app, lançamento de produto, tech' },
  corporate: { what: 'corporativo leve e otimista: piano em colcheias, pluck, shaker, sino', bpm: [108, 96, 120], key: 'C major', use: 'institucional, B2B, onboarding, explicativo' },
  trap: { what: 'trap/urbano: 808 grave, chimbal com rolos, palma no 3º tempo, caixa seca no 2 e 4, sino escuro com eco', bpm: [140, 128, 156], key: 'C# minor', use: 'moda, esporte, streetwear, hype, jogos' },
  cinematic: { what: 'cinematográfico tenso → resolve: ostinato de cordas, tímpanos, braams, final maior', bpm: [90, 76, 104], key: 'D minor', use: 'trailer, revelação, antes/depois, lançamento épico' },
};

export interface MusicOptions {
  style: MusicStyle;
  /** seconds (≥ 2) */
  duration: number;
  bpm?: number;
  /** "A minor", "Am", "F# major", "Bb" (default per style) */
  key?: string;
  seed?: number;
  /** loudness target in LUFS (default −14) */
  lufs?: number;
  /**
   * second where the drop lands (crash + full groove: the product reveal). The beat grid is shifted so a bar starts
   * there (a short pickup before it); default: after 1–2 bars of intro
   */
  dropAt?: number;
  /**
   * second of the final hit on the tonic (the CTA scene start); default: the last beat leaving ≥ 1.1 s of tail. With
   * `dropAt` too, the tempo is fitted inside the style's range (whole bars between them when possible) unless `bpm` is given
   */
  resolveAt?: number;
}

export interface MusicSection {
  name: 'intro' | 'drop' | 'final';
  start: number;
  end: number;
}

export interface MusicResult {
  style: MusicStyle;
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  duration: number;
  bpm: number;
  beatsPerBar: 4;
  /** first downbeat in seconds (0 unless dropAt/resolveAt shifted the grid; beats fall on offset + k·60/bpm) */
  offset: number;
  key: string;
  seed: number;
  sections: MusicSection[];
  /** where the full groove starts (end of the intro) */
  drop: number;
  /** the final hit on the tonic */
  resolveAt: number;
  lufs: number;
  truePeakDb: number;
  gainReductionDb: number;
}

const NOTE: Record<string, number> = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11 };
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** "A minor" / "Am" / "F#" / "Bb major" → root pitch class + mode */
export function parseKey(k: string): { root: number; minor: boolean; name: string } {
  const m = /^\s*([a-gA-G])\s*([#b♯♭]?)\s*(m(?:in(?:or)?)?|maj(?:or)?|menor|maior)?\s*$/i.exec(k.replace(/\s+/g, ' '));
  if (!m) throw new Error(`tonalidade inválida: "${k}" (use, por exemplo, "A minor", "Am", "F# major", "Bb")`);
  const acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2];
  const name = (m[1] + acc).toLowerCase();
  const root = NOTE[name];
  if (root === undefined) throw new Error(`tonalidade inválida: "${k}"`);
  const q = (m[3] ?? '').toLowerCase();
  const minor = q === 'm' || q.startsWith('min') || q === 'menor';
  return { root, minor, name: `${m[1].toUpperCase()}${acc} ${minor ? 'minor' : 'major'}` };
}

interface Ctx {
  seed: number;
  bpm: number;
  beat: number;
  bar: number;
  D: number;
  drop: number;
  resolveAt: number;
  /** first downbeat: the grid is off + k·beat */
  off: number;
  root: number;
  minor: boolean;
  scale: number[];
  prog: number[];
  sevenths: boolean;
  drums: Stereo;
  bass: Stereo;
  music: Stereo;
  lead: Stereo;
  fx: Stereo;
  kicks: number[];
}

/** scale degree (any integer, wraps octaves) → semitones from the root */
function degSemi(ctx: Ctx, d: number): number {
  const n = ctx.scale.length;
  const oct = Math.floor(d / n);
  return ctx.scale[((d % n) + n) % n] + 12 * oct;
}

/** chord on scale degree `d`, voiced close around `center` (MIDI) */
function chord(ctx: Ctx, d: number, center: number, seventh = ctx.sevenths, major = false): number[] {
  const tones = [0, 2, 4, ...(seventh ? [6] : [])].map((x) => degSemi(ctx, d + x));
  // picardy: the final tonic of a minor piece as a major chord
  if (major && ctx.minor && d % 7 === 0) tones[1] = tones[0] + 4;
  const base = 12 * Math.floor(center / 12) + ctx.root;
  return tones
    .map((s) => {
      let m = base + s;
      while (m > center + 6) m -= 12;
      while (m < center - 6) m += 12;
      return m;
    })
    .sort((a, b) => a - b);
}

/** degree of the chord at time t: the progression is phased so the bar before the final hit is its last chord */
function degreeAt(ctx: Ctx, t: number): number {
  const lastBar = Math.floor((ctx.resolveAt - ctx.off - ctx.beat * 0.5) / ctx.bar);
  const b = Math.floor((t - ctx.off) / ctx.bar);
  const L = ctx.prog.length;
  return ctx.prog[(((b - lastBar - 1) % L) + L * 4) % L + 0] ?? ctx.prog[0];
}

const vel = (ctx: Ctx, i: number, spread = 0.12) => 1 - spread / 2 + spread * pick(ctx.seed, i);

/** all 16th steps in [t0, t1) of the grid (shifted by ctx.off; negative indexes = the pickup): { t, step (0–15 within the bar), bar, index } */
function steps(ctx: Ctx, t0: number, t1: number, swing = 0): { t: number; s: number; bar: number; i: number }[] {
  const out: { t: number; s: number; bar: number; i: number }[] = [];
  const st = ctx.beat / 4;
  for (let i = Math.ceil((t0 - ctx.off) / st - 1e-9); ctx.off + i * st < t1 - 1e-9; i++) {
    const s = ((i % 16) + 16) % 16;
    // swing delays the off-beat 8ths (the "and" of each beat)
    out.push({ t: ctx.off + i * st + (s % 4 === 2 ? swing * st : 0), s, bar: Math.floor(i / 16), i });
  }
  return out;
}

function placeSfx(ctx: Ctx, kind: 'riser' | 'impact', at: number, o: { duration?: number; gain?: number; brightness?: number; endAt?: boolean } = {}): void {
  // a riser that ends at `at` fits in the time before it (an early drop gets a short one, or none)
  if (o.endAt && o.duration !== undefined) {
    if (at < 0.5) return;
    o = { ...o, duration: Math.min(o.duration, at) };
  }
  const s = generateSfx(kind, { duration: o.duration, brightness: o.brightness ?? 0.5, seed: ctx.seed + (kind === 'riser' ? 11 : 13) });
  const start = o.endAt ? at - s.duration : at;
  addStereo(ctx.fx, { l: s.left, r: s.right }, o.gain ?? 0.3, Math.round(start * SR));
}

// ---------- styles ----------

function tech(ctx: Ctx): void {
  const { beat, bar, drop, resolveAt } = ctx;
  for (const st of steps(ctx, 0, resolveAt)) {
    const main = st.t >= drop;
    const d = degreeAt(ctx, st.t);
    const lastBeat = st.t >= resolveAt - beat;
    if (main && st.s % 4 === 0) {
      kick(ctx.drums, st.t, { gain: 0.95 * vel(ctx, st.i, 0.06), punch: 120, decay: 0.28 });
      ctx.kicks.push(st.t);
    }
    if (main && (st.s === 4 || st.s === 12)) clap(ctx.drums, st.t, ctx.seed + st.i, { gain: 0.55 });
    if (main && lastBeat) clap(ctx.drums, st.t, ctx.seed + st.i * 3, { gain: 0.2 + 0.3 * ((st.t - (resolveAt - beat)) / beat) });
    hat(ctx.drums, st.t, ctx.seed + st.i, { gain: (main ? 0.21 : 0.11) * (st.s % 2 ? 0.6 : 1) * vel(ctx, st.i + 999), pan: 0.25 });
    if (main && st.s % 4 === 2) hat(ctx.drums, st.t, ctx.seed + st.i * 7, { gain: 0.12, open: true, pan: -0.2 });
    if (main && st.s % 4 === 2) synthBass(ctx.bass, st.t, beat * 0.45, 33 + ctx.root + degSemi(ctx, d) % 12, { gain: 0.5, cutoff: 380 });
    // arp: chord tones an octave up, 16ths, filtered in the intro
    const notes = chord(ctx, d, 72, false);
    const pat = [0, 1, 2, 1, 0, 2, 1, 2];
    pluck(ctx.lead, st.t, beat / 4, notes[pat[st.s % 8] % notes.length] + (st.s % 8 === 7 ? 12 : 0), { gain: (main ? 0.16 : 0.11) * vel(ctx, st.i + 77), bright: main ? 0.55 : 0.2, pan: st.s % 2 ? 0.3 : -0.3, decay: 0.12 });
    if (st.s === 0) pad(ctx.music, st.t, bar, chord(ctx, d, 64), { gain: 0.11, cutoff: main ? 2400 : 900, attack: 0.08 });
  }
  if (drop > 0) {
    placeSfx(ctx, 'riser', drop, { duration: Math.min(bar, 2.4), gain: 0.22, endAt: true });
    crash(ctx.drums, drop, ctx.seed + 5, { gain: 0.18 });
  }
  placeSfx(ctx, 'riser', resolveAt, { duration: Math.min(beat * 2, 1.6), gain: 0.16, endAt: true });
  final(ctx, { padCenter: 64, bassMidi: 33, impact: 0.3 });
}

function lofi(ctx: Ctx): void {
  const { beat, bar, drop, resolveAt } = ctx;
  const swing = 0.33;
  vinyl(ctx.music, 0, ctx.D, ctx.seed + 3, 0.018);
  const kickSteps = [0, 8];
  const melody = [4, 2, 0, 1, 4, 5, 4, 2];
  for (const st of steps(ctx, 0, resolveAt, swing)) {
    const main = st.t >= drop;
    const d = degreeAt(ctx, st.t);
    if (main && kickSteps.includes(st.s)) {
      kick(ctx.drums, st.t, { gain: 0.95 * vel(ctx, st.i, 0.08), punch: 80, decay: 0.25, drive: 0.3 });
      ctx.kicks.push(st.t);
    }
    // a soft ghost kick on the swung "and" of 3
    if (main && st.s === 10 && st.bar % 2 === 0) kick(ctx.drums, st.t, { gain: 0.4, punch: 60, decay: 0.2, drive: 0.2 });
    if (main && (st.s === 4 || st.s === 12)) snare(ctx.drums, st.t, ctx.seed + st.i, { gain: 0.75, bright: 0.3, decay: 0.12 });
    if (main && st.s % 2 === 0) hat(ctx.drums, st.t, ctx.seed + st.i, { gain: (st.s % 4 ? 0.1 : 0.15) * vel(ctx, st.i + 5, 0.2), tone: 6000, pan: 0.2 });
    if (main && (st.s === 0 || st.s === 10)) softBass(ctx.bass, st.t, beat * (st.s === 0 ? 0.9 : 0.7), 36 + ((ctx.root + degSemi(ctx, d)) % 12), { gain: 0.5 });
    if (st.s === 0) ep(ctx.music, st.t, bar * 0.95, chord(ctx, d, 62, true), { gain: 0.12 });
    // a small motif on the EP every half bar in the main part
    if (main && (st.s === 4 || st.s === 12) && pick(ctx.seed, st.i) > 0.35) {
      const m = 72 + ctx.root + degSemi(ctx, melody[(st.bar * 2 + (st.s === 12 ? 1 : 0)) % melody.length]) % 12;
      ep(ctx.lead, st.t, beat * 1.2, [m], { gain: 0.1 });
    }
  }
  final(ctx, { padCenter: 62, bassMidi: 36, impact: 0, soft: true });
}

function corporate(ctx: Ctx): void {
  const { beat, bar, drop, resolveAt } = ctx;
  for (const st of steps(ctx, 0, resolveAt)) {
    const main = st.t >= drop;
    const d = degreeAt(ctx, st.t);
    const notes = chord(ctx, d, 64, false);
    if (main && (st.s === 0 || st.s === 8)) {
      kick(ctx.drums, st.t, { gain: 0.75, punch: 90, decay: 0.24, drive: 0.3 });
      ctx.kicks.push(st.t);
    }
    if (main && (st.s === 4 || st.s === 12)) clap(ctx.drums, st.t, ctx.seed + st.i, { gain: 0.4 });
    if (main) shaker(ctx.drums, st.t, ctx.seed + st.i, { gain: st.s % 2 ? 0.11 : 0.18, pan: 0.3 });
    if (main && st.t >= resolveAt - beat && st.s % 2 === 0) snare(ctx.drums, st.t, ctx.seed + st.i * 5, { gain: 0.25 + 0.3 * ((st.t - (resolveAt - beat)) / beat), bright: 0.6 });
    // piano: chord on every 8th (pulse), stronger on the beat
    if (st.s % 2 === 0) keys(ctx.music, st.t, beat * 0.45, notes, { gain: (st.s % 4 ? 0.12 : 0.17) * vel(ctx, st.i + 3) });
    // pluck ostinato: rising chord tones in 8ths, an octave up
    if (st.s % 2 === 0) pluck(ctx.lead, st.t, beat / 2, notes[(st.s / 2) % notes.length] + 12, { gain: 0.14 * vel(ctx, st.i + 9), bright: 0.7, wave: 'triangle', pan: (st.s % 4 ? 0.35 : -0.35), decay: 0.3 });
    if (main && st.s % 4 === 0) softBass(ctx.bass, st.t, beat * 0.9, 36 + ((ctx.root + degSemi(ctx, d)) % 12), { gain: 0.5 });
    if (main && st.s === 0) bell(ctx.lead, st.t, notes[notes.length - 1] + 12, { gain: 0.1, decay: 1.2, bright: 0.6, pan: 0.2 });
    if (main && st.s === 0) strings(ctx.music, st.t, bar, chord(ctx, d, 60, false), { gain: 0.06, cutoff: 1800, attack: 0.4 });
  }
  if (drop > 0) {
    placeSfx(ctx, 'riser', drop, { duration: Math.min(bar, 1.8), gain: 0.14, brightness: 0.7, endAt: true });
    crash(ctx.drums, drop, ctx.seed + 5, { gain: 0.13 });
  }
  final(ctx, { padCenter: 64, bassMidi: 36, impact: 0.15, keysFinal: true });
}

function trap(ctx: Ctx): void {
  const { beat, bar, drop, resolveAt } = ctx;
  // kicks on the 8th grid (16th-offset kicks read as off-grid onsets and the tempo is lost)
  // (a 0/6/10 kick every bar repeats a 6-sixteenth gap and pulls a detector to 2/3 of the tempo: once per 2 bars)
  const kickA = [0, 10];
  const kickB = [0, 6, 10];
  const pent = ctx.minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
  for (const st of steps(ctx, 0, resolveAt)) {
    const main = st.t >= drop;
    const d = degreeAt(ctx, st.t);
    const ks = st.bar % 2 ? kickB : kickA;
    if (main && ks.includes(st.s)) {
      // the downbeat kick hits hard, the syncopated ones are lighter (they must not outweigh the beats)
      kick(ctx.drums, st.t, { gain: st.s === 0 ? 0.85 : 0.5, punch: st.s === 0 ? 140 : 90, decay: 0.18 });
      ctx.kicks.push(st.t);
      const root = 36 + ((ctx.root + degSemi(ctx, d)) % 12);
      const note = st.s === 10 && st.bar % 2 ? root + 7 : root;
      const next = ks.find((x) => x > st.s);
      const dur = ((next ?? 16) - st.s) * (beat / 4) * 0.95;
      bass808(ctx.bass, st.t, dur, note, { gain: st.s === 0 ? 0.5 : 0.35 });
    }
    // snaps on beats 2 and 4: every beat has an attack (the clap/snare stays on 3, half-time)
    if (main && (st.s === 4 || st.s === 12)) snare(ctx.drums, st.t, ctx.seed + st.i * 11, { gain: 0.55, bright: 0.8, decay: 0.06, pan: 0.1 });
    if (main && st.s === 8) {
      clap(ctx.drums, st.t, ctx.seed + st.i, { gain: 1 });
      snare(ctx.drums, st.t, ctx.seed + st.i + 1, { gain: 0.6, bright: 0.7, decay: 0.12 });
    }
    // hats: 8ths, a roll (32nds) on the last beat of every 2nd bar
    const roll = main && st.bar % 2 === 1 && st.s >= 12;
    if (roll) for (const h of [0, 0.5]) hat(ctx.drums, st.t + h * (beat / 4), ctx.seed + st.i * 2 + (h ? 1 : 0), { gain: 0.1 + 0.05 * h, pan: 0.2 });
    else if (st.s % 2 === 0) hat(ctx.drums, st.t, ctx.seed + st.i, { gain: (main ? 0.14 : 0.07) * (st.s % 4 ? 0.7 : 1), pan: 0.2 });
    if (main && st.s === 14 && st.bar % 2 === 0) hat(ctx.drums, st.t, ctx.seed + st.i * 3, { gain: 0.1, open: true, pan: -0.25 });
    // dark bell melody: minor pentatonic, seeded rhythm
    if (st.s % 2 === 0 && pick(ctx.seed, st.i + 400) > (main ? 0.55 : 0.65)) {
      const m = 72 + ctx.root + pent[Math.floor(pick(ctx.seed, st.i + 500) * pent.length)];
      bell(ctx.lead, st.t, m, { gain: 0.12, decay: 0.7, bright: 0.3, pan: pick(ctx.seed, st.i) - 0.5 });
    }
    if (st.s === 0) pad(ctx.music, st.t, bar, chord(ctx, d, 60), { gain: 0.08, cutoff: main ? 1400 : 700, attack: 0.3, wave: 'square' });
  }
  if (drop > 0) crash(ctx.drums, drop, ctx.seed + 5, { gain: 0.12 });
  final(ctx, { padCenter: 60, bassMidi: 36, impact: 0.3, use808: true });
}

function cinematic(ctx: Ctx): void {
  const { beat, bar, drop, resolveAt, D } = ctx;
  for (const st of steps(ctx, 0, resolveAt)) {
    const main = st.t >= drop;
    const d = degreeAt(ctx, st.t);
    const prog = st.t / resolveAt; // tension grows over the piece
    // ostinato: low strings on 8ths (root, octave), filter opening with the tension
    if (st.s % 2 === 0) {
      const r = 36 + ((ctx.root + degSemi(ctx, d)) % 12);
      strings(ctx.bass, st.t, beat * 0.4, [st.s % 4 ? r + 12 : r], { gain: 0.16 + 0.12 * prog, cutoff: 500 + 2200 * prog, attack: 0.01, release: 0.08 });
    }
    // tension ticks
    if (st.s % 2 === 0) hat(ctx.drums, st.t, ctx.seed + st.i, { gain: (main ? 0.13 : 0.08) * (st.s % 4 ? 0.6 : 1), tone: 8000 });
    if (main && st.s % 4 === 0 && st.s !== 0 && !(prog > 0.5 && st.s === 8)) kick(ctx.drums, st.t, { gain: 0.45, punch: 60, decay: 0.2, low: 55, drive: 0.2 });
    if (main && (st.s === 0 || (prog > 0.5 && st.s === 8))) {
      timpani(ctx.drums, st.t, ctx.seed + st.i, { gain: 0.75, pitch: 41 + ((ctx.root + 12) % 12) * 1.0 + 30 });
      ctx.kicks.push(st.t);
    }
    if (st.t >= resolveAt - beat && st.s % 1 === 0) timpani(ctx.drums, st.t, ctx.seed + st.i * 9, { gain: 0.25 + 0.4 * ((st.t - (resolveAt - beat)) / beat), pitch: 70 });
    if (st.s === 0) strings(ctx.music, st.t, bar, chord(ctx, d, 64, false), { gain: 0.09 + 0.1 * prog, cutoff: 1200 + 2500 * prog, attack: 0.5 });
    // braams in the second half: low stack, filter sweep
    if (main && st.s === 0 && prog > 0.45) strings(ctx.music, st.t, bar * 0.8, chord(ctx, d, 45, false), { gain: 0.12, cutoff: 900, attack: 0.05, release: 0.6 });
  }
  placeSfx(ctx, 'riser', resolveAt, { duration: Math.min(beat * 3, 2.5), gain: 0.25, brightness: 0.4, endAt: true });
  final(ctx, { padCenter: 64, bassMidi: 38, impact: 0.45, cinematic: true, tail: D - resolveAt });
}

/** the final hit on the tonic: chord held to the end, bass, kick/impact, crash */
function final(ctx: Ctx, o: { padCenter: number; bassMidi: number; impact: number; soft?: boolean; use808?: boolean; keysFinal?: boolean; cinematic?: boolean; tail?: number }): void {
  const t = ctx.resolveAt;
  const hold = Math.max(0.3, ctx.D - t - 0.3);
  const tonic = chord(ctx, 0, o.padCenter, !o.cinematic && ctx.sevenths, true);
  const root = o.bassMidi + (ctx.root % 12);
  if (o.cinematic) {
    strings(ctx.music, t, hold, tonic, { gain: 0.22, cutoff: 3500, attack: 0.02, release: 0.4 });
    strings(ctx.bass, t, hold, [root, root + 12], { gain: 0.25, cutoff: 1200, attack: 0.02 });
  } else if (o.soft) {
    ep(ctx.music, t, hold, tonic, { gain: 0.24 });
    softBass(ctx.bass, t, hold * 0.8, root, { gain: 0.5 });
  } else {
    pad(ctx.music, t, hold, tonic, { gain: 0.14, cutoff: 2600, attack: 0.01, release: 0.3 });
    if (o.keysFinal) keys(ctx.music, t, hold, tonic, { gain: 0.2 });
    if (o.use808) bass808(ctx.bass, t, Math.min(hold, 1.6), root, { gain: 0.75 });
    else softBass(ctx.bass, t, Math.min(hold, 1.5), root, { gain: 0.55 });
  }
  if (!o.cinematic) kick(ctx.drums, t, { gain: o.soft ? 0.6 : 0.95, punch: o.soft ? 60 : 120, decay: 0.35 });
  // cinematic: a full timpani stroke on the hit — the roll before it must not sound like the arrival
  else timpani(ctx.drums, t, ctx.seed + 98, { gain: 1, pitch: 62 });
  ctx.kicks.push(t);
  if (o.impact > 0) placeSfx(ctx, 'impact', t, { gain: o.impact, duration: Math.min(1.8, hold + 0.2), brightness: 0.4 });
  if (!o.soft) crash(ctx.drums, t, ctx.seed + 99, { gain: 0.16, decay: 1.8 });
  bell(ctx.lead, t, tonic[tonic.length - 1] + 12, { gain: o.soft ? 0.06 : 0.09, decay: 1.5, bright: 0.4 });
}

const RENDER: Record<MusicStyle, (ctx: Ctx) => void> = { lofi, tech, corporate, trap, cinematic };
const PROG: Record<MusicStyle, number[]> = {
  lofi: [1, 4, 0, 5], // ii7 – V7 – Imaj7 – vi7
  tech: [0, 5, 2, 6], // i – VI – III – VII
  corporate: [0, 4, 5, 3], // I – V – vi – IV
  trap: [0, 5, 3, 4], // i – VI – iv – v
  cinematic: [0, 5, 3, 4], // i – VI – iv – v → I (picardy)
};

export interface MusicPlan {
  style: MusicStyle;
  bpm: number;
  /** seconds per beat (60 / bpm) */
  beat: number;
  /** seconds per bar (4 beats) */
  barSec: number;
  /** first downbeat: beats fall on offset + k·beat (settings.beat.offset) */
  offset: number;
  key: string;
  seed: number;
  duration: number;
  /** where the full groove starts */
  drop: number;
  /** the final hit on the tonic */
  resolveAt: number;
  sections: MusicSection[];
}

/**
 * The soundtrack's timing WITHOUT generating or writing anything: the tempo, beat/bar length, grid offset, drop, final
 * hit and sections that generateMusic / musicAsset produce with the same options (they use this very function). Size
 * the scenes with it before the project exists: musicPlan → build → writeProject → musicAsset (same options).
 */
export function musicPlan(o: MusicOptions): MusicPlan {
  const t = timing(o);
  return {
    style: o.style, bpm: t.bpm, beat: t.beat, barSec: t.bar, offset: round(t.off, 6), key: t.key.name, seed: t.seed, duration: t.D,
    drop: round(t.drop), resolveAt: round(t.resolveAt), sections: sectionsOf(t.drop, t.resolveAt, t.D),
  };
}

function sectionsOf(drop: number, resolveAt: number, D: number): MusicSection[] {
  return [
    ...(drop > 0 ? [{ name: 'intro' as const, start: 0, end: round(drop) }] : []),
    { name: 'drop', start: round(drop), end: round(resolveAt) },
    { name: 'final', start: round(resolveAt), end: round(D) },
  ];
}

/** validated options → tempo, grid and structure (shared by musicPlan and generateMusic) */
function timing(o: MusicOptions) {
  const style = o.style;
  const info = STYLE_INFO[style];
  if (!info) throw new Error(`estilo de trilha desconhecido: ${style} (use: ${MUSIC_STYLES.join(', ')})`);
  if (!(o.duration >= 2 && o.duration <= 600)) throw new Error(`duração da trilha: entre 2 e 600 s (veio ${o.duration})`);
  const [defBpm, minBpm, maxBpm] = info.bpm;
  const D = o.duration;
  const T = o.dropAt, R = o.resolveAt;
  if (R !== undefined && !(R >= 0.5 && D - R >= 0.6 - 1e-9)) throw new Error(`resolveAt ${R} s: o acorde final precisa de ≥ 0,5 s antes e ≥ 0,6 s de cauda até o fim (${D} s)`);
  if (T !== undefined && !(T >= 0 && T < (R ?? D) - 0.8)) throw new Error(`dropAt ${T} s: precisa ficar entre 0 e ${round((R ?? D) - 0.8, 2)} s (antes do final, com espaço para o groove)`);
  // drop and final both pinned: fit the tempo so they are a whole number of beats apart (whole bars when possible)
  const bpm = o.bpm ?? (T !== undefined && R !== undefined ? fitBpm(R - T, defBpm, minBpm, maxBpm) : defBpm);
  if (!(bpm >= minBpm - 1e-9 && bpm <= maxBpm + 1e-9)) throw new Error(`BPM ${bpm} fora da faixa do estilo ${style} (${minBpm}–${maxBpm})`);
  const key = parseKey(o.key ?? info.key);
  const seed = Math.floor(o.seed ?? 1);
  const beat = 60 / bpm;
  const bar = beat * 4;
  if (T !== undefined && R !== undefined) {
    const n = (R - T) / beat;
    if (Math.abs(n - Math.round(n)) * beat > 1e-3)
      throw new Error(`com bpm ${bpm} fixo, dropAt ${T} s e resolveAt ${R} s não ficam a um número inteiro de batidas (${round(n, 2)}): omita bpm para o tempo se ajustar`);
  }
  // the grid: a downbeat on the drop (or on the final hit); before the first downbeat, a pickup
  const pin = T ?? R ?? 0;
  let off = ((pin % bar) + bar) % bar;
  if (bar - off < 1e-6) off = 0;
  // the final hit: the requested second, or the last beat that leaves ≥ 1.1 s (1.6 s in cinematic) of tail
  const tailMin = style === 'cinematic' ? 1.6 : 1.1;
  const resolveAt = R ?? off + Math.max(1, Math.floor((D - tailMin - off) / beat + 1e-9)) * beat;
  const bars = (resolveAt - off) / bar;
  const introBars = bars >= 10 ? 2 : bars >= 4 ? 1 : 0;
  let drop = T ?? off + introBars * bar;
  if (T === undefined && drop < beat) drop = 0;
  if (T !== undefined && resolveAt - T < 2 * beat - 1e-6) throw new Error(`dropAt ${T} s fica a menos de 2 batidas do final (${round(resolveAt, 2)} s): aproxime o drop do início ou passe resolveAt`);
  return { style, bpm, beat, bar, off, resolveAt, drop, key, seed, D };
}

export function generateMusic(o: MusicOptions): MusicResult {
  const { style, bpm, beat, bar, off, resolveAt, drop, key, seed, D } = timing(o);
  const n = Math.round(D * SR);
  const ctx: Ctx = {
    seed, bpm, beat, bar, D, drop, resolveAt, off, root: key.root, minor: key.minor, scale: key.minor ? MINOR : MAJOR,
    prog: PROG[style], sevenths: style === 'lofi',
    drums: stereo(n), bass: stereo(n), music: stereo(n), lead: stereo(n), fx: stereo(n), kicks: [],
  };
  RENDER[style](ctx);

  // buses: sidechain pump (music/bass under the kick), lead delay, shared reverb
  // the pump's swell after each kick reads as a second onset to the beat detector: only where the kick is strong
  const pump = { lofi: 0, tech: 0.55, corporate: 0.2, trap: 0, cinematic: 0 }[style];
  if (pump > 0) {
    const g = pumpEnvelope(n, ctx.kicks, pump, beat * 0.55);
    applyGain(ctx.music, g);
    applyGain(ctx.bass, pumpEnvelope(n, ctx.kicks, pump * 0.6, beat * 0.4));
  }
  // tech: dotted-8th echoes; trap: 8th echoes (a dotted-8th grid of bells pulls a beat detector to 2/3 of the tempo)
  const echoes = style === 'tech' ? pingPong(ctx.lead, beat * 0.75, 0.32, 3000) : style === 'trap' ? pingPong(ctx.lead, beat * 0.5, 0.3, 2800) : null;
  const send = stereo(n);
  addStereo(send, ctx.music, 1);
  addStereo(send, ctx.lead, 0.8);
  addStereo(send, ctx.drums, style === 'cinematic' ? 0.5 : 0.12);
  const wet = reverb(send, { room: style === 'cinematic' ? 0.88 : style === 'lofi' ? 0.7 : 0.78, damp: 0.4 });
  // a real room swallows the highs: without this the hats' tail became a steady wash above 12 kHz (QA, tech)
  filterStereo(wet, 'lowpass', 8000, 0.6);

  const mix = stereo(n);
  addStereo(mix, ctx.drums, 1);
  addStereo(mix, ctx.bass, 1);
  addStereo(mix, ctx.music, 1);
  addStereo(mix, ctx.lead, 1);
  addStereo(mix, ctx.fx, 1);
  if (echoes) addStereo(mix, echoes, 0.35);
  addStereo(mix, wet, style === 'cinematic' ? 0.55 : 0.3);
  highpass(mix, 28);
  if (style === 'lofi') filterStereo(mix, 'lowpass', 7500, 0.6);
  // glue: gentle saturation
  for (const ch of [mix.l, mix.r]) for (let i = 0; i < n; i++) ch[i] = saturate(ch[i], 0.15);
  // the last 120 ms fade out: the file ends in silence exactly at `duration`
  const fade = Math.round(0.12 * SR);
  for (let k = 0; k < fade; k++) {
    const g = k / fade;
    mix.l[n - 1 - k] *= g;
    mix.r[n - 1 - k] *= g;
  }
  const rep = master(mix, o.lufs ?? -14, -1);
  const sections = sectionsOf(drop, resolveAt, D);
  return {
    style, left: mix.l, right: mix.r, sampleRate: SR, duration: n / SR, bpm, beatsPerBar: 4, offset: round(off, 6), key: key.name, seed,
    sections, drop: round(drop), resolveAt: round(resolveAt),
    lufs: round(rep.lufs, 2), truePeakDb: round(rep.truePeakDb, 2), gainReductionDb: round(rep.gainReductionDb, 2),
  };
}

/**
 * the tempo inside [min, max] closest to `def` that puts a whole number of beats in `span` seconds — whole bars
 * preferred (the final lands on a downbeat), then half bars
 */
function fitBpm(span: number, def: number, min: number, max: number): number {
  let best = NaN, score = Infinity;
  for (let n = Math.max(2, Math.ceil((span * min) / 60 - 1e-9)); n <= Math.floor((span * max) / 60 + 1e-9); n++) {
    // 4 decimals: a readable settings.beat (124.99999999999999 → 125); the drift is microseconds over the piece
    const bpm = Math.round(((60 * n) / span) * 1e4) / 1e4;
    const sc = Math.abs(bpm - def) / def + (n % 4 ? 0.05 : 0) + (n % 2 ? 0.05 : 0);
    if (sc < score) [best, score] = [bpm, sc];
  }
  if (!Number.isFinite(best)) throw new Error(`dropAt e resolveAt a ${round(span, 2)} s: perto demais para caber 2 batidas no tempo do estilo (${min}–${max} BPM)`);
  return best;
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
