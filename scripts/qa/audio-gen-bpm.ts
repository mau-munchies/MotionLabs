// QA áudio gerado: BPM achado pelo detector do motor em 6 sementes × 4 durações (✗ = sem batida detectável).
// Uso: node bin/motionlabs.mjs run scripts/qa/audio-gen-bpm.ts <estilo>
import { generateMusic } from '../../src/audio/gen/music';
import { analyzeSamples } from '../../src/audio/analyze';
import { SR } from '../../src/audio/gen/dsp';
const style = (process.argv[2] ?? 'trap') as 'trap';
for (const d of [8, 12, 15, 30]) { const row: string[] = []; for (const seed of [1, 2, 3, 4, 5, 6]) { const m = generateMusic({ style, duration: d, seed }); const mo = new Float32Array(m.left.length); for (let i = 0; i < mo.length; i++) mo[i] = (m.left[i] + m.right[i]) / 2; const a = analyzeSamples(mo, SR); row.push(`${a.bpm}/${a.confidence}${a.hasBeat ? '' : '✗'}`); } console.log(style, d + 's', row.join('  ')); }
