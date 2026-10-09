// As 7 receitas novas da v1.1 em 9:16 com os parâmetros padrão: lint COMPLETO (inclui static-ending, small-product,
// text-effect-long) em cenas de 3, 4 e 6 s. Uso: node bin/motionlabs.mjs run scripts/qa/v11-f1-recipes-916.ts
import { applyRecipe, getRecipe } from '../../src/catalog';
import { lintProject } from '../../src/node/lint';
import { project, scene } from '../../src/sdk';

const IDS = ['ui-panel-3d', 'card-flip-3d', 'depth-stack', 'title-sheen', 'cta-bounce', 'word-swap', 'prompt-typing'];
let bad = 0;
for (const id of IDS)
  for (const d of [getRecipe(id)!.preview?.duration ?? 2.6, 3, 4, 6]) {
    const p = project({ name: id, aspect: '9:16', scenes: [scene('Cena', d, [])] });
    try {
      applyRecipe(p, id, {}, { scene: 0 });
    } catch (e) {
      console.log(`✗ ${id} ${d}s: recusou — ${(e as Error).message}`);
      bad++;
      continue;
    }
    const warns = lintProject(p).filter((i) => i.severity === 'warn');
    if (warns.length) bad++;
    console.log(`${warns.length ? '✗' : '✓'} ${id} ${d}s${warns.map((w) => `\n    ${w.rule}: ${w.message}`).join('')}`);
  }
console.log(bad ? `${bad} com aviso` : 'todas sem aviso');
