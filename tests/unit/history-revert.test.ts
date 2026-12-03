import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, readProject, writeProject } from '../../src/node';
import { ConflictError } from '../../src/node/io';
import {
  HistoryConflict,
  annotateEntry,
  historyDir,
  historyProject,
  listHistory,
  nextPointId,
  restoreHistory,
  revertLayerChange,
  snapshotBeforeWrite,
  stateAfter,
  stateAfterSource,
  undoRound,
} from '../../src/node/history';
import type { Layer, Project } from '../../src/model/schema';
import { layer as sdkLayer, project, scene } from '../../src/sdk';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** projeto "Original" com a cena s1 (camadas L1 Título, L2 Fundo); com `twoScenes`, também a cena s2 */
function tmpProject(twoScenes = false): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-revert-'));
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
      ...(twoScenes ? [scene('Cena 2', 4, [sdkLayer.rect({ id: 'M1', name: 'Outra', x: 0, y: 0, width: 50, height: 50, start: 0, duration: 2 })])] : []),
    ],
  });
  p.scenes[0].id = 's1';
  if (twoScenes) p.scenes[1].id = 's2';
  writeProject(dir, p);
  return dir;
}

function layer(p: Project, id: string, sceneId = 's1'): Layer {
  const l = p.scenes.find((s) => s.id === sceneId)!.layers.find((x) => x.id === id);
  if (!l) throw new Error(`camada ${id} ausente`);
  return l;
}
function hasLayer(p: Project, id: string, sceneId = 's1'): boolean {
  return p.scenes.find((s) => s.id === sceneId)!.layers.some((x) => x.id === id);
}
function mutate(p: Project, fn: (p: Project) => void): Project {
  const c = structuredClone(p);
  fn(c);
  return c;
}
/** uma camada nova na cena s1 (cópia de L2 com outro id e nome) */
function addLayer(p: Project, id: string, extra: Partial<Layer> = {}): void {
  const s = p.scenes.find((x) => x.id === 's1')!;
  s.layers.push({ ...structuredClone(layer(p, 'L2')), id, name: `Camada ${id}`, ...extra } as Layer);
}
function removeLayer(p: Project, id: string): void {
  const s = p.scenes.find((x) => x.id === 's1')!;
  s.layers = s.layers.filter((l) => l.id !== id);
}
/** uma gravação do agente como o MCP faz: ponto antes, grava, anota */
function agentRound(dir: string, fn: (p: Project) => void, at: number): string {
  const id = snapshotBeforeWrite(dir, 'project_write', at, 'agente')!;
  writeProject(dir, mutate(readProject(dir), fn));
  annotateEntry(dir, id);
  return id;
}
/** gravação fora do histórico (o Studio salvando) */
function studioWrite(dir: string, fn: (p: Project) => void): void {
  writeProject(dir, mutate(readProject(dir), fn));
}
function conflictOf(fn: () => unknown): HistoryConflict {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HistoryConflict);
    return e as HistoryConflict;
  }
  throw new Error('esperava HistoryConflict');
}

const t0 = Date.now() - 60_000;

