import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, readProject, writeProject } from '../../src/node';
import { appendActivity, type ActivityEvent, type ActivityKind } from '../../src/node/activity';
import { listSessions } from '../../src/node/agentSessions';
import { annotateEntry, listHistory, restoreHistory, revertLayerChange, snapshotBeforeWrite } from '../../src/node/history';
import type { Layer, Project } from '../../src/model/schema';
import { layer as sdkLayer, project, scene } from '../../src/sdk';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** projeto com a cena s1 (L1 Título, L2 Fundo) começando em 0 s */
function tmpProject(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-sessions-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Original' });
  const p = project({
    name: 'Original',
    aspect: '9:16',
    scenes: [
      scene('Cena 1', 6, [
        sdkLayer.rect({ id: 'L1', name: 'Título', x: 0, y: 0, width: 100, height: 100, start: 1, duration: 4 }),
        sdkLayer.rect({ id: 'L2', name: 'Fundo', x: 0, y: 0, width: 200, height: 200, start: 0, duration: 0.5 }),
      ]),
    ],
  });
  p.scenes[0].id = 's1';
  writeProject(dir, p);
  return dir;
}

const layerOf = (p: Project, id: string): Layer => p.scenes[0].layers.find((l) => l.id === id)!;
function mutate(p: Project, fn: (p: Project) => void): Project {
  const c = structuredClone(p);
  fn(c);
  return c;
}

const t0 = Date.now() - 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
let seq = 0;
/** uma chamada de ferramenta: start em `ms`, end 400 ms depois */
function call(dir: string, kind: ActivityKind, ms: number, tool = `tool_${kind}`): void {
  const id = `c${++seq}`;
  const base = { call: id, tool, kind } satisfies Partial<ActivityEvent>;
  appendActivity(dir, { ...base, at: iso(ms), phase: 'start' });
  appendActivity(dir, { ...base, at: iso(ms + 400), phase: 'end', ok: true });
}
/** uma gravação do agente: ponto antes (em `ms`), grava, anota */
function agentWrite(dir: string, fn: (p: Project) => void, ms: number): string {
  const id = snapshotBeforeWrite(dir, 'project_write', ms, 'agente')!;
  writeProject(dir, mutate(readProject(dir), fn));
  annotateEntry(dir, id);
  return id;
}
/** a rodada de uma gravação só, com a atividade em volta */
function round(dir: string, fn: (p: Project) => void, ms: number): string {
  call(dir, 'read', ms - 4000);
  call(dir, 'write', ms - 500);
  return agentWrite(dir, fn, ms);
}

