// 3D model layers (v1.1 item 4B): a GLB and an OBJ + MTL + PNG made here are imported by the CLI; the editor preview,
// the export page and the exported MP4 must show the same pixels (CPU rasterizer: no GPU, no clock).
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { comp, ease, encodePng, kf, layer, mesh, project, scene, type Asset } from '../../src/sdk';
import type { Project } from '../../src/model/schema';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');
const cli = (...args: string[]) => execFileSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
const cliJson = (...args: string[]) => JSON.parse(cli(...args, '--json'));
const W = 640, H = 360;

/** a project on disk with a textured GLB (sphere + box) and an OBJ crate, a 3D card, a parent and a 3D camera */
function fixture(): { dir: string; project: Project } {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-model-'));
  const src = path.join(tmp, 'src');
  fs.mkdirSync(src);
  const checker = mesh.texture(64, 64, (u, v) => ((Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? [240, 200, 60] : [40, 60, 160]));
  fs.writeFileSync(path.join(src, 'bola.glb'), mesh.toGlb([
    mesh.part(mesh.sphere(0.5, 32, 16), { color: '#FFFFFF', roughness: 0.35, texture: checker }),
    mesh.part(mesh.transform(mesh.box(0.3, 0.3, 0.3), { translate: [0.55, 0.4, 0], rotate: [20, 30, 0] }), { color: '#E8B04A', metallic: 1, roughness: 0.3 }),
  ]));
  const box = mesh.box();
  const obj = ['mtllib caixote.mtl'];
  for (let i = 0; i < box.positions.length; i += 3) obj.push(`v ${box.positions[i]} ${box.positions[i + 1]} ${box.positions[i + 2]}`);
  for (let i = 0; i < box.uvs!.length; i += 2) obj.push(`vt ${box.uvs![i]} ${1 - box.uvs![i + 1]}`);
  obj.push('usemtl Madeira');
  for (let i = 0; i < box.indices.length; i += 3) obj.push(`f ${box.indices.slice(i, i + 3).map((k) => `${k + 1}/${k + 1}`).join(' ')}`);
  fs.writeFileSync(path.join(src, 'caixote.obj'), obj.join('\n'));
  fs.writeFileSync(path.join(src, 'caixote.mtl'), 'newmtl Madeira\nKd 1 1 1\nmap_Kd madeira.png\n');
  const planks = mesh.texture(32, 32, (_u, v) => (Math.floor(v * 4) % 2 ? [180, 120, 70] : [120, 76, 40]));
  fs.writeFileSync(path.join(src, 'madeira.png'), encodePng(32, 32, planks.rgba));

  const dir = path.join(tmp, 'modelo.motion');
  cliJson('init', dir, '--aspect', '16:9', '--duration', '1');
  const [ball] = cliJson('assets', dir, path.join(src, 'bola.glb')) as Asset[];
  const [crate] = cliJson('assets', dir, path.join(src, 'caixote.obj')) as Asset[];
  const assets = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).assets as Asset[];
  const p = project({ name: 'modelo', width: W, height: H, fps: 30, background: '#101218', assets, scenes: [scene('s', 1, [
    layer.camera({ mode: '3d', keys: { orbitY: [kf(0, -15, ease.inOut), kf(1, 15)] } }),
    layer.rect({ name: 'cartão', x: 320, y: 180, width: 420, height: 260, radius: 24, color: '#2B3A55', z: 260 }),
    layer.model(ball, { name: 'bola', x: 200, y: 180, size: 230, keys: { rotationY: [kf(0, 0), kf(1, 90)] } }),
    layer.null({ id: 'base', name: 'base', x: 450, y: 190, rotationY: 20 }),
    layer.model(crate, { name: 'caixote', parent: 'base', x: 0, y: 0, size: 150, rotationX: -20, keys: { rotation: [kf(0, -10), kf(1, 10)] } }),
  ])] });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));
  expect(cliJson('validate', dir)).toEqual({ ok: true });
  return { dir, project: p };
}

async function exportPage(page: Page, p: Project, dir: string) {
  await page.goto('/render.html');
  await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady);
  await page.evaluate(async ({ p, dir }) => {
    const w = window as unknown as { __project: unknown; __prepare: (p: unknown, dir: string) => Promise<void> };
    w.__project = p;
    await w.__prepare(p, dir);
  }, { p: JSON.parse(JSON.stringify(p)), dir });
}
const exportPixels = async (page: Page, t: number, w?: number, h?: number) =>
  Buffer.from(await page.evaluate(({ t, w, h }) => (window as unknown as { __renderPixels: (t: number, w?: number, h?: number) => Promise<string> }).__renderPixels(t, w, h), { t, w, h }), 'base64');
