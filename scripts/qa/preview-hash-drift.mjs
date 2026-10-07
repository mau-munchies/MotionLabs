// QA: investiga por que o hash do preview-canvas muda ~1–2 s depois de adicionar uma camada.
// Amostra a cada 100 ms: tamanho do canvas (atributo e CSS), tempo do timecode, hash dos pixels e o que mudou.
import { chromium } from 'playwright';
const PORT = process.env.E2E_PORT || 5194;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.waitForTimeout(1500);
await page.addInitScript(() => {});
await page.evaluate(() => {
  // conta desenhos do canvas e mudanças de tamanho do canvas
  const c = document.querySelector('[data-testid="preview-canvas"]');
  window.__qa = { draws: 0, fontsDone: 0, sizes: [] };
  const ctx = c.getContext('2d');
  const orig = ctx.clearRect.bind(ctx);
  ctx.clearRect = (...a) => { window.__qa.draws++; return orig(...a); };
  const origFill = ctx.fillRect.bind(ctx);
  ctx.fillRect = (...a) => { window.__qa.draws++; return origFill(...a); };
  document.fonts.addEventListener('loadingdone', () => window.__qa.fontsDone++);
  new ResizeObserver(() => window.__qa.sizes.push(`${performance.now() | 0}:${c.width}x${c.height}/${c.style.width}`)).observe(c);
});
const sample = () => page.evaluate(async () => {
  const c = document.querySelector('[data-testid="preview-canvas"]');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16) | (d[i + 3] << 24)), 16777619) >>> 0;
  const tc = document.querySelector('[data-testid="timecode"]')?.textContent?.replace(/\s+/g, ' ');
  return { t: performance.now() | 0, size: `${c.width}x${c.height}`, css: c.style.width, hash: h.toString(16), tc, draws: window.__qa.draws, fonts: window.__qa.fontsDone, fontsStatus: document.fonts.status };
});
const before = await sample();
console.log('antes', JSON.stringify(before));
await page.getByRole('button', { name: '+ Retângulo' }).click().catch(async () => page.getByRole('button', { name: 'Retângulo' }).first().click());
const t0 = Date.now();
let prev = null;
for (let i = 0; i < 35; i++) {
  const s = await sample();
  const key = `${s.size}|${s.css}|${s.hash}|${s.tc}|${s.fontsStatus}`;
  if (key !== prev) console.log(`+${Date.now() - t0}ms`, JSON.stringify(s));
  prev = key;
  await page.waitForTimeout(100);
}
console.log('resizes:', JSON.stringify(await page.evaluate(() => window.__qa.sizes)));
await browser.close();
