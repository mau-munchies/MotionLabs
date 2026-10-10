// QA v1.1 — reteste dos defeitos da rodada cega 3 (v1.1c), igual ao v11-cega2-retest.mjs.
// Copia (uma vez) os scripts e assets de D:\Motionlabs-bench\runs\{saas,app}-v11c\motionlabs (só leitura) para
// projects/qa-cega3-*.motion, re-roda o script SEM mudança com o motor atual, faz lint, folha 2× (md5) e
// "rodada 3 | agora" nos quadros citados pelos avaliadores, em exports/qa-v11-release/cega3/.
// Uso: node scripts/qa/v11-cega3-retest.mjs [app|saas] [--tag nome]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'exports/qa-v11-release/cega3');
const BENCH = 'D:/Motionlabs-bench/runs';
const args = process.argv.slice(2);
const tagAt = args.indexOf('--tag');
const tag = tagAt >= 0 ? args[tagAt + 1] : 'now';
const only = args.find((a) => a === 'app' || a === 'saas');

const CASES = {
  // 3,75 s texto-fantasma no crossfade; 6,0–6,5 s quadro vazio depois do mergulho; 9,75 s barras piscando (quadros seguidos);
  // 11 s rótulo "sem Pauta" × "5h"; 12,5 s botão estourando no overshoot; 13–14 s toque abaixo do botão
  saas: {
    run: 'saas-v11c', proj: 'pauta', script: 'pauta.ts',
    times: [3.75, 6.0, 6.25, 6.5, 9.7, 9.733, 9.767, 9.8, 11.0, 12.5, 13.0, 13.5, 14.0],
    ref: [3.75, 6.25, 9.75, 11.0, 12.5, 13.5],
  },
  // 0,75 s fragmento de card; 4–6 s barras cheias × contador; 11,8–12 s quadro quase vazio
  app: {
    run: 'app-v11c', proj: 'cofrinho', script: 'build.ts',
    times: [0.75, 4.0, 4.5, 5.0, 5.5, 6.0, 11.8, 11.9, 12.0],
    ref: [0.75, 4.0, 5.0, 6.0, 11.8, 12.0],
  },
};

const cli = (...a) => execFileSync(process.execPath, [path.join(ROOT, 'bin/motionlabs.mjs'), ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const md5 = (f) => createHash('md5').update(readFileSync(f)).digest('hex');
const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);

mkdirSync(path.join(OUT, 'ref'), { recursive: true });
const report = [];
for (const [name, c] of Object.entries(CASES)) {
  if (only && only !== name) continue;
  const src = `${BENCH}/${c.run}/motionlabs`;
  const dir = path.join(ROOT, `projects/qa-cega3-${name}.motion`);
  const script = path.join(dir, c.script);
  if (!existsSync(script)) {
    mkdirSync(dir, { recursive: true });
    cpSync(`${src}/${c.proj}.motion/assets`, path.join(dir, 'assets'), { recursive: true });
    cpSync(`${src}/${c.proj}.motion/project.json`, path.join(dir, 'project.orig.json'));
    cpSync(`${src}/${c.script}`, script);
  }
  const t0 = Date.now();
  cli('run', script, dir);
  const lint = JSON.parse(cli('lint', dir, '--json'));
  const issues = (lint.issues ?? lint).filter?.((i) => i.severity !== 'info') ?? [];
  writeFileSync(path.join(OUT, `${tag}-${name}-lint.json`), JSON.stringify(lint, null, 2));

  const cols = String(Math.min(c.times.length, 7));
  const sheet = path.join(OUT, `${tag}-${name}.png`);
  const again = path.join(OUT, `${tag}-${name}-2.png`);
  cli('stills', dir, sheet, '--times', c.times.join(','), '--columns', cols, '--width', '300');
  cli('stills', dir, again, '--times', c.times.join(','), '--columns', cols, '--width', '300');
  const det = md5(sheet) === md5(again);

  // em cima a rodada 3 (final.mp4), embaixo o motor atual
  const refs = [], nows = [];
  for (const t of c.ref) {
    const r = path.join(OUT, 'ref', `${name}-${t}.png`);
    if (!existsSync(r)) ff('-ss', String(t), '-i', `${src}/final.mp4`, '-frames:v', '1', r);
    const n = path.join(OUT, `${tag}-${name}-${t}.png`);
    cli('stills', dir, n, '--times', String(t), '--columns', '1', '--width', '1080');
    refs.push(r); nows.push(n);
  }
  const k = c.ref.length;
  const inputs = [...refs, ...nows].flatMap((f) => ['-i', f]);
  const scaled = [...refs, ...nows].map((_, i) => `[${i}]scale=300:-2[s${i}]`).join(';');
  const top = refs.map((_, i) => `[s${i}]`).join('') + `hstack=${k}[top]`;
  const bot = nows.map((_, i) => `[s${k + i}]`).join('') + `hstack=${k}[bot]`;
  ff(...inputs, '-filter_complex', `${scaled};${top};${bot};[top][bot]vstack`, path.join(OUT, `${tag}-${name}-vs-ref.png`));
  report.push({ name, seconds: Math.round((Date.now() - t0) / 1000), deterministic: det, warnings: issues.map((i) => `${i.rule} ${i.time ?? ''} ${i.layer ?? ''}`) });
}
console.log(JSON.stringify(report, null, 2));
