// QA: redesenha o MESMO frame do preview várias vezes (vai e volta na régua) e lê o hash a cada vez.
// Se o hash muda sem mudar tamanho/tempo, a diferença vem do canvas (aceleração GPU→software após leituras).
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const mode = process.argv[2] || 'getImageData';
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
if (process.env.WRF) await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return g.call(this, t, t === '2d' ? { ...(o || {}), willReadFrequently: true } : o); }; });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.waitForTimeout(1500);
await page.getByRole('button', { name: '+ Elipse' }).click();
await page.getByRole('button', { name: '+ Texto' }).click();
await page.waitForTimeout(500);
const ruler = await page.getByTestId('ruler').boundingBox();
const at = (f) => page.mouse.click(ruler.x + 4 + f * (ruler.width - 8), ruler.y + ruler.height / 2);
const hash = () => page.evaluate((mode) => {
  const c = document.querySelector('[data-testid="preview-canvas"]');
  let s;
  if (mode === 'toDataURL') s = c.toDataURL();
  else { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; s = d; }
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ (typeof s === 'string' ? s.charCodeAt(i) : s[i]), 16777619) >>> 0;
  return `${c.width}x${c.height} ${h.toString(16)} ${document.querySelector('[data-testid="timecode"]').textContent.replace(/\s+/g, ' ')}`;
}, mode);
const seen = [];
for (let i = 0; i < 12; i++) {
  await at(0.5); await page.waitForTimeout(80);
  await at(0.02); await page.waitForTimeout(150);
  seen.push(await hash());
}
console.log(mode, '\n' + seen.map((s, i) => `${i}: ${s}`).join('\n'));
await browser.close();
