// Todas as receitas do catálogo em 9:16 com os parâmetros padrão (o mesmo projeto de prévia do catalog.test), lint
// COMPLETO — inclui o que o catalog.test desliga (pacing, empty-frame, static-ending). Uso:
//   node bin/motionlabs.mjs run scripts/qa/v11-f1-catalog-916.ts [regra,regra…]   (filtra as regras mostradas)
import { CATALOG } from '../../src/catalog';
import { previewProject } from '../../src/catalog/preview';
import { lintProject } from '../../src/node/lint';

const only = process.argv[2]?.split(',');
const byRule = new Map<string, string[]>();
for (const r of CATALOG) {
  let warns;
  try {
    const { project } = previewProject(r);
    warns = lintProject(project).filter((i) => i.severity === 'warn' && (!only || only.includes(i.rule)));
  } catch (e) {
    console.log(`✗ ${r.id}: ${(e as Error).message}`);
    continue;
  }
  for (const w of warns) byRule.set(w.rule, [...(byRule.get(w.rule) ?? []), `${r.id} — ${w.message}`]);
}
for (const [rule, list] of [...byRule].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n## ${rule} (${list.length})`);
  for (const l of list) console.log(`  ${l}`);
}
console.log(`\n${CATALOG.length} receitas`);
