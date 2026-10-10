// QA v1.1 — reteste dos defeitos da rodada cega 2 (v1.1b).
// Re-roda os build.ts do app e do saas (cópias em projects/qa-cega2-*.motion; o bench D:\Motionlabs-bench é só leitura)
// com o motor atual, gera stills nos mesmos instantes dos quadros citados pelos avaliadores, confere determinismo
// (folha 2× com o mesmo md5) e junta "rodada 2 | agora" lado a lado em exports/qa-v11-release/cega2/.
// Uso: node scripts/qa/v11-cega2-retest.mjs [app|saas] [--tag nome]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'exports/qa-v11-release/cega2');
const BENCH = 'D:/Motionlabs-bench/runs';
const args = process.argv.slice(2);
const tagAt = args.indexOf('--tag');
const tag = tagAt >= 0 ? args[tagAt + 1] : 'now';
const only = args.find((a) => a === 'app' || a === 'saas');

const CASES = {
  // 3,17 s: círculo de cobertura nascendo dentro do card + polegar sobre valores; 6,87 s: circleOpen como disco encolhendo
  // sobre o depoimento vazio; 13,5 s: contagem congelada em "01". Extras: notificação (0,9 s), "+0" (3,5 s), pico da cobertura.
  app: { run: 'app-v11b', proj: 'cofrinho', times: [0.9, 3.17, 3.5, 6.87, 13.5, 14.9], ref: [3.17, 6.87, 13.5] },
  // gancho quase parado 0,5–2,2 s e digitação pela metade
  saas: { run: 'saas-v11b', proj: 'pauta', times: [0.2, 0.5, 1.0, 1.5, 2.2], ref: [0.5, 1.0, 1.5, 2.2] },
};

const cli = (...a) => execFileSync(process.execPath, [path.join(ROOT, 'bin/motionlabs.mjs'), ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const md5 = (f) => createHash('md5').update(readFileSync(f)).digest('hex');
const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);

mkdirSync(path.join(OUT, 'ref'), { recursive: true });
const report = [];
for (const [name, c] of Object.entries(CASES)) {
  if (only && only !== name) continue;
  const dir = path.join(ROOT, `projects/qa-cega2-${name}.motion`);
  if (!existsSync(path.join(dir, 'build.ts'))) throw new Error(`falta ${dir}/build.ts (copie de ${BENCH}/${c.run}/motionlabs)`);
  const t0 = Date.now();
  cli('run', path.join(dir, 'build.ts'), dir);
  const lint = JSON.parse(cli('lint', dir, '--json'));
  const issues = (lint.issues ?? lint).filter?.((i) => i.severity !== 'info') ?? [];
  writeFileSync(path.join(OUT, `${tag}-${name}-lint.json`), JSON.stringify(lint, null, 2));

  const sheet = path.join(OUT, `${tag}-${name}.png`);
  const again = path.join(OUT, `${tag}-${name}-2.png`);
  cli('stills', dir, sheet, '--times', c.times.join(','), '--columns', String(c.times.length), '--width', '360');
  cli('stills', dir, again, '--times', c.times.join(','), '--columns', String(c.times.length), '--width', '360');
  const det = md5(sheet) === md5(again);

  // lado a lado nos quadros de referência: em cima a rodada 2 (final.mp4), embaixo o motor atual
  const refs = [], nows = [];
  for (const t of c.ref) {
    const r = path.join(OUT, 'ref', `${name}-${t}.png`);
    if (!existsSync(r)) ff('-ss', String(t), '-i', `${BENCH}/${c.run}/motionlabs/final.mp4`, '-frames:v', '1', r);
    const n = path.join(OUT, `${tag}-${name}-${t}.png`);
    cli('stills', dir, n, '--times', String(t), '--columns', '1', '--width', '1080');
    refs.push(r); nows.push(n);
  }
  const k = c.ref.length;
  const inputs = [...refs, ...nows].flatMap((f) => ['-i', f]);
  const scaled = [...refs, ...nows].map((_, i) => `[${i}]scale=360:-2[s${i}]`).join(';');
  const top = refs.map((_, i) => `[s${i}]`).join('') + `hstack=${k}[top]`;
  const bot = nows.map((_, i) => `[s${k + i}]`).join('') + `hstack=${k}[bot]`;
  // mesma largura nas duas linhas (k × 360); a folha do stills tem uma faixa de título, então as alturas podem diferir
  ff(...inputs, '-filter_complex', `${scaled};${top};${bot};[top][bot]vstack`,
    path.join(OUT, `${tag}-${name}-vs-ref.png`));
  report.push({ name, seconds: Math.round((Date.now() - t0) / 1000), deterministic: det, warnings: issues.map((i) => `${i.rule} ${i.time ?? ''} ${i.layer ?? ''}`) });
}
console.log(JSON.stringify(report, null, 2));
