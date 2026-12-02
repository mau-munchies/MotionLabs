// render_stills { out }: grava a folha num PNG (passada cega do crítico); em modo HTTP só dentro da raiz.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
vi.mock('../../src/node/engine', async (orig) => ({
  ...(await orig<typeof import('../../src/node/engine')>()),
  renderStills: vi.fn(async () => ({ sheet: PNG, times: [0, 0.5], uniform: [] })),
}));

import { buildMcpServer } from '../../mcp/server';
import { writeProject } from '../../src/node';
import { layer, project, scene } from '../../src/sdk';

async function connect(http?: { root: string }) {
  const server = buildMcpServer(http ? { http } : {});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'stills-out-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (args: Record<string, unknown>) => {
    const r = (await client.callTool({ name: 'render_stills', arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close() };
}

const roots: string[] = [];
afterEach(() => { for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-stills-out-'));
  roots.push(root);
  const dir = path.join(root, 'v.motion');
  writeProject(dir, project({ name: 'v', aspect: '9:16', scenes: [scene('a', 1, [layer.rect({ x: 540, y: 960, width: 200, height: 200, color: '#fff' })])] }));
  return { root, dir };
}

describe('render_stills out', () => {
  it('grava a folha (relativo à pasta do projeto, criando pastas) e avisa no fim', async () => {
    const { dir } = makeProject();
    const { call, close } = await connect();
    try {
      const r = await call({ dir, every: 0.5, out: '.motionlabs/critica/geral.png' });
      const target = path.join(dir, '.motionlabs', 'critica', 'geral.png');
      expect(fs.readFileSync(target)).toEqual(PNG);
      expect(r.text.split('\n').at(-1)).toBe(`Folha gravada em ${target}`);
      const plain = await call({ dir, every: 0.5 });
      expect(plain.text).not.toContain('Folha gravada');
    } finally {
      await close();
    }
  });

  it('modo HTTP: caminho relativo na resposta, e fora da raiz é recusado', async () => {
    const { root, dir } = makeProject();
    const { call, close } = await connect({ root });
    try {
      const ok = await call({ dir, every: 0.5, out: 'cortes.png' });
      expect(ok.text.split('\n').at(-1)).toBe('Folha gravada em v.motion/cortes.png');
      expect(fs.existsSync(path.join(dir, 'cortes.png'))).toBe(true);
      const outside = path.join(path.dirname(root), 'fora.png');
      for (const out of [outside, '../../fora.png']) {
        const bad = await call({ dir, every: 0.5, out });
        expect(bad.isError).toBe(true);
        expect(bad.text).toContain('fora da pasta permitida');
      }
      expect(fs.existsSync(outside)).toBe(false);
    } finally {
      await close();
    }
  });
});