describe('revertLayerChange: desfazer uma mudança da rodada', () => {
  it('alterada: volta a camada como estava e mantém o resto da rodada', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; layer(p, 'L2').opacity = 0.5; }, t0)];
    const r = revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });
    const p = readProject(dir);
    expect(layer(p, 'L1').x).toBe(0);
    expect(layer(p, 'L2').opacity).toBe(0.5);
    expect(listHistory(dir)[0]).toMatchObject({ author: 'humano' });
    expect(listHistory(dir)[0].label.startsWith('desfazer mudança ')).toBe(true);
    expect(listHistory(dir)[0].label).toBe(`desfazer mudança Título · s1/L1 · rodada ${ids[0]}`);
    expect(r.undoId).toBe(listHistory(dir)[0].id);
    expect(layer(r.project, 'L1').x).toBe(0);
    // o ponto foi anotado (dá para conferir se alguém mexeu depois)
    expect(listHistory(dir)[0].afterVersion).toBeTruthy();
  });

  it('adicionada: remove', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => addLayer(p, 'L3'), t0)];
    revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L3' });
    const p = readProject(dir);
    expect(hasLayer(p, 'L3')).toBe(false);
    expect(p.scenes[0].layers.map((l) => l.id)).toEqual(['L1', 'L2']);
  });

  it('removida: reinsere na mesma posição', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => removeLayer(p, 'L1'), t0)];
    revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });
    const p = readProject(dir);
    expect(p.scenes[0].layers[0].id).toBe('L1');
    expect(p.scenes[0].layers.map((l) => l.id)).toEqual(['L1', 'L2']);
  });

  it('rodada com várias gravações: antes = primeiro ponto, depois = o que a última deixou', () => {
    const dir = tmpProject();
    const a = agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0);
    const b = agentRound(dir, (p) => { layer(p, 'L1').y = 70; layer(p, 'L2').opacity = 0.5; }, t0 + 1000);
    revertLayerChange(dir, [a, b], { sceneId: 's1', layerId: 'L1' });
    const p = readProject(dir);
    expect([layer(p, 'L1').x, layer(p, 'L1').y]).toEqual([0, 0]);
    expect(layer(p, 'L2').opacity).toBe(0.5);
  });

  it('conflito: a camada mudou depois da rodada', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0)];
    writeProject(dir, mutate(readProject(dir), (p) => { layer(p, 'L1').x = 99; }));
    const before = listHistory(dir).length;
    const e = conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' }));
    expect(e.kind).toBe('conflict');
    expect(e.message).toContain('a camada mudou depois da rodada');
    expect(e.hint).toContain('use Voltar até aqui');
    expect(layer(readProject(dir), 'L1').x).toBe(99);
    expect(listHistory(dir)).toHaveLength(before); // nada é gravado, nem ponto
  });

  it('conflito: a camada sumiu depois da rodada (existia ao fim dela)', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0)];
    studioWrite(dir, (p) => removeLayer(p, 'L1'));
    expect(conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' })).message).toContain('a camada mudou depois da rodada');
    expect(hasLayer(readProject(dir), 'L1')).toBe(false);
  });

  it('conflito: a camada que a rodada removeu voltou depois', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => removeLayer(p, 'L1'), t0)];
    studioWrite(dir, (p) => addLayer(p, 'L1'));
    expect(conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' })).message).toContain('a camada mudou depois da rodada');
  });

  it('dependentes: recusa com a dica de desfazer a rodada inteira', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { addLayer(p, 'L3'); addLayer(p, 'L4', { parent: 'L3' }); }, t0)];
    const e = conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L3' }));
    expect(e.hint).toContain('desfaça a rodada inteira');
    expect(hasLayer(readProject(dir), 'L3')).toBe(true);
  });

  it('dependentes: camada usada como matte também impede a remoção', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { addLayer(p, 'L3'); layer(p, 'L2').matte = { layer: 'L3', mode: 'alpha' }; }, t0)];
    expect(conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L3' })).hint).toContain('desfaça a rodada inteira');
  });

  it('dependentes: recolocar uma camada cujo pai não existe mais na cena é recusado', () => {
    const dir = tmpProject();
    studioWrite(dir, (p) => { layer(p, 'L1').parent = 'L2'; });
    const ids = [agentRound(dir, (p) => { removeLayer(p, 'L1'); removeLayer(p, 'L2'); }, t0)];
    const e = conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' }));
    expect(e.hint).toContain('desfaça a rodada inteira');
    expect(hasLayer(readProject(dir), 'L1')).toBe(false);
  });

  it('dependentes: trocar por uma versão que usa uma comp ausente é recusado', () => {
    const dir = tmpProject();
    // a camada L1 vira uma comp que aponta para C1; a rodada troca a camada e apaga a comp
    studioWrite(dir, (p) => {
      p.comps = [{ id: 'C1', name: 'Comp', width: 100, height: 100, duration: 2, layers: [] }];
      const s = p.scenes[0];
      s.layers[0] = { ...s.layers[0], type: 'comp', props: { compId: 'C1', width: 100, height: 100, time: 0, speed: 1 } } as unknown as Layer;
    });
    const ids = [agentRound(dir, (p) => { p.comps = []; p.scenes[0].layers[0] = { ...structuredClone(layer(p, 'L2')), id: 'L1', name: 'Título' }; }, t0)];
    const e = conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' }));
    expect(e.hint).toContain('desfaça a rodada inteira');
  });

  it('mudança em outra camada depois da rodada não impede', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0)];
    studioWrite(dir, (p) => { layer(p, 'L2').opacity = 0.3; });
    revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });
    const p = readProject(dir);
    expect(layer(p, 'L1').x).toBe(0);
    expect(layer(p, 'L2').opacity).toBe(0.3);
  });

  it('cena removida: recusa', () => {
    const dir = tmpProject(true);
    const ids = [agentRound(dir, (p) => { layer(p, 'M1', 's2').x = 10; }, t0)];
    studioWrite(dir, (p) => { p.scenes = p.scenes.filter((s) => s.id !== 's1'); });
    conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' }));
    expect(readProject(dir).scenes.map((s) => s.id)).toEqual(['s2']);
  });

  it('cena que a rodada removeu: recusa com a dica de desfazer a rodada inteira', () => {
    const dir = tmpProject(true);
    const ids = [agentRound(dir, (p) => { p.scenes = p.scenes.filter((s) => s.id !== 's1'); }, t0)];
    const e = conflictOf(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' }));
    expect(e.message).toContain('a cena não existe mais');
    expect(e.hint).toContain('desfaça a rodada inteira');
  });

  it('sem saber como a camada ficou depois da rodada: recusa', () => {
    const dir = tmpProject();
    const id = agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0);
    // ponto antigo (sem afterVersion) e sem ponto seguinte
    const f = path.join(historyDir(dir), `${id}.json`);
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    delete raw.afterVersion;
    fs.writeFileSync(f, JSON.stringify(raw));
    const e = conflictOf(() => revertLayerChange(dir, [id], { sceneId: 's1', layerId: 'L1' }));
    expect(e.message).toContain('não sei como a camada ficou depois da rodada');
    expect(e.hint).toContain('use Voltar até aqui');
    expect(layer(readProject(dir), 'L1').x).toBe(40);
  });
});

