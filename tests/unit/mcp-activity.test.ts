// Envelope do MCP: toda ferramenta com `dir` grava start e end em .motionlabs/activity.jsonl (alvo, pedidos, falha).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activityKind, createEnvelope, resetSharedEnvelopeState } from '../../mcp/envelope';
import { buildMcpServer } from '../../mcp/server';
import { createProject, writeProject } from '../../src/node';
import { readActivity } from '../../src/node/activity';
import { addRequests } from '../../src/node/requests';
import { layer, project, scene } from '../../src/sdk';

const roots: string[] = [];
beforeEach(() => resetSharedEnvelopeState());
afterEach(() => {
  for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

async function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-activity-'));
  roots.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Atividade', aspect: '9:16' });
  const layers = [1, 2, 3, 4, 5, 6].map((n) => layer.rect({ id: `L${n}`, name: `Camada ${n}`, x: 100, y: 100, width: 50, height: 50, start: 0, duration: 4 }));
  const p = project({ name: 'Atividade', aspect: '9:16', scenes: [scene('Abre', 6, layers)] });
  p.scenes[0].id = 's1';
  writeProject(dir, p);

  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'activity-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close(), dir };
}

describe('atividade no envelope do MCP', () => {
  it('toda ferramenta com dir grava start e end com o mesmo call', async () => {
    const { call, close, dir } = await setup();
    try {
      await call('project_read', { dir });
      const [s, e] = readActivity(dir);
      expect([s.phase, e.phase, s.tool, s.kind, s.call === e.call, e.ok]).toEqual(['start', 'end', 'project_read', 'read', true, true]);
      expect(e.ms).toBeGreaterThanOrEqual(0);
    } finally {
      await close();
    }
  });

  it('project_write sem camada nos argumentos: target e targets vêm do diff (até 5)', async () => {
    const { call, close, dir } = await setup();
    try {
      const moved = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
      for (const l of moved.scenes[0].layers) l.x = 300;
      await call('project_write', { dir, project: moved });
      const end = readActivity(dir).filter((x) => x.phase === 'end').at(-1)!;
      expect(end.kind).toBe('write');
      expect(end.targets).toHaveLength(5);
      expect(end.target).toEqual(end.targets![0]);
      expect(end.target).toMatchObject({ sceneId: 's1', layerId: 'L1', layerName: 'Camada 1' });
    } finally {
      await close();
    }
  });

  it('target sai dos argumentos (layer, scene, time/at) já no start', async () => {
    const { call, close, dir } = await setup();
    try {
      await call('timeline_edit', { dir, op: 'split', layer: 'L1', at: 1 });
      expect(readActivity(dir)[0].target).toMatchObject({ layerId: 'L1', time: 1 });
      await call('motion_apply', { dir, id: 'receita-que-nao-existe', scene: 0 });
      const starts = readActivity(dir).filter((x) => x.phase === 'start');
      expect(starts.at(-1)!.target).toEqual({ sceneIndex: 0 });
    } finally {
      await close();
    }
  });

  it('editor_requests done leva requestIds', async () => {
    const { call, close, dir } = await setup();
    try {
      const [r] = addRequests(dir, [{ kind: 'point', text: 'x', time: 0, points: [[0.5, 0.5]] }]);
      await call('editor_requests', { dir, action: 'done', ids: [r.id] });
      expect(readActivity(dir).map((x) => x.requestIds)).toEqual([[r.id], [r.id]]);
    } finally {
      await close();
    }
  });

  it('ferramenta que falha: end com ok:false', async () => {
    const { call, close, dir } = await setup();
    try {
      const r = await call('project_write', { dir, project: { bad: 1 } });
      expect(r.isError).toBe(true);
      const end = readActivity(dir).filter((x) => x.phase === 'end').at(-1)!;
      expect(end.ok).toBe(false);
      expect(end.tool).toBe('project_write');
    } finally {
      await close();
    }
  });

  it('activity.jsonl impossível de gravar não derruba a ferramenta', async () => {
    const { call, close, dir } = await setup();
    try {
      fs.mkdirSync(path.join(dir, '.motionlabs', 'activity.jsonl'), { recursive: true });
      const r = await call('project_read', { dir });
      expect(r.isError).toBe(false);
    } finally {
      await close();
    }
  });

  it('project_history undo_round conta como escrita', () => {
    expect(activityKind('project_history', { action: 'undo_round' })).toBe('write');
    expect(activityKind('project_history', { action: 'restore' })).toBe('write');
    expect(activityKind('project_history', { action: 'list' })).toBe('read');
    expect(activityKind('project_write')).toBe('write');
    expect(activityKind('render_stills')).toBe('render');
    expect(activityKind('render_wait')).toBe('render');
    expect(activityKind('ask_user')).toBe('ask');
    expect(activityKind('project_lint')).toBe('read');
  });

  it('dir apontando para o project.json também grava start e end', async () => {
    const { call, close, dir } = await setup();
    try {
      await call('project_read', { dir: path.join(dir, 'project.json') });
      const ev = readActivity(dir);
      expect(ev.map((x) => x.phase)).toEqual(['start', 'end']);
      expect(ev[0].call).toBe(ev[1].call);
    } finally {
      await close();
    }
  });

  it('handler que lança: end com ok:false e o erro continua subindo', async () => {
    const { close, dir } = await setup();
    try {
      const wrapped = createEnvelope({ place: (a) => a }).wrap('project_read', async () => {
        throw new Error('boom');
      });
      await expect(wrapped({ dir })).rejects.toThrow('boom');
      const ev = readActivity(dir);
      expect(ev.map((x) => x.phase)).toEqual(['start', 'end']);
      expect(ev[1]).toMatchObject({ ok: false, tool: 'project_read' });
      expect(ev[1].ms).toBeGreaterThanOrEqual(0);
    } finally {
      await close();
    }
  });
});
