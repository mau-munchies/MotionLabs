// Headless rendering engine: starts the app on a private port and drives the render page.
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import { createApp } from '../../server/app';
import { createJob, ffmpegAvailable, ffmpegMissingMessage, runJob, type Job, type JobOptions } from '../../server/exporter';
import { RENDER_CHROME_ARGS } from './chromeArgs';
import { DOCTOR_POINTER, installHint } from './doctor';
import { outputVideo } from '../../server/formats';
import { readProject, resolveProjectDir } from './io';
import { classifyRenderFailure, RenderError } from './renderFailure';
import { renderFingerprint, writeRenderMeta, type RenderOpts } from './renderMeta';
import { renderBundle } from './renderBundle';
import { engineState, engineWork, stillTimes, type StillsOptions } from './engineState';

export interface Engine {
  baseUrl: string;
  close(): Promise<void>;
}

let shared: Promise<Engine> | null = null;

// engineWork, StillsOptions and stillTimes live in engineState.ts (light: no Playwright/server) and stay exported here
export { engineWork, stillTimes, type StillsOptions } from './engineState';
// anyone importing this module has loaded the engine: the CLI/motionlabs/node only stop it then
engineState.loaded = true;
export async function trackEngineWork<T>(work: () => Promise<T>): Promise<T> {
  engineWork.inflight++;
  try {
    return await work();
  } finally {
    engineWork.inflight--;
    engineWork.lastEnded = Date.now();
  }
}

/** Starts (once per process) a private server that serves the render page and the asset files. */
export function startEngine(): Promise<Engine> {
  if (shared) return shared;
  shared = (async () => {
    const httpServer: Server = createServer();
    let port = 0;
    // a prebuilt render page starts in seconds; the dev server is the fallback
    const prebuilt = await renderBundle();
    const { app, vite } = await createApp({ baseUrl: () => `http://127.0.0.1:${port}`, httpServer, hmr: false, prebuilt });
    httpServer.on('request', app);
    await new Promise<void>((res) => httpServer.listen(0, '127.0.0.1', () => res()));
    port = (httpServer.address() as AddressInfo).port;
    return {
      baseUrl: `http://127.0.0.1:${port}`,
      async close() {
        await vite?.close();
        // keep-alive sockets from the browser would hold close() open for many seconds
        httpServer.closeAllConnections?.();
        await new Promise<void>((res) => httpServer.close(() => res()));
        shared = null;
      },
    };
  })();
  return shared;
}

export async function stopEngine() {
  // the browser first (its connections keep the server busy), each with a time limit: shutting down must never
  // cost more than the work itself
  await withTimeout(closeBrowser(), 5000);
  if (shared) await withTimeout((await shared).close(), 3000);
  shared = null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((res) => setTimeout(() => res(undefined), ms).unref())]);
}

let browserP: Promise<Browser> | null = null;
export async function getBrowser(): Promise<Browser> {
  if (!browserP) {
    browserP = (async () => {
      const errors: string[] = [];
      for (const opts of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
        try {
          return await chromium.launch({ ...opts, args: RENDER_CHROME_ARGS });
        } catch (e) {
          errors.push((e as Error).message.split('\n')[0]);
        }
      }
      browserP = null;
      throw new Error(`Não foi possível abrir um Chromium headless.\n${errors.join('\n')}\nInstale um navegador: ${installHint('browser')}\n${DOCTOR_POINTER}`);
    })();
  }
  return browserP;
}

async function closeBrowser() {
  if (browserP) {
    const b = await browserP.catch(() => null);
    browserP = null;
    await b?.close().catch(() => undefined);
  }
}

// ---------- video ----------
export interface RenderResult {
  outPath: string;
  frames: number;
  durationSec: number;
  width: number;
  height: number;
  seconds: number;
  /** frames taken from an earlier render instead of drawn again (0 while there is no reuse) */
  reused: number;
  /** frames the export decides one by one (the project's fps × duration): what `reused` is counted against */
  sourceFrames: number;
  /** non-fatal problems, e.g. a soundtrack clip left out of the mix */
  warnings: string[];
  /** settings.loudness: target, the mix before and the exported file after (LUFS, integrated) */
  loudness?: { target: number; before: number; after: number | null };
}

/** "quadros reaproveitados: 12 de 30 (trechos parados)" — the line the CLI and MCP add after a render that reused frames; null when none were */
export function reusedLine(r: Pick<RenderResult, 'reused' | 'sourceFrames'>): string | null {
  return r.reused > 0 ? `quadros reaproveitados: ${r.reused} de ${r.sourceFrames} (trechos parados)` : null;
}

/** "Loudness: −14 LUFS (mix −21.3 → arquivo −14.1)" — the line the CLI and MCP print after a render */
export function loudnessLine(l: NonNullable<RenderResult['loudness']>): string {
  const f = (x: number) => x.toFixed(1).replace('.', ',');
  return `Loudness: alvo ${f(l.target)} LUFS · mixagem ${f(l.before)} → arquivo ${l.after === null ? 'não medido' : `${f(l.after)} LUFS`}`;
}

