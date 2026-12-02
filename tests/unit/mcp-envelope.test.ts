// Envelope do MCP: linha de desfazer em toda gravação, aviso na 2ª falha idêntica e aviso de pedidos novos do Studio.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetSharedEnvelopeState } from '../../mcp/envelope';
import { startOrJoin } from '../../mcp/renderJobs';
import { buildMcpServer } from '../../mcp/server';
import { createProject, readProject } from '../../src/node';
import { listHistory } from '../../src/node/history';
import { addRequests, markRequestsDone, readRequests } from '../../src/node/requests';

const roots: string[] = [];
beforeEach(() => resetSharedEnvelopeState());
afterEach(() => {
  for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

async function connect(http?: { root: string }) {
  const server = buildMcpServer(http ? { http } : {});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'envelope-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close() };
}

async function setup(http = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-envelope-'));
  roots.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Original' });
  const project = readProject(dir) as unknown as Record<string, unknown>;
  const c = await connect(http ? { root } : undefined);
  return { ...c, dir, root, project };
}

describe('envelope do MCP', () => {
  it('gravação devolve a linha de desfazer e o ponto tem changes', async () => {
    const { call, close, dir, project } = await setup();
    try {
      const r = await call('project_write', { dir, project: { ...project, name: 'novo' } });
      const m = r.text.match(/Desfazer: project_history .*"id":"(\d{13}-\d+)"/);
      expect(m).not.toBeNull();
      expect(r.text).toContain(`"action":"restore"`);
      expect(listHistory(dir).find((e) => e.id === m![1])?.changes).toBeDefined();
      // o texto de hoje continua na frente; a linha vem no fim
      expect(r.text.startsWith('Gravado em')).toBe(true);
      expect(r.text.trimEnd().split('\n').pop()).toMatch(/^Desfazer: /);
    } finally {
      await close();
    }
  });

  it('falha ou nada mudou: sem desfazer', async () => {
    const { call, close, dir, project } = await setup();
    try {
      expect((await call('project_write', { dir, project })).text).not.toContain('Desfazer:');
      expect((await call('project_write', { dir, project: { bad: 1 } })).text).not.toContain('Desfazer:');
    } finally {
      await close();
    }
  });

  it('aviso só na 2ª falha idêntica, uma vez por sequência', async () => {
    const { call, close, dir } = await setup();
    try {
      const args = { dir, id: 'receita-que-nao-existe' };
      expect((await call('motion_apply', args)).text).not.toContain('2ª falha idêntica');
      const second = await call('motion_apply', args);
      expect(second.isError).toBe(true);
      expect(second.text).toContain('Esta é a 2ª falha idêntica: não repita a mesma chamada');
      expect((await call('motion_apply', args)).text).not.toContain('2ª falha idêntica');
    } finally {
      await close();
    }
  });

  it('falhas diferentes não disparam o aviso', async () => {
    const { call, close, dir } = await setup();
    try {
      await call('motion_apply', { dir, id: 'nao-existe-a' });
      expect((await call('motion_apply', { dir, id: 'nao-existe-b' })).text).not.toContain('2ª falha idêntica');
    } finally {
      await close();
    }
  });

  it('o estado do aviso é por servidor, não global', async () => {
    const one = await setup();
    const two = await setup();
    try {
      await one.call('motion_apply', { dir: one.dir, id: 'x-inexistente' });
      // outra instância nunca viu a 1ª falha desta chamada
      expect((await two.call('motion_apply', { dir: two.dir, id: 'x-inexistente' })).text).not.toContain('2ª falha idêntica');
    } finally {
      await one.close();
      await two.close();
    }
  });

  it('avisa pedidos novos uma vez e de novo quando chega outro', async () => {
    const { call, close, dir } = await setup();
    try {
      addRequests(dir, [{ kind: 'point', text: 'mais rápido', time: 1, points: [[0.5, 0.5]] }]);
      const first = await call('project_lint', { dir });
      expect(first.text).toContain('Há 1 pedido(s) novo(s) da pessoa no Studio: editor_requests');
      expect(first.text).toContain(`"dir":${JSON.stringify(dir)}`);
      expect((await call('project_lint', { dir })).text).not.toContain('pedido(s) novo(s)');
      addRequests(dir, [{ kind: 'point', text: 'maior', time: 2, points: [[0.2, 0.2]] }]);
      expect((await call('project_lint', { dir })).text).toContain('Há 2 pedido(s) novo(s)');
    } finally {
      await close();
    }
  });

  it('editor_requests não leva o aviso e zera o contador', async () => {
    const { call, close, dir } = await setup();
    try {
      addRequests(dir, [{ kind: 'point', text: 'mais rápido', time: 1, points: [[0.5, 0.5]] }]);
      expect((await call('editor_requests', { dir })).text).not.toContain('pedido(s) novo(s)');
      // já leu: sem aviso repetido
      expect((await call('project_lint', { dir })).text).not.toContain('pedido(s) novo(s)');
      const [r] = readRequests(dir);
      markRequestsDone(dir, [r.id]);
      await call('editor_requests', { dir, action: 'list' });
      addRequests(dir, [{ kind: 'point', text: 'outro', time: 3, points: [[0.1, 0.1]] }]);
      expect((await call('project_lint', { dir })).text).toContain('Há 1 pedido(s) novo(s)');
    } finally {
      await close();
    }
  });

  it('modo HTTP: linhas novas sem caminho absoluto', async () => {
    const { call, close, dir, root, project } = await setup(true);
    try {
      const w = await call('project_write', { dir, project: { ...project, name: 'remoto' } });
      expect(w.text).toContain('Desfazer: project_history');
      expect(w.text).not.toContain(root);
      expect(w.text).toContain('"dir":"p.motion"');
      addRequests(dir, [{ kind: 'point', text: 'mais rápido', time: 1, points: [[0.5, 0.5]] }]);
      const l = await call('project_lint', { dir });
      expect(l.text).toContain('pedido(s) novo(s)');
      expect(l.text).not.toContain(root);
      expect(l.text).toContain('editor_requests {"dir":"p.motion"}');
    } finally {
      await close();
    }
  });
  // o MCP por HTTP cria um servidor por requisição (mcp/http.ts): o estado tem de sobreviver a ele
  describe('modo HTTP: um servidor por requisição', () => {
    it('a 2ª falha idêntica avisa mesmo em servidores diferentes', async () => {
      const { root, dir, close } = await setup(true);
      await close();
      const args = { dir, id: 'receita-que-nao-existe' };
      const req1 = await connect({ root });
      const first = await req1.call('motion_apply', args);
      await req1.close();
      const req2 = await connect({ root });
      const second = await req2.call('motion_apply', args);
      await req2.close();
      expect(first.text).not.toContain('2ª falha idêntica');
      expect(second.text).toContain('Esta é a 2ª falha idêntica');
    });

    it('"Há N pedido(s) novo(s)" sai uma vez por mudança na contagem, não a cada requisição', async () => {
      const { root, dir, close } = await setup(true);
      await close();
      addRequests(dir, [{ kind: 'point', text: 'mais rápido', time: 1, points: [[0.5, 0.5]] }]);
      const texts: string[] = [];
      for (let i = 0; i < 3; i++) {
        const c = await connect({ root });
        texts.push((await c.call('project_lint', { dir })).text);
        await c.close();
      }
      expect(texts[0]).toContain('Há 1 pedido(s) novo(s)');
      expect(texts[1]).not.toContain('pedido(s) novo(s)');
      expect(texts[2]).not.toContain('pedido(s) novo(s)');
    });

    it('render_wait depois do fim não roda o video_check de novo (a linha mora no ticket)', async () => {
      const { root, dir, close } = await setup(true);
      await close();
      const outPath = path.join(dir, 'exports', 'p.mp4');
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, 'x');
      const { ticket } = startOrJoin(`teste-http|${outPath}`, outPath, async () => ({ outPath, frames: 2, durationSec: 1, width: 2, height: 2, seconds: 0, warnings: [], reused: 0, sourceFrames: 2 }));
      ticket.info = { abs: dir, format: 'mp4', check: true, draft: false };
      await ticket.done;
      const a = await connect({ root });
      const first = await a.call('render_wait', { job: ticket.id });
      await a.close();
      expect(first.text).toContain('video_check');
      expect(ticket.checkLine).toBeDefined();
      // se a linha tivesse de ser recalculada, o servidor da próxima requisição não a reproduziria
      ticket.checkLine = '\nvideo_check: linha do ticket';
      const b = await connect({ root });
      const second = await b.call('render_wait', { job: ticket.id });
      await b.close();
      expect(second.text).toContain('video_check: linha do ticket');
    });
  });
});
