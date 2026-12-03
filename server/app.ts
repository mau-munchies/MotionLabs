import { captureFrame } from './capture';
import { registerMediaRoutes } from './media';
import { registerBrandRoutes } from './brands';
import { registerRequestRoutes } from './requests';
import { registerReviewRoutes } from './review';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocketServer } from 'ws';
import { cancelJob, createJob, ffmpegAvailable, getJob, publicJob, runJob, acceptFrame, repeatRuns } from './exporter';
import { FORMAT_INFO, isExportFormat, type ExportFormat } from './formats';
import { randomUUID } from 'node:crypto';
import { readLottieFile } from '../src/node/dotLottie';
import { lottieToScene } from '../src/node/lottieImport';
import { exportProjectLottie } from '../src/node/lottieExport';
import { normalizeProject } from '../src/model/project';
import { AssetSchema, parseProject, type Asset } from '../src/model/schema';
import { probeVideo, VIDEO_EXTENSIONS, videoFrameFile } from '../src/node/video';
import { PREVIEW_DIR } from '../src/catalog/preview';
import { buildInfo } from './buildInfo';
import { registerAgentRoutes } from './agent';
import { registerWatch } from './watch';
import { crossSiteGuard } from './csrf';
import {
  copyAssets,
  exportsDir,
  HttpError,
  listProjects,
  listTemplates,
  newStagingDir,
  projectsDir,
  projectDirFor,
  readProject,
  resolveInside,
  ROOT_DIR,
  UPLOAD_LIMIT,
  isReadOnlyTemplate,
  cleanStaging,
  safeName,
  storeAsset,
  unzipProject,
  writeProject,
  zipProject,
} from './files';

type Handler = (req: Request, res: Response) => unknown | Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

const str = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v) throw new HttpError(400, `Parâmetro ausente: ${name}`);
  return v;
};

