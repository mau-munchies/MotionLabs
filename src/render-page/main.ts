// Render-only page used by the exporter: no editor UI, just renderFrame for every frame.
// bundled fonts (Inter + display families)
import '../render/fonts';
import { parseProject, type Project } from '../model/schema';
import { assets, ensureFonts, renderLoaded } from '../render/assets';
import { layerErrors, renderFrame } from '../render/renderFrame';
import { htmlRoot } from '../render/htmlLayer';
import { UNIFORM_SHARE, lumaOf, nearUniform } from '../render/uniform';
import { htmlOverflow, type HtmlLine, type HtmlProblem } from '../render/htmlCheck';
import type { HtmlProps } from '../model/schema';

declare global {
  interface Window {
    __renderReady?: boolean;
    __prepare?: (project: Project, dir: string) => Promise<void>;
    __renderPixels?: (t: number, w?: number, h?: number) => Promise<string>;
    __renderTwiceEqual?: (t: number, between: number) => boolean;
    __sheet?: (times: number[], columns: number, thumbWidth: number) => Promise<string>;
    /** review: text cut / ellipsized / covered inside html layers (props as evaluated at a time) */
    __htmlOverflow?: (items: { key: string; props: HtmlProps; lines?: boolean }[]) => Promise<{ key: string; problems: HtmlProblem[]; lines?: HtmlLine[]; failed?: boolean }[]>;
  }
}

const canvas = document.getElementById('c') as HTMLCanvasElement;

async function prepare(project: Project, dir: string) {
  canvas.width = project.settings.width;
  canvas.height = project.settings.height;
  await assets.sync(project, dir);
  await ensureFonts(project);
  // wait for every image to be decoded before frame 0
  await Promise.all([...assets.images.values()].map((e) => (e.status === 'loading' ? e.img.decode().catch(() => undefined) : undefined)));
}

function getCtx() {
  return canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
}

/** A canvas with an alpha channel (transparent exports): never the opaque #c canvas, whose context is fixed. */
function alphaCtx(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true, alpha: true })!;
}

async function post(url: string, body?: BodyInit, json = false) {
  const res = await fetch(url, {
    method: 'POST',
    body,
    headers: json ? { 'Content-Type': 'application/json' } : { 'Content-Type': 'application/octet-stream' },
  });
  if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
}

/**
 * RGBA → planar yuv420p, BT.709 limited range (what the encoder is told the input is).
 * Chroma is the average of each 2×2 block.
 */
export function rgbaToYuv420(rgba: Uint8ClampedArray, w: number, h: number, out: Uint8Array) {
  const ySize = w * h;
  const cw = w >> 1;
  const uOff = ySize;
  const vOff = ySize + (ySize >> 2);
  for (let i = 0, p = 0; i < ySize; i++, p += 4) {
    out[i] = ((47 * rgba[p] + 157 * rgba[p + 1] + 16 * rgba[p + 2] + 128) >> 8) + 16;
  }
  for (let y = 0; y < h; y += 2) {
    const row0 = y * w * 4;
    const row1 = row0 + w * 4;
    const ci = (y >> 1) * cw;
    for (let x = 0; x < w; x += 2) {
      const a = row0 + x * 4;
      const b = row1 + x * 4;
      const r = (rgba[a] + rgba[a + 4] + rgba[b] + rgba[b + 4]) >> 2;
      const g = (rgba[a + 1] + rgba[a + 5] + rgba[b + 1] + rgba[b + 5]) >> 2;
      const bl = (rgba[a + 2] + rgba[a + 6] + rgba[b + 2] + rgba[b + 6]) >> 2;
      out[uOff + ci + (x >> 1)] = ((-26 * r - 87 * g + 112 * bl + 128) >> 8) + 128;
      out[vOff + ci + (x >> 1)] = ((112 * r - 102 * g - 10 * bl + 128) >> 8) + 128;
    }
  }
}

const MAX_IN_FLIGHT = 3;

/** Waits for every image still decoding and draws again (only when something was still loading: a placeholder never gets reused). */
async function settleImages(draw: () => void) {
  for (let n = 0; n < 50; n++) {
    const loading = [...assets.images.values()].filter((e) => e.status === 'loading');
    if (!loading.length) return;
    await Promise.all(loading.map((e) => e.img.decode().then(() => undefined, () => undefined)));
    await assets.idle();
    draw();
  }
  throw new Error('um asset de imagem não terminou de carregar: o quadro sairia com "Carregando…" e seria repetido');
}

