import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import { normalizeProject } from '../src/model/project';
import { RENDER_CHROME_ARGS } from '../src/node/chromeArgs';
import { DOCTOR_POINTER, installHint } from '../src/node/doctor';
import { parseProject, type Project } from '../src/model/schema';
import AdmZip from 'adm-zip';
import { audioMix, loudnessMeasureArgs, parseLoudnorm, withLoudnorm, type AudioMix } from '../src/audio/mix';
import { activeRegion, peakTime } from '../src/audio/envelope';
import { FORMAT_INFO, draftSettings, estimateRenderBytes, ffmpegArgs, frameSize, isExportFormat, outputFrameCount, type ExportFormat } from './formats';
import { classifyRenderFailure, diskPreflight, renderNeedBytes, stallSeconds, watchStall, type RenderFailure } from '../src/node/renderFailure';
import { staticFrameRuns } from '../src/model/staticFrames';
import { animatedAssetIds } from '../src/node/animatedAssets';
import { probeDuration, audioFileProblem, analyzeFile, readAnalysis } from '../src/audio/decode';

export type JobState = 'starting' | 'rendering' | 'encoding' | 'done' | 'error' | 'cancelled';

export interface Job {
  id: string;
  project: Project;
  dir: string;
  outPath: string;
  state: JobState;
  frame: number;
  total: number;
  error?: string;
  /** errno of the failure (ENOSPC, EBUSY…), when it came from the file system */
  errorCode?: string;
  /** the failure explained (code, reason, what to do) */
  failure?: RenderFailure;
  /** seconds without a new frame before the render is called stalled */
  stallSec: number;
  startedAt: number;
  ffmpeg?: ChildProcessWithoutNullStreams;
  browser?: Browser;
  ffmpegLog: string;
  finish?: (err?: Error) => void;
  /** render pages working in parallel (each renders frames i ≡ k mod concurrency) */
  concurrency: number;
  /** frames that arrived ahead of their turn, with the ack for the page that sent them */
  pending: Map<number, { data: Buffer; ack: () => void }>;
  /** serializes writes to ffmpeg */
  writing: Promise<void>;
  /** non-fatal problems (e.g. a soundtrack clip that was left out of the mix) */
  warnings: string[];
  /** settings.loudness: the target, the mix's loudness before, and the exported file's (LUFS, integrated) */
  loudness?: { target: number; before: number; after: number | null };
  /** folder of the soundtrack's gain envelopes (animated volume, ducking); removed when the job ends */
  envDir?: string;
  /** render pages opened for this job (0 until rendering starts) and frame sockets they connected */
  workers: number;
  sockets: number;
  /** when the job reached done/error/cancelled (elapsedSec stops there) */
  endedAt?: number;
  /** output format; transparent = the background is not painted (alpha formats, png with --transparent) */
  format: ExportFormat;
  transparent: boolean;
  gif?: { fps?: number; width?: number };
  /** the draft preset (mp4): half the resolution, reduced fps, fast encode */
  draft: boolean;
  /** size of the frames the pages send and the file holds (the project's, or the draft's) */
  size: { width: number; height: number };
  /** renderFrame scale of those frames (1, or the draft's) */
  scale: number;
  /** file (or folder, for png) being written; removed on failure/cancel */
  partial?: string;
  /** frames identical to the previous one (staticFrameRuns): the pages skip them and the previous frame is written again */
  repeats: Set<number>;
  /** the last frame written to ffmpeg (what a repeated frame writes again) */
  last?: Buffer;
}

/** Inclusive `[from, to]` ranges of a set of frame indexes. */
export function repeatRuns(set: ReadonlySet<number>): [number, number][] {
  const runs: [number, number][] = [];
  for (const i of [...set].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }
  return runs;
}

const jobs = new Map<string, Job>();

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function publicJob(j: Job) {
  return {
    id: j.id,
    state: j.state,
    frame: j.frame,
    total: j.total,
    error: j.error,
    failure: j.failure,
    warnings: j.warnings,
    /** frames written again from the previous one instead of drawn */
    reused: j.repeats.size,
    format: j.format,
    outPath: j.outPath,
    elapsedSec: ((j.endedAt ?? Date.now()) - j.startedAt) / 1000,
  };
}

