// QA: selo "⚠ erro" no frame exato que falha (qa-badge: procedural falha só no frame 191). Procura o frame pela régua.
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2000);
await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill('D:/Motionlabs/projects/qa-badge.motion'); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(1500);
const ruler = await page.getByTestId('ruler').boundingBox();
const frame = async () => Number(((await page.getByTestId('timecode').innerText()).match(/frame (\d+)/) || [])[1]);
const go = async (target) => { let lo = 0, hi = 1; for (let k = 0; k < 14; k++) { const f = (lo + hi) / 2; await page.mouse.click(ruler.x + f * ruler.width, ruler.y + ruler.height / 2); await page.waitForTimeout(150); const fr = await frame(); if (fr === target) return fr; if (fr < target) lo = f; else hi = f; } return frame(); };
const badges = () => page.locator('[data-testid^="layer-error-"]').evaluateAll((els) => els.map((e) => e.getAttribute('title')));
for (const t of [191, 30]) { const fr = await go(t); await page.waitForTimeout(600); console.log(`frame ${fr}: selos ${JSON.stringify(await badges())}`); }
await browser.close();
