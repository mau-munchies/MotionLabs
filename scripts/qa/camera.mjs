// QA: câmera 2D. Gera projects/qa-camera.motion (câmera zoom/roll, alvo, fundo paralaxe 0.5, HUD paralaxe 0,
// efeitos e filho de null) e no studio verifica: clique no alvo seleciona-o; overlay da seleção bate com os pixels;
// arrastar N px na tela move o alvo o equivalente em mundo (inverso de zoom e roll). Uso: node camera.mjs <scratch> [zoom] [roll]
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S, zoomArg = '2', rollArg = '30'] = process.argv.slice(2);
const ZOOM = Number(zoomArg), ROLL = Number(rollArg);
const DIR = 'D:/Motionlabs/projects/qa-camera.motion';
const base = { visible: true, locked: false, start: 0, duration: 3, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const rect = (id, name, x, y, w, h, color, extra = {}) => ({ ...base, id, name, type: 'shape', x, y, props: { shape: 'rect', width: w, height: h, color, cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 }, ...extra });
const layers = [
  rect('bg', 'Fundo', 540, 960, 2400, 3600, '#1d2b3a', { parallax: 0.5 }),
  rect('grid', 'Marco', 340, 760, 80, 80, '#3A5FA8'),
  rect('alvo', 'Alvo', 740, 960, 100, 100, '#E8643A'),
  rect('fx', 'Borrado', 740, 1200, 120, 120, '#7FD6B5', { effects: [{ type: 'blur', name: 'b', radius: 12 }, { type: 'dropShadow', name: 'sh', color: '#000000', distance: 30, angle: 90, blur: 0, opacity: 1 }] }),
  { ...base, id: 'rig', name: 'Rig', type: 'null', x: 900, y: 760, props: { size: 120 } },
  rect('filho', 'Filho', 60, 0, 60, 60, '#F2C14E', { parent: 'rig' }),
  { ...base, id: 'hud', name: 'HUD', type: 'text', x: 540, y: 160, parallax: 0, props: { content: 'HUD fixo', fontFamily: 'Inter', fontSize: 64, fontWeight: 700, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' } },
  { ...base, id: 'cam', name: 'Câmera', type: 'camera', x: 740, y: 960, scale: ZOOM, rotation: ROLL, props: { centerX: 540, centerY: 960 } },
];
const p = { version: 1, name: 'qa camera', settings: { durationSec: 3, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#000000' }, scenes: [{ id: 'sc', name: 'A', start: 0, duration: 3, layers }], assets: [] };
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/project.json`, JSON.stringify(p, null, 2));
let v; try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 400); }
console.log('validate:', v);
execFileSync('node', ['bin/motionlabs.mjs', 'stills', DIR, `${S}/cam-export.png`, '--times', '1', '--columns', '1', '--width', '540']);

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(1500);
const ov = await page.getByTestId('preview-overlay').boundingBox();
const k = ov.width / 1080;
const toScreen = (sx, sy) => [ov.x + sx * k, ov.y + sy * k]; // frame px → page px
// o alvo está no centro da câmera → aparece no centro do quadro
const [cx, cy] = toScreen(540, 960);
await page.mouse.click(cx, cy); await page.waitForTimeout(300);
const name = await page.locator('.props input').first().inputValue().catch(() => '?');
console.log(`clique no centro do quadro (onde o alvo aparece) seleciona: "${name}"`);
// overlay da seleção: bbox do contorno desenhado vs. pixels laranja do canvas
const sel = await page.evaluate(() => {
  const o = document.querySelector('[data-testid="preview-overlay"]');
  const shapes = [...o.querySelectorAll('polygon, rect, path')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 4 && r.width < 2000);
  return shapes.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]);
});
const pix = await page.evaluate(() => {
  const c = document.querySelector('[data-testid="preview-canvas"]');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] > 200 && d[i + 1] > 80 && d[i + 1] < 130 && d[i + 2] < 90) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
  const r = c.getBoundingClientRect(); const sx = r.width / c.width;
  return [Math.round(r.x + x0 * sx), Math.round(r.y + y0 * sx), Math.round((x1 - x0) * sx), Math.round((y1 - y0) * sx)];
});
console.log('pixels laranja (alvo) na página [x,y,w,h]:', JSON.stringify(pix), '| contornos do overlay:', JSON.stringify(sel.slice(0, 4)));
await page.screenshot({ path: `${S}/cam-editor.png` });
// arrastar 40 px para a direita na tela
const before = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')).scenes[0].layers.find((l) => l.id === 'alvo');
await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 20, cy, { steps: 4 }); await page.mouse.move(cx + 40, cy, { steps: 4 }); await page.mouse.up();
await page.waitForTimeout(300);
await page.getByTestId('save').click(); await page.waitForTimeout(500);
const after = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')).scenes[0].layers.find((l) => l.id === 'alvo');
const dxw = after.x - before.x, dyw = after.y - before.y;
const a = (ROLL * Math.PI) / 180, L = 40 / k / ZOOM;
console.log(`arrasto de 40 px na tela (= ${(40 / k).toFixed(1)} px de quadro): Δmundo = (${dxw.toFixed(1)}, ${dyw.toFixed(1)}); esperado ≈ (${(L * Math.cos(a)).toFixed(1)}, ${(L * Math.sin(a)).toFixed(1)}) [inverso de zoom ${ZOOM} e roll ${ROLL}°]`);
await page.screenshot({ path: `${S}/cam-editor-after.png` });
console.log('erros:', [...new Set(errs)].join(' | ') || 'nenhum');
await browser.close();
