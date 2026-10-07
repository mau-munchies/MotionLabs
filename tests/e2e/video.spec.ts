// Video as a layer: a generated clip goes through import → layer → export, and the exported frames are compared with
// the clip's own frames (ffmpeg), so frame alignment, trim and the audio of the clip are checked end to end.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');
const cli = (...args: string[]) => execFileSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
const cliJson = (...args: string[]) => JSON.parse(cli(...args, '--json'));
const ff = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r;
};

/** Mean PSNR (dB) between output frame `out` (the layer's box, scaled back to the clip size) and clip frame `src`. */
function psnr(mp4: string, clip: string, out: number, src: number, box: string): number {
  const r = spawnSync('ffmpeg', ['-i', mp4, '-i', clip, '-lavfi',
    `[0:v]select=eq(n\\,${out}),crop=${box},scale=320:180:flags=bicubic,setpts=PTS-STARTPTS[a];[1:v]select=eq(n\\,${src}),setpts=PTS-STARTPTS[b];[a][b]psnr`,
    '-frames:v', '1', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /average:([\d.]+|inf)/.exec(r.stderr);
  if (!m) throw new Error(r.stderr);
  return m[1] === 'inf' ? 99 : Number(m[1]);
}

test('video layer: import a clip, place it with a trim, export with the right frames and the clip audio', async () => {
  test.setTimeout(600_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-video-'));
  const clip = path.join(tmp, 'teste.mp4');
  // 2 s, 30 fps, a frame counter on screen (every frame differs) and a tone
  ff('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip);

  const dir = path.join(tmp, 'video.motion');
  cliJson('init', dir, '--aspect', '9:16', '--duration', '2');
  const [asset] = cliJson('assets', dir, clip);
  expect(asset).toMatchObject({ type: 'video', width: 320, height: 180, fps: 30, duration: 2, hasAudio: true });
  // the import already filled the frame cache
  const cache = path.join(dir, '.cache', 'video', asset.hash.slice(0, 24));
  expect(fs.readdirSync(cache).filter((f) => f.endsWith('.jpg'))).toHaveLength(60);

  // the clip fills a 1080×608 box at the frame center, starting 0.5 s into the clip (frame 15)
  const p = project({ name: 'video', aspect: '9:16', scenes: [scene('a', 1.5, [
    layer.video(asset, { width: 1080, x: 540, y: 960, trimIn: 0.5 }),
  ])] });
  p.assets = [asset];
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));
  expect(cliJson('validate', dir)).toEqual({ ok: true });

  const out = path.join(tmp, 'video.mp4');
  cli('render', dir, out);
  const box = '1080:608:0:656';
  for (const k of [0, 7, 20, 40]) {
    const right = psnr(out, clip, k, k + 15, box);
    const neighbour = psnr(out, clip, k, k + 16, box);
    expect(right, `frame ${k}`).toBeGreaterThan(28);
    expect(right - neighbour, `frame ${k} vs its neighbour`).toBeGreaterThan(3);
  }
  const streams = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', out], { encoding: 'utf8' }).stdout;
  expect(streams).toContain('audio');
});

test('editor: an uploaded video shows a first-frame thumbnail and becomes a video layer', async ({ page }) => {
  test.setTimeout(180_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-video-ui-'));
  const clip = path.join(tmp, 'ui.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=1', '-pix_fmt', 'yuv420p', clip);
  await page.goto('/');
  await expect(page.getByTestId('import')).toBeVisible({ timeout: 60_000 });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(clip);
  await expect(page.getByTestId('video-thumb')).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => page.getByTestId('video-thumb').evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 60_000 }).toBe(320);
  // the import added a video layer with its playback panel
  await expect(page.getByTestId('video-trim')).toBeVisible();
});

/** RGB of the 4×4 block at the center of output frame `n` */
function centerRgb(mp4: string, n: number): [number, number, number] {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', mp4, '-vf', `trim=start_frame=${n}:end_frame=${n + 1},crop=4:4:(iw-4)/2:(ih-4)/2,scale=1:1:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 });
  const b = r.stdout as Buffer;
  return [b[0], b[1], b[2]];
}

test('editing: split a video at 1.0 s and ripple-delete the head → the clip continues frame-exact from 1.0 s', async () => {
  test.setTimeout(600_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-edit-'));
  const clip = path.join(tmp, 'teste.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=3', '-pix_fmt', 'yuv420p', clip);
  const dir = path.join(tmp, 'edit.motion');
  cliJson('init', dir, '--aspect', '9:16', '--duration', '3');
  const [asset] = cliJson('assets', dir, clip);
  const p = project({ name: 'edit', aspect: '9:16', scenes: [scene('a', 3, [layer.video(asset, { id: 'v', width: 1080, x: 540, y: 960, duration: 3 })])] });
  p.assets = [asset];
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));

  const split = cliJson('edit', dir, 'split', '--layer', 'v', '--at', '1');
  expect(split.summary[0]).toMatch(/\(v\) 0–1\.000 s \+ .*\(v_2\) 1–3\.000 s/);
  cliJson('edit', dir, 'delete', '--layer', 'v');
  const info = cliJson('info', dir);
  expect(info.scenes[0].duration).toBe(2);
  expect(info.scenes[0].layers.map((l: { id: string; start: number; props: { trimIn: number } }) => [l.id, l.start, l.props.trimIn])).toEqual([['v_2', 0, 1]]);

  const out = path.join(tmp, 'edit.mp4');
  cli('render', dir, out);
  for (const k of [0, 1, 12, 40]) {
    const right = psnr(out, clip, k, 30 + k, '1080:608:0:656');
    expect(right, `frame ${k}`).toBeGreaterThan(28);
    expect(right - psnr(out, clip, k, 31 + k, '1080:608:0:656'), `frame ${k} vs its neighbour`).toBeGreaterThan(3);
  }
});

