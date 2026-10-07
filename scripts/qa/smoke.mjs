// QA: fumaça do caminho básico no editor (porta E2E_PORT): abrir o modelo pronto mais curto → editar um texto →
// Salvar como → reabrir do disco → exportar MP4 pelo diálogo → baixar e conferir com ffprobe. Modelos intactos no fim.
// Uso: node scripts/qa/smoke.mjs <pastaSaida>
import { readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const [OUT] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const NAME = 'qa-fumaca';
const DIR = `D:/Motionlabs/projects/${NAME}.motion`;
rmSync(DIR, { recursive: true, force: true });
const guard = templateSnapshot();
const t0 = Date.now(); const T = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
// o modelo pronto mais curto (export rápido)
const tpls = await (await fetch(`http://127.0.0.1:${PORT}/api/templates`)).json();
const hasText = (t) => JSON.parse(readFileSync(`${t.dir}/project.json`, 'utf8')).scenes.some((s) => s.layers.some((l) => l.type === 'text'));
const curated = tpls.filter((t) => /examples[\\/]projects/.test(t.dir) && hasText(t)).sort((a, b) => a.durationSec - b.durationSec);
const tpl = curated[0];
console.log(`[${T()}] modelo: ${tpl.name} (${tpl.durationSec}s, ${tpl.aspect})`);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 160)); });
page.on('dialog', async (d) => { if (d.type() !== 'prompt') errs.push(`[${d.type()}] ${d.message().slice(0, 100)}`); await (d.type() === 'prompt' ? d.accept(NAME) : d.accept()); });
await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2500);
// 1) abrir o modelo
await page.getByRole('button', { name: 'Novo' }).first().click(); await page.getByTestId('new-start-template').click();
const items = page.locator('[data-testid^="new-template-"]'); await items.first().waitFor({ timeout: 30000 });
const idx = (await items.allInnerTexts()).findIndex((t) => t.startsWith(tpl.name));
await items.nth(idx).click(); await page.getByTestId('new-create').click();
await page.getByTestId('new-project').waitFor({ state: 'detached', timeout: 30000 }); await page.waitForTimeout(1500);
// 2) editar o 1º texto
const rows = page.locator('li[title*="seleção múltipla"]');
let edited = false;
for (let i = 0; i < Math.min(await rows.count(), 25) && !edited; i++) {
  await rows.nth(i).click({ position: { x: 20, y: 10 } }); await page.waitForTimeout(200);
  if (await page.getByTestId('text-content').count()) { await page.getByTestId('text-content').fill('Fumaça QA'); edited = true; }
}
console.log(`[${T()}] texto editado: ${edited}`);
// 3) Salvar como + reabrir
await page.getByTestId('save').click(); await page.waitForTimeout(2500);
await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(2000);
const saved = existsSync(`${DIR}/project.json`) && readFileSync(`${DIR}/project.json`, 'utf8').includes('Fumaça QA');
console.log(`[${T()}] salvo e reaberto com a edição: ${saved}`);
// 4) exportar MP4
const s0 = Date.now();
await page.getByTestId('export').click(); await page.getByTestId('export-format').waitFor();
await page.getByTestId('export-format').selectOption('mp4'); await page.getByTestId('start-export').click();
const ok = await page.getByTestId('download').first().waitFor({ timeout: 900000 }).then(() => true).catch(() => false);
let probe = '';
if (ok) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('download').first().click()]);
  const f = `${OUT}/fumaca.mp4`; await dl.saveAs(f);
  probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_frames', '-show_entries', 'format=duration', '-of', 'compact', f], { encoding: 'utf8' }).trim().replace(/\n/g, ' · ');
}
console.log(`[${T()}] export MP4: ${ok ? 'pronto' : 'NÃO terminou'} em ${((Date.now() - s0) / 1000).toFixed(0)}s\n   ${probe}`);
console.log('erros/diálogos:', [...new Set(errs)].join(' | ') || 'nenhum');
console.log(templateDiff(guard).summary);
await browser.close();
