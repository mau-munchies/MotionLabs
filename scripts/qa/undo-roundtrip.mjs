// QA: para cada operação nova do editor: salva (A) → opera → salva (B) → desfaz → salva (C == A?) → refaz → salva (D == B?).
import { readFileSync, rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const NAME = 'qa-undo';
const DIR = `D:/Motionlabs/projects/${NAME}.motion`;
rmSync(DIR, { recursive: true, force: true });
cpSync('projects/foundation-demo.motion', DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console.error] ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message.slice(0, 300)}`));
page.on('dialog', (d) => { errors.push(`[dialog] ${d.message().slice(0, 200)}`); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const read = () => readFileSync(`${DIR}/project.json`, 'utf8');
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(500); return read(); };
const proj = JSON.parse(read());
const layers = proj.scenes[0].layers;
const target = layers.find((l) => l.type === 'shape' && !l.motionPath && !l.parent) || layers[1];
const nullL = layers.find((l) => l.type === 'null');
console.log('alvo:', target.id, target.name, '| null:', nullL?.id);
const select = async (id, mod) => { await page.getByTestId(`layer-bar-${id}`).first().click(mod ? { modifiers: [mod] } : {}); await page.waitForTimeout(200); };
const ops = {
  'add-effect': async () => { await select(target.id); await page.getByTestId('add-effect').click(); },
  'motion-blur': async () => { await select(target.id); await page.getByTestId('motion-blur').click(); },
  'add-mask': async () => { await select(target.id); await page.getByTestId('add-mask').click(); },
  'matte-select': async () => { await select(target.id); const o = await page.getByTestId('matte-select').locator('option').nth(1).getAttribute('value'); await page.getByTestId('matte-select').selectOption(o); },
  'parent-select': async () => { await select(target.id); await page.getByTestId('parent-select').selectOption(nullL ? nullL.id : { index: 1 }); },
  'add-expression': async () => { await select(target.id); await page.getByTestId('add-expression').click(); },
  'make-motion-path': async () => { await select(target.id); await page.getByTestId('make-motion-path').click(); },
  'add-null': async () => { await page.getByTestId('add-null').click(); },
  'add-vector': async () => { await page.getByTestId('add-vector').click(); },
  'precompose': async () => { await select(layers[5].id); await select(layers[7].id, 'Shift'); await page.getByTestId('precompose').click(); },
  'pen': async () => {
    await page.keyboard.press('Escape');
    await page.getByTestId('pen-tool').click();
    const b = await page.getByTestId('preview-overlay').boundingBox();
    const P = (fx, fy) => [b.x + fx * b.width, b.y + fy * b.height];
    await page.mouse.click(...P(0.3, 0.3)); await page.mouse.click(...P(0.7, 0.3));
    const [x, y] = P(0.5, 0.6); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 30, y + 10, { steps: 5 }); await page.mouse.up();
    await page.mouse.click(...P(0.3, 0.3));
    await page.keyboard.press('v');
  },
};
for (const [name, op] of Object.entries(ops)) {
  errors.length = 0;
  let status;
  try {
    const A = await save();
    await op();
    await page.waitForTimeout(300);
    const B = await save();
    await page.getByTestId('undo').click(); await page.waitForTimeout(200);
    const C = await save();
    await page.getByTestId('redo').click(); await page.waitForTimeout(200);
    const D = await save();
    status = A === B ? 'NO-OP (nada mudou)' : `undo ${C === A ? 'OK' : 'FALHOU'} · redo ${D === B ? 'OK' : 'FALHOU'}`;
    if (C !== A || D !== B) {
      const firstDiff = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return `@${i}: …${x.slice(Math.max(0, i - 60), i + 60).replace(/\s+/g, ' ')}… vs …${y.slice(Math.max(0, i - 60), i + 60).replace(/\s+/g, ' ')}…`; };
      if (C !== A) status += `\n    undo diff ${firstDiff(A, C)}`;
      if (D !== B) status += `\n    redo diff ${firstDiff(B, D)}`;
    }
  } catch (e) { status = 'ERRO: ' + e.message.split('\n')[0]; }
  console.log(`${name}: ${status}`);
  errors.forEach((e) => console.log('    ' + e));
  await page.keyboard.press('Escape');
}
await page.screenshot({ path: `${S}/undo-end.png` });
await browser.close();
