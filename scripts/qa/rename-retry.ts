// QA: writeProject com o project.json travado por outro processo (Windows). Trava curta → a nova tentativa deve passar;
// trava longa → erro claro. Uso: node bin/motionlabs.mjs run scripts/qa/rename-retry.ts
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { readProject, writeProject } from '../../src/node/io';

const dir = path.resolve('projects/qa-rename-retry.motion');
fs.mkdirSync(dir, { recursive: true });
const base = { version: 1, name: 'rename', settings: { durationSec: 1, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#000000' }, scenes: [{ id: 's', name: 'A', start: 0, duration: 1, layers: [] }], assets: [] };
fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(base));
const file = path.join(dir, 'project.json').replace(/'/g, "''");

/** Trava o arquivo (FileShare.None) por `ms` em outro processo; resolve quando a trava já vale. */
const lock = (ms: number) => new Promise<() => Promise<void>>((resolve) => {
  const ps = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${file}','Open','ReadWrite','None'); Write-Output 'TRAVADO'; Start-Sleep -Milliseconds ${ms}; $f.Close()`]);
  const done = new Promise<void>((r) => ps.on('exit', () => r()));
  ps.stdout.on('data', (d) => { if (String(d).includes('TRAVADO')) resolve(() => done); });
});

for (const ms of [250, 4000]) {
  const p = readProject(dir); // lê ANTES da trava: o teste é do rename (gravação atômica)
  p.name = `rename ${ms}`;
  const wait = await lock(ms);
  const t0 = Date.now();
  let res: string;
  try {
    writeProject(dir, p);
    res = 'OK, gravado';
  } catch (e) {
    res = `ERRO: ${(e as Error).message.slice(0, 200)}`;
  }
  console.log(`trava ${ms} ms → ${res} em ${Date.now() - t0} ms`);
  await wait();
  if (res.startsWith('OK')) console.log('   conteúdo após soltar:', readProject(dir).name);
}
console.log('arquivos .tmp sobrando:', fs.readdirSync(dir).filter((f) => f.includes('.tmp')).join(', ') || 'nenhum');
