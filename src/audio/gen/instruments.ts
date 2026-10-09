/**
 * Synthesized instruments for the built-in music (pure, deterministic). Each one writes a note/hit into a stereo bus
 * at a time in seconds; randomness (noise, humanization) comes from the seed passed in.
 */
import { Biquad, Osc, SR, adsr, addMono, midiHz, noise, saturate, type Stereo, type Wave } from './dsp';

const at = (t: number) => Math.round(t * SR);
const len = (s: number) => Math.max(1, Math.round(s * SR));

// ---------- drums ----------

/** kick: sine with a fast pitch drop + a short click; `punch` raises the start pitch, `decay` the body length */
export function kick(bus: Stereo, t: number, o: { gain?: number; decay?: number; punch?: number; low?: number; drive?: number } = {}): void {
  const n = len((o.decay ?? 0.32) + 0.05);
  const buf = new Float32Array(n);
  const low = o.low ?? 48;
  const hi = low + (o.punch ?? 110);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    const f = low + (hi - low) * Math.exp(-s / 0.03);
    ph += f / SR;
    const body = Math.sin(2 * Math.PI * ph) * Math.exp(-s / (o.decay ?? 0.32) * 2.2);
    const click = s < 0.004 ? (1 - s / 0.004) * 0.6 * Math.sin(2 * Math.PI * 3000 * s) : 0;
    buf[k] = saturate(body + click, o.drive ?? 0.6);
  }
  addMono(bus, at(t), buf, o.gain ?? 1);
}

/** snare: tuned body + band-passed noise; `bright` 0..1 opens the noise */
export function snare(bus: Stereo, t: number, seed: number, o: { gain?: number; bright?: number; decay?: number; pan?: number } = {}): void {
  const decay = o.decay ?? 0.18;
  const n = len(decay * 2.2);
  const buf = new Float32Array(n);
  const rnd = noise(seed);
  const bp = new Biquad('bandpass', 1800 + 2500 * (o.bright ?? 0.5), 0.8);
  const hp = new Biquad('highpass', 400);
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    const tone = Math.sin(2 * Math.PI * (185 + 40 * Math.exp(-s / 0.01)) * s) * Math.exp(-s / 0.06) * 0.5;
    const nz = hp.process(bp.process(rnd())) * Math.exp(-s / decay) * 2.2;
    buf[k] = tone + nz;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.8, o.pan ?? 0);
}

/** clap: three quick noise bursts and a short tail, band-passed around 1.2 kHz */
export function clap(bus: Stereo, t: number, seed: number, o: { gain?: number; pan?: number; decay?: number } = {}): void {
  const n = len(0.35);
  const buf = new Float32Array(n);
  const rnd = noise(seed);
  const bp = new Biquad('bandpass', 1250, 1.1);
  const hp = new Biquad('highpass', 700);
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    let env = 0;
    for (const b of [0, 0.011, 0.022]) if (s >= b) env = Math.max(env, Math.exp(-(s - b) / 0.006));
    env = Math.max(env, s >= 0.022 ? 0.6 * Math.exp(-(s - 0.022) / (o.decay ?? 0.11)) : 0);
    buf[k] = hp.process(bp.process(rnd())) * env * 3;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.7, o.pan ?? 0);
}

/** hi-hat (closed or open): high-passed noise with a metallic band */
export function hat(bus: Stereo, t: number, seed: number, o: { gain?: number; open?: boolean; pan?: number; tone?: number } = {}): void {
  const decay = o.open ? 0.22 : 0.035;
  const n = len(decay * 4);
  const buf = new Float32Array(n);
  const rnd = noise(seed);
  const hp = new Biquad('highpass', o.tone ?? 7500, 0.7);
  const pk = new Biquad('peak', 10000, 1.5, 6);
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    buf[k] = pk.process(hp.process(rnd())) * Math.exp(-s / decay);
  }
  addMono(bus, at(t), buf, o.gain ?? 0.25, o.pan ?? 0);
}

