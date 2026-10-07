// QA: abre cada projeto qa-* no studio (porta 5194), clica em todas as camadas, salva sem editar
// e compara o JSON salvo com o original (save→reopen não pode perder campos). Coleta erros de console.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const S = process.argv[2];
const projs = (process.argv[3] || 'qa-comp-demo,qa-foundation-demo,qa-vector-demo').split(',');
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[console.${m.type()}] ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message.slice(0, 300)}`));
page.on('dialog', (d) => { errors.push(`[dialog] ${d.message().slice(0, 200)}`); d.accept(); });
await page.goto(`http://127.0.0.1:${PORT}/`);
const diff = (a, b, path = '') => {
  const out = [];
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || (a === null) !== (b === null)) return [`${path}: ${JSON.stringify(a)?.slice(0, 80)} → ${JSON.stringify(b)?.slice(0, 80)}`];
  if (a && typeof a === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out.push(...diff(a[k], b[k], `${path}.${k}`));
    return out;
  }
  return a === b ? [] : [`${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`];
};
for (const name of projs) {
  const dir = `D:/Motionlabs/projects/${name}.motion`;
  const before = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
  errors.length = 0;
  await page.getByRole('button', { name: 'Abrir' }).first().click();
  await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(dir);
  await page.getByRole('button', { name: 'Abrir pasta' }).click();
  await page.waitForTimeout(800);
  const ids = before.scenes.flatMap((s) => s.layers.map((l) => l.id));
  for (const id of ids) {
    const bar = page.getByTestId(`layer-bar-${id}`);
    if (await bar.count()) { await bar.first().click({ timeout: 3000 }).catch((e) => errors.push(`[click layer-bar-${id}] ${e.message.split('\n')[0]}`)); await page.waitForTimeout(150); }
    else errors.push(`[missing] layer-bar-${id}`);
  }
  await page.screenshot({ path: `${S}/ed-${name}.png` });
  // scrub
  await page.getByTestId('play').click(); await page.waitForTimeout(1500); await page.getByTestId('play').click();
  await page.getByTestId('save').click();
  await page.waitForTimeout(1000);
  const after = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
  const d = diff(before, after);
  console.log(`\n=== ${name}: ${ids.length} camadas, ${d.length} diferenças após salvar sem editar`);
  d.slice(0, 25).forEach((x) => console.log('  ' + x));
  errors.forEach((e) => console.log('  ' + e));
}
await browser.close();
