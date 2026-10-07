// MCP replies in HTTP mode (remote agents, QA P2-19/P3-33): paths relative to the root, download routes, no leaks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { previewPath } from '../../src/catalog/preview';
import { buildMcpServer } from '../../mcp/server';

async function connect(http?: { root: string }) {
  const server = buildMcpServer(http ? { http } : {});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'paths-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close() };
}

describe('MCP paths in HTTP mode', () => {
  it('project folders come back relative to the root and errors do not leak the machine path', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-root-'));
    const { call, close } = await connect({ root });
    try {
      // http.ts resolves path arguments against the root before the tool runs
      const created = await call('project_create', { dir: path.join(root, 'remoto.motion'), aspect: '9:16' });
      expect(created.text).toMatch(/^Criado: remoto\.motion\n/);
      const missing = await call('project_read', { dir: path.join(root, 'nada', 'x.motion') });
      expect(missing.isError).toBe(true);
      expect(missing.text).not.toContain(root);
      expect(missing.text.toLowerCase()).not.toContain(root.toLowerCase().replace(/\\/g, '/'));
      if (previewPath('toast')) {
        const found = await call('motion_catalog_search', { query: 'toast', params: false });
        expect(found.text).toContain('prévia: GET /catalog/toast.webp');
        expect(found.text).not.toMatch(/[A-Za-z]:[\\/]|examples[\\/]out/);
      }
    } finally {
      await close();
    }
  });

  it('local mode keeps absolute paths', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-local-'));
    const { call, close } = await connect();
    try {
      const dir = path.join(root, 'local.motion');
      expect((await call('project_create', { dir, aspect: '9:16' })).text).toContain(`Criado: ${dir}`);
    } finally {
      await close();
    }
  });
});