export function ffmpegAvailable(): { ok: boolean; version?: string } {
  try {
    const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
    if (r.status === 0) return { ok: true, version: r.stdout.split(/\r?\n/)[0].trim() };
  } catch {
    /* not found */
  }
  return { ok: false };
}

export function ffmpegMissingMessage(_dir: string, platform: NodeJS.Platform = process.platform) {
  return ['ffmpeg não foi encontrado no PATH.', `Instale com: ${installHint('ffmpeg', platform)}`, DOCTOR_POINTER].join('\n');
}

async function launchBrowser(): Promise<Browser> {
  const errors: string[] = [];
  for (const opts of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try {
      return await chromium.launch({ ...opts, args: RENDER_CHROME_ARGS });
    } catch (e) {
      errors.push((e as Error).message.split('\n')[0]);
    }
  }
  throw new Error(`Não foi possível abrir um Chromium headless.\n${errors.join('\n')}\nInstale um navegador: ${installHint('browser')}\n${DOCTOR_POINTER}`);
}

/** Default parallel render pages: half the cores (the other half encodes/draws), at most 4. */
export function defaultConcurrency(): number {
  return Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));
}

export interface JobOptions {
  concurrency?: number;
  /** default mp4 */
  format?: ExportFormat;
  /** png only (the alpha formats are always transparent) */
  transparent?: boolean;
  gif?: { fps?: number; width?: number };
  /** seconds without a new frame before the render is called stalled (default 180; env MOTIONLABS_STALL_SEC) */
  stallSec?: number;
  /** reuse frames that come out identical to the previous one (default true; false = draw every frame) */
  dedup?: boolean;
  /** rascunho: só mp4 — metade da resolução, fps reduzido, encode rápido */
  draft?: boolean;
}

/**
 * Frame indexes to write again instead of drawing. Empty when it is off or when anything looks doubtful: reuse must
 * never change a pixel, so an error here means "draw everything".
 */
function repeatsOf(project: Project, dir: string, opts: JobOptions): Set<number> {
  const set = new Set<number>();
  if (opts.dedup === false) return set;
  try {
    for (const [from, to] of staticFrameRuns(project, animatedAssetIds(project, dir))) for (let i = from; i <= to; i++) if (i > 0) set.add(i);
  } catch {
    set.clear();
  }
  return set;
}

export function createJob(projectData: unknown, dir: string, outPath: string, opts: JobOptions = {}): Job {
  const format = opts.format ?? 'mp4';
  if (!isExportFormat(format)) throw new Error(`formato desconhecido: ${String(format)} (use ${Object.keys(FORMAT_INFO).join(', ')})`);
  const info = FORMAT_INFO[format];
  const project = parseProject(projectData);
  normalizeProject(project); // durations are derived from the scenes; never trust the client's copy
  const { width, height, fps, durationSec } = project.settings;
  if (width % 2 || height % 2) throw new Error('Largura e altura precisam ser números pares para exportar H.264.');
  if (opts.draft && format !== 'mp4') throw new Error('draft só sai em mp4');
  // the draft's frame rate replaces the project's in the job's copy (frames, repeats and the page all follow it)
  const d = opts.draft ? draftSettings({ width, height, fps }) : null;
  if (d) project.settings.fps = d.fps;
  const job: Job = {
    id: randomUUID(),
    project,
    dir,
    outPath: path.resolve(outPath),
    state: 'starting',
    frame: 0,
    total: Math.max(1, Math.round(durationSec * project.settings.fps)),
    startedAt: Date.now(),
    stallSec: opts.stallSec ?? stallSeconds(),
    ffmpegLog: '',
    concurrency: Math.max(1, Math.min(16, Math.round(opts.concurrency ?? defaultConcurrency()))),
    pending: new Map(),
    writing: Promise.resolve(),
    warnings: [],
    workers: 0,
    sockets: 0,
    format,
    transparent: info.alpha === 'always' || (info.alpha === 'optional' && !!opts.transparent),
    ...(opts.gif ? { gif: opts.gif } : {}),
    draft: !!d,
    size: d ? { width: d.width, height: d.height } : { width, height },
    scale: d ? d.scale : 1,
    repeats: repeatsOf(project, dir, opts),
  };
  if (!info.audio && project.audio?.length) job.warnings.push(`a trilha sonora não vai no ${format.toUpperCase()} (exporte o áudio à parte)`);
  jobs.set(job.id, job);
  return job;
}

