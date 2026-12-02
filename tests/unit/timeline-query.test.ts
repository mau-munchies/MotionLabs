import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { createProject, writeProject } from '../../src/node';
import { formatTimelineQuery, timelineQuery } from '../../src/model/timelineQuery';
import { kf, layer, project, scene } from '../../src/sdk';
import type { Project } from '../../src/model/schema';

/** camada de teste: nome, início na cena, duração e keyframes { prop: [[tempo da camada, valor], …] } */
const L = (name: string, start: number, duration: number, keys: Record<string, [number, number][]> = {}) => {
  const l = layer.rect({ x: 100, y: 100, width: 50, height: 50, color: '#fff', id: name.toLowerCase(), name, start, duration });
  return Object.assign(l, { keyframes: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.map(([t, x]) => kf(t, x))])) });
};
const projectWith = (scenes: { name: string; duration: number; layers: ReturnType<typeof L>[] }[]): Project =>
  project({ name: 'q', aspect: '9:16', scenes: scenes.map((s) => scene(s.name, s.duration, s.layers)) });

const p = projectWith([
  { name: 'Abre', duration: 2, layers: [L('T', 0, 2, { x: [[0.5, 0], [1, 100]] })] },
  { name: 'Fim', duration: 3, layers: [L('Logo', 1, 2)] },
]);

describe('timeline_query (modelo)', () => {
  it('at no meio da 2ª cena: tempo do filme e local separados', () => {
    expect(timelineQuery(p, { at: 3.5 })).toEqual([
      expect.objectContaining({ scene: 1, layerName: 'Logo', filmStart: 3, filmEnd: 5, localStart: 1, animating: [], path: 'scenes[1].layers[0]' }),
    ]);
  });

  it('janela pega animação que cruza', () => {
    const [h] = timelineQuery(p, { from: 0.8, to: 1.2 });
    expect(h.animating).toEqual([{ prop: 'x', from: 0.5, to: 1 }]);
    expect(timelineQuery(p, { from: 1.2, to: 1.8 })[0].animating).toEqual([]);
  });

  it('keyframes da camada contam desde o início da camada, no tempo do filme', () => {
    const [h] = timelineQuery(projectWith([{ name: 'A', duration: 1, layers: [] }, { name: 'B', duration: 4, layers: [L('Tit', 1, 2, { opacity: [[0.2, 0], [0.6, 1]] })] }]), { at: 2.5 });
    expect(h.animating).toEqual([{ prop: 'opacity', from: 2.2, to: 2.6 }]);
  });

  it('camada por nome ou id e sugestão quando erra', () => {
    expect(timelineQuery(p, { from: 0, to: 5, layer: 'Logo' })).toHaveLength(1);
    expect(timelineQuery(p, { from: 0, to: 5, layer: 'logo' })).toHaveLength(1);
    expect(() => timelineQuery(p, { at: 1, layer: 'Lgo' })).toThrow(/você quis dizer "Logo"/);
  });

  it('nada na tela', () => {
    expect(formatTimelineQuery(timelineQuery(p, { at: 1.95, layer: 'Logo' }), { at: 1.95 })).toBe('nada na tela nesse trecho');
  });

  it('ordem: cena e depois de trás para a frente; camada oculta fora', () => {
    const q = projectWith([{ name: 'A', duration: 3, layers: [L('Fundo', 0, 3), L('Meio', 0, 3), L('Frente', 0, 3)] }]);
    q.scenes[0].layers[1].visible = false;
    expect(timelineQuery(q, { at: 1 }).map((h) => h.layerName)).toEqual(['Fundo', 'Frente']);
  });

  it('linha formatada: tempos do filme, cena + deslocamento local, animação e caminho', () => {
    const q = projectWith([{ name: 'A', duration: 1, layers: [] }, { name: 'Abre', duration: 4, layers: [L('Fundo', 0, 4), L('Título', 0.2, 1.8, { x: [[0, 0], [0.6, 5]], opacity: [[0, 0], [0.3, 1]] })] }]);
    expect(formatTimelineQuery(timelineQuery(q, { from: 1.1, to: 1.4 }), {})).toBe(
      '1.000–5.000 s (cena 2 "Abre" +0.000) "Fundo" shape · scenes[1].layers[0]\n' +
        '1.200–3.000 s (cena 2 "Abre" +0.200) "Título" shape · animando x 1.2–1.8, opacity 1.2–1.5 · scenes[1].layers[1]',
    );
  });

  it('números com 3 casas e janela inválida', () => {
    const q = projectWith([{ name: 'A', duration: 3, layers: [L('X', 0.12345, 1.11111)] }]);
    expect(timelineQuery(q, { at: 0.5 })[0]).toMatchObject({ filmStart: 0.123, filmEnd: 1.235, localStart: 0.123 });
    expect(() => timelineQuery(q, { from: 2, to: 1 })).toThrow(/depois/);
  });
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

async function connect() {
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'tq-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    client,
    call: async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { text?: string }[]; isError?: boolean; structuredContent?: { kind?: string; hint?: string } };
      return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false, sc: r.structuredContent };
    },
  };
}

describe('timeline_query (MCP)', () => {
  it('aceita TimeSpec, exige at ou from+to e sugere o nome da camada', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-tq-'));
    dirs.push(root);
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'Q' });
    writeProject(dir, p);
    const { client, call } = await connect();
    try {
      const tools = (await client.listTools()).tools;
      expect(tools.find((t) => t.name === 'timeline_query')?.annotations?.readOnlyHint).toBe(true);
      const ok = await call('timeline_query', { dir, at: 'f105' }); // 3.5 s a 30 fps
      expect(ok.isError).toBe(false);
      expect(ok.text).toContain('"Logo"');
      expect(ok.text).toContain('scenes[1].layers[0]');
      const none = await call('timeline_query', { dir });
      expect(none.isError).toBe(true);
      expect(none.sc).toMatchObject({ kind: 'invalid', hint: 'passe at ou from e to' });
      expect((await call('timeline_query', { dir, from: 1 })).sc?.kind).toBe('invalid');
      const bad = await call('timeline_query', { dir, at: 1, layer: 'Lgo' });
      expect(bad.isError).toBe(true);
      expect(bad.text).toMatch(/você quis dizer "Logo"/);
    } finally {
      await client.close();
    }
  });
});
