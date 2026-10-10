import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { addRequests, MAX_REQUESTS, readRequests, requestImagePath, writeSelection, type NewRequest } from '../src/node/requests';
import { captureFrame, type CaptureOverlay } from './capture';
import { HttpError, isReadOnlyTemplate } from './files';

type Handler = (req: Request, res: Response) => unknown | Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

/** Só pastas de projeto que existem (a rota não cria projetos). */
function projectDir(v: unknown): string {
  if (typeof v !== 'string' || !v) throw new HttpError(400, 'Parâmetro ausente: dir');
  const dir = path.resolve(v);
  if (!fs.existsSync(path.join(dir, 'project.json'))) throw new HttpError(400, 'Salve o projeto antes (a pasta não tem project.json)');
  return dir;
}

/**
 * Pedidos do humano ao agente e a seleção dele, em `<projeto>/.motionlabs/`:
 *   GET  /api/requests?dir=      → { requests }  (o painel do Studio relê)
 *   POST /api/requests/send      → { dir, project, items } grava requests.json + um PNG por pedido
 *   POST /api/selection          → { dir, selection } grava selection.json
 */
export function registerRequestRoutes(app: Express, opts: { baseUrl: () => string }) {
  app.get('/api/requests', h((req, res) => {
    res.json({ requests: readRequests(projectDir(req.query.dir)) });
  }));

  app.post('/api/requests/send', h(async (req, res) => {
    const dir = projectDir(req.body?.dir);
    // ready-made templates are read-only (they live in the package/repo): the requests go with a saved copy
    if (isReadOnlyTemplate(dir)) throw new HttpError(400, 'Modelos prontos são somente leitura: salve uma cópia (Salvar como) antes de enviar pedidos ao agente');
    const items = req.body?.items as NewRequest[] | undefined;
    if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Nenhum pedido para enviar');
    if (items.length > MAX_REQUESTS) throw new HttpError(400, `No máximo ${MAX_REQUESTS} pedidos por envio`);
    for (const [i, it] of items.entries()) {
      if (!it.text?.trim()) throw new HttpError(400, `O pedido ${i + 1} está sem texto`);
      if (typeof it.time !== 'number' || !Number.isFinite(it.time)) throw new HttpError(400, `O pedido ${i + 1} está sem tempo`);
    }
    // requests.json first (it settles the ids), then one PNG per request, named after its id
    const added = addRequests(dir, items, { images: true });
    for (const [i, r] of added.entries()) {
      const overlay: CaptureOverlay = { kind: r.kind, shape: r.shape, points: r.points, n: i + 1 };
      const out = requestImagePath(dir, r.id);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await captureFrame(opts.baseUrl(), req.body.project, dir, r.time, { overlay, outPath: out });
    }
    const all = readRequests(dir);
    res.json({ requests: all, sent: added.map((a) => a.id), dir });
  }));

  app.post('/api/selection', h((req, res) => {
    const dir = projectDir(req.body?.dir);
    // a template stays untouched: no selection file inside it
    if (isReadOnlyTemplate(dir)) return void res.json({ skipped: true });
    const s = req.body?.selection ?? {};
    const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []);
    res.json(writeSelection(dir, {
      project: String(s.project ?? ''),
      sceneId: typeof s.sceneId === 'string' ? s.sceneId : undefined,
      sceneName: typeof s.sceneName === 'string' ? s.sceneName : undefined,
      time: Number.isFinite(s.time) ? s.time : 0,
      layerIds: strs(s.layerIds),
      layerNames: strs(s.layerNames),
    }));
  }));
}
