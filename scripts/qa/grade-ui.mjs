// QA (editor, porta E2E_PORT): Configurações do projeto → "Cor do vídeo (gradação)".
// Valores extremos (fora da faixa), LUT + força, Remover gradação, desfazer/refazer por campo, salvar e reabrir,
// e um projeto cuja gradação aponta para um LUT que não existe mais. Uso: node scripts/qa/grade-ui.mjs <scratch>
import { readFileSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S] = process.argv.slice(2);
const DIR = 'D:/Motionlabs/projects/qa-grade-ui.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('D:/Motionlabs/projects/qa-lut.motion', DIR, { recursive: true });
{ const f = `${DIR}/project.json`; const p = JSON.parse(readFileSync(f, 'utf8')); delete p.settings.grade; writeFileSync(f, JSON.stringify(p, null, 1)); }
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const errs = [];
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 160)));
page.on('dialog', (d) => { errs.push(`[${d.type()}] ${d.message().slice(0, 120)}`); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2000);
const open = async (dir) => { await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(dir); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(1500); };
const settings = async () => { await page.getByLabel('Configurações do projeto').click(); await page.getByTestId('grade-section').waitFor({ timeout: 15000 }); };
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
const grade = () => JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')).settings.grade ?? null;
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(700); return grade(); };
const type = async (id, v) => { const i = page.getByTestId(id); await i.click(); await i.fill(String(v)); await i.press('Enter'); await page.waitForTimeout(250); };
await open(DIR);
await settings();
// valores fora da faixa
await type('grade-exposure', 10); await type('grade-contrast', -5); await type('grade-saturation', 99); await type('grade-temperature', 2);
const shown = {}; for (const id of ['grade-exposure', 'grade-contrast', 'grade-saturation', 'grade-temperature']) shown[id] = await page.getByTestId(id).inputValue();
console.log('campos após digitar 10 / −5 / 99 / 2 →', JSON.stringify(shown));
await page.screenshot({ path: `${S}/grade-extremos.png` });
// LUT + força
const opts = await page.getByTestId('grade-lut').locator('option').evaluateAll((os) => os.map((o) => `${o.value}:${o.textContent}`));
console.log('select LUT →', opts.join(' | '));
const inv = opts.find((o) => /invertido/.test(o))?.split(':')[0];
await page.getByTestId('grade-lut').selectOption(inv); await page.waitForTimeout(300);
await type('grade-lut-amount', 1.7);
console.log('força do LUT após digitar 1.7 →', await page.getByTestId('grade-lut-amount').inputValue());
await close();
let g = await save();
console.log('salvo →', JSON.stringify(g));
let v; try { v = (await import('node:child_process')).execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 300); }
console.log('validate do salvo →', v);
// desfazer por campo: 6 passos (exposure, contrast, saturation, temperature, lut, lutAmount)
const steps = [];
for (let k = 0; k < 7; k++) { const en = await page.getByTestId('undo').isEnabled(); if (en) await page.getByTestId('undo').click(); await page.waitForTimeout(250); steps.push(`${en ? '' : '(undo desabilitado) '}${JSON.stringify(await save())} · redo ${await page.getByTestId('redo').isEnabled()}`); }
console.log('desfazer passo a passo →\n   ' + steps.join('\n   '));
const rs = [];
for (let k = 0; k < 7; k++) { const en = await page.getByTestId('redo').isEnabled(); if (en) await page.getByTestId('redo').click(); await page.waitForTimeout(250); rs.push(`${en ? '' : '(redo desabilitado) '}${JSON.stringify(await save())}`); }
console.log('refazer passo a passo →\n   ' + rs.join('\n   '));
// Remover gradação + desfazer
await settings(); await page.getByTestId('grade-reset').click(); await page.waitForTimeout(300); await close();
console.log('após Remover gradação →', JSON.stringify(await save()));
await page.getByTestId('undo').click(); await page.waitForTimeout(300);
console.log('1 desfazer →', JSON.stringify(await save()));
// reabrir do disco e conferir os campos
await open(DIR); await settings();
const re = {}; for (const id of ['grade-exposure', 'grade-contrast', 'grade-saturation', 'grade-temperature', 'grade-lut', 'grade-lut-amount']) re[id] = await page.getByTestId(id).inputValue().catch(() => '—');
console.log('reaberto, campos →', JSON.stringify(re));
await close();
// projeto com grade.lut apontando para um asset removido do project.json
const D2 = 'D:/Motionlabs/projects/qa-grade-lut-sumido.motion';
rmSync(D2, { recursive: true, force: true }); cpSync(DIR, D2, { recursive: true });
{ const f = `${D2}/project.json`; const p = JSON.parse(readFileSync(f, 'utf8')); const id = p.settings.grade?.lut; p.assets = p.assets.filter((a) => a.id !== id); writeFileSync(f, JSON.stringify(p, null, 1)); console.log('removido do projeto o asset', id); }
await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(D2); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(1500);
console.log('abrir projeto com LUT sumido →', (await page.locator('.modal .error-text, .modal [class*=error]').first().innerText().catch(() => '(sem erro no diálogo; abriu?)')).replace(/\s+/g, ' ').slice(0, 260));
await page.screenshot({ path: `${S}/grade-lut-sumido.png` });
console.log('erros/diálogos:', errs.join(' | ') || 'nenhum');
await browser.close();
