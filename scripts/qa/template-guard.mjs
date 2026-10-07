// QA: guarda dos modelos. Fotografa TODOS os arquivos (md5) de examples/projects/* e projects/*-demo.motion,
// e compara depois: nenhum arquivo novo, alterado ou apagado (ex.: assets importados dentro da pasta do modelo).
// Uso: import { templateSnapshot, templateDiff } from './template-guard.mjs'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = 'D:/Motionlabs';
const dirs = () => [
  ...readdirSync(`${ROOT}/examples/projects`).map((d) => `examples/projects/${d}`),
  ...readdirSync(`${ROOT}/projects`).filter((d) => d.endsWith('-demo.motion')).map((d) => `projects/${d}`),
].filter((d) => statSync(`${ROOT}/${d}`).isDirectory());
const walk = (rel, out) => {
  for (const e of readdirSync(`${ROOT}/${rel}`, { withFileTypes: true })) {
    const p = `${rel}/${e.name}`;
    if (e.isDirectory()) walk(p, out);
    else out[p] = createHash('md5').update(readFileSync(`${ROOT}/${p}`)).digest('hex');
  }
  return out;
};
export const templateSnapshot = () => dirs().reduce((acc, d) => walk(d, acc), {});
/** { added, changed, removed } (caminhos relativos ao repo) e um resumo de uma linha */
export function templateDiff(before, after = templateSnapshot()) {
  const added = Object.keys(after).filter((f) => !(f in before));
  const removed = Object.keys(before).filter((f) => !(f in after) && !existsSync(`${ROOT}/${f}`));
  const changed = Object.keys(before).filter((f) => f in after && before[f] !== after[f]);
  const ok = !added.length && !removed.length && !changed.length;
  const summary = ok
    ? `modelos intactos (${Object.keys(after).length} arquivos conferidos)`
    : `MODELOS ALTERADOS — novos: ${added.join(', ') || '—'} · alterados: ${changed.join(', ') || '—'} · apagados: ${removed.join(', ') || '—'}`;
  return { ok, added, changed, removed, summary };
}
