// QA: abrir composição → (opcional: editar) → Exportar MP4. Captura o erro que deixa a tela branca.
import { rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S, edit] = process.argv.slice(2);
const DIR = 'D:/Motionlabs/projects/qa-open-comp3.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('projects/comp-demo.motion', DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 6).join('\n')));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 400)); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(1500);
await page.locator('li').filter({ has: page.getByText('Loader', { exact: true }) }).first().click({ position: { x: 20, y: 10 } });
await page.waitForTimeout(250);
await page.getByTestId('open-comp').click(); await page.waitForTimeout(400);
if (edit) { await page.getByTestId('add-null').click(); await page.waitForTimeout(300); }
await page.getByTestId('export').click(); await page.waitForTimeout(1200);
console.log('app vivo (save visível):', await page.getByTestId('save').isVisible().catch(() => false), '| botão start-export:', await page.getByTestId('start-export').count());
await page.screenshot({ path: `${S}/oc-export${edit ? '-edit' : ''}.png` });
console.log(errs.join('\n') || 'sem erros');
await browser.close();
