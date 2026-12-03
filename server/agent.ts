// Rotas do Studio para a aba Agente: sessões (atividade + histórico), prévia de um ponto, desfazer uma mudança e desfazer a
// rodada. Quem pede é sempre o humano (o ponto "antes de voltar" / "desfazer mudança" nasce com autor humano).
// Recusa por conflito não é erro de HTTP: volta 200 com `{ ok: false, kind: 'conflict', reason, hint }` e nada é gravado.
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { listSessions } from '../src/node/agentSessions';
import { HistoryConflict, historyProject, revertLayerChange, undoRound } from '../src/node/history';
import { ConflictError, readProject } from '../src/node/io';
import { markOwnWrite } from './watch';

const FORCE_HINT = 'desfazer mesmo assim apaga o que mudou depois da rodada';
/** desfazer mudança: alguém gravou entre a leitura e a gravação (writeProject recusou pela versão) */
const RACE_HINT = 'o projeto mudou — tente de novo ou use Voltar até aqui';

export function registerAgentRoutes(app: Express): void {
  const dirOf = (v: unknown) => (typeof v === 'string' && v ? path.resolve(v) : null);
  const fail = (res: Response, e: unknown, status = 400) => res.status(status).json({ error: e instanceof Error ? e.message : String(e) });

  /**
   * grava (via `run`) e responde: sucesso = projeto novo; recusa por conflito = 200 ok:false (ConflictError ganha
   * `conflictHint`); o resto = 400
   */
  const writing = (res: Response, dir: string, conflictHint: string, run: () => { undoId: string | null }) => {
    try {
      const { undoId } = run();
      markOwnWrite(dir); // o editor recarrega por esta resposta, sem passar pelo aviso de "mudou por fora"
      res.json({ ok: true, dir, project: readProject(dir), undoId });
    } catch (e) {
      if (e instanceof HistoryConflict) return void res.json({ ok: false, kind: 'conflict', reason: e.message, hint: e.hint });
      if (e instanceof ConflictError) return void res.json({ ok: false, kind: 'conflict', reason: e.message, hint: conflictHint });
      fail(res, e);
    }
  };

  app.get('/api/agent/sessions', (req: Request, res: Response) => {
    const dir = dirOf(req.query.dir);
    if (!dir) return fail(res, new Error('Parâmetro ausente: dir'));
    try {
      res.json({ sessions: listSessions(dir) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/history/project', (req: Request, res: Response) => {
    const dir = dirOf(req.query.dir);
    const id = req.query.id;
    if (!dir || typeof id !== 'string' || !id) return fail(res, new Error('Parâmetros: dir, id'));
    const project = historyProject(dir, id);
    if (project === null) return fail(res, new Error(`ponto de restauração não encontrado: ${id}`), 404);
    res.json({ project });
  });

  app.post('/api/history/undo-round', (req: Request, res: Response) => {
    const dir = dirOf(req.body?.dir);
    if (!dir) return fail(res, new Error('Parâmetro ausente: dir'));
    // ids: os pontos da sessão do botão (o cliente da 1.5 sempre manda); sem eles, a rodada mais nova que não é do humano
    const ids: unknown = req.body?.ids;
    if (ids !== undefined && (!Array.isArray(ids) || !ids.length || !ids.every((i) => typeof i === 'string'))) {
      return fail(res, new Error('Parâmetro ids: lista (não vazia) de ids dos pontos da sessão'));
    }
    writing(res, dir, FORCE_HINT, () => undoRound(dir, { force: req.body?.force === true, by: 'humano', ...(ids ? { ids: ids as string[] } : {}) }));
  });

  app.post('/api/history/revert-change', (req: Request, res: Response) => {
    const dir = dirOf(req.body?.dir);
    const { ids, sceneId, layerId } = req.body ?? {};
    if (!dir || !Array.isArray(ids) || !ids.every((i) => typeof i === 'string') || typeof sceneId !== 'string' || typeof layerId !== 'string') {
      return fail(res, new Error('Parâmetros: dir, ids (lista de ids), sceneId, layerId'));
    }
    writing(res, dir, RACE_HINT, () => revertLayerChange(dir, ids, { sceneId, layerId }));
  });
}
