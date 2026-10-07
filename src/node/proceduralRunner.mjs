// Isolated runner for project procedural code (agent-written): compile + determinism check in its OWN process,
// so an infinite loop, deep recursion or a huge allocation can only kill this child — never the CLI/MCP/studio.
// Input (stdin, JSON): { code, spec?, values?, seed?, duration?, w?, h?, samples? }
// Output (stdout, JSON): { ok, problem?, msPerFrame, maxOps, params, kind }
import { register } from 'tsx/esm/api';

register();
const { compileProcedural } = await import('../procedural/runtime.ts');
const { checkDeterminism } = await import('../procedural/testing.ts');

let input = '';
for await (const chunk of process.stdin) input += chunk;
const o = JSON.parse(input);
let out;
let mod;
try {
  mod = compileProcedural(o.code);
} catch (e) {
  out = { ok: false, stage: 'compile', problem: e instanceof Error ? e.message : String(e), msPerFrame: 0, maxOps: 0 };
}
if (!out) try {
  const params = { ...(mod.params ?? {}), ...(o.spec ?? {}) };
  const r = checkDeterminism({ ...mod, params }, {
    params: o.values ?? {}, seed: o.seed ?? 1, duration: o.duration ?? 3, w: o.w ?? 1000, h: o.h ?? 1000, samples: o.samples ?? 8,
  });
  out = { ...r, params: mod.params ?? {}, kind: mod.generate ? 'generate' : 'draw' };
} catch (e) {
  out = { ok: false, problem: e instanceof Error ? e.message : String(e), msPerFrame: 0, maxOps: 0 };
}
process.stdout.write(JSON.stringify(out));
