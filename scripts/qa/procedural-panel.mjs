// QA: botão Procedural + painel: troca por todas as funções, sorteia semente, mexe num parâmetro, desfaz/refaz; coleta erros.
import { readFileSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const DIR = 'D:/Motionlabs/projects/qa-proc-panel.motion';
rmSync(DIR, { recursive: true, force: true });
execFileSync('node', ['bin/motionlabs.mjs', 'init', DIR, '--aspect', '9:16', '--force']);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
page.on('dialog', (d) => { errs.push('[dialog] ' + d.message().slice(0, 200)); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(400); return readFileSync(`${DIR}/project.json`, 'utf8'); };
await page.getByTestId('add-procedural').click();
await page.waitForTimeout(500);
const fns = await page.getByTestId('procedural-fn').locator('option').evaluateAll((os) => os.map((o) => o.value));
console.log('funções no select:', fns.length, fns.join(', '));
for (const fn of fns) {
  const n0 = errs.length;
  await page.getByTestId('procedural-fn').selectOption(fn);
  await page.waitForTimeout(250);
  const inputs = await page.locator('[data-testid^="param-"], .props input[type=number]').count();
  if (errs.length > n0) console.log(`  ${fn}: ${errs.slice(n0).join(' | ')}`);
  await page.screenshot({ path: `${S}/pp-${fn}.png`, clip: { x: 240, y: 110, width: 1070, height: 560 } });
}
const A = await save();
await page.getByTestId('procedural-reseed').click(); await page.waitForTimeout(200);
const B = await save();
await page.getByTestId('undo').click(); await page.waitForTimeout(200);
const C = await save();
console.log('reseed mudou:', A !== B, '| undo do reseed volta:', A === C);
// timeline/undo: desfaz até o início deve remover a camada
for (let i = 0; i < fns.length + 3; i++) { if (await page.getByTestId('undo').isDisabled()) break; await page.getByTestId('undo').click(); await page.waitForTimeout(80); }
const D = JSON.parse(await save());
console.log('após desfazer tudo, camadas:', D.scenes[0].layers.length);
const v = (() => { try { return execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { return (e.stdout || '').slice(0, 300); } })();
console.log('validate:', v);
console.log('erros:', [...new Set(errs)].join('\n  ') || 'nenhum');
await browser.close();
