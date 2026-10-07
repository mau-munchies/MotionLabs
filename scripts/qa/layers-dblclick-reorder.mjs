// QA: duplo clique / cliques repetidos numa linha JÁ selecionada do painel Camadas reordenam a camada?
import { readFileSync, rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const order = (dir) => JSON.parse(readFileSync(`${dir}/project.json`, 'utf8')).scenes[0].layers.map((l) => l.name).join(' › ');
for (const [proj, name, how] of [['comp-demo', 'Cor', 'dblclick'], ['comp-demo', 'Loader', 'dblclick-unselected'], ['comp-demo', 'Cor', 'two-clicks'], ['foundation-demo', 'Seta', 'dblclick']]) {
  const DIR = `D:/Motionlabs/projects/qa-dbl-${proj}.motion`;
  rmSync(DIR, { recursive: true, force: true });
  cpSync(`projects/${proj}.motion`, DIR, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.getByRole('button', { name: 'Abrir' }).first().click();
  await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
  await page.getByRole('button', { name: 'Abrir pasta' }).click();
  await page.waitForTimeout(800);
  const row = page.locator('li').filter({ has: page.getByText(name, { exact: true }) }).first();
  const before = order(DIR);
  if (how !== 'dblclick-unselected') { await row.click(); await page.waitForTimeout(300); }
  if (how === 'two-clicks') { await row.click(); await page.waitForTimeout(700); await row.click(); }
  else await row.dblclick();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (await page.getByTestId('exit-comp').isVisible().catch(() => false)) { await page.getByTestId('exit-comp').click(); await page.waitForTimeout(200); }
  await page.getByTestId('save').click(); await page.waitForTimeout(500);
  const after = order(DIR);
  console.log(`${proj} · ${name} · ${how}: ${before === after ? 'ordem igual' : `ORDEM MUDOU\n   antes: ${before}\n   depois: ${after}`}`);
  await page.close();
}
await browser.close();