/** shaker: short band-passed noise with a soft attack */
export function shaker(bus: Stereo, t: number, seed: number, o: { gain?: number; pan?: number } = {}): void {
  const n = len(0.09);
  const buf = new Float32Array(n);
  const rnd = noise(seed);
  const bp = new Biquad('bandpass', 6500, 1.2);
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    buf[k] = bp.process(rnd()) * Math.min(1, s / 0.012) * Math.exp(-s / 0.03) * 2;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.2, o.pan ?? 0);
}

/** crash/cymbal swell: long high-passed noise */
export function crash(bus: Stereo, t: number, seed: number, o: { gain?: number; decay?: number } = {}): void {
  const decay = o.decay ?? 1.4;
  const n = len(decay * 2.5);
  const rndL = noise(seed);
  const rndR = noise(seed + 77);
  const hpL = new Biquad('highpass', 5000, 0.6);
  const hpR = new Biquad('highpass', 5000, 0.6);
  const i0 = at(t);
  const g = o.gain ?? 0.22;
  for (let k = 0; k < n && i0 + k < bus.l.length; k++) {
    if (i0 + k < 0) continue;
    const s = k / SR;
    const env = Math.min(1, s / 0.003) * Math.exp(-s / decay);
    bus.l[i0 + k] += hpL.process(rndL()) * env * g;
    bus.r[i0 + k] += hpR.process(rndR()) * env * g;
  }
}

/** timpani-like low drum: pitched sine drop + soft noise thump */
export function timpani(bus: Stereo, t: number, seed: number, o: { gain?: number; pitch?: number } = {}): void {
  const n = len(1.6);
  const buf = new Float32Array(n);
  const rnd = noise(seed);
  const lp = new Biquad('lowpass', 400);
  const f0 = o.pitch ?? 82;
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    ph += (f0 * (1 + 0.25 * Math.exp(-s / 0.05))) / SR;
    buf[k] = Math.sin(2 * Math.PI * ph) * Math.exp(-s / 0.45) + lp.process(rnd()) * Math.exp(-s / 0.03) * 0.6;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.8);
}

// ---------- tonal ----------

/** 808 bass: sine with a short pitch punch, optional glide from the previous note, soft-clipped */
export function bass808(bus: Stereo, t: number, dur: number, midi: number, o: { gain?: number; glideFrom?: number; drive?: number } = {}): void {
  const n = len(dur + 0.08);
  const buf = new Float32Array(n);
  const f1 = midiHz(midi);
  const f0 = o.glideFrom !== undefined ? midiHz(o.glideFrom) : f1;
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    const glide = o.glideFrom !== undefined ? f0 + (f1 - f0) * Math.min(1, s / 0.07) : f1;
    const f = glide * (1 + 0.6 * Math.exp(-s / 0.012));
    ph += f / SR;
    // decays like a real 808 (a flat sustain masks the next kick's attack)
    const env = adsr(s, dur, 0.002, 0.3, 0.35, 0.06);
    buf[k] = saturate(Math.sin(2 * Math.PI * ph) * env, o.drive ?? 1.2);
  }
  addMono(bus, at(t), buf, o.gain ?? 0.8);
}

/** synth bass: saw through a resonant low-pass with an envelope (plucky, tight) */
export function synthBass(bus: Stereo, t: number, dur: number, midi: number, o: { gain?: number; cutoff?: number; wave?: Wave } = {}): void {
  const n = len(dur + 0.05);
  const buf = new Float32Array(n);
  const osc = new Osc(o.wave ?? 'saw');
  const sub = new Osc('sine');
  const lp = new Biquad('lowpass', 600, 1.2);
  const f = midiHz(midi);
  const base = o.cutoff ?? 500;
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    if ((k & 15) === 0) lp.set(base + 2200 * Math.exp(-s / 0.06), 1.2);
    const env = adsr(s, dur, 0.003, 0.12, 0.7, 0.04);
    buf[k] = (lp.process(osc.next(f)) * 0.7 + sub.next(f) * 0.5) * env;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.55);
}

