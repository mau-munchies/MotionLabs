// QA: precompor camadas com dependências fora da seleção (parent / link) e validar o resultado salvo.
import { rmSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const cases = { 'filho-sem-pai': ['Ponto A', 'Ponto C'], 'pai-sem-filhos': ['Órbita (null)', 'Seta'], 'alvo-de-link': ['Botão', 'Rótulo'] };
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
for (const [name, sel] of Object.entries(cases)) {
  const DIR = `D:/Motionlabs/projects/qa-precomp-${name}.motion`;
  rmSync(DIR, { recursive: true, force: true });
  cpSync('projects/foundation-demo.motion', DIR, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => { errs.push('dialog: ' + d.message()); d.accept(); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.getByRole('button', { name: 'Abrir' }).first().click();
  await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
  await page.getByRole('button', { name: 'Abrir pasta' }).click();
  await page.waitForTimeout(800);
  const row = (n) => page.locator('li').filter({ has: page.getByText(n, { exact: true }) }).first();
  await row(sel[0]).click();
  await row(sel[1]).click({ modifiers: ['Shift'] });
  await page.getByTestId('precompose').click();
  await page.waitForTimeout(300);
  await page.getByTestId('save').click();
  await page.waitForTimeout(600);
  let v;
  try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').trim(); }
  console.log(`## ${name} [${sel.join(' + ')}]\n  ${v.replace(/\n/g, '\n  ')}\n  ${errs.join(' | ')}`);
  await page.screenshot({ path: `C:/Users/desen/AppData/Local/Temp/claude/d--Motionlabs/02730a01-3350-41ba-a096-05334551f0a7/scratchpad/precomp-${name}.png` });
  await page.close();
}
await browser.close();