describe('stateAfter e nextPointId', () => {
  it('o projeto atual, a versão guardada ou o ponto seguinte', () => {
    const dir = tmpProject();
    const a = agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0);
    expect(nextPointId(dir, a)).toBeNull();
    expect(layer(stateAfter(dir, a) as Project, 'L1').x).toBe(40); // (a) ninguém mexeu
    studioWrite(dir, (p) => { layer(p, 'L1').x = 99; });
    expect(layer(stateAfter(dir, a) as Project, 'L1').x).toBe(40); // (b) a versão guardada
    fs.rmSync(path.join(dir, '.motionlabs', 'versions'), { recursive: true, force: true });
    expect(stateAfter(dir, a)).toBeNull(); // (d)
    const b = snapshotBeforeWrite(dir, 'outro', t0 + 5000, 'humano')!;
    expect(nextPointId(dir, a)).toBe(b);
    expect(layer(stateAfter(dir, a) as Project, 'L1').x).toBe(99); // (c) o projeto do ponto seguinte
    expect(stateAfter(dir, 'nada')).toBeNull();
    expect(historyProject(dir, b)).toEqual(stateAfter(dir, a));
  });
});

describe('autor no restore e undoRound por autor', () => {
  it('restore do Studio grava o ponto com autor humano', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0)];
    restoreHistory(dir, ids[0], 'humano');
    expect(listHistory(dir)[0].author).toBe('humano');
    restoreHistory(dir, ids[0]);
    expect(listHistory(dir)[0].author).toBe('agente');
  });

  it('undoRound by agente: rodada humano depois → conflito com a dica; force volta a rodada do agente', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { p.name = 'agente'; layer(p, 'L1').x = 40; }, t0)];
    revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' }); // rodada humano depois da do agente
    expect(() => undoRound(dir, { by: 'agente' })).toThrow(/humano mexeu/);
    const e = conflictOf(() => undoRound(dir, { by: 'agente' }));
    expect(e.hint).toBe('o humano mexeu depois; use project_history restore');
    expect(readProject(dir).name).toBe('agente');
    const r = undoRound(dir, { by: 'agente', force: true });
    expect(r.restored.id).toBe(ids[0]);
    expect(readProject(dir).name).toBe('Original');
    expect(layer(readProject(dir), 'L1').x).toBe(0);
  });

  it('undoRound by agente sem rodada humana depois: igual a hoje', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { p.name = 'agente'; }, t0)];
    const r = undoRound(dir, { by: 'agente' });
    expect(r.restored.id).toBe(ids[0]);
    expect(readProject(dir).name).toBe('Original');
  });

  it('undoRound by humano: pula as rodadas do humano (não desfaz o próprio desfazer) e grava o ponto como humano', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { p.name = 'agente'; layer(p, 'L1').x = 40; }, t0)];
    revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });
    // a rodada do agente já não é o estado de agora (o humano desfez uma mudança): recusa sem force
    expect(() => undoRound(dir, { by: 'humano' })).toThrow(ConflictError);
    expect(layer(readProject(dir), 'L1').x).toBe(0);
    expect(readProject(dir).name).toBe('agente');
    const r = undoRound(dir, { by: 'humano', force: true });
    expect(r.restored.id).toBe(ids[0]);
    expect(readProject(dir).name).toBe('Original');
    expect(listHistory(dir)[0].author).toBe('humano');
  });
});

