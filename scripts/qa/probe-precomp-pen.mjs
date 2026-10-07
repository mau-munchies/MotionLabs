// QA: investiga (1) por que o clique em precompor/seleção múltipla trava; (2) quantos desfazer a caneta precisa.
import { readFileSync, rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const DIR = 'D:/Motionlabs/projects/qa-undo2.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('projects/foundation-demo.motion', DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const layers = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')).scenes[0].layers;
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(400); return JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')); };
// (1) precompose
await page.getByTestId(`layer-bar-${layers[2].id}`).first().click();
await page.getByTestId(`layer-bar-${layers[3].id}`).first().click({ modifiers: ['Shift'] });
await page.waitForTimeout(300);
console.log('precompose buttons:', await page.getByTestId('precompose').count());
await page.screenshot({ path: `${S}/precomp-sel.png` });
// painel Camadas (li com title de seleção múltipla)
const row = (n) => page.locator('li[title*="seleção múltipla"]').filter({ hasText: n }).first();
const top = layers.filter((l) => !l.parent && l.type !== 'null'); console.log('sel:', top[1].name, top[2].name);
await row(top[1].name).click();
await row(top[2].name).click({ modifiers: ['Shift'] });
await page.waitForTimeout(300);
console.log('precompose buttons (painel camadas):', await page.getByTestId('precompose').count());
if (await page.getByTestId('precompose').count()) {
  const before = await save();
  await page.getByTestId('precompose').click(); await page.waitForTimeout(300);
  const after = await save();
  console.log('layers', before.scenes[0].layers.length, '→', after.scenes[0].layers.length, 'comps', (before.comps || []).length, '→', (after.comps || []).length);
  await page.getByTestId('undo').click(); await page.waitForTimeout(200);
  const u = await save();
  console.log('undo precompose ok:', JSON.stringify(u) === JSON.stringify(before));
  await page.getByTestId('redo').click(); await page.waitForTimeout(200);
  const r = await save();
  console.log('redo precompose ok:', JSON.stringify(r) === JSON.stringify(after));
  await page.screenshot({ path: `${S}/precomp-after.png` });
}
// (2) pen: conta quantos undos
await page.keyboard.press('Escape');
const A = await save();
await page.getByTestId('pen-tool').click();
const b = await page.getByTestId('preview-overlay').boundingBox();
const P = (fx, fy) => [b.x + fx * b.width, b.y + fy * b.height];
await page.mouse.click(...P(0.3, 0.3)); await page.mouse.click(...P(0.7, 0.3)); await page.mouse.click(...P(0.5, 0.6)); await page.mouse.click(...P(0.3, 0.3));
await page.keyboard.press('v');
const B = await save();
const nl = (p) => p.scenes[0].layers.length;
console.log('pen: camadas', nl(A), '→', nl(B));
for (let i = 1; i <= 6; i++) {
  await page.getByTestId('undo').click(); await page.waitForTimeout(200);
  const C = await save();
  const pts = C.scenes[0].layers.filter((l) => !A.scenes[0].layers.some((x) => x.id === l.id)).map((l) => JSON.stringify(l.props.items?.find((x) => x.type === 'path')?.paths?.[0]?.vertices?.length ?? l.props.items?.[0]?.paths?.[0]?.vertices?.length ?? '?'));
  console.log(`  undo ${i}: camadas ${nl(C)}, igual ao início: ${JSON.stringify(C) === JSON.stringify(A)}, vértices novos: ${pts}`);
  if (JSON.stringify(C) === JSON.stringify(A)) break;
}
await browser.close();
