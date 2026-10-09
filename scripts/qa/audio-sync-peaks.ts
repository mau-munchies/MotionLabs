// QA: onde caem os picos do áudio de um MP4 perto de tempos esperados (sfx no corte/clique). Uso:
// node bin/motionlabs.mjs run scripts/qa/audio-sync-peaks.ts <video.mp4> <t1> <t2> …
import { decodeAudio } from '../../src/audio/decode';
const x = decodeAudio(process.argv[2], 48000);
const win = 480; const env: number[] = [];
for (let i = 0; i + win <= x.length; i += win) { let s = 0; for (let k = i; k < i + win; k++) s += x[k] * x[k]; env.push(Math.sqrt(s / win)); }
for (const t of process.argv.slice(3).map(Number)) {
  let best = 0, at = 0; for (let j = Math.max(0, Math.round((t - 0.4) * 100)); j < Math.min(env.length, Math.round((t + 0.4) * 100)); j++) if (env[j] > best) { best = env[j]; at = j / 100 + 0.005; }
  console.log(`esperado ${t.toFixed(3)} s → pico do áudio em ${at.toFixed(3)} s (Δ ${((at - t) * 1000).toFixed(0)} ms)`);
}
