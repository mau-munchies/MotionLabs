// QA release v1.1 no Studio (porta E2E_PORT, padrão 5194): abre os projetos qa-rel-* pela UI (Abrir → pasta), busca tempos,
// seleciona camadas e confere os controles da v1.1 (Plano 3D, Atraso, câmera 3D, efeitos de luz, easing/contínuo, HTML,
// texto vivo). Não salva nada. Prints em exports/qa-v11-release/studio-*.png.
// Uso: node scripts/qa/v11-release-studio.mjs
import { chromium } from 'playwright';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const OUT = 'exports/qa-v11-release';
const guard = templateSnapshot();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
page.on('dialog', (d) => d.dismiss());
const res = [];
const ok = (label, cond, detail = '') => res.push(`${cond ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
const ed = (fn, arg) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.__editor.getState(), a), [fn, arg]);
const has = async (tid) => (await page.getByTestId(tid).count()) > 0;

async function open(dir) {
  for (let i = 0; i < 3; i++) {
    try { await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 60000 }); break; } catch (e) { if (i === 2) throw e; }
  }
  await page.getByRole('button', { name: 'Abrir' }).first().click();
  await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(`D:\\Motionlabs\\projects\\${dir}`);
  await page.getByRole('button', { name: 'Abrir pasta' }).click();
  await page.waitForFunction((n) => window.__editor?.getState().project.name === n, dir.replace('.motion', '').replace('qa-rel-', 'QA rel '), { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
}
const seek = async (t) => { await ed('s.setTime(a)', t); await page.waitForTimeout(900); };
const select = async (id) => { await ed('s.selectLayers([a])', id); await page.waitForTimeout(300); };
const shot = (name) => page.screenshot({ path: `${OUT}/studio-${name}.png` });
const panelText = () => page.locator('body').innerText();

// ---- 3D + câmera + lag
await open('qa-rel-3d.motion');
ok('3D: projeto aberto', (await ed('return s.project.name')) === 'QA rel 3d', await ed('return s.project.name'));
await seek(0.5); await shot('3d-t0.5');
await select('grupo');
ok('3D: campos Plano 3D no null (rotationX/rotationY/z)', (await has('prop-rotationX')) && (await has('prop-rotationY')) && (await has('prop-z')));
await select('card');
ok('3D: campo Atraso (parent-lag) mostra 0.15', (await page.getByTestId('parent-lag').inputValue().catch(() => '')) === '0.15', await page.getByTestId('parent-lag').inputValue().catch(() => 'sem campo'));
await select('cam');
ok('Câmera: seção 3D (camera-3d)', await has('camera-3d'));
await shot('3d-camera-panel');
await seek(1.5); await shot('3d-t1.5');

// ---- fluidez: easing e contínuo
await open('qa-rel-fluidez.motion');
await ed("s.selectKeyframe({ layerId: 'cont', prop: 'x', id: s.project.scenes[0].layers.find(l => l.id === 'cont').keyframes.x[1].id })");
await page.waitForTimeout(400);
ok('Fluidez: checkbox kf-continuous marcado no keyframe contínuo', await page.getByTestId('kf-continuous').isChecked().catch(() => false));
const easingOpts = await page.getByTestId('easing-type').first().locator('option').allInnerTexts().catch(() => []);
ok('Fluidez: easing oferece back/elastic/bounce', ['back', 'elastic', 'bounce'].every((k) => easingOpts.join(' ').toLowerCase().includes(k) || easingOpts.join(' ').toLowerCase().includes({ back: 'passa', elastic: 'elást', bounce: 'quic' }[k])), easingOpts.join(' | ').slice(0, 300));
await shot('fluidez-kf');
await ed('s.selectLayers([])');
await page.getByRole('button', { name: 'Configurações do projeto' }).first().click().catch(() => {});
await page.waitForTimeout(400);
ok('Fluidez: autoMotionBlur marcado nas configurações', await page.getByTestId('auto-motion-blur').isChecked().catch(() => false));
await page.keyboard.press('Escape');

// ---- luz
await open('qa-rel-luz.motion');
await seek(1.2); await select('sol');
let txt = await panelText();
ok('Luz: painel de efeitos mostra Bloom', /bloom/i.test(txt));
await select('painel'); txt = await panelText();
ok('Luz: painel mostra edgeGlow', /edge ?glow|borda luminosa|contorno/i.test(txt));
await select('titulo'); txt = await panelText();
ok('Luz: painel mostra sheen', /sheen|brilho|faixa de luz/i.test(txt));
await shot('luz-t1.2');

// ---- texto vivo
await open('qa-rel-texto.motion');
await seek(1.7); await select('typing'); txt = await panelText();
ok('Texto: painel mostra digitação', /digita|typing/i.test(txt));
await select('scramble'); txt = await panelText();
ok('Texto: painel mostra scramble', /scramble|embaralh|decodif/i.test(txt));
await shot('texto-t1.7');

// ---- HTML: primeira busca logo após abrir (P3-5 da rodada anterior) e depois
await open('qa-rel-html.motion');
await seek(0.4); await shot('html-first-seek-0.4');
await seek(1.5); await select('ui'); await shot('html-t1.5-selected');
txt = await panelText();
ok('HTML: painel mostra vars (done/prog/ticket)', /done/.test(txt) && /prog/.test(txt), '');

console.log(res.join('\n'));
console.log(JSON.stringify({ nErrors: errs.length, errs: [...new Set(errs)].slice(0, 8) }, null, 1));
console.log(templateDiff(guard).summary);
await browser.close();
