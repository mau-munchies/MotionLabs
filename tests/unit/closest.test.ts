// "Você quis dizer": sugestão de nome nas recusas de receita, estilo, camada e regra de lint.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { applyRecipe } from '../../src/catalog';
import { closestName, didYouMean } from '../../src/model/closest';
import { closestName as fromSdk } from '../../src/sdk/components';
import { createProject, writeProject } from '../../src/node';
import { deleteLayer } from '../../src/sdk/edit';
import { layer, project, scene } from '../../src/sdk';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

async function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-closest-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Sugestões' });
  writeProject(dir, project({ name: 'Sugestões', scenes: [scene('Abertura', 2, [layer.text('Olá', { id: 'titulo_principal', name: 'Título' })])] }));
  const server = buildMcpServer({});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'closest-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, dir, close: () => client.close() };
}

describe('você quis dizer', () => {
  it('sugere o nome mais próximo', () => {
    expect(didYouMean('lowerthird', ['lower-third', 'toast'])).toBe(' — você quis dizer "lower-third"?');
    expect(didYouMean('xyz', ['lower-third'])).toBe('');
  });

  it('closestName continua o mesmo e o SDK reexporta', () => {
    expect(fromSdk).toBe(closestName);
    expect(closestName('lowerThird', ['lower-third'])).toBe('lower-third');
    expect(closestName('abcdefgh', ['zzzzzzzz'])).toBe('');
  });

  it('receita, estilo e camada inexistentes sugerem o nome certo no SDK/catálogo', () => {
    const p = project({ name: 'x', scenes: [scene('Abertura', 2, [layer.text('a', { id: 'titulo' })])] });
    expect(() => applyRecipe(p, 'toastt')).toThrow('você quis dizer "toast"');
    expect(() => applyRecipe(p, 'toast', {}, { style: 'tech ousado' })).toThrow('estilo inexistente: tech ousado — você quis dizer "tech-ousado"?');
    expect(() => applyRecipe(p, 'toast', {}, { layer: 'titullo' })).toThrow('você quis dizer "titulo"');
    expect(() => deleteLayer(p.scenes[0], 'titullo')).toThrow('você quis dizer "titulo"');
  });

  it('receita e regra de lint com sugestão (MCP)', async () => {
    const { call, dir, close } = await setup();
    try {
      expect((await call('motion_apply', { dir, id: 'toastt' })).text).toContain('você quis dizer "toast"');
      const r = await call('project_lint', { dir, rules: { 'tiny-txt': false } });
      expect(r.text).toMatch(/^Recusado \(unknown_name\): regra de lint inexistente: tiny-txt — você quis dizer "tiny-text"\?/);
      expect(r.text).toContain('→ regras: project_lint sem rules lista os nomes no relatório');
      // regra válida continua passando
      expect((await call('project_lint', { dir, rules: { 'tiny-text': false } })).isError).toBe(false);
    } finally {
      await close();
    }
  });

  it('camada inexistente no timeline_edit sugere o id real', async () => {
    const { call, dir, close } = await setup();
    try {
      const r = await call('timeline_edit', { dir, op: 'delete', layer: 'titulo_principall' });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('camada inexistente: titulo_principall');
      expect(r.text).toContain('você quis dizer "titulo_principal"');
    } finally {
      await close();
    }
  });
});
