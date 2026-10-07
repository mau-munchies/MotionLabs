// QA: selo "⚠ erro" no painel Camadas quando uma camada falha ao desenhar (procedural que lança após 0.5 s).
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S, proj = 'qa-proc-throws-in-draw'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(`D:/Motionlabs/projects/${proj}.motion`);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(1500);
const ruler = await page.getByTestId('ruler').boundingBox();
const badge = async (label) => {
  const b = await page.locator('li').filter({ hasText: /erro/i }).evaluateAll((els) => els.map((e) => ({ text: e.innerText.replace(/\s+/g, ' ').trim(), titles: [...e.querySelectorAll('[title]')].map((x) => x.getAttribute('title')).filter((t) => /erro|boom|tempo/i.test(t)) })));
  console.log(`${label}: ${b.length ? JSON.stringify(b) : 'sem selo'}`);
};
for (const f of [0.05, 0.6, 0.05]) {
  await page.mouse.click(ruler.x + 4 + f * (ruler.width - 8), ruler.y + ruler.height / 2);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${S}/badge-${proj}-${f}.png` });
  await badge(`t=${(await page.getByTestId('timecode').innerText()).replace(/\s+/g, ' ')}`);
}
await page.screenshot({ path: `${S}/badge-${proj}.png` });
console.log('erros de página:', errs.join(' | ') || 'nenhum');
await browser.close();
