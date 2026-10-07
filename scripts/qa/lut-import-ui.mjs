// QA (editor, porta E2E_PORT): .cube pelo input do botão Importar. 1º LUT num projeto sem gradação → aplica no vídeo
// inteiro e avisa no status; 2º LUT → não troca; .cube inválido → erro legível; desfazer. Uso: node lut-import-ui.mjs <pastaDosCube>
import { readFileSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [LUTS] = process.argv.slice(2);
const DIR = 'D:/Motionlabs/projects/qa-lut-import.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('D:/Motionlabs/projects/foundation-demo.motion', DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const msgs = [];
page.on('pageerror', (e) => msgs.push('[pageerror] ' + e.message.slice(0, 160)));
page.on('dialog', (d) => { msgs.push(`[${d.type()}] ${d.message().replace(/\s+/g, ' ').slice(0, 200)}`); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`); await page.waitForTimeout(2000);
await page.getByRole('button', { name: 'Abrir' }).first().click(); await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR); await page.getByRole('button', { name: 'Abrir pasta' }).click(); await page.waitForTimeout(1500);
const status = async () => (await page.locator('.status').first().getAttribute('title').catch(() => '')) || '(status vazio)';
const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(800); const p = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8')); return `grade.lut=${p.settings.grade?.lut ?? '—'} · luts no projeto: ${p.assets.filter((a) => a.type === 'lut').map((a) => a.originalName).join(', ') || 'nenhum'}`; };
const importFile = async (f) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]); await fc.setFiles(f); await page.waitForTimeout(2500); };
console.log('início:', await save());
await importFile(`${LUTS}/quente-17.cube`);
console.log('1º .cube (quente):', await status(), '\n   ', await save());
await importFile(`${LUTS}/invertido-17.cube`);
console.log('2º .cube (invertido):', await status(), '\n   ', await save());
await importFile(`${LUTS}/lixo.cube`);
console.log('.cube inválido:', await status(), '\n   ', await save());
await page.getByTestId('undo').click(); await page.waitForTimeout(300); console.log('1 desfazer:', await save());
await page.getByTestId('undo').click(); await page.waitForTimeout(300); console.log('2 desfazer:', await save());
const en = await page.getByTestId('undo').isEnabled();
if (en) { await page.getByTestId('undo').click(); await page.waitForTimeout(300); }
console.log(`3 desfazer${en ? '' : ' (desabilitado)'}:`, await save());
console.log('mensagens/diálogos:', msgs.join(' | ') || 'nenhum');
await browser.close();
