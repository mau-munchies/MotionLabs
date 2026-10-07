// QA: isola (a) se entrar/sair da comp sem editar cria passo de desfazer; (b) se o 2º duplo clique entra de novo.
import { rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const DIR = 'D:/Motionlabs/projects/qa-open-comp2.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('projects/comp-demo.motion', DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const row = (n) => page.locator('li').filter({ has: page.getByText(n, { exact: true }) }).first();
const state = async (label) => {
  const crumb = await page.getByTestId('comp-breadcrumb').isVisible().catch(() => false);
  const renaming = await page.locator('li input').count();
  const undo = !(await page.getByTestId('undo').isDisabled());
  const names = (await page.locator('li[title*="seleção múltipla"]').allInnerTexts()).map((s) => s.trim()).slice(0, 4).join('|');
  console.log(`${label}: dentro=${crumb} renomeando=${renaming} undo=${undo} camadas=${names}`);
};
await state('aberto');
await row('Loader').click(); await page.waitForTimeout(200);
await state('após selecionar Loader');
await row('Loader').dblclick(); await page.waitForTimeout(400);
await state('1º duplo clique');
await page.screenshot({ path: `${S}/oc-1st.png` });
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.getByTestId('save').click(); await page.waitForTimeout(500);
{ const { readFileSync } = await import('node:fs'); const a = JSON.parse(readFileSync('projects/comp-demo.motion/project.json','utf8')).scenes[0].layers.map(l=>l.id+':'+l.name); const b = JSON.parse(readFileSync(DIR + '/project.json','utf8')).scenes[0].layers.map(l=>l.id+':'+l.name); console.log('ordem original:', a.join(' ')); console.log('ordem salva   :', b.join(' ')); }
await page.getByTestId('undo').click(); await page.waitForTimeout(200);
await state('após 1 undo');
process.exit(0);
await page.getByTestId('exit-comp').click(); await page.waitForTimeout(300);
await state('após Voltar');
await row('Loader').dblclick(); await page.waitForTimeout(400);
await state('2º duplo clique');
await page.screenshot({ path: `${S}/oc-2nd.png` });
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
// alternativa: botão "Abrir composição" no painel
await row('Loader').click(); await page.waitForTimeout(200);
const btn = page.getByTestId('open-comp');
console.log('botão open-comp presente:', await btn.count());
if (await btn.count()) { await btn.click(); await page.waitForTimeout(400); await state('via botão Abrir composição'); }
await browser.close();
