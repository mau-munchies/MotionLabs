// QA checkpoint v1.1 — a exportação pela UI do audio-demo da v1.0 não termina (a aba volta ao editor vazio). Abre o projeto,
// exporta e registra a cada 2 s: URL, se o editor ainda tem o projeto, o texto do diálogo, respostas /api/* e o console.
// Uso: node scripts/qa/v11-export-audio-probe.mjs [pasta]
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const DIR = process.argv[2] || 'projects/qa-v10-audio-dm.motion';
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const log = [];
const t0 = Date.now();
const at = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6);
page.on('console', (m) => log.push(`${at()} [console.${m.type()}] ${m.text().slice(0, 200)}`));
page.on('pageerror', (e) => log.push(`${at()} [pageerror] ${e.message.slice(0, 200)}`));
page.on('framenavigated', (f) => { if (f === page.mainFrame()) log.push(`${at()} [navegou] ${f.url()}`); });
page.on('response', async (r) => { if (/\/api\/(export|jobs)/.test(r.url())) log.push(`${at()} [${r.request().method()} ${r.status()}] ${r.url().replace(/^.*\/api/, '/api')} ${(await r.text().catch(() => '')).slice(0, 160)}`); });
page.on('dialog', (d) => { log.push(`${at()} [dialog ${d.type()}] ${d.message().slice(0, 120)}`); d.dismiss(); });
await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 60000 });
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(`D:/Motionlabs/${DIR}`);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(3000);
log.push(`${at()} aberto: ${await page.evaluate(() => window.__editor?.getState().project.name)}`);
await page.getByRole('button', { name: 'Exportar' }).first().click();
await page.waitForTimeout(800);
await page.screenshot({ path: 'exports/qa-v11-release/v10/probe-dialog.png' });
await page.getByTestId('start-export').click();
for (let i = 0; i < 45; i++) {
  await page.waitForTimeout(2000);
  const st = await page.evaluate(() => ({ name: window.__editor?.getState().project.name, dlg: (document.querySelector('.export-progress') || {}).innerText })).catch((e) => ({ err: e.message.slice(0, 80) }));
  log.push(`${at()} estado: ${JSON.stringify(st).slice(0, 200)}`);
  if (st.dlg && /Pronto|Falhou|Erro/.test(st.dlg)) break;
}
await page.screenshot({ path: 'exports/qa-v11-release/v10/probe-fim.png' });
console.log(log.join('\n'));
await browser.close();
