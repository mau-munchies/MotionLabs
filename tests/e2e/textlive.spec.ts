// v1.1 "texto vivo" (dev2): rich text spans, the ink box with a left anchor, the typing caret and a seeded scramble,
// drawn by the real renderer in the editor preview.
import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene, textAnim } from '../../src/sdk';

type Editor = { getState: () => { setTime: (t: number) => void; loadProject: (p: unknown, w: string | null, s: string | null) => void } };

const GREEN = '#00ff00';
const RED = '#ff0000';
const demo = project({
  name: 'texto-vivo',
  aspect: '16:9',
  background: '#000000',
  scenes: [
    scene('Vivo', 4, [
      layer.text(['Made for the way you ', { text: 'think', color: GREEN, italic: true, weight: 900 }], {
        x: 200, y: 300, size: 96, weight: 500, align: 'left', anchor: 'left', box: 'ink',
      }),
      layer.text('abc', { x: 960, y: 640, size: 96, animate: textAnim.typewriter({ cps: 4, delay: 0.5, caret: { color: RED, blink: 1 } }) }),
      layer.text('DECODE', { x: 960, y: 900, size: 110, animate: textAnim.scramble({ duration: 1, stagger: 0.1 }) }),
    ]),
  ],
});

/** what the preview shows in a horizontal band of the frame (project px): ink extent, colored pixels and a hash */
const band = (page: Page, y0: number, y1: number) =>
  page.getByTestId('preview-canvas').evaluate(
    (c: HTMLCanvasElement, [y0, y1]) => {
      const k = c.width / 1920;
      const top = Math.round(y0 * k);
      const h = Math.round((y1 - y0) * k);
      const d = c.getContext('2d')!.getImageData(0, top, c.width, h).data;
      let x0 = Infinity, x1 = -Infinity, ya = Infinity, yb = -Infinity, green = 0, red = 0, hash = 0;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        hash = (hash * 31 + r + g * 7 + b * 13) | 0;
        if (r + g + b < 200) continue;
        const px = (i / 4) % c.width;
        const py = Math.floor(i / 4 / c.width);
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); ya = Math.min(ya, py); yb = Math.max(yb, py);
        if (g > 200 && r < 80 && b < 80) green++;
        if (r > 200 && g < 80 && b < 80) red++;
      }
      return { x0: x0 / k, x1: x1 / k, y0: (ya + top) / k, y1: (yb + top) / k, green, red, hash };
    },
    [y0, y1],
  );

const at = async (page: Page, t: number) => {
  await page.evaluate((t) => (window as unknown as { __editor: Editor }).__editor.getState().setTime(t), t);
  await page.waitForTimeout(150);
};

test('texto vivo: spans in one layer, ink anchored on x, typing caret, seeded scramble', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 120_000 });
  await page.evaluate((p) => (window as unknown as { __editor: Editor }).__editor.getState().loadProject(p, null, null), JSON.parse(JSON.stringify(demo)));
  await at(page, 0.2);
  await expect.poll(async () => (await band(page, 200, 400)).green, { timeout: 10_000 }).toBeGreaterThan(50);

  // box: 'ink' + anchor left: the first letter's ink starts on x = 200, and the ink is centered on y = 300
  const title = await band(page, 200, 400);
  expect(Math.abs(title.x0 - 200)).toBeLessThanOrEqual(3);
  expect(Math.abs((title.y0 + title.y1) / 2 - 300)).toBeLessThanOrEqual(3);
  expect(title.red).toBe(0);

  // the caret: blinking before the typing (on at 0.2), solid while typing, off then on again after
  expect((await band(page, 560, 720)).red).toBeGreaterThan(20);
  await at(page, 0.8);
  const typing = await band(page, 560, 720);
  expect(typing.red).toBeGreaterThan(20);
  await at(page, 2.0); // typed by 1.0, done at 1.25: on for 0.5 s, then off for 0.5 s
  const off = await band(page, 560, 720);
  expect(off.red).toBe(0);
  expect(off.x1 - off.x0).toBeGreaterThan(typing.x1 - typing.x0); // more letters than at 0.8
  await at(page, 2.4);
  expect((await band(page, 560, 720)).red).toBeGreaterThan(20);

  // scramble: the same frame twice (seeded), different from the settled word
  await at(page, 0.5);
  const s1 = (await band(page, 840, 960)).hash;
  await at(page, 3.5);
  const settled = (await band(page, 840, 960)).hash;
  await at(page, 0.5);
  expect((await band(page, 840, 960)).hash).toBe(s1);
  expect(settled).not.toBe(s1);
  expect(errors).toEqual([]);
});
