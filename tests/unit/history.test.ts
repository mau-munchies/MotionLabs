import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { createProject, readProject, writeProject } from '../../src/node';
import { ConflictError } from '../../src/node/io';
import { HISTORY_KEEP, annotateEntry, formatHistory, formatRounds, historyDir, listHistory, listRounds, restoreHistory, snapshotBeforeWrite, undoRound } from '../../src/node/history';
import { projectVersion } from '../../src/node/projectVersion';
import { layer, project, scene } from '../../src/sdk';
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

/** projeto com uma cena e uma camada, para os testes de rodadas */
function sceneProject() {
  const dir = tmpProject();
  writeProject(dir, project({ name: 'base', aspect: '9:16', scenes: [scene('a', 6, [layer.rect({ id: 'r', width: 100, height: 100, x: 100, start: 0, duration: 4 })])] }));
  return dir;
}
function renameFirstScene(dir: string, name: string) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  p.scenes[0].name = name;
  writeProject(dir, p);
}
function firstSceneName(dir: string) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).scenes[0].name as string;
}

describe('histórico com autor, mudanças e rodadas', () => {
  it('lê ponto da 1.3 (sem author/changes)', () => {
    const dir = sceneProject();
    const id = snapshotBeforeWrite(dir, 'project_write', 1_700_000_000_000)!;
    const f = path.join(historyDir(dir), `${id}.json`);
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    expect(raw.author).toBe('agente');
    delete raw.author;
    fs.writeFileSync(f, JSON.stringify(raw));
    expect(listHistory(dir)[0]).toMatchObject({ id, label: 'project_write' });
    expect(() => listRounds(dir)).not.toThrow();
    expect(listRounds(dir)[0].author).toBe('agente');
    expect(formatHistory(listHistory(dir))).not.toContain(' · ');
  });

  it('annotateEntry guarda mudanças e versão final; rodadas agrupam por 2 min', () => {
    const dir = sceneProject();
    const a = snapshotBeforeWrite(dir, 'project_write', 1_000_000)!;
    renameFirstScene(dir, 'A');
    annotateEntry(dir, a);
    const b = snapshotBeforeWrite(dir, 'motion_apply', 1_060_000)!;
    renameFirstScene(dir, 'B');
    annotateEntry(dir, b);
    const c = snapshotBeforeWrite(dir, 'timeline_edit', 1_300_000)!;
    renameFirstScene(dir, 'C');
    annotateEntry(dir, c);
    expect(listHistory(dir)[0]).toMatchObject({ id: c, author: 'agente', afterVersion: projectVersion(dir) });
    expect(listRounds(dir).map((r) => r.ids)).toEqual([[c], [a, b]]);
    expect(formatHistory(listHistory(dir))).toMatch(/timeline_edit.* · agente · 0 camadas/);
  });

  it('autores diferentes não se juntam, mesmo dentro do intervalo', () => {
    const dir = sceneProject();
    const a = snapshotBeforeWrite(dir, 'cli edit', 1_000_000, 'cli')!;
    const b = snapshotBeforeWrite(dir, 'project_write', 1_010_000)!;
    expect(listRounds(dir).map((r) => [r.ids, r.author])).toEqual([[[b], 'agente'], [[a], 'cli']]);
  });

  it('undo_round recusa se alguém mexeu depois, e força com force', () => {
    const dir = sceneProject();
    const a = snapshotBeforeWrite(dir, 'project_write')!;
    renameFirstScene(dir, 'Agente');
    annotateEntry(dir, a);
    renameFirstScene(dir, 'Pessoa'); // gravação fora do MCP
    expect(() => undoRound(dir)).toThrow(ConflictError);
    expect(firstSceneName(dir)).toBe('Pessoa');
    undoRound(dir, { force: true });
    expect(firstSceneName(dir)).not.toBe('Pessoa');
  });

  it('undo_round sem ninguém ter mexido volta ao início da rodada, e desfazer de novo refaz', () => {
    const dir = sceneProject();
    const before = firstSceneName(dir);
    const a = snapshotBeforeWrite(dir, 'project_write', 1_000_000)!;
    renameFirstScene(dir, 'A');
    annotateEntry(dir, a);
    const b = snapshotBeforeWrite(dir, 'motion_apply', 1_030_000)!;
    renameFirstScene(dir, 'B');
    annotateEntry(dir, b);
    const r = undoRound(dir);
    expect(r.restored.id).toBe(a);
    expect(firstSceneName(dir)).toBe(before);
    undoRound(dir); // a rodada mais nova agora é o "antes de voltar": desfazê-la refaz
    expect(firstSceneName(dir)).toBe('B');
  });

  it('sem histórico não há rodada para desfazer', () => {
    expect(() => undoRound(sceneProject())).toThrow(/nenhuma rodada/);
  });

  it('formatRounds mostra as mudanças por camada, indentadas', () => {
    const dir = sceneProject();
    const a = snapshotBeforeWrite(dir, 'project_write')!;
    const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
    p.scenes[0].layers[0].props.width = 333;
    writeProject(dir, p);
    annotateEntry(dir, a);
    const out = formatRounds(listRounds(dir));
    expect(out).toMatch(/^rodada de .* · agente · 1 gravação · 1 camada /);
    expect(out).toMatch(/\n {2}cena "a" · .*\(r\): estilo alterado/);
    expect(formatRounds([])).toMatch(/Nenhuma rodada/);
  });
});