export async function createApp(opts: { baseUrl: () => string; httpServer: Server; hmr: boolean; /** built render page dir (engine): served statically, no Vite */ prebuilt?: string | null }) {
  const app = express();
  // unsaved working copies older than 3 days (one per template opened) are dropped at startup (QA P3-81)
  try {
    cleanStaging(3);
  } catch {
    /* best effort */
  }
  // DNS rebinding: a web page that resolves its own domain to 127.0.0.1 would otherwise be "same origin" with the
  // studio and could open/save projects anywhere on disk. Only loopback Host names on our own port are served.
  app.use((req, res, next) => {
    const port = new URL(opts.baseUrl()).port;
    const host = String(req.headers.host ?? '').toLowerCase();
    if (['127.0.0.1', 'localhost', '[::1]'].some((h) => host === `${h}:${port}`)) return next();
    res.status(403).type('text/plain').send('Host não permitido');
  });
  // CSRF: POST/PUT/DELETE de outro site (Sec-Fetch-Site cross-site, ou Origin que não é o Studio) não chega às rotas
  app.use('/api', crossSiteGuard(opts.baseUrl));
  const raw = express.raw({ type: '*/*', limit: UPLOAD_LIMIT });
  app.use('/api', express.json({ limit: '100mb' }));

  app.get('/api/config', (_req, res) => {
    // catalogPreviewDir: the WebP previews of the motion library ("Novo projeto" shows them through /api/file)
    // build: which Motionlabs this server is running (version, and branch/commit in a git checkout) — shown in the top bar
    res.json({ projectsDir: projectsDir(), exportsDir: exportsDir(), ffmpeg: ffmpegAvailable(), catalogPreviewDir: PREVIEW_DIR, build: buildInfo() });
  });

  app.post('/api/workdir', h((req, res) => {
    const dir = newStagingDir();
    // a template opened in the editor works on a COPY of its assets: importing before "Salvar como" must never write
    // into examples/projects (that polluted the template for everyone)
    const from = typeof req.body?.from === 'string' ? path.resolve(req.body.from) : null;
    // only a ready-made project can seed a working copy (QA P3-83)
    if (from && !isReadOnlyTemplate(from)) throw new HttpError(400, 'Cópia de trabalho só a partir de um modelo pronto');
    if (from) {
      const src = path.join(from, 'assets');
      if (fs.existsSync(src)) fs.cpSync(src, path.join(dir, 'assets'), { recursive: true, filter: (p) => !/[\\/]\.cache([\\/]|$)/.test(p) });
    }
    res.json({ dir });
  }));

  app.post('/api/assets', raw, h((req, res) => {
    const dir = str(req.query.dir, 'dir');
    // ready-made templates and feature demos are read-only (QA P2-32/P3-83): the editor imports into a working copy
    if (isReadOnlyTemplate(dir)) throw new HttpError(400, 'Modelos prontos são somente leitura: salve uma cópia (Salvar como) antes de importar arquivos');
    // a project folder that does not exist is the caller's mistake, not a server error (QA P3-82)
    if (!fs.existsSync(path.resolve(dir))) throw new HttpError(400, 'Pasta do projeto não encontrada');
    const name = str(req.query.name, 'name');
    res.json(storeAsset(dir, name, req.body as Buffer));
  }));

  app.get('/api/file', h((req, res) => {
    const full = resolveInside(str(req.query.dir, 'dir'), str(req.query.rel, 'rel'));
    if (!fs.existsSync(full)) throw new HttpError(404, 'Arquivo não encontrado');
    res.sendFile(full, { headers: { 'Cache-Control': 'no-cache' } });
  }));

  // one frame of a video asset's frame cache, named by asset id (never a path); extracts the cache on first use
  app.get('/api/video-frame', h(async (req, res) => {
    const dir = path.resolve(str(req.query.dir, 'dir'));
    const asset = videoAssets(dir).get(str(req.query.asset, 'asset')) ?? unsavedVideo(dir, String(req.query.h ?? ''));
    if (!asset) throw new HttpError(404, `vídeo inexistente: ${String(req.query.asset)}`);
    const file = await videoFrameFile(dir, asset, Number(req.query.i));
    // the URL carries the asset hash: a frame never changes
    // dotfiles: the cache lives under .cache/ (the path is built here from the hash, never taken from the request)
    res.sendFile(file, { dotfiles: 'allow', headers: { 'Cache-Control': 'private, max-age=31536000, immutable' } });
  }));

  // ready-made projects for "Novo projeto" (examples/projects and the *-demo projects)
  app.get('/api/templates', (_req, res) => {
    res.json(listTemplates());
  });

  app.get('/api/projects', (_req, res) => {
    res.json(listProjects());
  });

  app.post('/api/project/open', h((req, res) => {
    const dir = path.resolve(str(req.body.dir, 'dir'));
    res.json({ dir, project: readProject(dir) });
  }));

  app.post('/api/project/save', h((req, res) => {
    const dir = path.resolve(str(req.body.dir, 'dir'));
    writeProject(dir, req.body.project);
    res.json({ dir });
  }));

  app.post('/api/project/save-as', h((req, res) => {
    const name = str(req.body.name, 'name');
    const fromDir = req.body.fromDir as string | null;
    const dir = req.body.dir ? path.resolve(req.body.dir) : projectDirFor(name);
    if (fs.existsSync(path.join(dir, 'project.json')) && !req.body.overwrite) {
      throw new HttpError(409, `Já existe um projeto em ${dir}`);
    }
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    if (fromDir) copyAssets(fromDir, dir, req.body.project);
    writeProject(dir, req.body.project);
    res.json({ dir });
  }));

  app.get('/api/project/zip', h((req, res) => {
    const dir = str(req.query.dir, 'dir');
    const buf = zipProject(dir);
    const name = path.basename(dir).replace(/\.motion$/, '');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName(name)}.zip"`);
    res.send(buf);
  }));

  app.post('/api/project/import-zip', raw, h((req, res) => {
    const name = safeName(str(req.query.name, 'name').replace(/\.zip$/i, ''));
    const dir = unzipProject(req.body as Buffer, name);
    res.json({ dir, project: readProject(dir) });
  }));

  // o Studio acompanha o project.json aberto (agente gravou por fora → recarrega) + pontos de restauração (/api/history)
  registerWatch(app, opts.httpServer, (host) => {
    const port = new URL(opts.baseUrl()).port;
    return ['127.0.0.1', 'localhost', '[::1]'].some((n) => host === `${n}:${port}`);
  });
  // aba Agente: sessões, prévia de um ponto, desfazer uma mudança e a rodada
  registerAgentRoutes(app);

  // ---------- Lottie: import a .json/.lottie into the editor, export the editor's project ----------
  app.post('/api/lottie/import', raw, h((req, res) => {
    const name = str(req.query.name, 'name');
    const width = Number(req.query.width) || 1080;
    const height = Number(req.query.height) || 1920;
    let file: ReturnType<typeof readLottieFile>;
    try {
      file = readLottieFile(req.body as Buffer);
    } catch (e) {
      throw new HttpError(400, `${name}: ${(e as Error).message}`);
    }
    // fitted and centered in the project frame; ids with a fresh prefix so a second import never collides
    const r = lottieToScene(file.json, { fit: { width, height }, center: true, idPrefix: `lt${randomUUID().slice(0, 6)}_`, name: file.name });
    res.json({ name: file.name, scene: r.scene, comps: r.comps, warnings: [...file.warnings, ...r.warnings] });
  }));
  const lottieFiles = new Map<string, string>();
  const LOTTIE_KINDS: Record<string, string> = { json: '.json', zip: '.zip', lottie: '.lottie' };
  app.post('/api/lottie/export', h((req, res) => {
    const dir = str(req.body.dir, 'dir');
    const kind = String(req.body.kind ?? 'json');
    if (!LOTTIE_KINDS[kind]) throw new HttpError(400, `kind desconhecido: ${kind} (use json, zip ou lottie)`);
    const project = parseProject(req.body.project);
    normalizeProject(project);
    const outPath = path.join(exportsDir(), `${safeName(project.name || 'animacao')}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}${LOTTIE_KINDS[kind]}`);
    const r = exportProjectLottie(project, dir, outPath);
    const id = randomUUID();
    lottieFiles.set(id, r.outPath);
    res.json({ id, ...r });
  }));
  app.get('/api/lottie/:id/download', h((req, res) => {
    const file = lottieFiles.get(String(req.params.id));
    if (!file || !fs.existsSync(file)) throw new HttpError(404, 'Lottie não encontrado (exporte de novo)');
    res.download(file);
  }));

  // Single frames use the same loaded export page; no preview overlays or draft scaling.
  const captures = new Map<string, string>();
  app.post('/api/capture', h(async (req, res) => {
    const result = await captureFrame(opts.baseUrl(), req.body.project, str(req.body.dir, 'dir'), req.body.time);
    captures.set(result.id, result.outPath);
    res.json(result);
  }));
  app.get('/api/captures/:id', h((req, res) => {
    const file = captures.get(String(req.params.id));
    if (!file || !fs.existsSync(file)) throw new HttpError(404, 'Captura não encontrada');
    res.type('png').sendFile(file);
  }));
  // pedidos do humano ao agente + a seleção dele (.motionlabs/ do projeto)
  registerRequestRoutes(app, { baseUrl: opts.baseUrl });
  registerReviewRoutes(app);
  registerMediaRoutes(app);
  registerBrandRoutes(app);

  // ---------- export ----------
  app.post('/api/export', h((req, res) => {
    const dir = str(req.body.dir, 'dir');
    const project = req.body.project;
    const outPath = req.body.outPath
      ? path.resolve(req.body.outPath)
      : path.join(exportsDir(), `${safeName(project?.name ?? 'video')}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}${FORMAT_INFO[isExportFormat(req.body.format) ? (req.body.format as ExportFormat) : 'mp4'].ext}`);
    const format = req.body.format ?? 'mp4';
    const job = createJob(project, dir, outPath, { format, transparent: !!req.body.transparent, gif: req.body.gif, dedup: req.body.dedup !== false, draft: req.body.draft === true });
    runJob(job, opts.baseUrl()).catch((e) => console.error('export failed:', e));
    res.json(publicJob(job));
  }));

  const jobOr404 = (id: string) => {
    const job = getJob(id);
    if (!job) throw new HttpError(404, 'Export não encontrado');
    return job;
  };

  app.get('/api/jobs/:id', h((req, res) => res.json(publicJob(jobOr404(String(req.params.id))))));
  app.post('/api/jobs/:id/cancel', h((req, res) => {
    const job = jobOr404(String(req.params.id));
    cancelJob(job);
    res.json(publicJob(job));
  }));
  app.get('/api/jobs/:id/input', h((req, res) => {
    const job = jobOr404(String(req.params.id));
    // pixels: what the page sends per frame; transparent: skip the background (alpha formats, png with alpha)
    // repeats: frame ranges identical to the previous one — the page skips them (the server writes the previous frame again)
    // width/height/scale: the size of the frames to send (a draft is smaller than the project: renderFrame draws at that scale)
    res.json({ project: job.project, dir: job.dir, pixels: FORMAT_INFO[job.format].pixels, transparent: job.transparent, repeats: repeatRuns(job.repeats), width: job.size.width, height: job.size.height, scale: job.scale });
  }));
  app.post('/api/jobs/:id/done', h((req, res) => {
    const job = jobOr404(String(req.params.id));
    if (job.frame !== job.total) job.finish?.(new Error(`Faltaram frames: ${job.frame}/${job.total}`));
    else job.finish?.();
    res.json({ ok: true });
  }));
  app.post('/api/jobs/:id/fail', h((req, res) => {
    const job = jobOr404(String(req.params.id));
    job.finish?.(new Error(String(req.body?.message ?? 'falha no render')));
    res.json({ ok: true });
  }));
  app.get('/api/jobs/:id/download', h((req, res) => {
    const job = jobOr404(String(req.params.id));
    if (job.state !== 'done') throw new HttpError(409, 'Export ainda não terminou');
    res.download(job.outPath);
  }));

  // Frames stream over WebSockets (much faster than fetch for multi-MB bodies), one socket per render page.
  // Binary message = [u32 LE frame index][yuv420p]; text "done" / "fail:<msg>". Each frame is acked with its index
  // once it has been written to ffmpeg (frames from several pages are reordered by acceptFrame).
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 * 1024 });
  opts.httpServer.on('upgrade', (req, socket, head) => {
    const m = req.url?.match(/^\/api\/jobs\/([\w-]+)\/frames/);
    if (!m) return; // e.g. Vite HMR handles its own upgrades
    const job = getJob(m[1]);
    if (!job) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', (e) => console.error('frame channel error:', e.message));
      // one socket per render page: another one means a page reloaded and would resend its frames from the start
      job.sockets++;
      if (job.workers && job.sockets > job.workers) {
        job.finish?.(new Error('uma página de render recarregou no meio do export (um arquivo do motor mudou?) — exporte de novo'));
        ws.close();
        return;
      }
      ws.on('message', (data, isBinary) => {
        if (!isBinary) {
          const text = data.toString();
          // a page is done once all ITS frames were acked; the job finishes when the last frame is written
          if (text === 'done') void job.writing.then(() => job.frame === job.total && job.finish?.());
          else if (text.startsWith('fail:')) job.finish?.(new Error(text.slice(5)));
          return;
        }
        const buf = data as Buffer;
        const index = buf.readUInt32LE(0);
        acceptFrame(
          job,
          index,
          buf.subarray(4),
          () => ws.readyState === ws.OPEN && ws.send(String(index)),
          (e) => {
            if (ws.readyState === ws.OPEN) {
              ws.send(`error:${e.message}`);
              ws.close();
            }
            // a broken frame stream cannot be completed: end the job with the reason instead of waiting forever
            job.finish?.(e);
          },
        );
      });
    });
  });

  // ---------- frontend: the prebuilt render page (headless engine) or Vite in middleware mode ----------
  if (opts.prebuilt) {
    app.use(express.static(opts.prebuilt, { index: 'index.html' }));
    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const status = err instanceof HttpError ? err.status : 500;
      res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
    });
    return { app, vite: null };
  }
  // Vite only for the studio/dev page: the engine serves the prebuilt bundle and never loads it (seconds per process)
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    root: ROOT_DIR,
    configFile: path.join(ROOT_DIR, 'vite.config.ts'),
    // HMR shares the app's HTTP server (no extra port); the CLI renderer disables it entirely
    server: opts.hmr ? { middlewareMode: true, hmr: { server: opts.httpServer } } : { middlewareMode: true, hmr: false, ws: false },
    appType: 'mpa',
    logLevel: 'warn',
  });
  // the export page must never reload mid-job: in the studio (HMR on) serve it without Vite's HMR client
  if (opts.hmr) app.get('/render.html', (_req, res) => void res.type('html').send(fs.readFileSync(path.join(ROOT_DIR, 'render.html'), 'utf8')));
  app.use(vite.middlewares);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : String(err);
    if (status === 500) console.error(err);
    res.status(status).json({ error: message });
  });

  return { app, vite };
}

