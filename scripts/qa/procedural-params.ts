// QA: cada procedural built-in com parâmetros-limite (0, negativos, enormes, listas vazias, strings vazias)
// passa por checkDeterminism (contexto que grava as chamadas). Relata exceções, não-determinismo, custo e saídas NaN.
// Uso: node bin/motionlabs.mjs run scripts/qa/procedural-params.ts [soNome]
import { BUILTIN_PROCEDURALS } from '../../src/procedural/library';
import { checkDeterminism, recordingCtx } from '../../src/procedural/testing';
import { makeApi, normalizeGenerated, resolveParams } from '../../src/procedural/runtime';
import type { ParamSpec } from '../../src/model/schema';

const only = process.argv[2];
const variants = (s: ParamSpec): unknown[] => {
  switch (s.type) {
    case 'number': return [0, -1, s.min !== undefined ? s.min : -1e6, s.max !== undefined ? s.max : 1e6, 1e9, 0.0001];
    case 'numbers': return [[], [0], [-5, 1e9, 0], Array.from({ length: 5000 }, (_, i) => i)];
    case 'colors': return [[], ['#fff'], ['nope']];
    case 'string': return ['', 'x'.repeat(5000), 'ação ✓ 😀\n\t'];
    case 'enum': return s.options;
    case 'boolean': return [true, false];
    case 'color': return ['#0000', 'notacolor'];
    default: return [];
  }
};
type Area = Partial<{ w: number; h: number; duration: number }>;
const lines: string[] = [];
for (const [name, mod] of Object.entries(BUILTIN_PROCEDURALS)) {
  if (only && name !== only) continue;
  const spec = mod.params ?? {};
  const cases: [string, Record<string, unknown>][] = [['defaults', {}]];
  for (const [k, s] of Object.entries(spec)) for (const v of variants(s)) cases.push([`${k}=${JSON.stringify(v).slice(0, 30)}`, { [k]: v }]);
  // área minúscula e duração zero
  const extra: [string, Record<string, unknown>, Area][] = [['w=h=1', {}, { w: 1, h: 1 }], ['duration=0', {}, { duration: 0 }]];
  const problems: string[] = [];
  let worst = 0;
  const all: [string, Record<string, unknown>, Area][] = [...cases.map(([l, p]): [string, Record<string, unknown>, Area] => [l, p, {}]), ...extra];
  for (const [label, params, o] of all) {
    const t0 = Date.now();
    const r = checkDeterminism(mod, { params, samples: 6, ...o });
    const ms = Date.now() - t0;
    worst = Math.max(worst, ms);
    if (!r.ok) problems.push(`${label}: ${r.problem}`);
    else if (ms > 3000) problems.push(`${label}: lento ${ms}ms (maxOps ${r.maxOps})`);
    else {
      // NaN/Infinity no que foi desenhado
      const api = makeApi({ t: 1, duration: o.duration ?? 3, fps: 30, w: o.w ?? 1000, h: o.h ?? 1000, seed: 1, params: resolveParams(mod.params, params) });
      let out = '';
      try {
        if (mod.generate) out = JSON.stringify(normalizeGenerated(mod.generate(api)));
        else { const { ctx, log } = recordingCtx(); mod.draw!(ctx, api); out = log.join(';'); }
      } catch (e) { problems.push(`${label}: t=1 lança ${(e as Error).message}`); }
      if (/NaN|Infinity|null\)/.test(out)) problems.push(`${label}: desenha com NaN/Infinity (${(out.match(/[^;]*(NaN|Infinity)[^;]*/) || [''])[0].slice(0, 90)})`);
    }
  }
  lines.push(`${problems.length ? '✗' : '✓'} ${name} (${cases.length + extra.length} casos, pior ${worst}ms)${problems.map((p) => '\n    ' + p).join('')}`);
}
console.log(lines.join('\n'));