describe('undoRound com os ids da sessão (botão "Desfazer rodada" do Studio)', () => {
  it('depois de um "Desfazer mudança" do humano: mira a sessão do agente, não o desfazer do humano', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { p.name = 'agente'; layer(p, 'L1').x = 40; layer(p, 'L2').x = 7; }, t0)];
    revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });
    expect(() => undoRound(dir, { by: 'humano', ids })).toThrow(ConflictError); // o projeto mudou depois da sessão
    expect(layer(readProject(dir), 'L1').x).toBe(0);
    expect(layer(readProject(dir), 'L2').x).toBe(7);
    const r = undoRound(dir, { by: 'humano', ids, force: true });
    expect(r.restored.id).toBe(ids[0]);
    const p = readProject(dir);
    expect([p.name, layer(p, 'L1').x, layer(p, 'L2').x]).toEqual(['Original', 0, 0]);
    expect(listHistory(dir)[0].author).toBe('humano');
  });

  it('sessão com gravações a mais de 120 s (duas rodadas): desfaz a sessão inteira', () => {
    const dir = tmpProject();
    const a = agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0 - 600_000);
    const b = agentRound(dir, (p) => { layer(p, 'L2').x = 9; }, t0);
    const r = undoRound(dir, { by: 'humano', ids: [a, b] });
    expect(r.restored.id).toBe(a);
    const p = readProject(dir);
    expect([layer(p, 'L1').x, layer(p, 'L2').x]).toEqual([0, 0]);
  });

  it('ninguém mexeu depois do último ponto da sessão: volta sem pedir force', () => {
    const dir = tmpProject();
    const ids = [agentRound(dir, (p) => { p.name = 'agente'; }, t0)];
    undoRound(dir, { by: 'humano', ids });
    expect(readProject(dir).name).toBe('Original');
  });

  it('ids inválidos ou desconhecidos: erro, nada gravado', () => {
    const dir = tmpProject();
    agentRound(dir, (p) => { p.name = 'agente'; }, t0);
    expect(() => undoRound(dir, { by: 'humano', ids: ['../x'] })).toThrow(/inválido/);
    expect(() => undoRound(dir, { by: 'humano', ids: ['1800000000000-0'] })).toThrow(/não encontrado/);
    expect(readProject(dir).name).toBe('agente');
  });
});

describe('desfazer mudança quando a versão de depois da rodada sumiu', () => {
  it('afterVersion podada: recusa em vez de usar o ponto seguinte (que já tem a edição do humano)', () => {
    const dir = tmpProject();
    const a = agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0);
    studioWrite(dir, (p) => { layer(p, 'L1').x = 99; }); // o humano mexe na mesma camada (o Studio não cria ponto)
    agentRound(dir, (p) => { layer(p, 'L2').x = 5; }, t0 + 5_000); // o ponto seguinte já contém o x = 99
    fs.rmSync(path.join(dir, '.motionlabs', 'versions'), { recursive: true, force: true }); // VERSIONS_KEEP podou
    const e = conflictOf(() => revertLayerChange(dir, [a], { sceneId: 's1', layerId: 'L1' }));
    expect(e.hint).toContain('Voltar até aqui');
    expect(layer(readProject(dir), 'L1').x).toBe(99);
  });

  it('stateAfterSource diz de onde veio o estado', () => {
    const dir = tmpProject();
    const a = agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0);
    expect(stateAfterSource(dir, a)?.from).toBe('current');
    studioWrite(dir, (p) => { layer(p, 'L1').x = 99; });
    expect(stateAfterSource(dir, a)?.from).toBe('kept');
    fs.rmSync(path.join(dir, '.motionlabs', 'versions'), { recursive: true, force: true });
    snapshotBeforeWrite(dir, 'outro', t0 + 5000, 'humano');
    expect(stateAfterSource(dir, a)?.from).toBe('next');
    expect(stateAfterSource(dir, 'nada')).toBeNull();
  });
});
