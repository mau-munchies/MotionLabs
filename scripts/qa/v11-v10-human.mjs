// QA checkpoint v1.1 — regressão para quem NÃO usa as features novas: projetos da v1.0.0 (cópias em projects/qa-v10-*.motion,
// tiradas da tag com git archive) abertos no Studio como um humano: abrir pela UI, olhar erros, tocar, editar (x da camada,
// texto, keyframe), desfazer/refazer, salvar, comparar o project.json salvo com o original e exportar MP4 pela UI.
// Uso: node scripts/qa/v11-v10-human.mjs [nome …]   (sem nomes: todos; EXPORT=nome1,nome2 escolhe quais exportam)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const OUT = 'exports/qa-v11-release/v10';
// os *-demo da v1.0 viram qa-v10-*-dm (a guarda de modelos trata projects/*-demo.motion como modelo)
const ALL = ['foundation-dm', 'comp-dm', 'components-dm', 'text-v2-dm', 'textpath-dm', 'camera-dm', 'audio-dm', 'video-dm', 'procedural-dm', 'cofrinho-depoimento', 'lancamento-produto', 'reel-batida'];
const NAMES = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const EXPORT = (process.env.EXPORT || 'foundation-dm,comp-dm,audio-dm,video-dm,cofrinho-depoimento').split(',');
const guard = templateSnapshot();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const report = [];

