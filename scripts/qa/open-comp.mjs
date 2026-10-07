// QA: abrir composição (estilo AE). Duplo clique na camada comp → editar dentro → ← Voltar.
// Verifica: 1 passo de desfazer para as edições de dentro; salvar de dentro grava o projeto inteiro;
// exportar de dentro manda o projeto inteiro; undo/redo DENTRO da comp; sair sem editar não cria passo.
import { readFileSync, rmSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const DIR = 'D:/Motionlabs/projects/qa-open-comp.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('projects/comp-demo.motion', DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
page.on('dialog', (d) => { errs.push('[dialog] ' + d.message().slice(0, 200)); d.accept(); });
let exportBody = null;
page.on('request', (r) => { if (r.url().includes('/api/export') && r.method() === 'POST') exportBody = r.postData(); });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const read = () => JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(500); return read(); };
const row = (n) => page.locator('li').filter({ has: page.getByText(n, { exact: true }) }).first();
const log = (...a) => console.log(...a);
// seleciona pela ponta esquerda (P1-7: botões cobrem o meio da linha) e usa o botão "Abrir composição"
const enter = async () => { await row('Loader').click({ position: { x: 20, y: 10 } }); await page.waitForTimeout(250); await page.getByTestId('open-comp').click(); await page.waitForTimeout(400); };
log('undo habilitado logo após abrir:', !(await page.getByTestId('undo').isDisabled()));
const A = await save();
const before = JSON.stringify(A);
// 1) sair sem editar não cria passo de desfazer
await enter();
log('breadcrumb visível após duplo clique:', await page.getByTestId('comp-breadcrumb').isVisible().catch(() => false), '| texto:', (await page.getByTestId('comp-breadcrumb').innerText().catch(() => '')).replace(/\s+/g, ' '));
const insideNames = await page.locator('li[title*="seleção múltipla"]').allInnerTexts();
log('camadas mostradas dentro:', insideNames.map((s) => s.trim()).join(' | '));
await page.getByTestId('exit-comp').click(); await page.waitForTimeout(300);
log('undo habilitado após entrar/sair sem editar:', !(await page.getByTestId('undo').isDisabled()));
// 2) editar dentro: + Null e + Elipse; undo/redo dentro; sair
await enter();
await page.getByTestId('add-null').click(); await page.waitForTimeout(200);
await page.getByRole('button', { name: '+ Elipse' }).click(); await page.waitForTimeout(200);
await page.getByTestId('undo').click(); await page.waitForTimeout(200);
const insideAfterUndo = await page.locator('li[title*="seleção múltipla"]').count();
await page.getByTestId('redo').click(); await page.waitForTimeout(200);
const insideAfterRedo = await page.locator('li[title*="seleção múltipla"]').count();
log('dentro: camadas após undo / redo:', insideAfterUndo, '/', insideAfterRedo);
// 3) salvar DE DENTRO grava o projeto inteiro
const Sin = await save();
const comp = (p) => p.comps.find((c) => c.id === 'spin');
log('salvo de dentro: cenas', Sin.scenes.length, 'camadas cena0', Sin.scenes[0].layers.length, '(antes', A.scenes[0].layers.length + ') | comp spin camadas', comp(Sin).layers.length, '(antes', comp(A).layers.length + ')');
// 4) exportar de dentro: ver scripts/qa/open-comp-export.mjs (P1: tela branca)
await page.screenshot({ path: `${S}/oc-inside.png` });
// 5) voltar: edições viram 1 passo
await page.getByTestId('exit-comp').click(); await page.waitForTimeout(300);
const B = await save();
await page.getByTestId('undo').click(); await page.waitForTimeout(300);
const C = await save();
log('1 undo após sair volta ao estado de antes de entrar:', JSON.stringify(C) === before, '| comp spin camadas:', comp(C).layers.length);
await page.getByTestId('redo').click(); await page.waitForTimeout(300);
const D = await save();
log('redo reaplica:', JSON.stringify(D) === JSON.stringify(B), '| comp spin camadas:', comp(D).layers.length);
let v; try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 300); }
log('validate:', v);
log('erros:', [...new Set(errs)].join('\n  ') || 'nenhum');
await browser.close();
