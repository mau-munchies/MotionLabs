import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { expect, test, type Page } from '@playwright/test';
import { dotLottieBytes } from '../../src/node/dotLottie';

const st = (k: unknown) => ({ a: 0, k });
const anim = {
  v: '5.7.4', fr: 30, ip: 0, op: 30, w: 200, h: 200, nm: 'bolinha', ddd: 0, assets: [],
  layers: [
    { ddd: 0, ind: 1, ty: 4, nm: 'bola', sr: 1, ip: 0, op: 30, st: 0, bm: 0, ao: 0,
      ks: { o: st(100), r: st(0), p: st([100, 100, 0]), a: st([0, 0, 0]), s: st([100, 100, 100]) },
      shapes: [{ ty: 'el', nm: 'e', p: st([0, 0]), s: st([80, 80]), d: 1 }, { ty: 'fl', nm: 'f', c: st([1, 0.5, 0, 1]), o: st(100), r: 1 }] },
    // an image layer: not importable → a warning in the status
    { ddd: 0, ind: 2, ty: 2, nm: 'foto', refId: 'img', sr: 1, ip: 0, op: 30, st: 0, bm: 0, ao: 0, ks: { o: st(100), r: st(0), p: st([0, 0, 0]), a: st([0, 0, 0]), s: st([100, 100, 100]) } },
  ],
};

const layerNames = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => { project: { scenes: { layers: { name: string }[] }[] } } } }).__editor.getState();
    return s.project.scenes.flatMap((sc) => sc.layers.map((l) => l.name));
  });

async function importFile(page: Page, file: string) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(file);
}

test('drop a Lottie (.json and .lottie) into the editor → layers, warnings in the status', async ({ page }) => {
  test.setTimeout(180_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-e2e-'));
  const json = path.join(dir, 'bolinha.json');
  fs.writeFileSync(json, JSON.stringify(anim));
  const dot = path.join(dir, 'bolinha.lottie');
  fs.writeFileSync(dot, dotLottieBytes(anim, 'bolinha'));

  await page.goto('/');
  await importFile(page, json);
  await expect.poll(() => layerNames(page), { timeout: 30_000 }).toContain('bola');
  await expect(page.getByText(/Lottie "bolinha"/)).toBeVisible();
  await expect(page.getByText(/aviso/)).toBeVisible(); // the image layer did not import

  const before = (await layerNames(page)).filter((n) => n === 'bola').length;
  await importFile(page, dot);
  await expect.poll(async () => (await layerNames(page)).filter((n) => n === 'bola').length, { timeout: 30_000 }).toBe(before + 1);
});

test('Exportar → Lottie: lists what did not map, then downloads the JSON / .lottie', async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: /Adicionar texto/ }).click();
  await page.getByTestId('export').click();

  await page.getByTestId('export-format').selectOption('lottie-json');
  await page.getByTestId('start-export').click();
  await expect(page.getByTestId('lottie-result')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('lottie-result')).toContainText('camadas'); // stats, then the list (or "Tudo mapeou exatamente")
  const href = await page.getByTestId('download').getAttribute('href');
  expect(href).toMatch(/^\/api\/lottie\/[\w-]+\/download$/);
  const res = await request.get(href!);
  expect(res.status()).toBe(200);
  expect(JSON.parse(await res.text()).layers.length).toBeGreaterThan(0);

  await page.getByTestId('export-format').selectOption('lottie-lottie');
  await page.getByTestId('start-export').click();
  await expect(page.getByTestId('lottie-result')).toBeVisible({ timeout: 60_000 });
  const dotRes = await request.get((await page.getByTestId('download').getAttribute('href'))!);
  const zip = new AdmZip(Buffer.from(await dotRes.body()));
  expect(JSON.parse(zip.readAsText('manifest.json')).animations).toHaveLength(1);
});