/** Video assets of a project by id, re-read when project.json changes (a frame request must not re-validate the project). */
const videoAssetCache = new Map<string, { mtime: number; assets: Map<string, Asset> }>();
function videoAssets(dir: string): Map<string, Asset> {
  const file = path.join(dir, 'project.json');
  // a new project in the editor has no project.json yet: its videos are found by hash (unsavedVideo)
  if (!fs.existsSync(file)) return new Map();
  const mtime = fs.statSync(file).mtimeMs;
  const hit = videoAssetCache.get(dir);
  if (hit?.mtime === mtime) return hit.assets;
  const assets = new Map<string, Asset>();
  const list = (JSON.parse(fs.readFileSync(file, 'utf8')) as { assets?: unknown[] }).assets ?? [];
  for (const raw of list) {
    // the schema refuses relativePaths outside assets/ (videoFrameFile also goes through assetFile)
    const r = AssetSchema.safeParse(raw);
    if (r.success && r.data.type === 'video') assets.set(r.data.id, r.data);
  }
  videoAssetCache.set(dir, { mtime, assets });
  return assets;
}

/**
 * A video uploaded by the editor but not saved in project.json yet: found by its content hash (hex only) among the
 * files storeAsset wrote ("assets/<hash12>-<name>.<ext>").
 */
const unsavedCache = new Map<string, Asset>();
function unsavedVideo(dir: string, hash: string): Asset | undefined {
  if (!/^[a-f0-9]{16,128}$/.test(hash)) return undefined;
  const key = `${dir}|${hash}`;
  if (unsavedCache.has(key)) return unsavedCache.get(key);
  const assetsDir = path.join(dir, 'assets');
  const name = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir).find((f) => f.startsWith(`${hash.slice(0, 12)}-`) && VIDEO_EXTENSIONS.includes(path.extname(f).toLowerCase()))
    : undefined;
  if (!name) return undefined;
  const asset: Asset = { id: `as_${hash.slice(0, 10)}`, originalName: name, relativePath: `assets/${name}`, type: 'video', hash, ...probeVideo(path.join(assetsDir, name)) };
  unsavedCache.set(key, asset);
  return asset;
}
