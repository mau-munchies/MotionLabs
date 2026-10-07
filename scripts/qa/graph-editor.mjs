// QA: editor de gráfico (Propriedades → Gráfico) no studio da porta E2E_PORT.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S] = process.argv.slice(2);
const DIR = 'D:/Motionlabs/projects/qa-graph.motion';
const k = (id, time, value, easing) => ({ id, time, value, easing });
const layer = { id: 'a', name: 'Alvo', type: 'shape', visible: true, locked: false, start: 0, duration: 4, x: 540, y: 960, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
  keyframes: { x: [k('k0', 0, 200, { type: 'easeInOut' }), k('k1', 1, 800, { type: 'spring', stiffness: 170, damping: 20, mass: 1 }), k('k2', 2, 500, { type: 'hold' }), k('k3', 3, 700, { type: 'linear' })] },
  props: { shape: 'rect', width: 200, height: 200, color: '#E8643A', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } };
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/project.json`, JSON.stringify({ version: 1, name: 'qa graph', settings: { durationSec: 4, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' }, scenes: [{ id: 's', name: 'A', start: 0, duration: 4, layers: [layer] }], assets: [] }, null, 1));
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(1500);
const readX = () => JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')).scenes[0].layers[0].keyframes.x;
// o gráfico é um modal: tenta Ctrl+S dentro dele; se não gravar, fecha (Escape), salva e reabre
let viaCtrlS = null;
const save = async () => {
  const before = readFileSync(`${DIR}/project.json`, 'utf8');
  await page.keyboard.press('Control+s'); await page.waitForTimeout(700);
  if (readFileSync(`${DIR}/project.json`, 'utf8') !== before) { viaCtrlS ??= true; return readX(); }
  const open = await page.getByTestId('graph-editor').isVisible().catch(() => false);
  if (open) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
  await page.getByTestId('save').click(); await page.waitForTimeout(500);
  if (open) { await page.getByTestId('open-graph').click().catch(() => {}); await page.waitForTimeout(400); }
  return readX();
};
const show = (xs) => xs.map((q) => `${q.id}@${q.time}=${q.value}:${q.easing.type}${q.easing.type === 'cubicBezier' ? `(${q.easing.x1},${q.easing.y1},${q.easing.x2},${q.easing.y2})` : ''}`).join(' ');
await page.getByTestId('layer-bar-a').first().click();
await page.waitForTimeout(300);
await page.locator('[data-testid^="kf-x-k0"]').first().click();
await page.waitForTimeout(300);
await page.getByTestId('open-graph').click();
await page.waitForTimeout(500);
const handles = await page.locator('[data-testid^="graph-h"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
console.log('alças:', handles.join(' '));
await page.screenshot({ path: `${S}/graph-1.png` });
const drag = async (sel, dx, dy, shift = false) => {
  const b = await page.getByTestId(sel).boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
  await page.waitForTimeout(300);
};
const A = await save();
console.log('inicial:', show(A));
if (handles.includes('graph-h1-k0')) { await drag('graph-h1-k0', 10, -400); console.log('alça k0 para cima (overshoot):', show(await save())); }
await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
console.log('após 1 desfazer:', show(await save()));
await drag('graph-key-k3', 37, -60); console.log('ponto k3 arrastado:', show(await save()));
await drag('graph-key-k3', 23, -60, true); console.log('ponto k3 com Shift:', show(await save()));
await drag('graph-key-k1', -2000, 0); console.log('ponto k1 arrastado muito para a esquerda:', show(await save()));
await page.screenshot({ path: `${S}/graph-2.png` });
console.log('Ctrl+S grava com o gráfico aberto:', viaCtrlS === true);
console.log('erros:', errs.join(' | ') || 'nenhum');
await browser.close();
