// revertLayerChange: se a gravação falha, o ponto "desfazer mudança" que esta chamada criou some sempre — mesmo quando o
// project.json já não é igual ao ponto (alguém gravou no meio, ou a falha deixou o arquivo diferente).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const failNext = { on: false };
vi.mock('../../src/node/io', async (orig) => {
  const io = await orig<typeof import('../../src/node/io')>();
  return {
    ...io,
    writeProject: (dir: string, p: unknown, opts?: Parameters<typeof io.writeProject>[2]) => {
      if (failNext.on) {
        failNext.on = false;
        // outro escritor gravou no meio e esta gravação falhou
        const file = path.join(io.resolveProjectDir(dir), 'project.json');
        const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
        fs.writeFileSync(file, JSON.stringify({ ...cur, name: 'outro escritor' }));
        throw new Error('falha ao gravar');
      }
      return io.writeProject(dir, p, opts);
    },
  };
});

const { createProject, readProject, writeProject } = await import('../../src/node/io');
const { annotateEntry, listHistory, revertLayerChange, snapshotBeforeWrite } = await import('../../src/node/history');
const { layer: sdkLayer, project, scene } = await import('../../src/sdk');

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('revertLayerChange com falha na gravação', () => {
  it('apaga o ponto que criou, mesmo com o project.json diferente do ponto', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-revert-fail-'));
    dirs.push(root);
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'Original' });
    const p = project({ name: 'Original', aspect: '9:16', scenes: [scene('Cena 1', 6, [sdkLayer.rect({ id: 'L1', name: 'Título', x: 0, y: 0, width: 100, height: 100, start: 0, duration: 4 })])] });
    p.scenes[0].id = 's1';
    writeProject(dir, p);
    const id = snapshotBeforeWrite(dir, 'project_write', Date.now() - 60_000, 'agente')!;
    const c = structuredClone(readProject(dir));
    c.scenes[0].layers[0].x = 40;
    writeProject(dir, c);
    annotateEntry(dir, id);
    const before = listHistory(dir).map((e) => e.id);
    failNext.on = true;
    expect(() => revertLayerChange(dir, [id], { sceneId: 's1', layerId: 'L1' })).toThrow('falha ao gravar');
    expect(listHistory(dir).map((e) => e.id)).toEqual(before);
  });
});