/** Runs the export: headless page renders each frame with renderFrame and posts raw RGBA to ffmpeg. */
export async function runJob(job: Job, baseUrl: string): Promise<void> {
  try {
    const ff = ffmpegAvailable();
    if (!ff.ok) throw new Error(ffmpegMissingMessage(job.dir));
    const { fps } = job.project.settings;
    const { width, height } = job.size;
    fs.mkdirSync(path.dirname(job.outPath), { recursive: true });
    diskPreflight(job.outPath, renderNeedBytes(estimateRenderBytes(job.format, { width, height, fps, durationSec: job.project.settings.durationSec, gif: job.gif, draft: job.draft })));
    const info = FORMAT_INFO[job.format];
    // png: frames go to a folder, zipped (or renamed) at the end; the rest: one partial file
    const sequence = job.format === 'png';
    const partial = sequence ? `${job.outPath}.partial` : `${job.outPath}.partial${info.ext === '.zip' ? '.mp4' : info.ext}`;
    job.partial = partial;
    if (sequence) {
      fs.rmSync(partial, { recursive: true, force: true });
      fs.mkdirSync(partial, { recursive: true });
    }
    // soundtrack (project.audio): extra inputs + a mix filter; null keeps the command exactly as without audio
    job.envDir = `${job.outPath}.mix`;
    let mix = audioMix(job.project, job.dir, probeDuration, (w) => job.warnings.push(w), {
      peak: sfxPeak(job.dir), envDir: job.envDir, activeRegion: soundingRegion(job.dir),
    });
    // a broken audio file would make ffmpeg quit at once: say which one before rendering anything
    for (const file of mix?.files ?? []) {
      const problem = audioFileProblem(file);
      if (problem) throw new Error(`ffmpeg não conseguiu ler o áudio: ${problem}`);
    }
    if (mix?.envelopes.length) {
      fs.mkdirSync(job.envDir, { recursive: true });
      for (const e of mix.envelopes) fs.writeFileSync(e.file, Buffer.from(e.data.buffer, e.data.byteOffset, e.data.byteLength));
    }
    if (mix && info.audio && job.project.settings.loudness != null) mix = normalizeLoudness(job, mix, job.project.settings.loudness);
    const settings = { width, height, fps, durationSec: job.project.settings.durationSec, transparent: job.transparent, gif: job.gif, draft: job.draft };
    job.ffmpeg = spawn('ffmpeg', ffmpegArgs(job.format, settings, info.audio ? mix : null, sequence ? path.join(partial, 'frame_%05d.png') : partial));
    job.ffmpeg.stderr.on('data', (d) => (job.ffmpegLog += d.toString()));
    const ffExit = new Promise<number>((res) => job.ffmpeg!.on('close', (code) => res(code ?? -1)));
    // ffmpeg quitting early closes its stdin: report its log instead of crashing on EPIPE/EOF
    job.ffmpeg.stdin.on('error', () => undefined);
    void ffExit.then((code) => {
      if (job.state === 'starting' || job.state === 'rendering') job.finish?.(new Error(ffmpegFailure(code, job.ffmpegLog, mix?.files)));
    });

    const finished = new Promise<void>((resolve, reject) => {
      job.finish = (err) => (err ? reject(err) : resolve());
    });
    finished.catch(() => undefined); // handled when awaited below

    job.browser = await launchBrowser();
    // one page per worker, each in its own context (separate renderer process → real parallelism)
    // pages only draw the frames that are not repeated
    const workers = Math.max(1, Math.min(job.concurrency, job.total - job.repeats.size));
    job.workers = workers;
    advance(job, 'rendering');
    const stopWatch = watchStall(
      () => job.frame,
      job.stallSec * 1000,
      () => job.finish?.(new Error(`travou: nenhum quadro novo em ${job.stallSec} s (parou no quadro ${job.frame}/${job.total})`)),
    );
    try {
      await Promise.all(
        Array.from({ length: workers }, async (_, k) => {
          const context = await job.browser!.newContext({ viewport: { width: 640, height: 360 } });
          const page = await context.newPage();
          page.on('pageerror', (e) => {
            if (e.stack?.includes('@vite/client')) return; // dev-server noise, not a render failure
            job.finish?.(new Error(`Erro na página de render: ${e.message}`));
          });
          await page.goto(`${baseUrl}/render.html?job=${job.id}&worker=${k}&workers=${workers}`);
        }),
      );
      await finished;
    } finally {
      stopWatch();
    }

    advance(job, 'encoding');
    await job.browser.close().catch(() => undefined);
    job.browser = undefined;
    job.ffmpeg.stdin.end();
    const code = await ffExit;
    if (isOver(job)) throw new Error(job.state); // cancelled while encoding: no MP4
    if (code !== 0) throw new Error(ffmpegFailure(code, job.ffmpegLog, mix?.files));
    if (sequence) {
      const written = fs.readdirSync(partial).filter((f) => f.endsWith('.png')).length;
      const want = outputFrameCount(job.format, settings);
      if (written !== want) throw new Error(`sequência PNG incompleta: ${written}/${want} quadros`);
      if (job.outPath.toLowerCase().endsWith('.zip')) {
        const zip = new AdmZip();
        zip.addLocalFolder(partial);
        zip.writeZip(`${job.outPath}.partial.zip`);
        fs.rmSync(partial, { recursive: true, force: true });
        job.partial = `${job.outPath}.partial.zip`;
        fs.renameSync(job.partial, job.outPath);
      } else {
        fs.rmSync(job.outPath, { recursive: true, force: true });
        fs.renameSync(partial, job.outPath);
      }
    } else fs.renameSync(partial, job.outPath);
    if (job.loudness) job.loudness.after = measureFileLoudness(job.outPath, job.loudness.target);
    if (job.envDir) fs.rmSync(job.envDir, { recursive: true, force: true });
    advance(job, 'done');
    job.endedAt = Date.now();
  } catch (e) {
    if (job.state !== 'cancelled') {
      job.state = 'error';
      job.error = (e as Error).message;
      job.errorCode = (e as NodeJS.ErrnoException).code;
      job.failure = classifyRenderFailure({ message: job.error, code: job.errorCode, log: job.ffmpegLog });
    }
    job.endedAt = Date.now();
    await cleanup(job);
  }
}