/** the editor preview canvas: size and RGBA */
const previewPixels = (page: Page) => page.getByTestId('preview-canvas').evaluate(async (c: HTMLCanvasElement) => {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const url: string = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(new Blob([d])); });
  return { w: c.width, h: c.height, b64: url.slice(url.indexOf(',') + 1) };
});
/**
 * Pixels whose RGB differ. With a canvas size that is not a whole multiple of the frame, the last row/column is only
 * partly covered by the frame: the preview canvas has alpha and the export's does not, so `w`/`h` limit the comparison
 * to the pixels the frame covers completely (the strip outside is not part of the video).
 */
const rgbDiff = (a: Buffer, b: Buffer, stride?: number, w?: number, h?: number) => {
  if (a.length !== b.length) return Infinity;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (stride && w && h && ((i / 4) % stride >= w || Math.floor(i / 4 / stride) >= h)) continue;
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
  }
  return n;
};
const mean = (px: Buffer, w: number, x0: number, y0: number, x1: number, y1: number) => {
  let s = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; s += px[o] + px[o + 1] + px[o + 2]; n++; }
  return s / n / 3;
};

test('model layers: GLB and OBJ+MTL+PNG drawn, deterministic, the editor preview equals the export page', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const { dir, project: p } = fixture();
  await exportPage(page, p, dir);
  const a = await exportPixels(page, 0.5);
  await exportPixels(page, 0.2);
  const b = await exportPixels(page, 0.5);
  expect(rgbDiff(a, b)).toBe(0); // same time → same pixels
  // both models are on screen (not the background), the card shows around them
  const bg = mean(a, W, 2, 2, 20, 20);
  expect(Math.abs(mean(a, W, 180, 160, 220, 200) - bg)).toBeGreaterThan(20); // the sphere
  expect(Math.abs(mean(a, W, 435, 175, 465, 205) - bg)).toBeGreaterThan(20); // the crate
  // time moves them
  expect(rgbDiff(a, await exportPixels(page, 0.9))).toBeGreaterThan(1000);

  // the editor: same project from disk, playhead at 0.5 s
  const editor = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await editor.goto('/');
  await expect(editor.getByTestId('preview-canvas')).toBeVisible({ timeout: 120_000 });
  await editor.evaluate(({ p, dir }) => {
    const s = (window as unknown as { __editor: { getState: () => { loadProject: (p: unknown, w: string, d: string) => void; setTime: (t: number) => void } } }).__editor.getState();
    s.loadProject(p, dir, dir);
    s.setTime(0.5);
  }, { p: JSON.parse(JSON.stringify(p)), dir });
  // once the models load and the preview settles, its pixels are the export page's at the preview's size
  let last = Infinity;
  await expect.poll(async () => {
    const pv = await previewPixels(editor);
    const ex = await exportPixels(page, 0.5, pv.w, pv.h);
    const got = Buffer.from(pv.b64, 'base64');
    const k = pv.w / W;
    last = rgbDiff(got, ex, pv.w, Math.floor(W * k), Math.floor(H * k));
    if (last && process.env.MODEL_DIAG) {
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, max = 0;
      for (let i = 0; i < got.length; i += 4) for (let k = 0; k < 3; k++) if (got[i + k] !== ex[i + k]) {
        const x = (i / 4) % pv.w, y = Math.floor(i / 4 / pv.w);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); max = Math.max(max, Math.abs(got[i + k] - ex[i + k]));
      }
      console.log(`diff ${last} px in ${pv.w}x${pv.h}: box ${x0},${y0}-${x1},${y1} max ${max}`);
    }
    return last;
  }, { timeout: 120_000, intervals: [500, 1000, 2000] }).toBe(0);
  await editor.close();
});

