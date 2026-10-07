// QA: qual elemento recebe o clique no centro de uma linha selecionada do painel Camadas?
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill('D:/Motionlabs/projects/comp-demo.motion');
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
await page.waitForTimeout(2500);
const row = page.locator('li').filter({ has: page.getByText('Cor', { exact: true }) }).first();
const probe = async (label) => {
  const b = await row.boundingBox();
  const info = await page.evaluate(([x, y]) => { const pts = [0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95].map((f) => { const el = document.elementFromPoint(x.l + x.w * f, y); const b = el?.closest('button'); return `${Math.round(f * 100)}%:${b ? b.title.split(' ')[0] : el?.tagName}`; }); return pts.join('  '); }, [{ l: b.x, w: b.width }, b.y + b.height / 2]);
  console.log(`${label} (linha ${Math.round(b.width)}px): ${info}`);
};
await probe('sem seleção');
await row.hover(); await page.waitForTimeout(200);
await probe('hover');
await row.click(); await page.waitForTimeout(300);
await probe('selecionada');
console.log('html da linha:', (await row.innerHTML()).replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>').slice(0, 900));
await browser.close();
