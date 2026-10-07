// QA (editor, porta E2E_PORT): campos do Glitch, lista "Projeto pronto" agrupada, ★ na Inter, barra de reprodução a 390 px,
// e o diálogo de definição de componente (renomear chave de parâmetro e salvar). Uso: node scripts/qa/editor-round.mjs <scratch>
import { readFileSync, writeFileSync, rmSync, cpSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const errs = [];
const newPage = async (w = 1600, h = 1000) => { const p = await browser.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 160))); p.on('dialog', (d) => d.accept()); await p.goto(`http://127.0.0.1:${PORT}/`); await p.waitForTimeout(2000); return p; };
const openDir = async (page, dir) => { await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(dir); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(1500); };

// 1) Glitch: campos aparecem e editam
{
  const page = await newPage();
  await page.getByRole('button', { name: '+ Retângulo' }).click(); await page.waitForTimeout(400);
  await page.getByLabel('Tipo de efeito').selectOption('glitch'); await page.getByTestId('add-effect').click(); await page.waitForTimeout(400);
  const sec = page.locator('[data-testid^="effect-glitch"]').first();
  const labels = await sec.locator('.field-label, label span').allInnerTexts().catch(() => []);
  console.log('Glitch: campos visíveis →', labels.map((s) => s.trim()).filter(Boolean).join(' | ') || '(nenhum)');
  await page.screenshot({ path: `${S}/glitch.png`, clip: { x: 1300, y: 100, width: 300, height: 880 } });
  await page.close();
}
// 2) Novo → Projeto pronto agrupado + 3) ★ na Inter
{
  const page = await newPage();
  await page.getByRole('button', { name: 'Novo' }).first().click(); await page.getByTestId('new-start-template').click(); await page.waitForTimeout(1500);
  const groups = await page.locator('.project-group').evaluateAll((gs) => gs.map((g) => `${g.querySelector('.project-group-title')?.textContent}: ${g.querySelectorAll('[data-testid^="new-template-"]').length}`));
  console.log('Projeto pronto, grupos →', groups.join(' · ') || '(sem grupos)');
  const firstModel = await page.locator('.project-group').first().locator('[data-testid^="new-template-"]').first().innerText().catch(() => '?');
  console.log('  1º modelo:', firstModel.replace(/\s+/g, ' ').slice(0, 80));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.getByRole('button', { name: '+ Texto' }).click(); await page.waitForTimeout(500);
  const fonts = await page.locator('select').filter({ has: page.locator('option', { hasText: 'Anton' }) }).first().locator('option').evaluateAll((os) => os.map((o) => o.textContent).slice(0, 11)).catch(() => []);
  console.log('select Fonte →', fonts.join(' | '));
  await page.close();
}
// 4) barra de reprodução a 390 px
{
  const page = await newPage(390, 844);
  const vw = 390;
  const ids = ['play', 'timecode', 'undo', 'save'];
  for (const id of ids) {
    const b = await page.getByTestId(id).boundingBox().catch(() => null);
    console.log(`  390px · ${id}: ${b ? `x ${Math.round(b.x)}–${Math.round(b.x + b.width)} ${b.x < 0 || b.x + b.width > vw ? 'FORA da tela' : 'ok'}` : 'não encontrado/oculto'}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log('  390px · rolagem horizontal da página:', overflow > 0 ? `${overflow}px (transborda)` : 'nenhuma');
  await page.screenshot({ path: `${S}/390px.png`, fullPage: false });
  await page.close();
}
// 5) definição de componente: renomear chave de parâmetro
{
  const DIR = 'D:/Motionlabs/projects/qa-compdef.motion';
  rmSync(DIR, { recursive: true, force: true });
  cpSync('D:/Motionlabs/projects/qa-comp-cli.motion', DIR, { recursive: true });
  { // a instância com um valor próprio, para ver se ele acompanha a renomeação da chave
    const f = `${DIR}/project.json`; const pj = JSON.parse(readFileSync(f, 'utf8'));
    for (const l of pj.scenes.flatMap((s) => s.layers)) if (l.type === 'component' && l.props.ref === 'qa.card') l.props.params = { titulo: 'Oi', cor: '#7FD6B5' };
    writeFileSync(f, JSON.stringify(pj, null, 1));
  }
  const page = await newPage();
  await openDir(page, DIR);
  const row = page.locator('li').filter({ has: page.getByText('qa.card', { exact: false }) }).first();
  await row.click({ position: { x: 20, y: 10 } }); await page.waitForTimeout(500);
  await page.getByTestId('edit-component-def').click(); await page.getByTestId('component-def-dialog').waitFor();
  const keys = page.getByTestId('def-param-key');
  const names = await keys.evaluateAll((els) => els.map((e) => e.value));
  console.log('definição: parâmetros →', names.join(', '));
  const i = names.indexOf('titulo');
  // chave repetida e inválida → problemas; depois um nome válido
  await keys.nth(i).fill('cor'); await page.waitForTimeout(200);
  console.log('  renomear para "cor" (repetida) → problemas:', (await page.getByTestId('def-problems').innerText().catch(() => 'nenhum')).replace(/\s+/g, ' ').slice(0, 160), '| Salvar habilitado:', await page.getByTestId('def-save').isEnabled());
  await keys.nth(i).fill('meu-titulo'); await page.waitForTimeout(200);
  console.log('  renomear para "meu-titulo" (hífen) → problemas:', (await page.getByTestId('def-problems').innerText().catch(() => 'nenhum')).replace(/\s+/g, ' ').slice(0, 160), '| Salvar habilitado:', await page.getByTestId('def-save').isEnabled());
  await keys.nth(i).fill('headline'); await page.waitForTimeout(200);
  await page.getByTestId('def-save').click(); await page.waitForTimeout(500);
  await page.getByTestId('save').click(); await page.waitForTimeout(800);
  const p = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
  const def = p.components.find((c) => c.name === 'qa.card');
  const inst = p.scenes.flatMap((s) => s.layers).find((l) => l.type === 'component' && l.props.ref === 'qa.card');
  const tpl = JSON.stringify(def.layers);
  console.log('  depois de salvar: params do def →', Object.keys(def.params).join(', '), '| template usa {{params.headline}}:', tpl.includes('{{params.headline}}'), '| sobrou {{params.titulo}}:', tpl.includes('{{params.titulo}}'));
  console.log('  instância: params →', JSON.stringify(inst?.props.params));
  let v; try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 300); }
  console.log('  validate:', v);
  await page.getByTestId('undo').click(); await page.waitForTimeout(300); await page.getByTestId('save').click(); await page.waitForTimeout(800);
  const p2 = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
  console.log('  1 desfazer → params do def:', Object.keys(p2.components.find((c) => c.name === 'qa.card').params).join(', '));
  await page.close();
}
console.log('erros de página:', errs.join(' | ') || 'nenhum');
await browser.close();