describe('project_history no MCP: rounds e undo_round', () => {
  async function mcp() {
    const server = buildMcpServer();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'history-test', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
      return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
    };
    return { call, close: () => client.close() };
  }

  it('rounds lista a rodada; undo_round com conflito devolve Recusado (conflict); force desfaz', async () => {
    const dir = sceneProject();
    const { call, close } = await mcp();
    try {
      const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
      p.scenes[0].layers[0].props.width = 333;
      expect((await call('project_write', { dir, project: p })).isError).toBe(false);
      const rounds = await call('project_history', { dir, action: 'rounds' });
      expect(rounds.text).toMatch(/rodada de .* · agente · 1 gravação · 1 camada/);
      expect(rounds.text).toContain('(r)');
      expect((await call('project_history', { dir })).text).toMatch(/project_write.* · agente · 1 camada/);

      renameFirstScene(dir, 'Pessoa'); // a pessoa mexe depois, fora do MCP
      const refused = await call('project_history', { dir, action: 'undo_round' });
      expect(refused.isError).toBe(true);
      expect(refused.text).toMatch(/^Recusado \(conflict\): alguém gravou o projeto depois da rodada/);
      expect(refused.text).toContain('force:true');
      expect(refused.text).toContain('restore de um ponto');
      expect(firstSceneName(dir)).toBe('Pessoa');

      const forced = await call('project_history', { dir, action: 'undo_round', force: true });
      expect(forced.isError).toBe(false);
      expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).scenes[0].layers[0].props.width).toBe(100);
    } finally {
      await close();
    }
  });

  it('undo_round depois de o humano voltar algo no Studio: Recusado (conflict) com a dica de restore', async () => {
    const dir = sceneProject();
    const { call, close } = await mcp();
    try {
      const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
      p.scenes[0].layers[0].props.width = 333;
      expect((await call('project_write', { dir, project: p })).isError).toBe(false);
      const agentPoint = listHistory(dir)[0].id;
      restoreHistory(dir, agentPoint, 'humano'); // o humano volta pelo Studio
      const refused = await call('project_history', { dir, action: 'undo_round' });
      expect(refused.isError).toBe(true);
      expect(refused.text.startsWith('Recusado (conflict):')).toBe(true);
      expect(refused.text).toContain('o humano mexeu depois; use project_history restore');
      expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).scenes[0].layers[0].props.width).toBe(100);
    } finally {
      await close();
    }
  });
});
