// QA: keyframe em props.params.<x> de um componente e depois troca para outro componente sem esse parâmetro.
// O projeto salvo deve continuar válido (keyframe órfão removido ou recusado).
import { readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const DIR = 'D:/Motionlabs/projects/qa-comp-switch.motion';
rmSync(DIR, { recursive: true, force: true });
execFileSync('node', ['bin/motionlabs.mjs', 'init', DIR, '--aspect', '9:16', '--force']);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('dialog', (d) => { errs.push('[dialog] ' + d.message().slice(0, 300)); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(500); return JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')); };
await page.getByTestId('add-component').click(); await page.waitForTimeout(300);
await page.getByTestId('component-ref').selectOption('before-after'); await page.waitForTimeout(300);
const color = page.locator('input[type=color]').first();
await color.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '#ff00aa'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
await page.waitForTimeout(300);
await page.getByTestId('kf-toggle-props.params.accent').click(); await page.waitForTimeout(300);
let p = await save();
console.log('antes da troca:', Object.keys(p.scenes[0].layers[0].keyframes));
const refs = await page.getByTestId('component-ref').locator('option').evaluateAll((os) => os.map((o) => o.value));
let l;
for (const ref of refs.filter((r) => r !== 'before-after')) {
  await page.getByTestId('component-ref').selectOption(ref); await page.waitForTimeout(300);
  p = await save();
  l = p.scenes[0].layers[0];
  if (!('accent' in l.props.params)) break;
  await page.getByTestId('undo').click(); await page.waitForTimeout(200);
}
console.log('depois da troca:', 'ref', l.props.ref, '| keyframes', Object.keys(l.keyframes), '| params', Object.keys(l.props.params).join(','));
let v;
try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 400); }
console.log('validate:', v);
console.log('erros:', errs.join('\n  ') || 'nenhum');
await browser.close();
