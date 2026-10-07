// QA: trabalho infinito/enorme SEM while/for/do no código-fonte — a guarda de 1000 ms por quadro pega?
// Cada caso vira projects/qa-guard-<caso>.motion e roda `validate` com timeout de 60 s.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const only = process.argv[2];
const cases = {
  'recursão pesada (fib 40)': '{ draw(ctx, a) { const fib = (n) => n < 2 ? n : fib(n - 1) + fib(n - 2); ctx.fillRect(0, 0, fib(40) % 100, 10) } }',
  'Array.from 3e8': '{ draw(ctx, a) { const s = Array.from({ length: 3e8 }, (_, i) => i).length; ctx.fillRect(0, 0, s % 100, 10) } }',
  'forEach enorme': '{ draw(ctx, a) { let s = 0; new Array(5e8).fill(1).forEach((x) => { s += x }); ctx.fillRect(0, 0, s % 100, 10) } }',
  'regex catastrófico': '{ draw(ctx, a) { const ok = /^(a+)+$/.test("a".repeat(34) + "b"); ctx.fillRect(0, 0, ok ? 10 : 20, 10) } }',
  'loop dentro de eval indireto': '{ draw(ctx, a) { (0, eval)("while (true) {}"); } }',
  'loop via Function constructor': '{ draw(ctx, a) { ({}).constructor.constructor("while (true) {}")(); } }',
  'loop com label': '{ draw(ctx, a) { outer: for (;;) { continue outer; } } }',
  'loop no topo do módulo': '(() => { while (true) {} })()',
  'loop no generate': '{ generate(a) { for (;;) {} } }',
};
const run = (dir) => { const t0 = Date.now(); try { const o = execFileSync('node', ['bin/motionlabs.mjs', 'validate', dir], { encoding: 'utf8', timeout: 60000 }); return `exit0 ${Date.now() - t0}ms: ${o.trim().split('\n')[0]}`; } catch (e) { return `exit${e.status ?? 'KILLED'} ${Date.now() - t0}ms: ${((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 2).join(' / ').slice(0, 300)}`; } };
for (const [name, code] of Object.entries(cases)) {
  if (only && name !== only) continue;
  const slug = name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '');
  const dir = `projects/qa-guard-${slug}.motion`;
  const layer = { id: 'p', name: 'p', type: 'procedural', visible: true, locked: false, start: 0, duration: 1, x: 540, y: 960, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, props: { fn: 'qa.x', seed: 1, width: 400, height: 400, params: {} } };
  const p = { version: 1, name: 'qa guard', settings: { durationSec: 1, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#000000' }, scenes: [{ id: 'sc', name: 'A', start: 0, duration: 1, layers: [layer] }], assets: [], procedurals: [{ name: 'qa.x', code }] };
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
  console.log(`## ${name}\n  ${run(dir)}`);
}