async function renderVideoImpl(
  dirOrFile: string,
  outPath: string,
  onProgress?: (frame: number, total: number, state: Job['state']) => void,
  opts: JobOptions = {},
): Promise<RenderResult> {
  const dir = resolveProjectDir(dirOrFile);
  if (!ffmpegAvailable().ok) throw new RenderError(classifyRenderFailure({ message: ffmpegMissingMessage(dir) }));
  const project = readProject(dir);
  const engine = await startEngine();
  const job = createJob(project, dir, path.resolve(outPath), opts);
  const started = Date.now();
  const { fps, durationSec } = job.project.settings;
  const file = outputVideo(job.format, { ...job.project.settings, ...job.size, gif: job.gif });
  const { width, height } = job.size; // meta: the frames' size (the project's, or the draft's)
  // the meta is informative: a project the fingerprint cannot read just goes without one
  const renderOpts: RenderOpts = { format: job.format, transparent: job.transparent, gif: job.gif, draft: job.draft };
  let fingerprint: string | null = null;
  try {
    fingerprint = renderFingerprint(dir, renderOpts);
  } catch {
    /* project.json invalid: the render itself will say so */
  }
  const base = { out: job.outPath, fingerprint: fingerprint ?? '', opts: renderOpts, width, height, fps, durationSec, frames: file.frames, startedAt: started };
  const meta = (m: Parameters<typeof writeRenderMeta>[1]) => void (fingerprint !== null && writeRenderMeta(dir, m));
  meta({ ...base, status: 'rendering' });
  const timer = onProgress ? setInterval(() => onProgress(job.frame, job.total, job.state), 400) : null;
  try {
    await runJob(job, engine.baseUrl);
  } finally {
    if (timer) clearInterval(timer);
  }
  const seconds = (Date.now() - started) / 1000;
  if (job.state !== 'done') {
    const failure = job.failure ?? classifyRenderFailure({ message: job.error ?? job.state, code: job.errorCode, log: job.ffmpegLog });
    meta({ ...base, status: 'error', finishedAt: Date.now(), seconds, failure: { code: failure.code, phrase: failure.phrase, action: failure.action } });
    throw new RenderError(failure);
  }
  onProgress?.(job.total, job.total, 'done');
  // the file's own size and frames (a GIF is scaled down and has its own fps — QA P3-69)
  const reused = job.repeats.size;
  let bytes: number | null = null;
  try {
    const st = fs.statSync(job.outPath);
    bytes = st.isDirectory() ? null : st.size;
  } catch {
    /* gone already */
  }
  meta({ ...base, status: 'done', finishedAt: Date.now(), seconds, bytes, reused: reused > 0 });
  return {
    outPath: job.outPath, frames: file.frames, durationSec, width: file.width, height: file.height, seconds, reused, sourceFrames: job.total, warnings: job.warnings,
    ...(job.loudness ? { loudness: job.loudness } : {}),
  };
}

// ---------- stills / contact sheet ----------
export interface StillsResult {
  /** PNG of all frames in a labelled grid */
  sheet: Buffer;
  times: number[];
  width: number;
  height: number;
  /** thumbnails that came out (almost) one flat colour: a hole, or a coverage peak. `color` is the mean RGB as hex */
  uniform: { time: number; color: string }[];
}

/** Renders frames with the same renderFrame used by the export and returns a labelled contact sheet. */
async function renderStillsImpl(dirOrFile: string, opts: StillsOptions = {}): Promise<StillsResult> {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const { fps, durationSec } = project.settings;
  const times = stillTimes(durationSec, fps, opts, project.scenes.map((s) => s.start));
  const engine = await startEngine();
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.goto(`${engine.baseUrl}/render.html`);
    await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
    const { dataUrl, uniform } = await page.evaluate(
      async ({ project, dir, times, columns, thumbWidth }) => {
        const w = window as unknown as {
          __project: unknown;
          __prepare: (p: unknown, d: string) => Promise<void>;
          __sheet: (t: number[], c: number, w: number) => Promise<string>;
          __sheetUniform: () => { time: number; color: string }[];
        };
        w.__project = project;
        await w.__prepare(project, dir);
        const dataUrl = await w.__sheet(times, columns, thumbWidth);
        return { dataUrl, uniform: w.__sheetUniform() };
      },
      { project, dir, times, columns: opts.columns ?? 6, thumbWidth: opts.thumbWidth ?? 270 },
    );
    const sheet = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    return { sheet, times, width: project.settings.width, height: project.settings.height, uniform };
  } finally {
    await page.close().catch(() => undefined);
  }
}

export async function writeStills(dirOrFile: string, outPng: string, opts: StillsOptions = {}) {
  const r = await renderStills(dirOrFile, opts);
  fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
  fs.writeFileSync(outPng, r.sheet);
  return { ...r, outPath: path.resolve(outPng) };
}

/** Renders a project to a video file (tracked: `motionlabs run` waits for it). */
export function renderVideo(...args: Parameters<typeof renderVideoImpl>): ReturnType<typeof renderVideoImpl> {
  return trackEngineWork(() => renderVideoImpl(...args));
}
/** Renders stills of a project (tracked: `motionlabs run` waits for it). */
export function renderStills(...args: Parameters<typeof renderStillsImpl>): ReturnType<typeof renderStillsImpl> {
  return trackEngineWork(() => renderStillsImpl(...args));
}