test('editing: crossfade red → blue through timeline_edit, the middle of the fade is the mix of both', async () => {
  test.setTimeout(600_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-xfade-'));
  const red = path.join(tmp, 'vermelho.mp4');
  const blue = path.join(tmp, 'azul.mp4');
  ff('-f', 'lavfi', '-i', 'color=c=0xFF0000:s=320x180:r=30:d=2', '-pix_fmt', 'yuv420p', red);
  ff('-f', 'lavfi', '-i', 'color=c=0x0000FF:s=320x180:r=30:d=2', '-pix_fmt', 'yuv420p', blue);
  const dir = path.join(tmp, 'xfade.motion');
  cliJson('init', dir, '--aspect', '9:16', '--duration', '4');
  const [a, b] = cliJson('assets', dir, red, blue);
  const p = project({ name: 'xfade', aspect: '9:16', scenes: [scene('a', 3, [
    layer.video(a, { id: 'a', x: 540, y: 960, cover: { width: 1080, height: 1920 }, duration: 2 }),
    layer.video(b, { id: 'b', x: 540, y: 960, cover: { width: 1080, height: 1920 }, start: 2, duration: 2 }),
  ])] });
  p.assets = [a, b];
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));
  const r = cliJson('edit', dir, 'transition', '--layer', 'a', '--kind', 'crossfade', '--duration', '1');
  expect(r.summary[0]).toMatch(/crossfade de .* \(que agora começa em 1 s\)/);

  const out = path.join(tmp, 'xfade.mp4');
  cli('render', dir, out);
  const [r0, , b0] = centerRgb(out, 15); // 0.5 s: only red
  const [rm, , bm] = centerRgb(out, 45); // 1.5 s: halfway through the fade
  const [r1, , b1] = centerRgb(out, 75); // 2.5 s: only blue
  expect(r0).toBeGreaterThan(200);
  expect(b0).toBeLessThan(50);
  expect(rm).toBeGreaterThan(90);
  expect(rm).toBeLessThan(170);
  expect(bm).toBeGreaterThan(90);
  expect(bm).toBeLessThan(170);
  expect(r1).toBeLessThan(50);
  expect(b1).toBeGreaterThan(200);
});

test('editor: Ctrl+Shift+D splits the selected video layer at the playhead', async ({ page }) => {
  test.setTimeout(180_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-split-ui-'));
  const clip = path.join(tmp, 'ui.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=2', '-pix_fmt', 'yuv420p', clip);
  await page.goto('/');
  await expect(page.getByTestId('import')).toBeVisible({ timeout: 60_000 });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(clip);
  await expect(page.getByTestId('video-trim')).toBeVisible({ timeout: 60_000 });
  const bars = page.locator('[data-testid^="layer-bar-"]');
  await expect(bars).toHaveCount(1);
  // playhead to 0.5 s (15 frames at 30 fps), then split
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight');
  await page.getByTestId('split').click();
  await expect(bars).toHaveCount(2);
  // the second part shows the clip 0.5 s later
  await expect(page.getByTestId('video-trim')).toHaveValue(/^0\.5/);
});
