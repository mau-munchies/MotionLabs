import { spawnSync } from 'node:child_process';
import AdmZip from 'adm-zip';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/** A small 2 s project: background + a circle in the middle, corners empty (so alpha exports are transparent there). */
function smallProject() {
  const kf = (time: number, value: number) => ({ id: `k${time}`, time, value, easing: { type: 'linear' } });
  return {
    version: 1, name: 'formatos',
    settings: { durationSec: 2, aspect: 'custom', width: 320, height: 568, fps: 30, background: '#14213D' },
    scenes: [{ id: 's', name: 's', start: 0, duration: 2, layers: [{
      id: 'c', name: 'círculo', type: 'shape', visible: true, locked: false, start: 0, duration: 2, anchorX: 0.5, anchorY: 0.5,
      x: 160, y: 284, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: { x: [kf(0, 120), kf(2, 200)] },
      props: { shape: 'ellipse', width: 140, height: 140, color: '#FBC751', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 },
    }] }],
    assets: [], comps: [], audio: [], markers: [],
  };
}

async function exportAs(page: Page, request: APIRequestContext, format: string, extra: object = {}) {
  const { dir } = await (await request.post('/api/workdir')).json();
  const job = await (await request.post('/api/export', { data: { project: smallProject(), dir, format, ...extra } })).json();
  let info = job;
  for (let i = 0; i < 1200 && !['done', 'error', 'cancelled'].includes(info.state); i++) {
    await page.waitForTimeout(500);
    info = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  expect(info.error ?? '').toBe('');
  expect(info.state).toBe('done');
  return info.outPath as string;
}

const probe = (file: string, decoder?: string) =>
  JSON.parse(spawnSync('ffprobe', ['-v', 'error', ...(decoder ? ['-c:v', decoder] : []), '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=codec_name,pix_fmt,width,height,nb_read_frames', '-of', 'json', file], { encoding: 'utf8' }).stdout).streams[0];

/** RGBA of the first frame's top-left corner and center (decoded with `decoder` so the alpha plane is kept). */
function pixels(file: string, decoder?: string): { corner: number[]; center: number[] } {
  const ff = spawnSync('ffmpeg', ['-v', 'error', ...(decoder ? ['-c:v', decoder] : []), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64 * 1024 * 1024 });
  expect(ff.status).toBe(0);
  const b = ff.stdout as Buffer;
  const at = (x: number, y: number) => [...b.subarray((y * 320 + x) * 4, (y * 320 + x) * 4 + 4)];
  return { corner: at(2, 2), center: at(120, 284) };
}

test('webm-alpha: VP9 with an alpha plane — transparent corner, opaque circle', async ({ page, request }) => {
  test.setTimeout(600_000);
  const out = await exportAs(page, request, 'webm-alpha');
  expect(out.endsWith('.webm')).toBe(true);
  expect(probe(out, 'libvpx-vp9')).toMatchObject({ codec_name: 'vp9', pix_fmt: 'yuva420p', width: 320, height: 568, nb_read_frames: '60' });
  const { corner, center } = pixels(out, 'libvpx-vp9');
  expect(corner[3]).toBe(0);
  expect(center[3]).toBeGreaterThan(250);
  expect(center[0]).toBeGreaterThan(200); // #FBC751
});

test('mov-alpha: ProRes 4444 with alpha', async ({ page, request }) => {
  test.setTimeout(600_000);
  const out = await exportAs(page, request, 'mov-alpha');
  expect(probe(out)).toMatchObject({ codec_name: 'prores', pix_fmt: 'yuva444p12le', nb_read_frames: '60' });
  expect(pixels(out).corner[3]).toBe(0);
});

test('gif: 15 fps, 480 px max (here the source is narrower), one palette; png sequence zipped', async ({ page, request }) => {
  test.setTimeout(600_000);
  const gif = await exportAs(page, request, 'gif');
  expect(probe(gif)).toMatchObject({ codec_name: 'gif', width: 320, nb_read_frames: '30' }); // 2 s × 15 fps
  const zip = await exportAs(page, request, 'png', { transparent: true });
  const names = new AdmZip(zip).getEntries().map((e) => e.entryName).sort();
  expect(names).toHaveLength(60);
  expect(names[0]).toBe('frame_00000.png');
});
