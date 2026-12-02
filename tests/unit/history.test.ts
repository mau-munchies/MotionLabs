import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, readProject, writeProject } from '../../src/node';
import { HISTORY_KEEP, formatHistory, listHistory, restoreHistory, snapshotBeforeWrite } from '../../src/node/history';
import { roundStart } from '../../src/editor/agentWatch';

const dirs: string[] = [];
function tmpProject(name = 'Original') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-history-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name });
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('histórico de rodadas do agente', () => {
  it('writeProject não cria histórico (scripts, testes e modelos ficam de fora)', () => {
    const dir = tmpProject();
    writeProject(dir, { ...readProject(dir), name: 'Outro' });
    // a pasta .motionlabs existe (versões lidas/gravadas, rememberVersion), mas sem pontos de restauração
    expect(fs.existsSync(path.join(dir, '.motionlabs', 'history'))).toBe(false);
  });

  it('snapshotBeforeWrite guarda a versão atual com hora e label', () => {
    const dir = tmpProject('Antes');
    const id = snapshotBeforeWrite(dir, 'project_write', Date.UTC(2026, 9, 10, 12, 0, 0));
    expect(id).toMatch(/^\d{13}-0$/);
    writeProject(dir, { ...readProject(dir), name: 'Depois' });
    const [e] = listHistory(dir);
    expect(e).toMatchObject({ id, label: 'project_write', at: '2026-10-10T12:00:00.000Z' });
    expect(formatHistory([e])).toContain('project_write');
  });

  it('sem project.json (ou ilegível) não há o que guardar e nada lança', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-history-'));
    dirs.push(root);
    expect(snapshotBeforeWrite(path.join(root, 'nao-existe.motion'), 'x')).toBeNull();
    const dir = tmpProject();
    fs.writeFileSync(path.join(dir, 'project.json'), '{ quebrado');
    expect(snapshotBeforeWrite(dir, 'x')).toBeNull();
    expect(listHistory(dir)).toEqual([]);
  });

  it('mesma hora em milissegundos: ids distintos pelo contador', () => {
    const dir = tmpProject();
    const a = snapshotBeforeWrite(dir, 'a', 1_800_000_000_000);
    const b = snapshotBeforeWrite(dir, 'b', 1_800_000_000_000);
    expect([a, b]).toEqual(['1800000000000-0', '1800000000000-1']);
    expect(listHistory(dir).map((e) => e.label)).toEqual(['b', 'a']);
  });

  it(`rotação: mantém só os últimos ${HISTORY_KEEP}`, () => {
    const dir = tmpProject();
    for (let i = 0; i < HISTORY_KEEP + 7; i++) snapshotBeforeWrite(dir, `w${i}`, 1_800_000_000_000 + i * 1000);
    const list = listHistory(dir);
    expect(list).toHaveLength(HISTORY_KEEP);
    expect(list[0].label).toBe(`w${HISTORY_KEEP + 6}`);
    expect(list.at(-1)!.label).toBe('w7');
  });

  it('restoreHistory devolve a versão guardada e cria um ponto para refazer', () => {
    const dir = tmpProject('V1');
    const id = snapshotBeforeWrite(dir, 'project_write')!;
    writeProject(dir, { ...readProject(dir), name: 'V2' });
    const r = restoreHistory(dir, id);
    expect(readProject(dir).name).toBe('V1');
    expect(r.undoId).toBeTruthy();
    // o ponto criado guarda a V2: restaurar de novo refaz
    restoreHistory(dir, r.undoId!);
    expect(readProject(dir).name).toBe('V2');
  });

  it('id inválido ou inexistente é recusado com mensagem', () => {
    const dir = tmpProject();
    expect(() => restoreHistory(dir, '../../etc')).toThrow(/inválido/);
    expect(() => restoreHistory(dir, '1800000000000-9')).toThrow(/não encontrado/);
  });

  it('roundStart: a rodada é a sequência de gravações encadeadas mais recente', () => {
    const at = (s: number) => new Date(1_800_000_000_000 + s * 1000).toISOString();
    const entries = [
      { id: 'c', at: at(300), label: 'x' },
      { id: 'b', at: at(240), label: 'x' },
      { id: 'a', at: at(200), label: 'x' },
      { id: 'old', at: at(-5000), label: 'x' },
    ];
    expect(roundStart(entries)?.id).toBe('a');
    expect(roundStart([])).toBeNull();
  });
});
