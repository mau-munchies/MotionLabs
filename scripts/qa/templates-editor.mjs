// QA (editor, porta E2E_PORT): Novo → aba "Projeto pronto" → escolhe um template → Criar → Salvar.
// O 1º Salvar pede nome (prompt) e grava um projeto NOVO em projects/; os templates (examples/projects e *-demo) não podem mudar.
// Também: 2º Salvar vai para o mesmo projeto novo; assets do template chegam ao projeto novo; ordem do select "Fonte".
// Guarda: nenhum arquivo novo/alterado/apagado em examples/projects/* e projects/*-demo.motion (template-guard.mjs).
// Uso: node scripts/qa/templates-editor.mjs <scratch> [índice-do-template]
import { readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const [S, idxArg = '0'] = process.argv.slice(2);
const NAME = `qa-tpl-${Date.now() % 100000}`;
const TPL = 'D:/Motionlabs/examples/projects';
const md5 = (f) => createHash('md5').update(readFileSync(f)).digest('hex');
const snapshot = () => Object.fromEntries(readdirSync(TPL).map((d) => [d, md5(`${TPL}/${d}/project.json`)]));
const before = snapshot();
const guard = templateSnapshot();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const log = [];
page.on('pageerror', (e) => log.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('dialog', async (d) => { log.push(`[${d.type()}] ${d.message().slice(0, 120)}`); await (d.type() === 'prompt' ? d.accept(NAME) : d.accept()); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.waitForTimeout(2000);
await page.getByRole('button', { name: 'Novo' }).first().click();
await page.getByTestId('new-project').waitFor();
await page.getByTestId('new-start-template').click();
await page.getByTestId('new-template-0').waitFor({ timeout: 30000 });
const count = await page.locator('[data-testid^="new-template-"]').count();
// índice numérico, ou um trecho do nome/pasta do modelo (ex.: "batida")
const texts = await page.locator('[data-testid^="new-template-"]').allInnerTexts();
const idx = /^\d+$/.test(idxArg) ? Number(idxArg) : texts.findIndex((t) => t.toLowerCase().includes(idxArg.toLowerCase()));
if (idx < 0) throw new Error(`nenhum modelo com "${idxArg}" (${texts.map((t) => t.split('\n')[0]).join(' | ')})`);
const label = texts[idx].replace(/\s+/g, ' ').slice(0, 80);
console.log(`templates listados: ${count} | escolhido #${idx}: ${label}`);
// de onde a prévia lê os arquivos (cópia de trabalho × pasta do modelo)
const files = [];
page.on('response', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/') && u.searchParams.get('dir')) files.push({ status: r.status(), dir: u.searchParams.get('dir') ?? '', rel: u.searchParams.get('rel') ?? u.searchParams.get('name') ?? u.pathname }); });
await page.locator('[data-testid^="new-template-"]').nth(idx).click();
await page.getByTestId('new-create').click();
await page.getByTestId('new-project').waitFor({ state: 'detached', timeout: 30000 });
await page.waitForTimeout(2500);
const status1 = (await page.locator('body').innerText()).match(/Novo a partir de:[^\n]*/)?.[0] ?? '(status não encontrado)';
console.log('status após Criar:', status1);
await page.screenshot({ path: `${S}/tpl-aberto.png` });
// prévia: o canvas desenha (cores distintas numa grade) e o tempo anda ao tocar
const canvasColors = () => page.evaluate(() => {
  const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const ctx = c?.getContext('2d'); if (!ctx) return -1;
  const set = new Set();
  for (let y = 0; y < c.height; y += Math.max(1, c.height >> 5)) for (let x = 0; x < c.width; x += Math.max(1, c.width >> 5)) set.add(ctx.getImageData(x, y, 1, 1).data.join(','));
  return set.size;
});
const tc = () => page.getByTestId('timecode').innerText().catch(() => '?');
const tc0 = await tc(); const cores0 = await canvasColors();
await page.getByTestId('play').click(); await page.waitForTimeout(2000);
const tc1 = await tc(); const cores1 = await canvasColors();
await page.getByTestId('play').click(); await page.waitForTimeout(300);
await page.screenshot({ path: `${S}/tpl-tocando.png` });
const tplDir = (d) => /examples[\\/]projects/i.test(d);
const bad = files.filter((f) => f.status !== 200);
console.log(`prévia: timecode ${tc0} → ${tc1} · cores distintas no canvas ${cores0} → ${cores1} · /api/file: ${files.length} pedidos, ${bad.length} com erro${bad.length ? ` (${bad.map((f) => `${f.status} ${f.rel}`).join(', ')})` : ''}, ${files.filter((f) => tplDir(f.dir)).length} lidos da pasta do MODELO`);
console.log(`  arquivos servidos: ${[...new Set(files.map((f) => `${f.rel} @ ${f.dir.replace(/.*[\\/](motionlabs-staging[\\/][^\\/]{8})[^\\/]*/, '$1…')}`))].slice(0, 6).join(' | ')}`);
// opcional (QA_IMPORT_ANTES=1, só depois da correção): importar ANTES do 1º Salvar não pode gravar na pasta do modelo.
// Sem a correção, o upload vai para examples/projects/<modelo>/assets; o que esta execução criar lá é apagado no fim.
if (process.env.QA_IMPORT_ANTES === '1') {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await fc.setFiles('D:/Motionlabs/tests/fixtures/test-image.png'); await page.waitForTimeout(3000);
  const st = (await page.locator('.status').first().getAttribute('title').catch(() => '')) || '';
  console.log('importar antes do 1º Salvar → status:', st.slice(0, 160), '|', templateDiff(guard).summary);
}
// 1º Salvar: deve pedir nome e criar projects/<NAME>.motion
await page.getByTestId('save').click(); await page.waitForTimeout(2500);
const newDir = `D:/Motionlabs/projects/${NAME}.motion`;
console.log('projeto novo criado:', existsSync(`${newDir}/project.json`), newDir);
if (existsSync(newDir)) {
  const p = JSON.parse(readFileSync(`${newDir}/project.json`, 'utf8'));
  const missing = (p.assets || []).filter((a) => !existsSync(`${newDir}/${a.relativePath}`)).map((a) => a.relativePath);
  console.log(`  assets no projeto novo: ${(p.assets || []).length}; faltando no disco: ${missing.length ? missing.join(', ') : 'nenhum'}`);
  // os do modelo chegaram com o mesmo conteúdo (md5)?
  const tplJson = Object.keys(guard).find((f) => f.endsWith('/project.json') && texts[idx].toLowerCase().includes(JSON.parse(readFileSync(`D:/Motionlabs/${f}`, 'utf8')).name.toLowerCase()));
  if (tplJson) {
    const tdir = `D:/Motionlabs/${tplJson.replace(/\/project\.json$/, '')}`;
    const tp = JSON.parse(readFileSync(`${tdir}/project.json`, 'utf8'));
    const diff = (tp.assets || []).filter((a) => !existsSync(`${newDir}/${a.relativePath}`) || md5(`${newDir}/${a.relativePath}`) !== md5(`${tdir}/${a.relativePath}`)).map((a) => a.relativePath);
    console.log(`  assets do modelo (${tplJson.split('/').slice(-2, -1)[0]}): ${(tp.assets || []).length}; diferentes/faltando no projeto novo: ${diff.length ? diff.join(', ') : 'nenhum'}`);
  }
}
// 2º Salvar: não deve pedir nome de novo e deve gravar no mesmo projeto novo
const n0 = log.filter((l) => l.startsWith('[prompt]')).length;
const m0 = existsSync(`${newDir}/project.json`) ? md5(`${newDir}/project.json`) : null;
await page.getByRole('button', { name: '+ Elipse' }).click(); await page.waitForTimeout(300);
await page.getByTestId('save').click(); await page.waitForTimeout(2000);
console.log('2º salvar pediu nome de novo:', log.filter((l) => l.startsWith('[prompt]')).length > n0, '| projeto novo mudou:', m0 !== (existsSync(`${newDir}/project.json`) ? md5(`${newDir}/project.json`) : null));
// templates intactos
const after = snapshot();
const changed = Object.keys(before).filter((d) => before[d] !== after[d]);
console.log('templates alterados no disco:', changed.length ? changed.join(', ') : 'nenhum');
// todos os arquivos dos modelos (assets inclusive), não só o project.json
const g = templateDiff(guard);
console.log(g.summary);
// limpeza: só o que ESTA execução acrescentou (nunca mexe em arquivo que já existia)
for (const f of g.added) { rmSync(`D:/Motionlabs/${f}`); console.log('  removido (criado por este teste):', f); }
// select "Fonte": seleciona uma camada de texto (a primeira linha com ícone de texto) e lê as opções
const fontSelect = page.locator('select').filter({ has: page.locator('option', { hasText: 'Anton' }) }).first();
if (!(await fontSelect.count())) {
  const rows = page.locator('li[title*="seleção múltipla"]');
  for (let i = 0; i < Math.min(await rows.count(), 20) && !(await fontSelect.count()); i++) { await rows.nth(i).click({ position: { x: 20, y: 10 } }); await page.waitForTimeout(250); }
}
const opts = await fontSelect.locator('option, optgroup').evaluateAll((els) => els.map((e) => (e.tagName === 'OPTGROUP' ? `[${e.label}]` : e.textContent)).slice(0, 18)).catch(() => []);
console.log('select Fonte (primeiras opções):', opts.join(' | ') || 'não encontrado');
console.log('diálogos/erros:', log.join(' | ') || 'nenhum');
await browser.close();
if (process.env.QA_CLEAN && existsSync(newDir)) rmSync(newDir, { recursive: true, force: true });
