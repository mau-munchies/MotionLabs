// QA: captura o canvas do preview (studio na porta E2E_PORT) em vários pontos da régua e salva PNG + o tempo do timecode.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const [S, name, fracs = '0.1,0.37,0.62,0.88'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole('button', { name: 'Abrir' }).first().click();
await page.getByPlaceholder('…ou cole o caminho de uma pasta .motion').fill(`D:/Motionlabs/projects/${name}.motion`);
await page.getByRole('button', { name: 'Abrir pasta' }).click();
await page.waitForTimeout(800);
const ruler = (await page.getByTestId('ruler').boundingBox());
const out = [];
for (const f of fracs.split(',').map(Number)) {
  await page.mouse.click(ruler.x + 4 + f * (ruler.width - 8), ruler.y + ruler.height / 2);
  await page.waitForTimeout(600);
  const tc = (await page.getByTestId('timecode').innerText()).replace(/\s+/g, ' ');
  const data = await page.getByTestId('preview-canvas').evaluate((c) => ({ w: c.width, h: c.height, url: c.toDataURL('image/png') }));
  const file = `${S}/pv-${name}-${f}.png`;
  writeFileSync(file, Buffer.from(data.url.split(',')[1], 'base64'));
  out.push({ f, tc, w: data.w, h: data.h, file });
}
console.log(JSON.stringify(out));
await browser.close();
