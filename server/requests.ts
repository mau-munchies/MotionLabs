import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { formatSpan } from '../src/model/timeRange';
import { answerQuestion, dismissQuestion, readQuestions } from '../src/node/questions';
import { addRequests, MAX_REQUESTS, readRequests, replyRequests, requestImagePath, requestProblem, writeSelection, type NewRequest } from '../src/node/requests';
import { captureFrame, type CaptureOverlay } from './capture';
import { HttpError, isReadOnlyTemplate } from './files';

/** A faixa do pé do PNG: "1,0–2,0 s" no trecho, "Vão · 0,0–1,0 s" no vão; os outros tipos não levam faixa. */
export function overlayLabel(r: { kind: string; from?: number; to?: number }): string | undefined {
  if (r.from === undefined || r.to === undefined) return undefined;
  const span = formatSpan(r.from, r.to);
  return r.kind === 'range' ? span : r.kind === 'gap' ? `Vão · ${span}` : undefined;
}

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
 *   GET  /api/requests?dir=      → { requests, questions }  (o painel do Studio relê; questions = cartões `aberta`)
 *   POST /api/requests/send      → { dir, project, items } (kind: layer|region|point|range|gap|move) grava requests.json + um PNG por pedido
 *   POST /api/requests/reply     → { dir, id, text } a pessoa responde ao agente (reabre o pedido) → { requests }
 *   POST /api/questions/answer   → { dir, card, answers } responde o cartão → { questions }  (400 se fechado ou inválido)
 *   POST /api/questions/dismiss  → { dir, card } dispensa o cartão → { questions }
 *   POST /api/selection          → { dir, selection } grava selection.json
 */
export function registerRequestRoutes(app: Express, opts: { baseUrl: () => string }) {
  app.get('/api/requests', h((req, res) => {
    const dir = projectDir(req.query.dir);
    res.json({ requests: readRequests(dir), questions: readQuestions(dir, { status: 'aberta' }) });
  }));

  // the person's text only goes into the thread (data), never executed; the module's message is the 400 body
  const guarded = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  };

  app.post('/api/requests/reply', h((req, res) => {
    const dir = projectDir(req.body?.dir);
    if (isReadOnlyTemplate(dir)) throw new HttpError(400, 'Modelos prontos são somente leitura');
    const id = String(req.body?.id ?? '');
    const { missing } = guarded(() => replyRequests(dir, [id], String(req.body?.text ?? ''), 'humano'));
    if (missing.length) throw new HttpError(400, `Pedido ${id} não encontrado`);
    res.json({ requests: readRequests(dir) });
  }));

  app.post('/api/questions/answer', h((req, res) => {
    const dir = projectDir(req.body?.dir);
    guarded(() => answerQuestion(dir, String(req.body?.card ?? ''), req.body?.answers ?? {}));
    res.json({ questions: readQuestions(dir, { status: 'aberta' }) });
  }));

  app.post('/api/questions/dismiss', h((req, res) => {
    const dir = projectDir(req.body?.dir);
    guarded(() => dismissQuestion(dir, String(req.body?.card ?? '')));
    res.json({ questions: readQuestions(dir, { status: 'aberta' }) });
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
      const problem = requestProblem(it);
      if (problem) throw new HttpError(400, `O pedido ${i + 1}: ${problem}`);
    }
    // requests.json first (it settles the ids), then one PNG per request, named after its id
    const added = addRequests(dir, items, { images: true });
    for (const [i, r] of added.entries()) {
      const overlay: CaptureOverlay = { kind: r.kind, shape: r.shape, points: r.points, n: i + 1, label: overlayLabel(r) };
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
