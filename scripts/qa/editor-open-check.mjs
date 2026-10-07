// QA: abre um projeto no studio (porta E2E_PORT) e relata erros de página e se a UI segue viva. Uso: node editor-open-check.mjs <pasta> <png>
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [dir, png] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(dir);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(1500);
const alive = await page.getByTestId('save').isVisible().catch(() => false);
await page.screenshot({ path: png });
console.log(JSON.stringify({ alive, nErrors: errs.length, errs: [...new Set(errs)].slice(0, 6) }, null, 1));
await browser.close();
