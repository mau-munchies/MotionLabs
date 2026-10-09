// QA release v1.1 — R-3 (Texto vivo no Inspector), como um humano: abre um projeto feito pelo SDK (projects/qa-rel-texto-ed.motion,
// cópia do qa-rel-texto), confere se o painel RECONHECE digitação/scramble/troca/trechos existentes, edita (palavra da troca,
// "começa em", letras/s), desfaz um passo, salva e imprime o project.json resultante. Prints em exports/qa-v11-release/tl-*.png.
// Uso: node scripts/qa/v11-textlive-human.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const OUT = 'exports/qa-v11-release';
const DIR = 'projects/qa-rel-texto-ed.motion';
const guard = templateSnapshot();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1300 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
page.on('dialog', (d) => d.dismiss());
const res = [];
const ok = (label, cond, detail = '') => res.push(`${cond ? '✓' : '✗'} ${label}${detail !== '' ? ' — ' + detail : ''}`);
const ed = (fn, arg) => page.evaluate(([f, a]) => new Function('s', 'a', f)(window.__editor.getState(), a), [fn, arg]);
const layer = (id) => ed('return JSON.parse(JSON.stringify(s.project.scenes[0].layers.find(l => l.id === a)))', id);
const seek = async (t) => { await ed('s.setTime(a)', t); await page.waitForTimeout(700); };
const select = async (id) => { await ed('s.selectLayers([a])', id); await page.waitForTimeout(400); };
const val = (tid) => page.getByTestId(tid).inputValue().catch(() => '(sem campo)');
const setNum = async (tid, v) => { const f = page.getByTestId(tid); await f.fill(String(v)); await f.press('Enter'); await page.waitForTimeout(300); };

for (let i = 0; i < 3; i++) { try { await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 60000 }); break; } catch (e) { if (i === 2) throw e; } }
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(`D:/Motionlabs/${DIR}`);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForFunction(() => window.__editor?.getState().project.name === 'QA rel texto', null, { timeout: 30000 });
await page.waitForTimeout(800);

// 1) reconhece o que o SDK criou
await select('swap');
ok('troca: efeito reconhecido', (await val('live-effect')) === 'swap', await val('live-effect'));
ok('troca: lista mostra "depois"', (await val('live-swap-words')).includes('depois'), JSON.stringify(await val('live-swap-words')));
ok('troca: começa em 1.5', (await val('live-swap-at')) === '1.5', await val('live-swap-at'));
await page.screenshot({ path: `${OUT}/tl-swap-antes.png` });
await select('typing');
ok('digitação: efeito reconhecido', (await val('live-effect')) === 'typing', await val('live-effect'));
ok('digitação: 14 letras/s', (await val('live-typing-cps')) === '14', await val('live-typing-cps'));
ok('digitação: cursor marcado', await page.getByTestId('live-typing-caret').isChecked().catch(() => false));
await select('scramble');
ok('scramble: efeito reconhecido', (await val('live-effect')) === 'scramble', await val('live-effect'));
ok('scramble: duração 0.8', (await val('live-scramble-duration')) === '0.8', await val('live-scramble-duration'));
await select('spans');
ok('trechos: 2 trechos listados, 2º = "jeito"', (await val('live-span-text-1')) === 'jeito', `${await val('live-span-text-0')} | ${await val('live-span-text-1')}`);
await page.screenshot({ path: `${OUT}/tl-spans.png` });

// 2) edita como um humano
await select('swap');
const words = page.getByTestId('live-swap-words');
await words.fill('agora');
await words.blur();
await page.waitForTimeout(300);
await setNum('live-swap-at', 1);
let L = await layer('swap');
ok('troca: palavra virou "agora" no projeto', JSON.stringify(L.props.animator.swap.to).includes('agora'), JSON.stringify(L.props.animator.swap.to));
ok('troca: at = 1', L.props.animator.swap.at === 1, String(L.props.animator.swap.at));
await seek(2.2);
await page.screenshot({ path: `${OUT}/tl-swap-agora-2.2.png` });
await select('typing');
await setNum('live-typing-cps', 6);
L = await layer('typing');
ok('digitação: cps = 6 no projeto', L.props.animator.typing.cps === 6, String(L.props.animator.typing.cps));
await seek(1.3);
await page.screenshot({ path: `${OUT}/tl-typing-6cps-1.3.png` });

// 3) desfazer: um Ctrl+Z volta o cps (e só ele)
await page.locator('body').click({ position: { x: 5, y: 600 } }).catch(() => {});
await page.keyboard.press('Control+z');
await page.waitForTimeout(400);
L = await layer('typing');
const S = await layer('swap');
ok('desfazer: cps volta a 14', L.props.animator.typing.cps === 14, String(L.props.animator.typing.cps));
ok('desfazer: troca continua "agora"', JSON.stringify(S.props.animator.swap.to).includes('agora'), JSON.stringify(S.props.animator.swap.to));
await page.keyboard.press('Control+Shift+z');
await page.waitForTimeout(400);
ok('refazer: cps volta a 6', (await layer('typing')).props.animator.typing.cps === 6, String((await layer('typing')).props.animator.typing.cps));

// 4) salva e lê o arquivo
await page.getByTestId('save').click();
await page.waitForFunction(() => !window.__editor.getState().dirty, null, { timeout: 20000 }).catch(() => {});
const saved = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
const sv = (id) => saved.scenes[0].layers.find((l) => l.id === id);
ok('salvo: swap.to/at e typing.cps no project.json', JSON.stringify(sv('swap').props.animator.swap.to).includes('agora') && sv('swap').props.animator.swap.at === 1 && sv('typing').props.animator.typing.cps === 6,
  `${JSON.stringify(sv('swap').props.animator.swap)} · cps ${sv('typing').props.animator.typing.cps}`);
console.log(res.join('\n'));
console.log(JSON.stringify({ nErrors: errs.length, errs: [...new Set(errs)].slice(0, 8) }, null, 1));
console.log(templateDiff(guard).summary);
await browser.close();