/** sine/triangle bass (soft, round) */
export function softBass(bus: Stereo, t: number, dur: number, midi: number, o: { gain?: number } = {}): void {
  const n = len(dur + 0.1);
  const buf = new Float32Array(n);
  const osc = new Osc('triangle');
  const sub = new Osc('sine');
  const lp = new Biquad('lowpass', 900);
  const f = midiHz(midi);
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    const env = adsr(s, dur, 0.008, 0.3, 0.6, 0.08);
    buf[k] = lp.process(osc.next(f) * 0.6 + sub.next(f) * 0.7) * env;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.6);
}

/** pluck: detuned saw/square through a closing low-pass (arps, ostinatos) */
export function pluck(bus: Stereo, t: number, dur: number, midi: number, o: { gain?: number; bright?: number; pan?: number; wave?: Wave; decay?: number } = {}): void {
  const decay = o.decay ?? 0.25;
  const n = len(Math.min(dur, decay * 3) + 0.05);
  const buf = new Float32Array(n);
  const a = new Osc(o.wave ?? 'saw', 0);
  const b = new Osc(o.wave ?? 'saw', 0.37);
  const lp = new Biquad('lowpass', 2000, 0.9);
  const f = midiHz(midi);
  const bright = o.bright ?? 0.5;
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    if ((k & 15) === 0) lp.set(300 + (1500 + 6000 * bright) * Math.exp(-s / (decay * 0.5)), 0.9);
    const env = Math.min(1, s / 0.002) * Math.exp(-s / decay);
    buf[k] = lp.process(a.next(f * 1.003) + b.next(f * 0.997)) * env * 0.5;
  }
  addMono(bus, at(t), buf, o.gain ?? 0.35, o.pan ?? 0);
}

/** pad: per note, 3 detuned saws through a soft low-pass, slow attack/release, spread across the stereo field */
export function pad(bus: Stereo, t: number, dur: number, notes: number[], o: { gain?: number; cutoff?: number; attack?: number; release?: number; wave?: Wave } = {}): void {
  const attack = o.attack ?? 0.35;
  const release = o.release ?? 0.6;
  const n = len(dur + release);
  for (const [ni, midi] of notes.entries()) {
    for (const [vi, det] of [-0.11, 0, 0.12].entries()) {
      const buf = new Float32Array(n);
      const osc = new Osc(o.wave ?? 'saw', (ni * 0.31 + vi * 0.17) % 1);
      const lp = new Biquad('lowpass', o.cutoff ?? 1800, 0.6);
      const f = midiHz(midi + det);
      for (let k = 0; k < n; k++) {
        const s = k / SR;
        buf[k] = lp.process(osc.next(f)) * adsr(s, dur, attack, 0.5, 0.85, release);
      }
      addMono(bus, at(t), buf, (o.gain ?? 0.12) / Math.sqrt(notes.length), (vi - 1) * 0.6 + (ni % 2 ? 0.15 : -0.15));
    }
  }
}

/** electric piano (FM, Rhodes-like): bell attack fading into a mellow tone, gentle tremolo */
export function ep(bus: Stereo, t: number, dur: number, notes: number[], o: { gain?: number; wobble?: number } = {}): void {
  const n = len(dur + 0.5);
  for (const [ni, midi] of notes.entries()) {
    const buf = new Float32Array(n);
    const f = midiHz(midi);
    let pc = 0;
    let pm = 0;
    for (let k = 0; k < n; k++) {
      const s = k / SR;
      const wob = 1 + (o.wobble ?? 0.0025) * Math.sin(2 * Math.PI * 0.6 * s);
      pm += (f * wob) / SR;
      const index = 1.6 * Math.exp(-s / 0.35) + 0.25;
      pc += (f * wob) / SR;
      const v = Math.sin(2 * Math.PI * pc + index * Math.sin(2 * Math.PI * pm));
      // light tremolo: a deep one reads as a stream of onsets to a beat detector (and sounds seasick)
      const env = adsr(s, dur, 0.004, 1.2, 0.35, 0.4) * (1 + 0.02 * Math.sin(2 * Math.PI * 4.5 * s));
      buf[k] = v * env;
    }
    addMono(bus, at(t + ni * 0.012), buf, (o.gain ?? 0.16) / Math.sqrt(notes.length), ni % 2 ? 0.25 : -0.25);
  }
}