async function runJob(jobId: string) {
  const input = await (await fetch(`/api/jobs/${jobId}/input`)).json();
  const project = parseProject(input.project);
  await prepare(project, input.dir);
  // RGBA formats (alpha video, png) draw on their own canvas with an alpha channel; the MP4 path is untouched
  const rgbaOut = input.pixels === 'rgba';
  if (input.transparent) project.settings.background = 'rgba(0,0,0,0)'; // the background fill paints nothing
  // the frames' size and scale come from the job (a draft is smaller than the project); prepare sized the canvas to the project
  const width: number = input.width ?? project.settings.width;
  const height: number = input.height ?? project.settings.height;
  const scale: number = input.scale ?? 1;
  canvas.width = width;
  canvas.height = height;
  const ctx = rgbaOut ? alphaCtx(width, height) : getCtx();
  const { fps } = project.settings;
  const total = Math.max(1, Math.round(project.settings.durationSec * fps));

  const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/jobs/${jobId}/frames`);
  ws.binaryType = 'arraybuffer';
  await new Promise<void>((res, rej) => {
    ws.onopen = () => res();
    ws.onerror = () => rej(new Error('não foi possível abrir o canal de frames'));
  });
  let acked = 0;
  let failure: string | null = null;
  let wake: (() => void) | null = null;
  ws.onmessage = (e) => {
    const msg = String(e.data);
    if (msg.startsWith('error:')) failure = msg.slice(6);
    else acked++;
    wake?.();
  };
  ws.onclose = () => {
    failure ??= 'canal de frames fechado';
    wake?.();
  };
  const waitUntil = async (cond: () => boolean) => {
    while (!cond() && !failure) await new Promise<void>((r) => (wake = r));
    if (failure) throw new Error(failure);
  };

  // parallel export: this page renders frames worker, worker + workers, … (the server reorders them)
  const q = new URLSearchParams(location.search);
  const workers = Math.max(1, Number(q.get('workers')) || 1);
  const worker = Math.min(workers - 1, Math.max(0, Number(q.get('worker')) || 0));
  // frames identical to the previous one are written again by the server: this page does not draw them
  const skip: [number, number][] = Array.isArray(input.repeats) ? input.repeats : [];
  const repeated = (i: number) => skip.some(([from, to]) => i >= from && i <= to);
  let sent = 0;
  for (let i = worker; i < total; i += workers) {
    if (repeated(i)) continue;
    await waitUntil(() => sent - acked < MAX_IN_FLIGHT);
    // video frames load on demand: render again until every frame it needs is decoded
    await renderLoaded(assets, () => renderFrame(project, i / fps, ctx, scale));
    // a frame that other frames will copy is never drawn with a "Carregando…" placeholder: wait for the image, draw again
    if (skip.length) await settleImages(() => renderFrame(project, i / fps, ctx, scale));
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const msg = new Uint8Array(4 + (rgbaOut ? width * height * 4 : width * height * 1.5));
    new DataView(msg.buffer).setUint32(0, i, true);
    if (rgbaOut) msg.set(rgba, 4);
    else rgbaToYuv420(rgba, width, height, msg.subarray(4));
    ws.send(msg);
    sent++;
  }
  await waitUntil(() => acked === sent);
  ws.send('done');
}

const jobId = new URLSearchParams(location.search).get('job');
if (jobId) {
  runJob(jobId).catch(async (e) => {
    const message = (e as Error).message;
    if (message.includes('cancelled')) return;
    await post(`/api/jobs/${jobId}/fail`, JSON.stringify({ message }), true).catch(() => undefined);
  });
} else {
  // test hooks: render arbitrary projects without a job
  window.__prepare = prepare;
  const project = () => (window as unknown as { __project: Project }).__project;
  const pixels = (t: number) => {
    const ctx = getCtx();
    renderFrame(project(), t, ctx, 1);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const loadedPixels = async (t: number, w?: number, h?: number) => {
    let ctx = getCtx();
    if (w && h) {
      // another size (e.g. the editor preview's canvas): the same render at scale w / width
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      ctx = c.getContext('2d', { willReadFrequently: true, alpha: false })!;
    }
    await renderLoaded(assets, () => renderFrame(project(), t, ctx, (w || project().settings.width) / project().settings.width));
    return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
  };
  // RGBA pixels as base64 (a JSON number[] of a 1080p frame is far too slow to transfer)
  window.__renderPixels = async (t: number, w?: number, h?: number) => {
    const blob = new Blob([await loadedPixels(t, w, h)]);
    const url: string = await new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.readAsDataURL(blob);
    });
    return url.slice(url.indexOf(',') + 1);
  };
  window.__renderTwiceEqual = (t: number, between: number) => {
    const a = pixels(t).slice();
    pixels(between);
    const b = pixels(t);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  };
  // layers that failed to draw while rendering the last sheet (first time each one failed), read by `review`
  const sheetErrors = new Map<string, { message: string; time: number }>();
  (window as unknown as { __sheetErrors: () => { id: string; message: string; time: number }[] }).__sheetErrors = () =>
    [...sheetErrors].map(([id, e]) => ({ id, ...e }));
  // thumbnails of the last sheet that came out (almost) one flat colour: a hole, or a coverage peak
  const sheetUniform: { time: number; color: string }[] = [];
  (window as unknown as { __sheetUniform: () => { time: number; color: string }[] }).__sheetUniform = () => [...sheetUniform];
  // contact sheet for agents' visual QA: each frame rendered at thumbnail scale, labelled with time and frame
  window.__sheet = async (times: number[], columns: number, thumbWidth: number) => {
    sheetErrors.clear();
    sheetUniform.length = 0;
    const p = project();
    const { width, height, fps } = p.settings;
    const tw = Math.round(thumbWidth);
    const th = Math.round((tw * height) / width);
    const label = 22;
    const gap = 6;
    const cols = Math.max(1, Math.min(columns, times.length));
    const rows = Math.ceil(times.length / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cols * tw + (cols + 1) * gap;
    sheet.height = rows * (th + label) + (rows + 1) * gap;
    const sctx = sheet.getContext('2d', { willReadFrequently: true })!;
    sctx.fillStyle = '#111';
    sctx.fillRect(0, 0, sheet.width, sheet.height);
    const thumb = document.createElement('canvas');
    thumb.width = tw;
    thumb.height = th;
    const tctx = thumb.getContext('2d', { willReadFrequently: true })!;
    for (const [i, t] of times.entries()) {
      await renderLoaded(assets, () => renderFrame(p, t, tctx, tw / width));
      for (const [id, message] of layerErrors) if (!sheetErrors.has(id)) sheetErrors.set(id, { message, time: t });
      const px = tctx.getImageData(0, 0, tw, th).data;
      if (nearUniform(lumaOf(px)).share >= UNIFORM_SHARE) {
        let r = 0, g = 0, b = 0;
        const n = px.length / 4;
        for (let k = 0; k < px.length; k += 4) {
          r += px[k];
          g += px[k + 1];
          b += px[k + 2];
        }
        const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
        sheetUniform.push({ time: t, color: `#${hex(r)}${hex(g)}${hex(b)}` });
      }
      const x = gap + (i % cols) * (tw + gap);
      const y = gap + Math.floor(i / cols) * (th + label + gap);
      sctx.drawImage(thumb, x, y + label);
      sctx.fillStyle = '#ddd';
      sctx.font = '600 13px sans-serif';
      sctx.textBaseline = 'middle';
      sctx.fillText(`${t.toFixed(2)}s · #${Math.round(t * fps)}`, x + 2, y + label / 2);
    }
    return sheet.toDataURL('image/png');
  };
  window.__htmlOverflow = async (items) => {
    const out: { key: string; problems: HtmlProblem[]; lines?: HtmlLine[]; failed?: boolean }[] = [];
    for (const it of items) {
      const lines: HtmlLine[] | undefined = it.lines ? [] : undefined;
      try {
        out.push({ key: it.key, problems: await htmlOverflow(await htmlRoot(it.props, project(), assets), it.props.width, it.props.height, lines), lines });
      } catch {
        out.push({ key: it.key, problems: [], failed: true });
      }
    }
    return out;
  };
  window.__renderReady = true;
}
