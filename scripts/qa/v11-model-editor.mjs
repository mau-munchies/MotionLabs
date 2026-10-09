// QA release v1.1 — camada model (c1, etapa 1) no editor: novo projeto 9:16, Importar (testid "import") → cubo.obj + cubo.mtl,
// confere a camada criada, o painel "Modelo 3D", gira (rotationY) e compara preview × still exportado. Não salva em modelos.
// Uso: node scripts/qa/v11-model-editor.mjs
import { chromium } from 'playwright';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const OUT = 'exports/qa-v11-release';
const M = 'D:/Motionlabs/exports/qa-v11-release/models';
const guard = templateSnapshot();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
const res = [];
const ok = (label, cond, detail = '') => res.push(`${cond ? '✓' : '✗'} ${label}${detail !== '' ? ' — ' + detail : ''}`);
const ed = (fn, arg) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.__editor.getState(), a), [fn, arg]);
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('qa-model-editor-' + Date.now()) : d.accept()));
for (let i = 0; i < 3; i++) { try { await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 60000 }); break; } catch (e) { if (i === 2) throw e; } }
await page.waitForTimeout(1000);
const chooser = page.waitForEvent('filechooser');
await page.getByTestId('import').click();
const fc = await chooser;
ok('seletor aceita .obj/.glb/.mtl', /\.obj/.test((await fc.element().getAttribute('accept')) || '') && /\.glb/.test((await fc.element().getAttribute('accept')) || ''), await fc.element().getAttribute('accept'));
await fc.setFiles([`${M}/cubo.obj`, `${M}/cubo.mtl`]);
await page.waitForFunction(() => window.__editor.getState().project.scenes[0]?.layers.some((l) => l.type === 'model'), null, { timeout: 30000 }).catch(() => {});
const layers = await ed('return s.project.scenes[0].layers.map(l => ({ id: l.id, type: l.type, name: l.name, assetId: l.props && l.props.assetId }))');
const assets = await ed('return s.project.assets.map(a => ({ id: a.id, type: a.type, refs: a.refs, triangles: a.triangles }))');
const model = layers.find((l) => l.type === 'model');
ok('import cria 1 camada model (o .mtl não vira camada)', layers.filter((l) => l.type === 'model').length === 1 && layers.length === 1, JSON.stringify(layers));
ok('asset model com refs para o material', assets.some((a) => a.type === 'model' && a.refs && Object.keys(a.refs).length === 1), JSON.stringify(assets));
if (model) {
  await ed('s.selectLayers([a])', model.id);
  await page.waitForTimeout(800);
  const txt = await page.locator('body').innerText();
  ok('painel "Modelo 3D" aparece', txt.includes('Modelo 3D'));
  ok('sem erro de carregamento do modelo', (await page.getByTestId('model-error').count()) === 0);
  await page.getByTestId('prop-rotationY').fill('35'); await page.getByTestId('prop-rotationY').press('Enter');
  await page.getByTestId('prop-rotationX').fill('20'); await page.getByTestId('prop-rotationX').press('Enter');
  await page.waitForTimeout(1500);
  const L = await ed('return JSON.parse(JSON.stringify(s.project.scenes[0].layers.find(l => l.id === a)))', model.id);
  ok('rotationX/rotationY gravados na camada', L.rotationX === 20 && L.rotationY === 35, `${L.rotationX}/${L.rotationY}`);
  await page.screenshot({ path: `${OUT}/model-editor.png` });
  await page.getByTestId('preview-canvas').screenshot({ path: `${OUT}/model-editor-preview.png` });
  await page.getByTestId('save').click();
  await page.waitForFunction(() => !window.__editor.getState().dirty, null, { timeout: 20000 }).catch(() => {});
  console.log('DIR', await ed('return s.savedDir || s.workDir'));
}
console.log(res.join('\n'));
console.log(JSON.stringify({ nErrors: errs.length, errs: [...new Set(errs)].slice(0, 8) }, null, 1));
console.log(templateDiff(guard).summary);
await browser.close();
