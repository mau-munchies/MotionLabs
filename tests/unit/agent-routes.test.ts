import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerAgentRoutes } from '../../server/agent';
import { ConflictError } from '../../src/node/io';

// cena "__corrida__": alguém grava entre a leitura e a gravação do desfazer mudança (writeProject recusa com ConflictError)
vi.mock('../../src/node/history', async (orig) => {
  const h = await orig<typeof import('../../src/node/history')>();
  return {
    ...h,
    revertLayerChange: (dir: string, ids: string[], t: { sceneId: string; layerId: string }) => {
      if (t.sceneId === '__corrida__') throw new ConflictError('v1', 'v2', null);
      return h.revertLayerChange(dir, ids, t);
    },
  };
});
import { createProject, readProject, writeProject } from '../../src/node';
import { annotateEntry, listHistory, snapshotBeforeWrite } from '../../src/node/history';
import type { Layer, Project } from '../../src/model/schema';
import { layer as sdkLayer, project, scene } from '../../src/sdk';

let server: Server;
let base = '';
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerAgentRoutes(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tmpProject(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-agent-routes-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Original' });
  const p = project({
    name: 'Original',
    aspect: '9:16',
    scenes: [
      scene('Cena 1', 6, [
        sdkLayer.rect({ id: 'L1', name: 'Título', x: 0, y: 0, width: 100, height: 100, start: 0, duration: 4 }),
        sdkLayer.rect({ id: 'L2', name: 'Fundo', x: 0, y: 0, width: 200, height: 200, start: 0, duration: 4 }),
      ]),
    ],
  });
  p.scenes[0].id = 's1';
  writeProject(dir, p);
  return dir;
}
const layerOf = (p: Project, id: string): Layer => p.scenes[0].layers.find((l) => l.id === id)!;
function agentWrite(dir: string, fn: (p: Project) => void, ms: number): string {
  const id = snapshotBeforeWrite(dir, 'project_write', ms, 'agente')!;
  const c = structuredClone(readProject(dir));
  fn(c);
  writeProject(dir, c);
  annotateEntry(dir, id);
  return id;
}
const t0 = Date.now() - 60_000;

const get = async (url: string) => fetch(`${base}${url}`);
const post = async (url: string, body: unknown) =>
  fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const q = (dir: string) => `dir=${encodeURIComponent(dir)}`;

describe('rotas do agente no Studio', () => {
  it('sessions devolve a lista', async () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    const res = await get(`/api/agent/sessions?${q(dir)}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sessions: { n: number; ids: string[] }[] };
    expect(body.sessions).toHaveLength(1);
    expect(body.sessions[0]).toMatchObject({ n: 1, ids: [id] });
  });

  it('sessions sem dir: 400', async () => {
    expect((await get('/api/agent/sessions')).status).toBe(400);
  });

  it('revert-change: sucesso devolve ok, projeto e undoId', async () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; layerOf(p, 'L2').opacity = 0.5; }, t0);
    const res = await post('/api/history/revert-change', { dir, ids: [id], sceneId: 's1', layerId: 'L1' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; dir: string; project: Project; undoId: string };
    expect(body).toMatchObject({ ok: true, undoId: listHistory(dir)[0].id });
    expect(layerOf(body.project, 'L1').x).toBe(0);
    expect(layerOf(readProject(dir), 'L2').opacity).toBe(0.5);
    expect(listHistory(dir)[0].author).toBe('humano');
  });

  it('revert-change: conflito devolve 200 ok:false kind conflict com hint', async () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    writeProject(dir, (() => { const c = structuredClone(readProject(dir)); layerOf(c, 'L1').x = 99; return c; })());
    const res = await post('/api/history/revert-change', { dir, ids: [id], sceneId: 's1', layerId: 'L1' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: false, kind: 'conflict', reason: expect.stringContaining('a camada mudou depois da rodada'), hint: expect.stringContaining('Voltar até aqui') });
    expect(layerOf(readProject(dir), 'L1').x).toBe(99);
  });

  it('revert-change: parâmetros faltando ou ponto inexistente: 400', async () => {
    const dir = tmpProject();
    expect((await post('/api/history/revert-change', { dir, ids: 'x', sceneId: 's1', layerId: 'L1' })).status).toBe(400);
    const res = await post('/api/history/revert-change', { dir, ids: ['1800000000000-0'], sceneId: 's1', layerId: 'L1' });
    expect(res.status).toBe(400);
    expect(await res.json()).toHaveProperty('error');
  });

  it('undo-round: grava ponto humano e devolve o projeto', async () => {
    const dir = tmpProject();
    agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    const res = await post('/api/history/undo-round', { dir });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; project: Project; undoId: string };
    expect(body.ok).toBe(true);
    expect(layerOf(body.project, 'L1').x).toBe(0);
    expect(listHistory(dir)[0]).toMatchObject({ author: 'humano', id: body.undoId });
  });

  it('undo-round: alguém mexeu depois = 200 ok:false conflict; com force desfaz', async () => {
    const dir = tmpProject();
    agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    writeProject(dir, (() => { const c = structuredClone(readProject(dir)); layerOf(c, 'L2').x = 5; return c; })());
    const res = await post('/api/history/undo-round', { dir });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: false, kind: 'conflict', hint: 'desfazer mesmo assim apaga o que mudou depois da rodada' });
    const forced = await post('/api/history/undo-round', { dir, force: true });
    expect(await forced.json()).toMatchObject({ ok: true });
    expect(layerOf(readProject(dir), 'L1').x).toBe(0);
  });

  it('revert-change: corrida na gravação (ConflictError) tem a dica própria, não a do desfazer rodada', async () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    const res = await post('/api/history/revert-change', { dir, ids: [id], sceneId: '__corrida__', layerId: 'L1' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; kind: string; hint: string };
    expect(body).toMatchObject({ ok: false, kind: 'conflict' });
    expect(body.hint).toBe('o projeto mudou — tente de novo ou use Voltar até aqui');
  });

  it('undo-round com os ids da sessão: depois de um "Desfazer mudança" do humano mira a sessão do agente', async () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; layerOf(p, 'L2').x = 7; }, t0);
    expect(await (await post('/api/history/revert-change', { dir, ids: [id], sceneId: 's1', layerId: 'L1' })).json()).toMatchObject({ ok: true });
    const res = await post('/api/history/undo-round', { dir, ids: [id] });
    expect(await res.json()).toMatchObject({ ok: false, kind: 'conflict' });
    expect(layerOf(readProject(dir), 'L2').x).toBe(7);
    const forced = await post('/api/history/undo-round', { dir, ids: [id], force: true });
    expect(await forced.json()).toMatchObject({ ok: true });
    const p = readProject(dir);
    expect([layerOf(p, 'L1').x, layerOf(p, 'L2').x]).toEqual([0, 0]);
  });

  it('undo-round com os ids de uma sessão partida em duas rodadas: volta ao primeiro ponto', async () => {
    const dir = tmpProject();
    const a = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0 - 600_000);
    const b = agentWrite(dir, (p) => { layerOf(p, 'L2').x = 9; }, t0);
    const res = await post('/api/history/undo-round', { dir, ids: [a, b] });
    expect(await res.json()).toMatchObject({ ok: true });
    const p = readProject(dir);
    expect([layerOf(p, 'L1').x, layerOf(p, 'L2').x]).toEqual([0, 0]);
  });

  it('undo-round: ids que não são lista de textos = 400', async () => {
    const dir = tmpProject();
    agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    expect((await post('/api/history/undo-round', { dir, ids: 'x' })).status).toBe(400);
    expect((await post('/api/history/undo-round', { dir, ids: [] })).status).toBe(400);
  });

  it('undo-round: histórico vazio = 400', async () => {
    const res = await post('/api/history/undo-round', { dir: tmpProject() });
    expect(res.status).toBe(400);
  });

  it('history/project: devolve o projeto do ponto; id inexistente = 404', async () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0);
    const ok = await get(`/api/history/project?${q(dir)}&id=${id}`);
    expect(ok.status).toBe(200);
    expect(layerOf(((await ok.json()) as { project: Project }).project, 'L1').x).toBe(0);
    const missing = await get(`/api/history/project?${q(dir)}&id=1800000000000-0`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toHaveProperty('error');
    expect((await get(`/api/history/project?${q(dir)}`)).status).toBe(400);
  });
});