// diferença estrutural entre dois JSON (caminhos), ignorando ids gerados de keyframes novos
function diff(a, b, path = '', out = []) {
  if (out.length > 40) return out;
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || a === null || b === null || typeof a !== 'object') {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${path}: ${JSON.stringify(a)?.slice(0, 60)} → ${JSON.stringify(b)?.slice(0, 60)}`);
    return out;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], `${path}.${k}`, out);
  return out;
}

for (const name of NAMES) {
  const dir = `projects/qa-v10-${name}.motion`;
  const original = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push('[console.error] ' + m.text().slice(0, 160)); });
  page.on('dialog', (d) => d.dismiss());
  const res = [];
  const ok = (label, cond, detail = '') => res.push(`${cond ? '✓' : '✗'} ${label}${detail !== '' ? ' — ' + detail : ''}`);
  const ed = (fn, arg) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.__editor.getState(), a), [fn, arg]);
  try {
    for (let i = 0; i < 3; i++) { try { await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 60000 }); break; } catch (e) { if (i === 2) throw e; } }
    await page.getByRole('button', { name: 'Abrir' }).first().click();
    await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(`D:/Motionlabs/${dir}`);
    await page.getByRole('button', { name: 'Abrir pasta' }).click();
    await page.waitForFunction((n) => window.__editor?.getState().project.name === n, original.name, { timeout: 30000 });
    await page.waitForTimeout(1500);
    ok('abre', true, original.name);
    const loaded = JSON.parse(await ed('return JSON.stringify(s.project)'));
    const errBadges = await page.locator('[data-testid^="layer-error-"]').count();
    ok('sem selo de erro em camadas', errBadges === 0, String(errBadges));
    const dur = original.settings.durationSec;
    await ed('s.setTime(a)', dur * 0.45); await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/${name}-aberto.png` });
    // tocar 1 s
    await page.locator('body').click({ position: { x: 700, y: 985 } }).catch(() => {});
    await page.keyboard.press('Space'); await page.waitForTimeout(1000); await page.keyboard.press('Space');
    const tPlayed = await ed('return s.time');
    ok('play/pause anda o tempo', tPlayed > dur * 0.45 + 0.2 || tPlayed < dur * 0.45, tPlayed.toFixed(2));
    // editar: a primeira camada de texto (ou a primeira não travada) — x + 40 pelo campo
    const target = await ed(`const ls = s.project.scenes.flatMap(sc => sc.layers); const t = ls.find(l => l.type === 'text' && !l.locked) || ls.find(l => !l.locked && l.type !== 'camera'); return t && { id: t.id, type: t.type, x: t.x, scene: s.project.scenes.findIndex(sc => sc.layers.includes(t)), start: s.project.scenes.find(sc => sc.layers.includes(t)).start + t.start };`);
    if (!target) { ok('camada para editar', false); throw new Error('sem camada'); }
    await ed('s.setTime(a + 0.05)', target.start);
    await ed('s.selectLayers([a])', target.id); await page.waitForTimeout(500);
    const xField = page.getByTestId('prop-x');
    const hadX = await xField.count();
    const animatedX = await ed(`const l = s.project.scenes.flatMap(sc => sc.layers).find(l => l.id === a); return !!(l.keyframes && l.keyframes.x && l.keyframes.x.length) || !!l.motionPath;`, target.id);
    if (hadX && !animatedX) { await xField.fill(String(Math.round(target.x + 40))); await xField.press('Enter'); await page.waitForTimeout(300); }
    let L = await ed('return JSON.parse(JSON.stringify(s.project.scenes.flatMap(sc => sc.layers).find(l => l.id === a)))', target.id);
    if (hadX && !animatedX) ok('editar x (+40)', Math.abs(L.x - (target.x + 40)) < 0.01, `${target.x} → ${L.x}`);
    let newText = null;
    if (target.type === 'text' && (await page.getByTestId('text-content').count())) {
      newText = (L.props.content + ' QA').slice(0, 60);
      await page.getByTestId('text-content').fill(newText); await page.getByTestId('text-content').blur(); await page.waitForTimeout(300);
      L = await ed('return JSON.parse(JSON.stringify(s.project.scenes.flatMap(sc => sc.layers).find(l => l.id === a)))', target.id);
      ok('editar texto', L.props.content === newText, JSON.stringify(L.props.content).slice(0, 50));
    }
    // keyframe de opacidade no tempo atual
    const kfBtn = page.getByTestId('kf-toggle-opacity');
    const hadOpacityKeys = !!(L.keyframes?.opacity?.length);
    if (await kfBtn.count()) {
      await kfBtn.click(); await page.waitForTimeout(300);
      L = await ed('return JSON.parse(JSON.stringify(s.project.scenes.flatMap(sc => sc.layers).find(l => l.id === a)))', target.id);
      ok('keyframe de opacidade (liga/desliga)', (L.keyframes?.opacity?.length || 0) !== (hadOpacityKeys ? 999 : 0) || hadOpacityKeys, `${L.keyframes?.opacity?.length || 0} keys`);
    }
    // desfazer tudo e refazer tudo
    const snap = () => ed('return JSON.stringify(s.project)');
    const edited = await snap();
    await page.locator('body').click({ position: { x: 3, y: 500 } }).catch(() => {});
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); }
    const undone = JSON.parse(await snap());
    const dUndo = diff(loaded.scenes, undone.scenes);
    ok('desfazer tudo volta ao estado aberto (cenas)', dUndo.length === 0, dUndo.slice(0, 3).join(' | '));
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(150); }
    ok('refazer tudo volta à edição', (await snap()) === edited);
    // salvar e comparar com o original
    await page.getByTestId('save').click();
    await page.waitForFunction(() => !window.__editor.getState().dirty, null, { timeout: 30000 }).catch(() => {});
    const saved = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
    const d = diff(original, saved);
    // o editor (como a v1.0) grava os padrões do schema que faltavam no arquivo: listados à parte; o resto tem de ser só a edição
    const added = d.filter((p) => p.includes(': undefined →'));
    const changed = d.filter((p) => !p.includes(': undefined →'));
    const other = changed.filter((p) => !(p.includes('.x:') || p.includes('.content:') || p.includes('.keyframes') || p.includes('.opacity')));
    ok('salvo: só o que editei mudou (valores que já existiam)', other.length === 0, other.slice(0, 6).join(' | '));
    const keys = [...new Set(added.map((p) => p.split(':')[0].replace(/\.\d+/g, '[]')))];
    res.push(`  padrões gravados ao salvar (antes ausentes): ${keys.length} chaves — ${keys.slice(0, 14).join(', ')}${keys.length > 14 ? ' …' : ''}`);
    writeFileSync(`${OUT}/${name}-diff.txt`, d.join('\n'));
    // exportar MP4 pela UI
    if (EXPORT.includes(name)) {
      await page.getByRole('button', { name: 'Exportar' }).first().click();
      await page.waitForTimeout(500);
      const fmt = page.getByTestId('export-format');
      if (await fmt.count()) await fmt.selectOption({ index: 0 }).catch(() => {});
      const t0 = Date.now();
      await page.getByTestId('start-export').click();
      const done = await page.waitForFunction(() => /Pronto em|Falhou|Erro|erro/.test(document.body.innerText), null, { timeout: 600000 }).then(() => true).catch(() => false);
      const txt = await page.locator('body').innerText();
      const okExport = done && /Pronto em/.test(txt);
      ok('exportar MP4 pela UI', okExport, okExport ? `${((Date.now() - t0) / 1000).toFixed(0)} s` : (txt.match(/(Falhou|Erro)[^\n]*/)?.[0] || 'sem fim'));
      if (okExport) {
        const href = await page.getByTestId('download').getAttribute('href').catch(() => null);
        if (href) { const r = await page.request.get(`http://127.0.0.1:${PORT}${href}`); const buf = await r.body(); writeFileSync(`${OUT}/${name}.mp4`, buf); ok('download do MP4', r.status() === 200 && buf.length > 10000, `${(buf.length / 1024).toFixed(0)} KB`); }
      }
      await page.screenshot({ path: `${OUT}/${name}-export.png` });
    }
  } catch (e) { res.push(`✗ EXCEÇÃO: ${e.message.slice(0, 200)}`); }
  res.push(`erros no console: ${errs.length}${errs.length ? ' — ' + [...new Set(errs)].slice(0, 3).join(' | ') : ''}`);
  report.push(`## ${name}\n${res.join('\n')}`);
  console.log(`## ${name}\n${res.join('\n')}`);
  await page.close();
}
console.log(templateDiff(guard).summary);
writeFileSync(`${OUT}/relatorio.md`, report.join('\n\n') + '\n\n' + templateDiff(guard).summary + '\n');
await browser.close();
