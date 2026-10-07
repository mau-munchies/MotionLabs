#!/usr/bin/env node
/**
 * Runs the e2e specs held back during the comparative test (tests/e2e/held.json), ONE AT A TIME on E2E_PORT=5191,
 * and summarizes pass/fail and time per spec. Each spec gets its own Playwright run (one failure never hides the
 * next one); results go to examples/out/e2e-held/summary.{json,md}. Plain Node (does not touch src/).
 *
 *   node scripts/e2e-held.mjs                 → every held spec
 *   node scripts/e2e-held.mjs review video    → only the specs whose file name contains these words
 *   node scripts/e2e-held.mjs --list          → just print the list
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'examples', 'out', 'e2e-held');
const held = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'e2e', 'held.json'), 'utf8'));
const args = process.argv.slice(2);
const words = args.filter((a) => !a.startsWith('--'));
const specs = held.specs.filter((s) => !words.length || words.some((w) => s.file.includes(w)));

if (args.includes('--list')) {
  for (const s of specs) console.log(`${s.owner.padEnd(13)} ${s.file}  — ${s.why}`);
  process.exit(0);
}
if (!specs.length) {
  console.error(`nenhum spec casa com: ${words.join(', ')}`);
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const results = [];
const t0 = Date.now();

for (const [i, s] of specs.entries()) {
  const report = path.join(OUT, `${path.basename(s.file, '.spec.ts')}.json`);
  fs.rmSync(report, { force: true });
  process.stdout.write(`[${i + 1}/${specs.length}] ${s.file} … `);
  const started = Date.now();
  const r = spawnSync(npx, ['playwright', 'test', s.file, '--reporter=json'], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 1 << 28,
    // the JSON reporter writes to this file (stdout stays free for the dev server logs)
    env: { ...process.env, E2E_PORT: '5191', PLAYWRIGHT_JSON_OUTPUT_NAME: report },
  });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  let stats = null;
  const failures = [];
  try {
    const j = JSON.parse(fs.readFileSync(report, 'utf8'));
    stats = j.stats;
    const walk = (suite, trail) => {
      for (const sp of suite.specs ?? [])
        for (const t of sp.tests ?? [])
          if (t.status === 'unexpected' || t.status === 'flaky') {
            const last = t.results?.at(-1);
            failures.push({ title: [...trail, sp.title].join(' › '), status: t.status, error: (last?.error?.message ?? '').split('\n').slice(0, 4).join('\n') });
          }
      for (const child of suite.suites ?? []) walk(child, [...trail, child.title].filter(Boolean));
    };
    for (const suite of j.suites ?? []) walk(suite, []);
  } catch {
    failures.push({ title: '(sem relatório)', status: 'error', error: (r.stderr || r.stdout || '').trim().split('\n').slice(-6).join('\n') });
  }
  const passed = stats ? stats.expected : 0;
  const failed = stats ? stats.unexpected : failures.length || 1;
  const flaky = stats ? stats.flaky : 0;
  const skipped = stats ? stats.skipped : 0;
  const ok = r.status === 0 && failed === 0;
  results.push({ ...s, ok, passed, failed, flaky, skipped, seconds, failures });
  console.log(`${ok ? 'ok' : 'FALHOU'} · ${passed} ok${failed ? `, ${failed} falha(s)` : ''}${flaky ? `, ${flaky} instável(eis)` : ''}${skipped ? `, ${skipped} pulado(s)` : ''} · ${seconds} s`);
  for (const f of failures) console.log(`    ✗ ${f.title}\n      ${f.error.replace(/\n/g, '\n      ')}`);
}

const total = Math.round((Date.now() - t0) / 1000);
const md = [
  `# e2e retidos — ${new Date().toISOString()}`,
  '',
  `${results.filter((r) => r.ok).length}/${results.length} specs ok · ${total} s no total · E2E_PORT=5191`,
  '',
  '| spec | dono | resultado | testes | tempo |',
  '|---|---|---|---|---|',
  ...results.map((r) => `| ${r.file} | ${r.owner} | ${r.ok ? 'ok' : '**falhou**'} | ${r.passed} ok${r.failed ? ` / ${r.failed} falha` : ''}${r.flaky ? ` / ${r.flaky} instável` : ''} | ${r.seconds} s |`),
  '',
  ...results.filter((r) => r.failures.length).flatMap((r) => [`## ${r.file}`, ...r.failures.map((f) => `- **${f.title}** (${f.status})\n\n  \`\`\`\n  ${f.error.replace(/\n/g, '\n  ')}\n  \`\`\``), '']),
];
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ when: new Date().toISOString(), totalSeconds: total, results }, null, 2));
fs.writeFileSync(path.join(OUT, 'summary.md'), md.join('\n'));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} specs ok · ${total} s · ${path.join(OUT, 'summary.md')}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
