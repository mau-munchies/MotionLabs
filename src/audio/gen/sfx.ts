/**
 * Built-in sound effects (pure, deterministic): whoosh, swoosh, pop, click, riser, impact, ding. Each takes a
 * duration, a brightness (0 dark … 1 bright), a pitch shift and a seed, returns stereo samples peak-normalized to
 * −1 dBFS, and says where its loudest moment is — so `alignPeak` lands a whoosh's peak or a riser's top on the cut.
 */
import { Biquad, Osc, SR, noise, panGains, reverb, saturate, stereo, type Stereo } from './dsp';
import { samplePeak, truePeak } from './loudness';

export const SFX_KINDS = ['whoosh', 'swoosh', 'pop', 'click', 'riser', 'impact', 'ding'] as const;
export type SfxKind = (typeof SFX_KINDS)[number];

export interface SfxOptions {
  /** seconds (each kind has its own default and range) */
  duration?: number;
  /** 0 = dark/soft … 1 = bright/airy (default 0.5) */
  brightness?: number;
  /** semitones up/down (default 0) */
  pitch?: number;
  seed?: number;
}

export interface SfxResult {
  kind: SfxKind;
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  duration: number;
  /** seconds from the start to the loudest moment (what alignPeak lines up with the clip's start) */
  peakAt: number;
}

