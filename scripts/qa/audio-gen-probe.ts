// QA áudio gerado: cada estilo de trilha → tempo de geração, LUFS, true peak, redução do limitador, BPM achado pelo
// detector do motor (analyzeSamples), energia por banda e determinismo (md5 de 2 gerações); grava <estilo>.wav.
// Uso: node bin/motionlabs.mjs run scripts/qa/audio-gen-probe.ts <pastaSaida> [duração=15]
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { generateMusic, MUSIC_STYLES } from '../../src/audio/gen/music';
import { Biquad, SR } from '../../src/audio/gen/dsp';
import { analyzeSamples, encodeWavStereo } from '../../src/audio/analyze';
const out = process.argv[2];
const D = Number(process.argv[3] ?? 15);
const bands: [string, number, number][] = [['sub<60', 20, 60], ['grave60-250', 60, 250], ['médio250-2k', 250, 2000], ['agudo2-8k', 2000, 8000], ['ar>8k', 8000, 20000]];
for (const style of MUSIC_STYLES) {
  const t0 = Date.now();
  const m = generateMusic({ style, duration: D, seed: 7 });
  const ms = Date.now() - t0;
  const mono = new Float32Array(m.left.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (m.left[i] + m.right[i]) / 2;
  const a = analyzeSamples(mono, SR);
  const e = bands.map(([name, lo, hi]) => {
    const hp = new Biquad('highpass', lo, 0.707), lp = new Biquad('lowpass', hi, 0.707);
    let s = 0;
    for (let i = 0; i < mono.length; i++) { const y = lp.process(hp.process(mono[i])); s += y * y; }
    return [name, s];
  });
  const tot = e.reduce((x, [, s]) => x + (s as number), 0);
  const wav = encodeWavStereo(m.left, m.right, SR);
  fs.writeFileSync(`${out}/${style}.wav`, wav);
  const h = createHash('md5').update(wav).digest('hex').slice(0, 10);
  const h2 = createHash('md5').update(encodeWavStereo(generateMusic({ style, duration: D, seed: 7 }).left, generateMusic({ style, duration: D, seed: 7 }).right, SR)).digest('hex').slice(0, 10);
  console.log(`${style.padEnd(10)} ${ms} ms · ${m.lufs} LUFS · TP ${m.truePeakDb} dBTP · GR ${m.gainReductionDb} dB · bpm ${m.bpm} → detectado ${a.bpm} (conf ${a.confidence}, 1º ${a.offset}s) · drop ${m.drop}s final ${m.resolveAt}s · md5 ${h} ${h === h2 ? '= 2ª' : '≠ 2ª!'}`);
  console.log(`           bandas: ${e.map(([n, s]) => `${n} ${Math.round(100 * (s as number) / tot)}%`).join(' · ')}`);
}
