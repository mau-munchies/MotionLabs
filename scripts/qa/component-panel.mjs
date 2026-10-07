// QA: botão Componente + painel: percorre todos os componentes, edita cor e cria keyframe em props.params.*,
// preenche slot de imagem, troca de componente e desfaz; valida o salvo e coleta erros.
import { readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const DIR = 'D:/Motionlabs/projects/qa-comp-panel.motion';
rmSync(DIR, { recursive: true, force: true });
execFileSync('node', ['bin/motionlabs.mjs', 'init', DIR, '--aspect', '9:16', '--force']);
console.log(execFileSync('node', ['bin/motionlabs.mjs', 'assets', DIR, 'tests/fixtures/test-image.png'], { encoding: 'utf8' }).trim().split('\n')[0]);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
page.on('dialog', (d) => { errs.push('[dialog] ' + d.message().slice(0, 200)); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(400); return JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')); };
await page.getByTestId('add-component').click();
await page.waitForTimeout(500);
const refs = await page.getByTestId('component-ref').locator('option').evaluateAll((os) => os.map((o) => o.value));
console.log('componentes:', refs.length, refs.join(', '));
const panelError = () => page.locator('.error-text').allInnerTexts();
const withColor = [];
const withAsset = [];
for (const ref of refs) {
  const n0 = errs.length;
  await page.getByTestId('component-ref').selectOption(ref);
  await page.waitForTimeout(300);
  const pe = await panelError();
  if (errs.length > n0 || pe.length) console.log(`  ${ref}: ${[...errs.slice(n0), ...pe].join(' | ')}`);
  if (await page.locator('input[type=color]').count()) withColor.push(ref);
  if (await page.locator('select').filter({ has: page.locator('option', { hasText: '— nenhuma —' }) }).count()) withAsset.push(ref);
  await page.screenshot({ path: `${S}/cp-${ref}.png`, clip: { x: 240, y: 110, width: 1070, height: 560 } });
}
console.log('com cor:', withColor.join(', '), '| com slot de imagem:', withAsset.join(', '));
// cor: primeira edição grava, depois keyframe
if (withColor[0]) {
  await page.getByTestId('component-ref').selectOption(withColor[0]);
  await page.waitForTimeout(300);
  const color = page.locator('input[type=color]').first();
  await color.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '#ff00aa'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(300);
  let p = await save();
  const l = p.scenes[0].layers.find((x) => x.type === 'component');
  console.log(`cor em ${withColor[0]}: params =`, JSON.stringify(l.props.params).slice(0, 160));
  const toggles = await page.locator('[data-testid^="kf-toggle-props.params."]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  console.log('toggles de keyframe de params:', toggles.join(', ') || 'nenhum');
  if (toggles[0]) {
    await page.getByTestId(toggles[0]).click(); await page.waitForTimeout(300);
    p = await save();
    console.log('keyframes após toggle:', Object.keys(p.scenes[0].layers.find((x) => x.type === 'component').keyframes));
  }
}
if (withAsset[0]) {
  await page.getByTestId('component-ref').selectOption(withAsset[0]);
  await page.waitForTimeout(300);
  const sel = page.locator('select').filter({ has: page.locator('option', { hasText: '— nenhuma —' }) }).first();
  const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value));
  await sel.selectOption(opts[1]);
  await page.waitForTimeout(400);
  const p = await save();
  console.log(`slot em ${withAsset[0]}:`, JSON.stringify(p.scenes[0].layers.find((x) => x.type === 'component').props.params).slice(0, 200));
  await page.screenshot({ path: `${S}/cp-slot.png`, clip: { x: 240, y: 110, width: 1070, height: 560 } });
}
const before = JSON.stringify(await save());
await page.getByTestId('component-ref').selectOption(refs[refs.length - 1]); await page.waitForTimeout(200);
await page.getByTestId('undo').click(); await page.waitForTimeout(200);
console.log('undo da troca de componente volta ao estado anterior:', JSON.stringify(await save()) === before);
let v;
try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 400); }
console.log('validate:', v);
console.log('erros:', [...new Set(errs)].join('\n  ') || 'nenhum');
await browser.close();