/** piano-ish keys (FM with a fast-decaying bright partial) */
export function keys(bus: Stereo, t: number, dur: number, notes: number[], o: { gain?: number; pan?: number } = {}): void {
  const n = len(Math.min(dur, 1.6) + 0.3);
  for (const [ni, midi] of notes.entries()) {
    const buf = new Float32Array(n);
    const f = midiHz(midi);
    let pc = 0;
    let pm = 0;
    for (let k = 0; k < n; k++) {
      const s = k / SR;
      pc += f / SR;
      pm += (f * 2) / SR;
      const index = 1.2 * Math.exp(-s / 0.15);
      const env = Math.min(1, s / 0.002) * Math.exp(-s / 0.55) * (s < dur ? 1 : Math.exp(-(s - dur) / 0.08));
      buf[k] = Math.sin(2 * Math.PI * pc + index * Math.sin(2 * Math.PI * pm)) * env;
    }
    addMono(bus, at(t), buf, (o.gain ?? 0.18) / Math.sqrt(notes.length), (o.pan ?? 0) + (ni - notes.length / 2) * 0.12);
  }
}

/** bell / glockenspiel (FM with an inharmonic ratio) */
export function bell(bus: Stereo, t: number, midi: number, o: { gain?: number; decay?: number; pan?: number; bright?: number } = {}): void {
  const decay = o.decay ?? 0.9;
  const n = len(decay * 3);
  const buf = new Float32Array(n);
  const f = midiHz(midi);
  let pc = 0;
  let pm = 0;
  for (let k = 0; k < n; k++) {
    const s = k / SR;
    pc += f / SR;
    pm += (f * 3.5) / SR;
    const index = (1 + 2 * (o.bright ?? 0.5)) * Math.exp(-s / (decay * 0.3));
    buf[k] = Math.sin(2 * Math.PI * pc + index * Math.sin(2 * Math.PI * pm)) * Math.min(1, s / 0.001) * Math.exp(-s / decay);
  }
  addMono(bus, at(t), buf, o.gain ?? 0.2, o.pan ?? 0);
}

/** string section: 4 detuned saws per note with vibrato and a soft low-pass (cinematic pads and ostinatos) */
export function strings(bus: Stereo, t: number, dur: number, notes: number[], o: { gain?: number; cutoff?: number; attack?: number; release?: number } = {}): void {
  const release = o.release ?? 0.5;
  const n = len(dur + release);
  for (const [ni, midi] of notes.entries()) {
    for (const [vi, det] of [-0.08, -0.03, 0.03, 0.08].entries()) {
      const buf = new Float32Array(n);
      const osc = new Osc('saw', (vi * 0.23 + ni * 0.41) % 1);
      const lp = new Biquad('lowpass', o.cutoff ?? 2200, 0.5);
      const f = midiHz(midi + det);
      for (let k = 0; k < n; k++) {
        const s = k / SR;
        const vib = 1 + 0.0035 * Math.sin(2 * Math.PI * (5 + vi * 0.3) * s) * Math.min(1, s / 0.4);
        buf[k] = lp.process(osc.next(f * vib)) * adsr(s, dur, o.attack ?? 0.25, 0.3, 0.9, release);
      }
      addMono(bus, at(t), buf, (o.gain ?? 0.1) / Math.sqrt(notes.length * 2), (vi - 1.5) * 0.4);
    }
  }
}

/** vinyl crackle + hiss (lo-fi bed), written over [t0, t1) */
export function vinyl(bus: Stereo, t0: number, t1: number, seed: number, gain = 0.02): void {
  const rnd = noise(seed);
  const lp = new Biquad('lowpass', 5000);
  const hp = new Biquad('highpass', 800);
  for (let i = Math.max(0, at(t0)); i < Math.min(bus.l.length, at(t1)); i++) {
    const hiss = lp.process(hp.process(rnd())) * 0.25;
    // sparse, soft pops (dense loud ones read as off-grid onsets to a beat detector)
    const pop = rnd() > 0.99985 ? rnd() * 1.2 : 0;
    const v = (hiss + pop) * gain;
    bus.l[i] += v;
    bus.r[i] += v * 0.9;
  }
}
