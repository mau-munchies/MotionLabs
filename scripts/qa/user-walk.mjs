// QA: passeio de usuário real no editor (porta E2E_PORT), de ponta a ponta:
// Novo por modelo → editar texto/cor → importar imagem/áudio/.cube → trilha + camada de imagem → efeito e máscara →
// salvar → reabrir → exportar MP4, PNG e Lottie. Uso: node scripts/qa/user-walk.mjs <scratch> <pastaDosCube> <audio.mp3>
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const guard = templateSnapshot();
const PORT = process.env.E2E_PORT || 5194;
const [S, LUTS, AUDIO] = process.argv.slice(2);
const NAME = 'qa-passeio';
const DIR = `D:/Motionlabs/projects/${NAME}.motion`;
rmSync(DIR, { recursive: true, force: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const log = (...a) => console.log(...a);
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 160)); });
page.on('dialog', async (d) => { errs.push(`[${d.type()}] ${d.message().slice(0, 100)}`); await (d.type() === 'prompt' ? d.accept(NAME) : d.accept()); });
const t0 = Date.now(); const T = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
const status = async () => (await page.locator('.status').first().getAttribute('title').catch(() => '')) || '';
await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2500);
// 1) novo por modelo
await page.getByRole('button', { name: 'Novo' }).first().click(); await page.getByTestId('new-start-template').click(); await page.waitForTimeout(1500);
const models = page.locator('.project-group').first().locator('[data-testid^="new-template-"]');
const pick = (await models.allInnerTexts()).findIndex((t) => /lançamento/i.test(t));
await models.nth(Math.max(0, pick)).click();
await page.getByTestId('new-create').click(); await page.getByTestId('new-project').waitFor({ state: 'detached' }); await page.waitForTimeout(1500);
log(`[${T()}] 1 modelo aberto:`, await status());
// 2) editar texto e cor: procura a 1ª camada de texto pelo painel Camadas
const rows = page.locator('li[title*="seleção múltipla"]');
let edited = false;
for (let i = 0; i < Math.min(await rows.count(), 25) && !edited; i++) {
  await rows.nth(i).click({ position: { x: 20, y: 10 } }); await page.waitForTimeout(200);
  if (await page.getByTestId('text-content').count()) {
    await page.getByTestId('text-content').fill('Texto do QA');
    const color = page.locator('.props input[type=color]').first();
    if (await color.count()) await color.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '#ff0055'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    edited = true;
  }
}
log(`[${T()}] 2 texto/cor editados:`, edited);
// 2b) "Salvar como" ANTES de importar: com o modelo recém-aberto, o import gravava os arquivos dentro da pasta do
// modelo (examples/projects/<modelo>/assets). Até a correção, o passeio salva primeiro.
await page.getByTestId('save').click(); await page.waitForTimeout(2500);
log(`[${T()}] 2b salvo como ${NAME} antes de importar:`, existsSync(`${DIR}/project.json`));
// 3) importar imagem + áudio + .cube
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
await fc.setFiles(['D:/Motionlabs/tests/fixtures/test-image.png', AUDIO, `${LUTS}/quente-17.cube`]);
await page.waitForTimeout(4000);
log(`[${T()}] 3 importados:`, await status());
// 4) trilha + camada de imagem
await page.getByRole('button', { name: '+ Trilha' }).first().click().catch((e) => log('   + Trilha falhou:', e.message.split('\n')[0]));
await page.waitForTimeout(500);
await page.getByTitle('Adicionar como camada na cena atual').first().click().catch((e) => log('   adicionar imagem falhou:', e.message.split('\n')[0]));
await page.waitForTimeout(800);
// 5) efeito + máscara na camada recém-criada (fica selecionada)
await page.getByLabel('Tipo de efeito').selectOption('blur').catch(() => {}); await page.getByTestId('add-effect').click().catch((e) => log('   efeito falhou:', e.message.split('\n')[0]));
await page.getByTestId('add-mask').click().catch((e) => log('   máscara falhou:', e.message.split('\n')[0]));
await page.waitForTimeout(400);
// 6) salvar (já tem nome) e reabrir
await page.getByTestId('save').click(); await page.waitForTimeout(2500);
log(`[${T()}] 6 salvo:`, existsSync(`${DIR}/project.json`), await status());
await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(2000);
if (existsSync(`${DIR}/project.json`)) {
  const p = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
  const layers = p.scenes.flatMap((s) => s.layers);
  const img = layers.find((l) => l.type === 'image');
  log(`   reaberto: texto "Texto do QA" ${JSON.stringify(p).includes('Texto do QA')} · cor #ff0055 ${JSON.stringify(p).toLowerCase().includes('#ff0055')} · trilha ${p.audio?.length ?? 0} · grade.lut ${p.settings.grade?.lut ? 'sim' : 'não'} · imagem com efeito ${img?.effects?.length ?? 0} e máscara ${img?.masks?.length ?? 0} · assets ${p.assets.map((a) => a.type).join(',')}`);
}
// 7) exportar MP4, PNG e Lottie
const exportAs = async (fmt, waitSel, timeout) => {
  const s0 = Date.now();
  await page.getByTestId('export').click(); await page.getByTestId('export-format').waitFor();
  await page.getByTestId('export-format').selectOption(fmt);
  await page.getByTestId('start-export').click();
  const ok = await page.locator(waitSel).first().waitFor({ timeout }).then(() => true).catch(() => false);
  const txt = (await page.locator('.modal').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 220);
  let saved = '';
  if (ok && (await page.getByTestId('download').count())) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }).catch(() => null), page.getByTestId('download').first().click()]);
    if (dl) { const f = `${S}/passeio-${fmt}-${dl.suggestedFilename()}`; await dl.saveAs(f); saved = f; }
  }
  log(`[${T()}] 7 export ${fmt}: ${ok ? 'pronto' : 'NÃO terminou'} em ${((Date.now() - s0) / 1000).toFixed(0)}s · ${saved ? 'baixado ' + saved.split('/').pop() : 'sem download'}\n     ${txt}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
};
await exportAs('mp4', '[data-testid="download"]', 900000);
await exportAs('png', '[data-testid="download"]', 900000);
await exportAs('lottie-json', '[data-testid="lottie-result"]', 300000);
log('erros/diálogos:', [...new Set(errs)].join(' | ') || 'nenhum');
log(templateDiff(guard).summary);
await browser.close();
