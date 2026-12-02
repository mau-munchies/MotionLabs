import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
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

/** Two scenes of 1 s at 30 fps with long still stretches: a circle that moves only until 0.4 s and a static svg (with a
 * matte); then a text, a parent that moves until 0.3 s and its child following 0.2 s behind (lag). */
function staticProject(opts: { animatedSvg?: boolean } = {}) {
  const kf = (time: number, value: number) => ({ id: `k${time}`, time, value, easing: { type: 'linear' } });
  const base = (id: string, extra: object) => ({
    id, name: id, visible: true, locked: false, start: 0, duration: 1, anchorX: 0.5, anchorY: 0.5,
    x: 160, y: 284, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, ...extra,
  });
  const shape = (color: string, w = 100, h = 100) => ({ shape: 'rect', width: w, height: h, color, cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 });
  return {
    version: 1, name: 'parado',
    settings: { durationSec: 2, aspect: 'custom', width: 320, height: 568, fps: 30, background: '#14213D' },
    scenes: [
      { id: 's1', name: 's1', start: 0, duration: 1, layers: [
        base('circulo', { type: 'shape', x: 160, y: 140, keyframes: { x: [kf(0, 60), kf(0.4, 220)] }, props: { ...shape('#FBC751', 80, 80), shape: 'ellipse' } }),
        base('logo', { type: 'image', x: 80, y: 400, props: { assetId: 'logo', width: 100, height: 100 } }),
        base('fonte', { type: 'shape', x: 230, y: 400, props: { ...shape('#ffffff', 90, 90), shape: 'ellipse' } }),
        base('com-matte', { type: 'shape', x: 230, y: 400, matte: { layer: 'fonte', mode: 'alpha' }, props: shape('#E63946', 160, 160) }),
      ] },
      { id: 's2', name: 's2', start: 1, duration: 1, layers: [
        base('texto', { type: 'text', y: 100, props: { content: 'parado', fontFamily: 'Inter', fontSize: 40, fontWeight: 700, lineHeight: 1.2, letterSpacing: 0, align: 'center', color: '#ffffff' } }),
        base('pai', { type: 'shape', x: 100, y: 300, keyframes: { x: [kf(0, 60), kf(0.3, 140)] }, props: shape('#2A9D8F', 60, 60) }),
        base('filho', { type: 'shape', x: 100, y: 400, parent: 'pai', lag: 0.2, props: shape('#E9C46A', 40, 40) }),
      ] },
    ],
    assets: [{ id: 'logo', originalName: 'logo.svg', relativePath: 'assets/logo.svg', type: 'svg', hash: opts.animatedSvg ? 'anim' : 'still', width: 100, height: 100 }],
    comps: [], audio: [], markers: [],
  };
}

const LOGO_SVG = (animated: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="#3A86FF"><title>x</title>${animated ? '<animate attributeName="r" from="10" to="45" dur="1s" repeatCount="indefinite"/>' : ''}</circle></svg>`;

async function exportAs(page: Page, request: APIRequestContext, format: string, extra: { project?: object; svg?: string; transparent?: boolean; dedup?: boolean; draft?: boolean } = {}) {
  const { dir } = await (await request.post('/api/workdir')).json();
  const { project = smallProject(), svg, ...rest } = extra;
  if (svg) {
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'assets', 'logo.svg'), svg);
  }
  const job = await (await request.post('/api/export', { data: { project, dir, format, ...rest } })).json();
  let info = job;
  for (let i = 0; i < 1200 && !['done', 'error', 'cancelled'].includes(info.state); i++) {
    await page.waitForTimeout(500);
    info = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  expect(info.error ?? '').toBe('');
  expect(info.state).toBe('done');
  lastInfo = info;
  return info.outPath as string;
}
let lastInfo: { reused?: number } = {};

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

test('draft: mp4 em metade da resolução e do fps (160×284, 30 quadros)', async ({ page, request }) => {
  test.setTimeout(600_000);
  const out = await exportAs(page, request, 'mp4', { draft: true });
  expect(probe(out)).toMatchObject({ codec_name: 'h264', width: 160, height: 284, nb_read_frames: '30' });
  const bad = await request.post('/api/export', { data: { project: smallProject(), dir: (await (await request.post('/api/workdir')).json()).dir, format: 'gif', draft: true } });
  expect(bad.ok()).toBe(false);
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

async function samePngs(page: Page, request: APIRequestContext, opts: { animatedSvg: boolean }) {
  const extra = { project: staticProject(opts), svg: LOGO_SVG(opts.animatedSvg) };
  const a = await exportAs(page, request, 'png', extra);
  const reused = lastInfo.reused ?? 0;
  const b = await exportAs(page, request, 'png', { ...extra, dedup: false });
  expect(lastInfo.reused).toBe(0);
  const za = new AdmZip(a).getEntries();
  const zb = new AdmZip(b);
  expect(za.length).toBe(60);
  expect(zb.getEntries().length).toBe(60);
  for (const e of za) expect(e.getData().equals(zb.getEntry(e.entryName)!.getData()), e.entryName).toBe(true);
  return reused;
}

test('reaproveitamento: sequência PNG idêntica byte a byte à sem reaproveitamento (pai+lag, máscara, svg)', async ({ page, request }) => {
  test.setTimeout(600_000);
  // cena 1: círculo para em 0,4 s (quadro 12); cena 2: pai para em 0,3 s + lag 0,2 s => parado a partir de 0,5 s (quadro 15 da cena)
  expect(await samePngs(page, request, { animatedSvg: false })).toBeGreaterThan(20);
});

test('reaproveitamento: svg animado nunca é reaproveitado (e a saída continua idêntica)', async ({ page, request }) => {
  test.setTimeout(600_000);
  // o svg vive só na cena 1: nela nenhum quadro se repete; na cena 2 (sem o svg) os parados continuam
  const reused = await samePngs(page, request, { animatedSvg: true });
  const still = 14; // cena 2 parada de 0,5 s a 1 s: quadros 45..59 (15), menos o 1º que ainda sente o lag
  expect(reused).toBeLessThanOrEqual(still + 1);
  expect(reused).toBeGreaterThan(0);
});