describe('listSessions', () => {
  it('atividade + 2 gravações no mesmo intervalo = 1 sessão com fases, ids e mudanças numeradas', () => {
    const dir = tmpProject();
    call(dir, 'read', t0);
    call(dir, 'write', t0 + 4500);
    const p1 = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 40; }, t0 + 5000);
    call(dir, 'write', t0 + 19500);
    const p2 = agentWrite(dir, (p) => { layerOf(p, 'L2').x = 10; layerOf(p, 'L1').y = 7; }, t0 + 20000);

    const sessions = listSessions(dir);
    expect(sessions).toHaveLength(1);
    const [s] = sessions;
    expect(s).toMatchObject({ author: 'agente', n: 1, ids: [p1, p2] });
    expect(s.id).toBe(`ses-${Date.parse(s.startAt)}`);
    expect(s.phases.map((p) => p.label)).toEqual(['Olhou o projeto', 'Escreveu na timeline']);
    expect(s.changes.map((c) => [c.n, c.layerId, c.pointId])).toEqual([
      [1, 'L1', p2],
      [2, 'L2', p2],
    ]);
    expect(s.changes[0]).toMatchObject({ sceneId: 's1', scene: 'Cena 1', layerName: 'Título' });
    expect(s.changes[0].kinds).toEqual(['moved']); // x (1ª gravação) e y (2ª): uma união só
    expect(s.changes[0].afterId).toBeNull();
    expect(s.changes[1].afterId).toBeNull();
    // L1 começa em 1 s e dura 4 s: prévia em 1 + min(2, 1) = 2 s; L2 (0,5 s): 0 + min(0,25, 1)
    expect(s.changes[0]).toMatchObject({ start: 1, time: 2 });
    expect(s.changes[1]).toMatchObject({ start: 0, time: 0.25 });
  });

  it('pausa de 120 s ou mais: duas sessões, a mais nova primeiro, n 2 e 1', () => {
    const dir = tmpProject();
    const a = round(dir, (p) => { layerOf(p, 'L1').x = 1; }, t0);
    const b = round(dir, (p) => { layerOf(p, 'L1').x = 2; }, t0 + 200_000);
    const sessions = listSessions(dir);
    expect(sessions.map((s) => [s.n, s.ids])).toEqual([
      [2, [b]],
      [1, [a]],
    ]);
    // a camada da rodada 1: o estado depois dela é o ponto da rodada 2
    expect(sessions[1].changes[0].afterId).toBe(b);
    expect(sessions[0].changes[0].afterId).toBeNull();
  });

  it('sessão só de leitura/render: ids [] e changes [], sem n', () => {
    const dir = tmpProject();
    call(dir, 'read', t0);
    call(dir, 'render', t0 + 3000);
    const [s] = listSessions(dir);
    expect(s).toMatchObject({ author: 'agente', ids: [], changes: [] });
    expect(s.n).toBeUndefined();
    expect(s.phases.map((p) => p.label)).toEqual(['Olhou o projeto', 'Renderizou']);
  });

  it('ponto sem atividade vira sessão só do histórico', () => {
    const dir = tmpProject();
    const id = agentWrite(dir, (p) => { layerOf(p, 'L2').opacity = 0.4; }, t0);
    const sessions = listSessions(dir);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ author: 'agente', n: 1, phases: [], ids: [id] });
    expect(sessions[0].changes.map((c) => c.layerId)).toEqual(['L2']);
  });

  it('pontos sem atividade: mesmo autor e perto = uma sessão; longe = outra', () => {
    const dir = tmpProject();
    const a = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 1; }, t0);
    const b = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 2; }, t0 + 30_000);
    const c = agentWrite(dir, (p) => { layerOf(p, 'L1').x = 3; }, t0 + 400_000);
    expect(listSessions(dir).map((s) => [s.n, s.ids])).toEqual([
      [2, [c]],
      [1, [a, b]],
    ]);
  });

  it('desfazer mudança do humano marca undoneBy e não vira sessão', () => {
    const dir = tmpProject();
    const id = round(dir, (p) => { layerOf(p, 'L1').x = 40; layerOf(p, 'L2').opacity = 0.5; }, t0);
    const { undoId } = revertLayerChange(dir, [id], { sceneId: 's1', layerId: 'L1' });
    const sessions = listSessions(dir);
    expect(sessions).toHaveLength(1);
    const byLayer = Object.fromEntries(sessions[0].changes.map((c) => [c.layerId, c.undoneBy]));
    expect(byLayer).toEqual({ L1: undoId, L2: undefined });
    expect(listHistory(dir)[0].author).toBe('humano');
  });

  it('voltar até o fim da rodada 1 marca "Você voltou até a rodada 1 · ir para a 2"', () => {
    const dir = tmpProject();
    round(dir, (p) => { layerOf(p, 'L1').x = 1; }, t0);
    const r2 = round(dir, (p) => { layerOf(p, 'L1').x = 2; }, t0 + 200_000);
    const first = listSessions(dir).find((s) => s.n === 1)!;
    const { undoId } = restoreHistory(dir, first.changes.at(-1)!.afterId!, 'humano');

    const sessions = listSessions(dir);
    const marker = sessions.find((s) => s.wentBack)!;
    expect(marker.wentBack).toMatchObject({ text: 'Você voltou até a rodada 1', goLabel: 'ir para a 2' });
    expect(marker.wentBack!.goId).toBe(undoId); // o ponto antes de voltar guarda o fim da rodada 2
    expect(marker.n).toBeUndefined();
    expect(marker.author).toBe('humano');
    expect(sessions.filter((s) => s.n !== undefined).map((s) => [s.n, s.ids])).toEqual([
      [2, [r2]],
      [1, expect.any(Array)],
    ]);
  });

  it('voltar para o início da rodada: "antes da rodada N" e Refazer', () => {
    const dir = tmpProject();
    const first = round(dir, (p) => { layerOf(p, 'L1').x = 1; }, t0);
    round(dir, (p) => { layerOf(p, 'L1').x = 2; }, t0 + 200_000);
    const { undoId } = restoreHistory(dir, first, 'humano');
    const marker = listSessions(dir).find((s) => s.wentBack)!;
    expect(marker.wentBack).toEqual({ text: 'Você voltou para antes da rodada 1', goId: undoId, goLabel: 'Refazer' });
  });

  it('ponto desconhecido, e o agente voltando: "O agente voltou a um ponto anterior"', () => {
    const dir = tmpProject();
    const a = round(dir, (p) => { layerOf(p, 'L1').x = 1; }, t0);
    const { undoId } = restoreHistory(dir, a, 'agente');
    // o ponto "a" some do histórico: nada o identifica mais como início de rodada
    fs.rmSync(path.join(dir, '.motionlabs', 'history', `${a}.json`));
    const marker = listSessions(dir).find((s) => s.wentBack)!;
    expect(marker.author).toBe('agente');
    expect(marker.wentBack).toEqual({ text: 'O agente voltou a um ponto anterior', goId: undoId, goLabel: 'Refazer' });
  });

  it('sem histórico nem atividade: lista vazia', () => {
    expect(listSessions(tmpProject())).toEqual([]);
  });
});
