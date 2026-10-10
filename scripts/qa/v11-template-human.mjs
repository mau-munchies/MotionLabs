// QA checkpoint v1.1 — um humano cria um vídeo a partir de um modelo pronto (sem features novas): Novo → Modelo → 1º da lista →
// troca o texto principal → salva (pede nome) → exporta MP4 pela UI. A guarda confere que nenhum modelo foi alterado.
// Uso: node scripts/qa/v11-template-human.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const OUT = 'exports/qa-v11-release/v10';
const guard = templateSnapshot();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 160)); });
const NAME = 'qa-v10-modelo-' + Date.now();
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(NAME) : d.accept()));
const res = [];
const ok = (label, cond, detail = '') => res.push(`${cond ? '✓' : '✗'} ${label}${detail !== '' ? ' — ' + detail : ''}`);
const ed = (fn, arg) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.__editor.getState(), a), [fn, arg]);
for (let i = 0; i < 3; i++) { try { await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 60000 }); break; } catch (e) { if (i === 2) throw e; } }
await page.getByTestId('new-project-button').click();
await page.getByTestId('new-start-template').click();
const tplName = (await page.getByTestId('new-template-0').innerText()).split('\n')[0];
await page.getByTestId('new-template-0').click();
await page.getByTestId('new-create').click();
await page.waitForTimeout(2000);
ok('modelo aberto', /Novo a partir de/.test(await page.locator('body').innerText()), tplName);
const t = await ed("const ls = s.project.scenes.flatMap(sc => sc.layers); const l = ls.find(l => l.type === 'text' && !l.locked); return l && { id: l.id, content: l.props.content, start: s.project.scenes.find(sc => sc.layers.includes(l)).start + l.start }");
if (t) {
  await ed('s.setTime(a + 0.6)', t.start);
  await ed('s.selectLayers([a])', t.id); await page.waitForTimeout(500);
  await page.getByTestId('text-content').fill('Padaria do Zé'); await page.getByTestId('text-content').blur(); await page.waitForTimeout(400);
  ok('texto trocado', (await ed('return s.project.scenes.flatMap(sc => sc.layers).find(l => l.id === a).props.content', t.id)) === 'Padaria do Zé', `"${t.content}" → "Padaria do Zé"`);
}
await page.screenshot({ path: `${OUT}/modelo-editado.png` });
await page.getByTestId('save').click();
await page.waitForFunction(() => !window.__editor.getState().dirty, null, { timeout: 30000 }).catch(() => {});
const dir = await ed('return s.savedDir || s.workDir');
ok('salvo como projeto novo (fora dos modelos)', /projects[\\/]qa-v10-modelo-/.test(String(dir)), String(dir));
await page.getByRole('button', { name: 'Exportar' }).first().click();
await page.waitForTimeout(500);
const t0 = Date.now();
await page.getByTestId('start-export').click();
const done = await page.waitForFunction(() => /Pronto em|Falhou|Erro/.test(document.body.innerText), null, { timeout: 900000 }).then(() => true).catch(() => false);
const txt = await page.locator('body').innerText();
ok('exportar MP4 pela UI', done && /Pronto em/.test(txt), `${((Date.now() - t0) / 1000).toFixed(0)} s ${(txt.match(/(Falhou|Erro)[^\n]*/) || [''])[0]}`);
const href = await page.getByTestId('download').getAttribute('href').catch(() => null);
if (href) { const r = await page.request.get(`http://127.0.0.1:${PORT}${href}`); const buf = await r.body(); writeFileSync(`${OUT}/modelo.mp4`, buf); ok('download', r.status() === 200 && buf.length > 10000, `${(buf.length / 1024).toFixed(0)} KB`); }
console.log(res.join('\n'));
console.log(`erros no console: ${errs.length} ${[...new Set(errs)].slice(0, 3).join(' | ')}`);
console.log(templateDiff(guard).summary);
await browser.close();
