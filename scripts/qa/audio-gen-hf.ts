// QA: energia acima de 12 kHz em janelas de 50 ms (p10/mediana/p90) na trilha tech e nos instrumentos isolados —
// chiado/aliasing seria parado (p10 ≈ p90); chimbal e o que tem ritmo variam. Uso: node bin/motionlabs.mjs run scripts/qa/audio-gen-hf.ts
import { generateMusic } from '../../src/audio/gen/music';
import { Biquad, SR, stereo } from '../../src/audio/gen/dsp';
import * as I from '../../src/audio/gen/instruments';
const hf = (x: Float32Array) => { const hp = new Biquad('highpass', 12000, 0.707), hp2 = new Biquad('highpass', 12000, 0.707); const w = SR * 0.05; const out: number[] = []; let s = 0, n = 0; for (let i = 0; i < x.length; i++) { const y = hp2.process(hp.process(x[i])); s += y * y; if (++n === w) { out.push(10 * Math.log10(s / w + 1e-12)); s = 0; n = 0; } } return out; };
const stat = (name: string, v: number[]) => { const a = v.slice(Math.round(v.length * 0.25), Math.round(v.length * 0.75)); const sorted = [...a].sort((x, y) => x - y); console.log(name.padEnd(16), 'HF>12k dBFS: p10', sorted[Math.floor(a.length * 0.1)].toFixed(1), 'mediana', sorted[Math.floor(a.length / 2)].toFixed(1), 'p90', sorted[Math.floor(a.length * 0.9)].toFixed(1)); };
const m = generateMusic({ style: 'tech', duration: 12, seed: 2 });
stat('tech mix', hf(m.left));
// instrumentos isolados, mesmo padrão rítmico de 16ªs a 124 BPM por 6 s
const beat = 60 / 124, st = beat / 4;
const solo = (f: (b: ReturnType<typeof stereo>, t: number, i: number) => void) => { const b = stereo(SR * 6); for (let i = 0; i * st < 6; i++) f(b, i * st, i); return b.l; };
stat('chimbal 16ªs', hf(solo((b, t, i) => I.hat(b, t, 5 + i, { gain: 0.21 * (i % 2 ? 0.6 : 1) }))));
stat('pluck 16ªs', hf(solo((b, t, i) => I.pluck(b, t, st, 69 + [0, 3, 7, 3][i % 4], { gain: 0.16, bright: 0.55, decay: 0.12 }))));
stat('pad (sustentado)', hf(solo((b, t, i) => { if (i % 16 === 0) I.pad(b, t, beat * 4, [57, 60, 64], { gain: 0.11, cutoff: 2400 }); })));
stat('silêncio', hf(new Float32Array(SR * 6)));