test('model layers: the exported MP4 shows the frame the export page renders', async ({ page }) => {
  test.setTimeout(600_000);
  const { dir, project: p } = fixture();
  const out = path.join(path.dirname(dir), 'modelo.mp4');
  cli('render', dir, out);
  await exportPage(page, p, dir);
  for (const n of [0, 15, 29]) {
    const ref = await exportPixels(page, n / 30);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `select=eq(n\\,${n})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 26 });
    const got = r.stdout as Buffer;
    expect(got.length).toBe(W * H * 4);
    let se = 0;
    for (let i = 0; i < got.length; i += 4) for (let k = 0; k < 3; k++) se += (got[i + k] - ref[i + k]) ** 2;
    const psnr = 10 * Math.log10((255 * 255) / (se / (W * H * 3)));
    expect(psnr, `frame ${n}`).toBeGreaterThan(34); // H.264 is lossy: same picture, not same bytes
  }
});

test('editor: a dropped .glb becomes a model layer; the panel edits fit, lights and shading', async ({ page }) => {
  test.setTimeout(300_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-model-ui-'));
  const glb = path.join(tmp, 'joia.glb');
  fs.writeFileSync(glb, mesh.toGlb([mesh.part(mesh.torus(0.5, 0.18, 64, 24), { color: '#E8B04A', metallic: 1, roughness: 0.3 })]));
  await page.goto('/');
  await expect(page.getByTestId('import')).toBeVisible({ timeout: 120_000 });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(glb);
  await expect(page.getByTestId('model-fit')).toBeVisible({ timeout: 60_000 });
  const state = () => page.evaluate(() => {
    const p = (window as unknown as { __editor: { getState: () => { project: Project } } }).__editor.getState().project;
    const l = p.scenes[0].layers.find((x) => x.type === 'model');
    return { layer: l, asset: p.assets.find((a) => a.type === 'model') };
  });
  const s0 = await state();
  expect(s0.asset).toMatchObject({ type: 'model', triangles: 64 * 24 * 2 });
  expect(s0.layer?.props).toMatchObject({ fit: 'contain', cull: true, flatShading: false });
  const centre = () => page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4 * 13) s += d[i] + d[i + 1] + d[i + 2];
    return s;
  });
  await expect.poll(centre, { timeout: 60_000 }).toBeGreaterThan(0);
  const lit = await centre();
  await page.getByTestId('model-fit').selectOption('cover');
  await expect.poll(async () => (await state()).layer?.props).toMatchObject({ fit: 'cover' });
  await page.getByTestId('model-flat').check();
  await expect.poll(async () => (await state()).layer?.props).toMatchObject({ flatShading: true });
  await expect.poll(centre, { timeout: 30_000 }).not.toBe(lit);
  // undo restores the smooth shading
  await page.evaluate(() => (window as unknown as { __editor: { getState: () => { undo: () => void } } }).__editor.getState().undo());
  await expect.poll(async () => (await state()).layer?.props).toMatchObject({ flatShading: false });

  // the selection outlines the volume: a flat ring seen edge-on is much wider than tall (its box is square)
  await page.getByTestId('model-fit').selectOption('contain');
  const outline = async () => {
    const pts = (await page.locator('polygon.sel-box').first().getAttribute('points'))!.trim().split(/\s+/).map((p) => p.split(',').map(Number));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return (Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs));
  };
  await expect.poll(outline, { timeout: 30_000 }).toBeLessThan(0.6);

  // .obj + .mtl + .png chosen together: the links are recorded like the CLI import does
  const box = mesh.box();
  const lines = ['mtllib caixa.mtl', ...Array.from({ length: box.positions.length / 3 }, (_, i) => `v ${box.positions.slice(i * 3, i * 3 + 3).join(' ')}`), 'usemtl M'];
  for (let i = 0; i < box.indices.length; i += 3) lines.push(`f ${box.indices.slice(i, i + 3).map((k) => k + 1).join(' ')}`);
  fs.writeFileSync(path.join(tmp, 'caixa.obj'), lines.join('\n'));
  fs.writeFileSync(path.join(tmp, 'caixa.mtl'), 'newmtl M\nKd 1 1 1\nmap_Kd cor.png\n');
  fs.writeFileSync(path.join(tmp, 'cor.png'), encodePng(1, 1, [200, 40, 40, 255]));
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser2.setFiles(['caixa.obj', 'caixa.mtl', 'cor.png'].map((f) => path.join(tmp, f)));
  await expect.poll(() => page.evaluate(() => {
    const p = (window as unknown as { __editor: { getState: () => { project: Project } } }).__editor.getState().project;
    const id = (name: string) => p.assets.find((a) => a.originalName === name)?.id;
    return {
      obj: p.assets.find((a) => a.originalName === 'caixa.obj')?.refs?.['caixa.mtl'] === id('caixa.mtl'),
      mtl: p.assets.find((a) => a.originalName === 'caixa.mtl')?.refs?.['cor.png'] === id('cor.png'),
      layer: p.scenes[0].layers.some((l) => l.type === 'model' && l.props.assetId === id('caixa.obj')),
    };
  }), { timeout: 60_000 }).toEqual({ obj: true, mtl: true, layer: true });
});

/** a phone (built-in shape, no files) whose screen is a composition with shapes, text and an html layer */
function phoneFixture(): { dir: string; project: Project } {
  const SW = 564, SH = 1204;
  const ui = comp('Tela', { width: SW, height: SH, duration: 2, id: 'cp_tela' }, [
    layer.rect({ name: 'Fundo', x: SW / 2, y: SH / 2, width: SW, height: SH, color: '#F4F5F8' }),
    layer.rect({ name: 'Barra', x: 40, y: 300, width: 480, height: 60, radius: 30, color: '#3EC5FF', anchorX: 0, keys: { scaleX: [kf(0, 0.1), kf(2, 1)] } }),
    layer.text('Hoje', { name: 'Título', x: SW / 2, y: 160, size: 96, weight: 800, color: '#14213D' }),
    layer.html('<div class="c">{{n:0}}</div>', { name: 'Contador', x: SW / 2, y: 700, width: 400, height: 200, vars: { n: 0 },
      css: '.c{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font:800 120px Inter;color:#14213D}', keys: { 'props.vars.n': [kf(0, 0), kf(2, 99)] } }),
  ]);
  const p = project({ name: 'celular', width: W, height: H, fps: 30, background: '#101218', comps: [ui], scenes: [scene('s', 1, [
    layer.camera({ mode: '3d', keys: { orbitY: [kf(0, -10, ease.inOut), kf(1, 10)] } }),
    layer.model({ shape: 'celular' }, { name: 'celular', x: 320, y: 180, width: 300, height: 330, screen: ui, color: '#2B2F38', accentColor: '#C9CCD3', finish: 'metal',
      rotationX: 6, keys: { rotationY: [kf(0, -30), kf(1, 30)] } }),
  ])] });
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-phone-')), 'celular.motion');
  cliJson('init', dir, '--aspect', '16:9', '--duration', '1');
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));
  expect(cliJson('validate', dir)).toEqual({ ok: true });
  return { dir, project: p };
}

test('phone with a live screen: the screen comp (html inside) is drawn every frame, deterministic, preview = export, MP4 = export', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const { dir, project: p } = phoneFixture();
  await exportPage(page, p, dir);
  const a = await exportPixels(page, 0.5);
  await exportPixels(page, 0.1);
  expect(rgbDiff(a, await exportPixels(page, 0.5))).toBe(0);
  // the screen is lit (the comp's light background), not the black of a switched-off screen
  expect(mean(a, W, 305, 120, 335, 160)).toBeGreaterThan(150);
  // the screen content moves with time (the bar grows, the html counter counts)
  expect(rgbDiff(a, await exportPixels(page, 0.9))).toBeGreaterThan(500);

  const editor = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await editor.goto('/');
  await expect(editor.getByTestId('preview-canvas')).toBeVisible({ timeout: 120_000 });
  await editor.evaluate(({ p, dir }) => {
    const s = (window as unknown as { __editor: { getState: () => { loadProject: (p: unknown, w: string, d: string) => void; setTime: (t: number) => void } } }).__editor.getState();
    s.loadProject(p, dir, dir);
    s.setTime(0.5);
  }, { p: JSON.parse(JSON.stringify(p)), dir });
  await expect.poll(async () => {
    const pv = await previewPixels(editor);
    const ex = await exportPixels(page, 0.5, pv.w, pv.h);
    const k = pv.w / W;
    return rgbDiff(Buffer.from(pv.b64, 'base64'), ex, pv.w, Math.floor(W * k), Math.floor(H * k));
  }, { timeout: 120_000, intervals: [500, 1000, 2000] }).toBe(0);
  await editor.close();

  const out = path.join(path.dirname(dir), 'celular.mp4');
  cli('render', dir, out);
  for (const n of [5, 20]) {
    const ref = await exportPixels(page, n / 30);
    const got = spawnSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `select=eq(n\,${n})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 26 }).stdout as Buffer;
    let se = 0;
    for (let i = 0; i < got.length; i += 4) for (let c = 0; c < 3; c++) se += (got[i + c] - ref[i + c]) ** 2;
    expect(10 * Math.log10((255 * 255) / (se / (W * H * 3))), `frame ${n}`).toBeGreaterThan(34);
  }
});
