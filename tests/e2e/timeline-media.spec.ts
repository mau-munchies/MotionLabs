// Timeline bars of media clips (v1.5 B8–B10): the project is assembled once here and shared by the media tests.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { encodeWav } from '../../src/audio/analyze';
import { synthBeat } from '../../src/audio/synth';
import { audioTrack, layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');
const cli = (...args: string[]) => execFileSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
const cliJson = (...args: string[]) => JSON.parse(cli(...args, '--json'));
const ff = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r;
};

type Win = { __editor: { getState: () => EditorState } };

/** Two images (a, b), one video (v, 2 s) and one soundtrack (m) in a 4 s project, opened in the editor from its folder. */
export async function openMedia(page: Page) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-tlmedia-'));
  const dir = path.join(tmp, 'media.motion');
  cliJson('init', dir, '--aspect', '16:9', '--duration', '4');
  const png = path.join(ROOT, 'tests', 'fixtures', 'test-image.png');
  const clip = path.join(tmp, 'clip.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-pix_fmt', 'yuv420p', clip);
  const wav = path.join(tmp, 'beat.wav');
  const { samples, sampleRate } = synthBeat({ bpm: 120, seconds: 6, offset: 0 });
  fs.writeFileSync(wav, encodeWav(samples, sampleRate));
  const [img, vid, snd] = cliJson('assets', dir, png, clip, wav);
  const p = project({
    name: 'media',
    aspect: '16:9',
    assets: [img, vid, snd],
    scenes: [scene('s', 4, [
      layer.image(img, { id: 'a', duration: 2 }),
      layer.image(img, { id: 'b', start: 2, duration: 2 }),
      layer.video(vid, { id: 'v', duration: 2, y: 100 }),
    ])],
    audio: [audioTrack(snd)],
  });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(([proj, d]) => (window as unknown as Win).__editor.getState().loadProject(proj as never, d as string, d as string), [JSON.parse(JSON.stringify(p)), dir] as const);
  return { dir, tmp, snd };
}

test('miniaturas: imagem e vídeo desenham a tira', async ({ page }) => {
  test.setTimeout(180_000);
  await openMedia(page);
  const thumbs = page.getByTestId('layer-bar-v').getByTestId('clip-thumbs');
  await expect(thumbs).toBeVisible();
  const n = Number(await thumbs.getAttribute('data-count'));
  expect(n).toBeGreaterThan(0);
  await expect(thumbs.locator('img')).toHaveCount(n);
  expect(await thumbs.locator('img').first().getAttribute('src')).toContain('/api/video-frame');
  await expect.poll(() => thumbs.locator('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId('layer-bar-a').getByTestId('clip-thumbs').locator('img').first()).toHaveAttribute('src', /\/api\/file/);
});

test('forma de onda: trilha desenha os picos; a rota devolve ≤ 2000 pontos e guarda o cache; asset errado = 404', async ({ page, request }) => {
  test.setTimeout(180_000);
  const { dir, snd } = await openMedia(page);
  const wave = page.getByTestId('audio-block').getByTestId('waveform');
  await expect(wave).toBeVisible({ timeout: 60_000 });
  expect(Number(await wave.getAttribute('data-points'))).toBeGreaterThan(0);
  const r = await request.get(`/api/waveform?dir=${encodeURIComponent(dir)}&asset=${snd.id}&h=${snd.hash}`);
  const body = await r.json() as { peaks: number[] };
  expect(body.peaks.length).toBeGreaterThan(250); // 6 s × 50/s ≈ 300 (a reamostragem pode somar 1)
  expect(body.peaks.length).toBeLessThanOrEqual(2000);
  expect(fs.readdirSync(path.join(dir, '.motionlabs', 'cache')).some((f) => f.startsWith('waveform-'))).toBe(true);
  expect((await request.get(`/api/waveform?dir=${encodeURIComponent(dir)}&asset=nao-existe`)).status()).toBe(404);
});

const layerStart = (page: Page, id: string) => page.evaluate((i) => (window as unknown as Win).__editor.getState().project.scenes[0].layers.find((l) => l.id === i)!.start, id);

test('selo na emenda: crossfade de 0,4 s entre duas imagens; pedir ao agente vira rascunho', async ({ page }) => {
  await openMedia(page);
  await page.getByTestId('seam-a-b').click();
  await page.getByTestId('seam-crossfade').click();
  await expect.poll(() => layerStart(page, 'b')).toBeCloseTo(1.6, 3);
  await page.keyboard.press('Control+z');
  await expect.poll(() => layerStart(page, 'b')).toBeCloseTo(2, 3);
  await page.getByTestId('seam-a-b').click();
  await page.getByTestId('seam-ask').click();
  await page.getByTestId('dialog-input').fill('Uma transição mais suave');
  await page.getByTestId('dialog-ok').click();
  await expect(page.getByTestId('requests-count')).toHaveText('1');
});
