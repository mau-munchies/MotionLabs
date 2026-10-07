import { spawnSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { exportFixture } from './fixtures';

async function openRenderPage(page: Page, project: unknown) {
  await page.goto('/render.html');
  await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady);
  await page.evaluate(async (p) => {
    const w = window as unknown as { __project: unknown; __prepare: (p: unknown, dir: string) => Promise<void> };
    w.__project = p;
    await w.__prepare(p, '');
  }, project);
}

async function renderPixels(page: Page, t: number): Promise<Buffer> {
  const b64 = await page.evaluate((t) => (window as unknown as { __renderPixels: (t: number) => Promise<string> }).__renderPixels(t), t);
  return Buffer.from(b64, 'base64');
}

test('renderFrame is deterministic: same t twice → identical pixels', async ({ page }) => {
  await openRenderPage(page, exportFixture());
  for (const t of [0, 0.7, 1.5, 2.9]) {
    // render t, then something else, then t again: pixels must be identical
    const same = await page.evaluate(
      ([t, other]) => (window as unknown as { __renderTwiceEqual: (t: number, o: number) => boolean }).__renderTwiceEqual(t, other),
      [t, 2.2],
    );
    expect(same).toBe(true);
  }
  expect((await renderPixels(page, 0)).length).toBe(1920 * 1080 * 4);
});

test('export: MP4 frames match renderFrame output at the same timestamps', async ({ page, request }) => {
  // exporting 90 frames at 1080p can take minutes on a busy machine
  test.setTimeout(900_000);
  const project = exportFixture();
  const { dir } = await (await request.post('/api/workdir')).json();
  const job = await (await request.post('/api/export', { data: { project, dir } })).json();
  let info = job;
  for (let i = 0; i < 1500 && !['done', 'error', 'cancelled'].includes(info.state); i++) {
    await page.waitForTimeout(500);
    info = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  expect(info.error ?? '').toBe('');
  expect(info.state).toBe('done');

  // container checks
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=width,height,nb_read_frames,pix_fmt,codec_name', '-of', 'json', info.outPath], { encoding: 'utf8' });
  const stream = JSON.parse(probe.stdout).streams[0];
  expect(stream).toMatchObject({ codec_name: 'h264', width: 1920, height: 1080, pix_fmt: 'yuv420p', nb_read_frames: '90' });

  await openRenderPage(page, project);
  const W = 1920;
  const H = 1080;
  for (const frame of [0, 45, 89]) {
    const ff = spawnSync('ffmpeg', ['-v', 'error', '-i', info.outPath, '-vf', `select=eq(n\\,${frame})`, '-fps_mode', 'passthrough',
      '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 * 1024 * 1024 });
    expect(ff.status).toBe(0);
    const video = ff.stdout as Buffer;
    expect(video.length).toBe(W * H * 3);
    const ref = await renderPixels(page, frame / 30);
    let sum = 0;
    let sq = 0;
    for (let i = 0, j = 0; i < W * H; i++, j += 4) {
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(video[i * 3 + c] - ref[j + c]);
        sum += d;
        sq += d * d;
      }
    }
    const mean = sum / (W * H * 3);
    const psnr = 10 * Math.log10((255 * 255) / (sq / (W * H * 3)));
    console.log(`frame ${frame}: mean abs diff ${mean.toFixed(3)}, PSNR ${psnr.toFixed(1)} dB`);
    expect(mean).toBeLessThan(2);
    expect(psnr).toBeGreaterThan(35);
  }
});
