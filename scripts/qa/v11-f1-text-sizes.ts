// Folha das receitas de texto (uma cena por receita, quadro no meio da leitura) em 9:16 e 16:9 — antes/depois do
// tamanho automático. Uso: node bin/motionlabs.mjs run scripts/qa/v11-f1-text-sizes.ts <saída> [ids,separados,por,vírgula]
import path from 'node:path';
import { applyRecipe, getRecipe } from '../../src/catalog';
import { createProject, writeProject, writeStills } from '../../src/node';
import { project, scene } from '../../src/sdk';

const out = path.resolve(process.argv[2] ?? 'exports/qa-f1-text-sizes');
const ids = (process.argv[3] ?? 'word-pop,headline-swap,highlight-sweep,typewriter-cursor').split(',');
for (const aspect of ['9:16', '16:9'] as const) {
  const durs = ids.map((id) => getRecipe(id)!.preview?.duration ?? 2.6);
  const p = project({ name: 'tamanhos', aspect, background: '#14161C', scenes: ids.map((id, i) => scene(id, durs[i], [])) });
  ids.forEach((id, i) => applyRecipe(p, id, {}, { scene: i }));
  const dir = path.join(out, `textos-${aspect.replace(':', 'x')}.motion`);
  createProject(dir, { aspect, overwrite: true });
  writeProject(dir, p);
  // the moment each one reads best: 70% into its scene
  let t = 0;
  const times = durs.map((d) => { const at = t + d * 0.7; t += d; return Math.round(at * 100) / 100; });
  await writeStills(dir, path.join(out, `textos-${aspect.replace(':', 'x')}.png`), { times, columns: ids.length, thumbWidth: aspect === '9:16' ? 270 : 420 });
}
console.log('folhas em', out);
