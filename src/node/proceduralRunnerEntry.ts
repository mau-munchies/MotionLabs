// Entry of the isolated procedural runner, bundled to plain JS (see proceduralCheck.ts) so the child process
// starts without a TypeScript loader. Same protocol as proceduralRunner.mjs (the tsx fallback).
import { compileProcedural, type ProceduralModule } from '../procedural/runtime';
import { checkDeterminism } from '../procedural/testing';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const o = JSON.parse(input);
let out: unknown;
let mod: ProceduralModule | undefined;
try {
  mod = compileProcedural(o.code);
} catch (e) {
  out = { ok: false, stage: 'compile', problem: e instanceof Error ? e.message : String(e), msPerFrame: 0, maxOps: 0 };
}
if (!out && mod)
  try {
    const params = { ...(mod.params ?? {}), ...(o.spec ?? {}) };
    const r = checkDeterminism({ ...mod, params }, {
      params: o.values ?? {}, seed: o.seed ?? 1, duration: o.duration ?? 3, w: o.w ?? 1000, h: o.h ?? 1000, samples: o.samples ?? 8,
    });
    out = { ...r, params: mod.params ?? {}, kind: mod.generate ? 'generate' : 'draw' };
  } catch (e) {
    out = { ok: false, problem: e instanceof Error ? e.message : String(e), msPerFrame: 0, maxOps: 0 };
  }
process.stdout.write(JSON.stringify(out));
