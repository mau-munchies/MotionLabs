// QA: desfazer/refazer de 3 mudanças da gradação (Configurações), observando os valores no próprio diálogo
// (sem salvar no meio) e, numa 2ª passada, salvando entre os passos. Cada refazer deve trazer de volta UM campo.
import { readFileSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const DIR = 'D:/Motionlabs/projects/qa-grade-redo.motion';
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
for (const saveBetween of [false, true]) {
  rmSync(DIR, { recursive: true, force: true });
  cpSync('D:/Motionlabs/projects/qa-lut.motion', DIR, { recursive: true });
  { const f = `${DIR}/project.json`; const p = JSON.parse(readFileSync(f, 'utf8')); delete p.settings.grade; writeFileSync(f, JSON.stringify(p, null, 1)); }
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('dialog', (d) => d.accept());
  await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(1500);
  const read = async () => {
    await page.getByLabel('Configurações do projeto').click(); await page.getByTestId('grade-section').waitFor();
    const v = []; for (const id of ['grade-saturation', 'grade-contrast', 'grade-exposure']) v.push(await page.getByTestId(id).inputValue());
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    return `sat ${v[0]} · contr ${v[1]} · exp ${v[2]}`;
  };
  const save = async () => { if (!saveBetween) return ''; await page.getByTestId('save').click(); await page.waitForTimeout(600); return ' [salvo]'; };
  await page.getByLabel('Configurações do projeto').click(); await page.getByTestId('grade-section').waitFor();
  for (const [id, v] of [['grade-saturation', '2'], ['grade-contrast', '1.5'], ['grade-exposure', '0.5']]) { const i = page.getByTestId(id); await i.click(); await i.fill(v); await i.press('Enter'); await page.waitForTimeout(300); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const log = [`editado: ${await read()}${await save()}`];
  for (let k = 1; k <= 3; k++) { await page.getByTestId('undo').click({ timeout: 3000 }).catch(() => log.push(`undo ${k} não clicável`)); await page.waitForTimeout(300); log.push(`desfazer ${k}: ${await read()}${await save()}`); }
  for (let k = 1; k <= 3; k++) { await page.getByTestId('redo').click({ timeout: 3000 }).catch(() => log.push(`redo ${k} não clicável`)); await page.waitForTimeout(300); log.push(`refazer ${k}: ${await read()}${await save()}`); }
  console.log(`## ${saveBetween ? 'COM' : 'SEM'} salvar entre os passos (esperado: refazer 1 = sat 2, refazer 2 = + contr 1.5, refazer 3 = + exp 0.5)\n   ` + log.join('\n   '));
  await page.close();
}
await browser.close();
