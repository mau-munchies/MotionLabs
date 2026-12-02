// editor_requests: list (novos + abertos para contexto), reply, decline com motivo, modo HTTP sem caminho absoluto.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { createProject } from '../../src/node';
import { addRequests, readRequests, replyRequests, REQUEST_FRAME, type NewRequest } from '../../src/node/requests';

async function connect(http?: { root: string }) {
  const server = buildMcpServer(http ? { http } : {});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'requests-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close() };
}

const roots: string[] = [];
afterEach(() => { for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

function tmpProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-mcpreq-'));
  roots.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Pedidos' });
  return { root, dir };
}
const point = (text: string, extra: Partial<NewRequest> = {}): NewRequest => ({ kind: 'point', text, time: 1.5, sceneId: 's1', sceneName: 'Gancho', points: [[0.25, 0.5]], ...extra });

describe('MCP editor_requests', () => {
  it('list devolve os novos e, à parte, os em andamento para contexto', async () => {
    const { dir } = tmpProject();
    const { call, close } = await connect();
    const [a, b] = addRequests(dir, [point('maior'), point('mais rápido')]);
    replyRequests(dir, [a.id], 'Fazendo');
    const r = await call('editor_requests', { dir });
    const iB = r.text.indexOf(`[${b.id}]`);
    const iCtx = r.text.indexOf('Abertos de antes (para contexto');
    expect(r.text.startsWith('1 pedido(s) do humano')).toBe(true);
    expect(iB).toBeGreaterThan(0);
    expect(iCtx).toBeGreaterThan(iB);
    expect(r.text.indexOf(`[${a.id}]`)).toBeGreaterThan(iCtx);
    expect(r.text.endsWith(REQUEST_FRAME)).toBe(true);
    // all: todos, sem a seção de contexto
    const all = await call('editor_requests', { dir, all: true });
    expect(all.text).not.toContain('Abertos de antes');
    expect(all.text).toContain(`[${a.id}]`);
    await close();
  });

  it('reply e decline pelo MCP; decline sem motivo é recusado', async () => {
    const { dir } = tmpProject();
    const { call, close } = await connect();
    const [a, b] = addRequests(dir, [point('maior'), point('trocar a fonte')]);
    expect((await call('editor_requests', { dir, action: 'reply', ids: [a.id], text: 'Vou aumentar' })).text)
      .toBe(`1 pedido(s) com resposta (em andamento): ${a.id}. A pessoa vê no Studio.`);
    const noText = await call('editor_requests', { dir, action: 'reply', ids: [a.id] });
    expect(noText.isError).toBe(true);
    expect(noText.text).toContain('passe ids e text — diga o que vai fazer ou pergunte o que falta');
    const bad = await call('editor_requests', { dir, action: 'decline', ids: [b.id] });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/^Recusado \(invalid\): /);
    expect(bad.text).toContain('passe ids e reason — diga em uma frase por que não vai fazer');
    expect((await call('editor_requests', { dir, action: 'decline', ids: [b.id], reason: 'A fonte é do kit' })).text)
      .toBe(`1 pedido(s) recusado(s): ${b.id}. A pessoa vê o motivo no Studio.`);
    expect(readRequests(dir).map((r) => r.status)).toEqual(['em_andamento', 'recusado']);
    // done ainda funciona e id desconhecido é avisado
    const done = await call('editor_requests', { dir, action: 'done', ids: [a.id, 'nao_existe'], note: 'ok' });
    expect(done.text).toContain('1 pedido(s) marcado(s) como feito(s).');
    expect(done.text).toContain('nao_existe');
    await close();
  });

  it('list mostra trecho, vão e movimento, com o que toca o trecho (projeto da pasta)', async () => {
    const { dir } = tmpProject();
    const { call, close } = await connect();
    addRequests(dir, [
      { kind: 'range', text: 'encurtar', time: 1, from: 0.5, to: 1.5 },
      { kind: 'gap', text: 'um título', time: 2, from: 1.5, to: 2.5, rowLayerId: 'x', after: 'y' },
      { kind: 'move', text: 'mais à direita', time: 1, layerId: 'x', points: [[0.2, 0.3], [0.7, 0.3]] },
    ]);
    const r = await call('editor_requests', { dir });
    expect(r.text).toContain(' · trecho 0:00.5–0:01.5');
    expect(r.text).toMatch(/\n {3}no trecho: /);
    expect(r.text).toContain(' · vão 0:01.5–0:02.5 · linha x · antes de y');
    expect(r.text).toContain(' · mover de (0.20, 0.30) para (0.70, 0.30)');
    await close();
  });

  it('modo HTTP: lista sem caminho absoluto', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-mcpreq-root-'));
    roots.push(root);
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'Pedidos' });
    const { call, close } = await connect({ root });
    const [a] = addRequests(dir, [point('maior')], { images: true });
    replyRequests(dir, [a.id], 'Fazendo');
    addRequests(dir, [point('outro')], { images: true });
    const r = await call('editor_requests', { dir });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('Abertos de antes');
    expect(r.text).not.toContain(root);
    await close();
  });
});