const isOver = (job: Job) => job.state === 'cancelled' || job.state === 'error';

/** ducking: where a voice/sfx file sounds, from its saved analysis (else analyzed now); unknown → the whole clip */
function soundingRegion(dir: string) {
  return (file: string, asset: { relativePath: string }): [number, number] | null => {
    try {
      return activeRegion((readAnalysis(dir, asset) ?? analyzeFile(file)).envelope);
    } catch {
      return [0, Number.MAX_VALUE];
    }
  };
}

/** alignPeak: the loudest moment of an sfx file from its saved analysis (motionlabs audio analyze), else analyzed now. */
function sfxPeak(dir: string) {
  return (file: string, asset: { relativePath: string }, from: number): number | null => {
    try {
      return peakTime((readAnalysis(dir, asset) ?? analyzeFile(file)).envelope, from);
    } catch {
      return null;
    }
  };
}

/**
 * settings.loudness, first pass: measure the mix alone (loudnorm print_format=json, before any frame is rendered);
 * the second pass rides along in the export (linear gain from the measured values). Silence or a failed measure
 * leaves the mix as is, with a warning.
 */
function normalizeLoudness(job: Job, mix: AudioMix, target: number): AudioMix {
  const r = spawnSync('ffmpeg', loudnessMeasureArgs(mix, job.project.settings.durationSec, target), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const m = parseLoudnorm(String(r.stderr ?? ''));
  if (!m || m.input_i < -70) {
    job.warnings.push(`loudness ${target} LUFS: não consegui medir a mixagem${m ? ' (silêncio)' : ''}: o áudio saiu sem normalizar`);
    return mix;
  }
  job.loudness = { target, before: m.input_i, after: null };
  return withLoudnorm(mix, target, m);
}

/** integrated loudness (LUFS) of an exported file, or null when it cannot be measured */
function measureFileLoudness(file: string, target: number): number | null {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', `loudnorm=I=${target}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return parseLoudnorm(String(r.stderr ?? ''))?.input_i ?? null;
}

/** Moves the job forward unless it was cancelled/failed meanwhile (a cancel must never be overwritten). */
function advance(job: Job, state: JobState) {
  if (isOver(job)) throw new Error(job.state);
  job.state = state;
}

/** What went wrong with ffmpeg, naming the audio file when its log points at one. */
function ffmpegFailure(code: number, log: string, files: string[] = []): string {
  const tail = log.trim().slice(-800) || 'sem log';
  const bad = files.find((f) => log.includes(f) || log.includes(path.basename(f)));
  return bad ? `ffmpeg não conseguiu ler o áudio ${path.basename(bad)}: ${tail}` : `ffmpeg falhou (código ${code}): ${tail}`;
}

/** Closes the browser, stops ffmpeg and removes the partial file. Never throws. */
async function cleanup(job: Job) {
  try {
    await job.browser?.close().catch(() => undefined);
    job.browser = undefined;
    const ff = job.ffmpeg;
    if (ff && ff.exitCode === null && ff.signalCode === null) {
      const exited = new Promise<void>((res) => ff.once('close', () => res()));
      ff.stdin.destroy();
      ff.kill('SIGKILL');
      await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
    }
    const partial = job.partial ?? `${job.outPath}.partial.mp4`;
    // Windows may keep the file locked for a while after ffmpeg is killed
    for (let i = 0; i < 25 && fs.existsSync(partial); i++) {
      try {
        fs.rmSync(partial, { force: true, recursive: true });
      } catch {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  } catch (err) {
    console.error('export cleanup failed:', err);
  }
  // after ffmpeg is gone (Windows keeps its inputs locked while it runs)
  if (job.envDir) fs.rm(job.envDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }, () => undefined);
}

export function frameBytes(job: Job) {
  return frameSize(job.format, job.size.width, job.size.height);
}

/**
 * Receives frame `index` from any render page: frames that arrive early wait in `pending`; frames are written to
 * ffmpeg strictly in order and each one is acked (to the page that sent it) only once written — so a fast page
 * can be at most its in-flight window ahead, and memory stays bounded.
 */
export function acceptFrame(job: Job, index: number, data: Buffer, ack: () => void, fail: (e: Error) => void): void {
  if (job.state === 'cancelled' || job.state === 'error') return fail(new Error(job.state));
  if (!Number.isInteger(index) || index < job.frame || index >= job.total || job.pending.has(index))
    return fail(new Error(`frame inválido ou repetido: ${index}`));
  if (job.repeats.has(index)) return fail(new Error(`quadro repetido não devia vir da página: ${index}`));
  job.pending.set(index, { data, ack });
  job.writing = job.writing.then(async () => {
    // in order: a frame a page sent, or — for a repeated index — the one written just before
    for (;;) {
      const sent = job.pending.get(job.frame);
      const again = !sent && job.repeats.has(job.frame) && job.last ? job.last : undefined;
      const data = sent?.data ?? again;
      if (!data) break;
      job.pending.delete(job.frame);
      try {
        await writeFrame(job, job.frame, data);
      } catch (e) {
        job.pending.clear();
        return fail(e as Error);
      }
      job.last = data;
      sent?.ack();
    }
    if (job.frame === job.total) job.finish?.();
  });
}

/** Receives one frame of raw yuv420p bytes, in order. */
export async function writeFrame(job: Job, index: number, data: Buffer): Promise<void> {
  if (job.state === 'cancelled' || job.state === 'error') throw new Error(job.state);
  if (index !== job.frame) throw new Error(`frame fora de ordem: esperado ${job.frame}, recebido ${index}`);
  if (data.length !== frameBytes(job)) throw new Error(`tamanho de frame inválido: ${data.length}`);
  const ff = job.ffmpeg!;
  if (ff.exitCode !== null || ff.stdin.destroyed) throw new Error(ffmpegFailure(ff.exitCode ?? -1, job.ffmpegLog));
  const stdin = ff.stdin;
  // a dead ffmpeg never drains: also wake up on close
  if (!stdin.write(data))
    await new Promise<void>((res) => {
      const done = () => {
        stdin.off('drain', done);
        ff.off('close', done);
        res();
      };
      stdin.once('drain', done);
      ff.once('close', done);
    });
  job.frame = index + 1;
}

export function cancelJob(job: Job) {
  if (job.state === 'done' || job.state === 'error' || job.state === 'cancelled') return;
  const encoding = job.state === 'encoding';
  job.state = 'cancelled';
  job.endedAt = Date.now();
  job.finish?.(new Error('cancelled'));
  // while encoding nothing waits on `finish`: stop ffmpeg so runJob returns (and removes the partial file)
  if (encoding) job.ffmpeg?.kill('SIGKILL');
}
