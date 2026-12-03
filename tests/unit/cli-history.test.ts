// `motionlabs history <pasta> --restore <id>`: quem usa a CLI são os agentes — o ponto "antes de voltar" fica com o autor
// padrão (agente), e o undo_round do próprio agente depois disso não é recusado como se o humano tivesse mexido.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, readProject, writeProject } from '../../src/node';
import { annotateEntry, listHistory, snapshotBeforeWrite, undoRound } from '../../src/node/history';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('CLI history --restore', () => {
  it('grava o ponto com o autor padrão (não humano) e não bloqueia o undo_round do agente', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-cli-history-'));
    dirs.push(root);
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'Original' });
    const id = snapshotBeforeWrite(dir, 'project_write', Date.now() - 60_000, 'agente')!;
    writeProject(dir, { ...readProject(dir), name: 'Agente' });
    annotateEntry(dir, id);
    const r = spawnSync(process.execPath, ['--import', 'tsx', 'cli/index.ts', 'history', dir, '--restore', id], {
      encoding: 'utf8',
      cwd: path.resolve(import.meta.dirname, '../..'),
    });
    expect(r.status, r.stderr).toBe(0);
    expect(readProject(dir).name).toBe('Original');
    expect(listHistory(dir)[0].author).not.toBe('humano');
    expect(() => undoRound(dir, { by: 'agente' })).not.toThrow(); // desfaz a volta (refaz), sem conflito de humano
    expect(readProject(dir).name).toBe('Agente');
  }, 60_000);
});
