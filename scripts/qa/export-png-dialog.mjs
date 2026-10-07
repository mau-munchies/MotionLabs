// QA: export PNG pelo diálogo do editor (porta E2E_PORT): abre o projeto, Exportar → Sequência PNG → Iniciar → espera o download.
// Registra se a página recarregou no meio (o título do projeto vira "Sem título").
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S, DIR = 'D:/Motionlabs/projects/qa-passeio.motion'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
let navs = 0; page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2500);
await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(2000);
const navs0 = navs; const t0 = Date.now();
await page.getByTestId('export').click(); await page.getByTestId('export-format').selectOption('png'); await page.getByTestId('start-export').click();
let last = '';
for (let i = 0; i < 180; i++) {
  if (await page.getByTestId('download').count()) break;
  const txt = (await page.locator('.modal .export-progress, .modal').first().innerText().catch(() => '(sem modal)')).replace(/\s+/g, ' ').slice(0, 120);
  if (i % 6 === 0 && txt !== last) { console.log(`  +${((Date.now() - t0) / 1000).toFixed(0)}s ${txt}`); last = txt; }
  if (navs > navs0) { console.log(`  página RECARREGOU em +${((Date.now() - t0) / 1000).toFixed(0)}s`); break; }
  await page.waitForTimeout(5000);
}
const ok = await page.getByTestId('download').count();
console.log(`resultado: ${ok ? 'download pronto' : 'sem download'} em ${((Date.now() - t0) / 1000).toFixed(0)}s · recarregamentos durante o export: ${navs - navs0}`);
if (ok) { const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').first().click()]); await dl.saveAs(`${S}/dialog-${dl.suggestedFilename()}`); console.log('baixado:', dl.suggestedFilename()); }
await browser.close();
