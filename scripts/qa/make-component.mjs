// QA: "Criar componente" a partir da seleção. Verifica params gerados (texto1, cor1…), instância no lugar,
// render igual ao original, undo/redo, validate, e seleção com dependência para fora (link/parent).
import { readFileSync, rmSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const cases = [['ok', ['Sombra do botão', 'Botão', 'Rótulo']], ['link-para-fora', ['Botão', 'Rótulo']], ['filhos-sem-pai', ['Ponto A', 'Ponto C']]];
for (const [label, names] of cases) {
  const DIR = `D:/Motionlabs/projects/qa-mkcomp-${label}.motion`;
  rmSync(DIR, { recursive: true, force: true });
  cpSync('projects/foundation-demo.motion', DIR, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message.slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('[console.error] ' + m.text().slice(0, 200)); });
  page.on('dialog', (d) => { errs.push('[dialog] ' + d.message().replace(/\s+/g, ' ').slice(0, 300)); d.accept(); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.getByRole('button', { name: 'Abrir' }).first().click();
  await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(DIR);
  await page.getByRole('button', { name: 'Abrir pasta' }).click();
  await page.waitForTimeout(1500);
  const read = () => JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
  const save = async () => { await page.getByTestId('save').click(); await page.waitForTimeout(500); return read(); };
  const row = (n) => page.locator('li').filter({ has: page.getByText(n, { exact: true }) }).first();
  const A = await save();
  for (const [i, n] of names.entries()) { await row(n).click({ position: { x: 20, y: 10 }, modifiers: i ? ['Shift'] : [] }); await page.waitForTimeout(150); }
  const btn = page.getByTestId('make-component');
  if (!(await btn.count())) { console.log(`${label}: botão make-component ausente`); await page.close(); continue; }
  await btn.click(); await page.waitForTimeout(600);
  const B = await save();
  const changed = JSON.stringify(A) !== JSON.stringify(B);
  console.log(`\n## ${label} [${names.join(' + ')}] mudou: ${changed}`);
  if (changed) {
    const def = (B.components || [])[0];
    console.log('  componente:', def?.name, def && `${def.width}×${def.height} ${def.duration}s protect ${def.protectIn}/${def.protectOut}`, '| params:', def && Object.entries(def.params).map(([k, v]) => `${k}=${JSON.stringify(v.default)}`).join(', '));
    const inst = B.scenes[0].layers.filter((l) => l.type === 'component');
    console.log('  instâncias na cena:', inst.map((l) => `${l.name} @${l.x},${l.y} ${l.props.width}×${l.props.height} start ${l.start} dur ${l.duration}`).join(' | '), '| camadas', A.scenes[0].layers.length, '→', B.scenes[0].layers.length);
    let v; try { v = execFileSync('node', ['bin/motionlabs.mjs', 'validate', DIR], { encoding: 'utf8' }).split('\n')[0]; } catch (e) { v = (e.stdout || '').slice(0, 300).replace(/\s+/g, ' '); }
    console.log('  validate:', v);
    if (label === 'ok') {
      execFileSync('node', ['bin/motionlabs.mjs', 'stills', DIR, `${S}/mk-after.png`, '--times', '0.3,1,2,3.5', '--width', '540']);
      execFileSync('node', ['bin/motionlabs.mjs', 'stills', 'projects/foundation-demo.motion', `${S}/mk-before.png`, '--times', '0.3,1,2,3.5', '--width', '540']);
      console.log('  stills: mk-before.png / mk-after.png');
    }
    await page.getByTestId('undo').click(); await page.waitForTimeout(300);
    const C = await save();
    console.log('  undo volta ao original:', JSON.stringify(C) === JSON.stringify(A));
  }
  console.log('  erros:', [...new Set(errs)].join(' | ') || 'nenhum');
  await page.close();
}
await browser.close();
