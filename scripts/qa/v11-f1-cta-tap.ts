// cta-bounce com keepAlive (padrão) e tap: lint e folha 9:16. Uso: node bin/motionlabs.mjs run scripts/qa/v11-f1-cta-tap.ts <saída>
import path from 'node:path';
import { applyRecipe } from '../../src/catalog';
import { lintProject } from '../../src/node/lint';
import { createProject, writeProject, writeStills } from '../../src/node';
import { project, scene } from '../../src/sdk';

const out = path.resolve(process.argv[2] ?? 'exports/qa-f1-cta');
const dir = path.join(out, 'cta.motion');
createProject(dir, { aspect: '9:16', overwrite: true });
const p = project({ name: 'cta', aspect: '9:16', scenes: [scene('CTA', 4, [])] });
applyRecipe(p, 'cta-bounce', { tap: true }, { scene: 0 });
console.log(lintProject(p).filter((i) => i.severity === 'warn').map((i) => `${i.rule}: ${i.message}`).join('\n') || 'lint: sem avisos');
writeProject(dir, p);
await writeStills(dir, path.join(out, 'cta-stills.png'), { times: [0.3, 1.0, 1.55, 1.7, 2.4, 2.9, 3.9], columns: 7, thumbWidth: 240 });