/** default and allowed duration per kind (s) */
export const SFX_DURATIONS: Record<SfxKind, { def: number; min: number; max: number; what: string }> = {
  whoosh: { def: 0.7, min: 0.25, max: 3, what: 'ar passando (passagem lenta, movimento grande)' },
  swoosh: { def: 0.35, min: 0.12, max: 1.5, what: 'passagem curta e brilhante (corte, transição rápida)' },
  pop: { def: 0.14, min: 0.05, max: 0.6, what: 'bolha/estalo tonal (algo aparece, ícone, selo)' },
  click: { def: 0.05, min: 0.015, max: 0.3, what: 'clique/toque seco (botão, cursor, tap)' },
  riser: { def: 2, min: 0.5, max: 8, what: 'subida de tensão que culmina no fim (antes do drop/da revelação)' },
  impact: { def: 1.2, min: 0.2, max: 4, what: 'impacto grave com cauda (pouso de logo, drop, revelação)' },
  ding: { def: 0.9, min: 0.2, max: 3, what: 'notificação em duas notas (mensagem, conquista, saldo)' },
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function generateSfx(kind: SfxKind, o: SfxOptions = {}): SfxResult {
  const spec = SFX_DURATIONS[kind];
  if (!spec) throw new Error(`efeito desconhecido: ${kind} (use: ${SFX_KINDS.join(', ')})`);
  // out-of-range values are refused, not silently clamped (QA R-18: --duration 9 became 0,3 s without a word)
  if (o.duration !== undefined && !(o.duration >= spec.min && o.duration <= spec.max))
    throw new Error(`${kind}: duração entre ${spec.min} e ${spec.max} s (veio ${o.duration})`);
  if (o.brightness !== undefined && !(o.brightness >= 0 && o.brightness <= 1)) throw new Error(`${kind}: brightness entre 0 e 1 (veio ${o.brightness})`);
  if (o.pitch !== undefined && !(o.pitch >= -24 && o.pitch <= 24)) throw new Error(`${kind}: pitch entre −24 e 24 semitons (veio ${o.pitch})`);
  const dur = o.duration ?? spec.def;
  const bright = clamp01(o.brightness ?? 0.5);
  const ps = 2 ** ((o.pitch ?? 0) / 12);
  const seed = o.seed ?? 1;
  const n = Math.max(1, Math.round(dur * SR));
  const out = stereo(n);
  const rnd = noise(seed);
  const rnd2 = noise(seed + 101);

  if (kind === 'whoosh' || kind === 'swoosh') {
    // band-passed noise whose center sweeps up and back down, swelling to a peak ~2/3 in, panned across
    const swoosh = kind === 'swoosh';
    const peak = swoosh ? 0.55 : 0.62;
    const bpL = new Biquad('bandpass', 500, swoosh ? 1.4 : 0.9);
    const bpR = new Biquad('bandpass', 500, swoosh ? 1.4 : 0.9);
    const lo = (swoosh ? 600 : 250) * ps;
    const hi = (swoosh ? 3000 + 7000 * bright : 1200 + 4500 * bright) * ps;
    const tone = new Osc('sine');
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const rise = u < peak ? (u / peak) ** 2.2 : Math.exp(-((u - peak) / (1 - peak)) * 4);
      const f = lo + (hi - lo) * (u < peak ? u / peak : 1 - 0.7 * ((u - peak) / (1 - peak)));
      if ((i & 15) === 0) {
        bpL.set(f, swoosh ? 1.4 : 0.9);
        bpR.set(f * 1.04, swoosh ? 1.4 : 0.9);
      }
      const [gl, gr] = panGains(-0.8 + 1.6 * u);
      const air = swoosh ? tone.next(f * 0.5) * 0.08 : 0;
      out.l[i] = (bpL.process(rnd()) * 3 + air) * rise * gl;
      out.r[i] = (bpR.process(rnd2()) * 3 + air) * rise * gr;
    }
  } else if (kind === 'pop') {
    // a quick pitch drop (a bubble) with a tiny transient
    let ph = 0;
    const f0 = (700 + 900 * bright) * ps;
    const f1 = 220 * ps;
    for (let i = 0; i < n; i++) {
      const s = i / SR;
      ph += (f1 + (f0 - f1) * Math.exp(-s / 0.012)) / SR;
      const env = Math.min(1, s / 0.0015) * Math.exp(-s / (dur * 0.3));
      const v = Math.sin(2 * Math.PI * ph) * env + (s < 0.003 ? rnd() * 0.3 * (1 - s / 0.003) : 0);
      out.l[i] = v;
      out.r[i] = v;
    }
  } else if (kind === 'click') {
    // a dry tick: a high sine blip + filtered noise, a few milliseconds
    const hp = new Biquad('highpass', (1500 + 4000 * bright) * ps, 0.8);
    const f = (1800 + 2600 * bright) * ps;
    for (let i = 0; i < n; i++) {
      const s = i / SR;
      const env = Math.exp(-s / Math.max(0.003, dur * 0.18));
      const v = (Math.sin(2 * Math.PI * f * s) * 0.6 + hp.process(rnd()) * 0.8) * env;
      out.l[i] = v;
      out.r[i] = v;
    }
  } else if (kind === 'riser') {
    // noise opening upwards + a saw gliss one octave and a half up, crescendo to the very end
    const hpL = new Biquad('highpass', 200, 0.7);
    const hpR = new Biquad('highpass', 200, 0.7);
    const lp = new Biquad('lowpass', 800, 2);
    const saw = new Osc('saw');
    const saw2 = new Osc('saw', 0.4);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const env = u ** 2.4;
      const fc = (200 + (2500 + 7000 * bright) * u ** 1.6) * ps;
      if ((i & 15) === 0) {
        hpL.set(fc * 0.5, 0.7);
        hpR.set(fc * 0.52, 0.7);
        lp.set(fc, 2);
      }
      const f = 110 * ps * 2 ** (1.5 * u);
      const tone = lp.process(saw.next(f) + saw2.next(f * 1.006)) * 0.35;
      out.l[i] = (hpL.process(rnd()) * 0.9 + tone) * env;
      out.r[i] = (hpR.process(rnd2()) * 0.9 + tone) * env;
    }
    // a 4 ms fade so the top does not click
    const f = Math.round(0.004 * SR);
    for (let k = 0; k < f; k++) {
      out.l[n - 1 - k] *= k / f;
      out.r[n - 1 - k] *= k / f;
    }
  } else if (kind === 'impact') {
    // sub drop + noise burst + a reverb tail
    const dry = stereo(n);
    const lp = new Biquad('lowpass', 900 + 5000 * bright, 0.7);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const s = i / SR;
      ph += ((38 + 70 * Math.exp(-s / 0.08)) * ps) / SR;
      const sub = Math.sin(2 * Math.PI * ph) * Math.exp(-s / (dur * 0.35));
      const burst = lp.process(rnd()) * Math.exp(-s / 0.05) * 0.9;
      const v = saturate(sub + burst, 0.8);
      dry.l[i] = v;
      dry.r[i] = v;
    }
    const wet = reverb(dry, { room: 0.86, damp: 0.5 });
    for (let i = 0; i < n; i++) {
      const fade = Math.min(1, (n - i) / (0.05 * SR));
      out.l[i] = (dry.l[i] + wet.l[i] * 0.35) * fade;
      out.r[i] = (dry.r[i] + wet.r[i] * 0.35) * fade;
    }
  } else {
    // ding: two bell notes (a rising fourth), FM, short echo
    const notes = [88, 93];
    for (const [ni, base] of notes.entries()) {
      const t0 = ni * Math.min(0.12, dur * 0.18);
      const f = 440 * 2 ** ((base - 69) / 12) * ps;
      const i0 = Math.round(t0 * SR);
      let pc = 0;
      let pm = 0;
      for (let i = i0; i < n; i++) {
        const s = (i - i0) / SR;
        pc += f / SR;
        pm += (f * 2.01) / SR;
        const idx = (0.6 + 1.6 * bright) * Math.exp(-s / 0.08);
        // the second note is softer: the first attack is the loudest moment (alignPeak puts it on the cue)
        const env = Math.min(1, s / 0.001) * Math.exp(-s / (dur * 0.35)) * (ni ? 0.55 : 1);
        const v = Math.sin(2 * Math.PI * pc + idx * Math.sin(2 * Math.PI * pm)) * env;
        out.l[i] += v * (ni ? 0.8 : 1);
        out.r[i] += v * (ni ? 1 : 0.8);
      }
    }
  }

  // peak-normalize to −1 dBTP and find the loudest moment (10 ms RMS windows)
  const tp = truePeak(out) || samplePeak(out) || 1;
  const g = 10 ** (-1 / 20) / tp;
  let best = 0;
  let bestAt = 0;
  const win = Math.round(0.01 * SR);
  for (let s = 0; s + win <= n || s === 0; s += win) {
    let acc = 0;
    for (let i = s; i < Math.min(n, s + win); i++) acc += out.l[i] * out.l[i] + out.r[i] * out.r[i];
    if (acc > best) {
      best = acc;
      bestAt = s + win / 2;
    }
    if (s + win > n) break;
  }
  for (let i = 0; i < n; i++) {
    out.l[i] *= g;
    out.r[i] *= g;
  }
  return { kind, left: out.l, right: out.r, sampleRate: SR, duration: n / SR, peakAt: Math.min(n, bestAt) / SR };
}
