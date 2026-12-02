// Versão do projeto (hash do project.json) e cache das últimas versões vistas pelo agente.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject } from '../../src/node';
import { VERSIONS_KEEP, projectVersion, recallVersion, rememberVersion, versionOfText } from '../../src/node/projectVersion';
import { buildMcpServer } from '../../mcp/server';

const dirs: string[] = [];
function tmpProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-version-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Versão' });
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

async function connect() {
  const server = buildMcpServer({});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'version-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close() };
}

describe('versão do projeto', () => {
  it('a versão muda quando o arquivo muda e é estável quando não muda', () => {
    const dir = tmpProject();
    const v1 = projectVersion(dir);
    expect(v1).toMatch(/^[0-9a-f]{12}$/);
    expect(projectVersion(dir)).toBe(v1);
    fs.appendFileSync(path.join(dir, 'project.json'), ' ');
    expect(projectVersion(dir)).not.toBe(v1);
  });

  it('versionOfText calcula o mesmo valor sobre o texto lido', () => {
    const dir = tmpProject();
    const text = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
    expect(versionOfText(text)).toBe(projectVersion(dir));
  });

  it('guarda até 8 versões e devolve a guardada', () => {
    const dir = tmpProject();
    expect(VERSIONS_KEEP).toBe(8);
    const first = rememberVersion(dir)!;
    for (let i = 0; i < 9; i++) {
      fs.appendFileSync(path.join(dir, 'project.json'), ' ');
      rememberVersion(dir);
    }
    expect(fs.readdirSync(path.join(dir, '.motionlabs', 'versions')).filter((f) => f.endsWith('.json'))).toHaveLength(8);
    expect(recallVersion(dir, first)).toBeNull();
    expect(recallVersion(dir, projectVersion(dir)!)).toMatchObject({ scenes: expect.any(Array) });
  });

  it('recallVersion rejeita versões que não são 12 hex (sem sair da pasta)', () => {
    const dir = tmpProject();
    rememberVersion(dir);
    expect(recallVersion(dir, '../../project')).toBeNull();
    expect(recallVersion(dir, 'ffffffffffff')).toBeNull();
  });

  it('projeto inexistente: null, sem lançar', () => {
    expect(projectVersion(path.join(os.tmpdir(), 'nao-existe.motion'))).toBeNull();
    expect(rememberVersion(path.join(os.tmpdir(), 'nao-existe.motion'))).toBeNull();
  });

  it('project_read mostra a versão no fim e a guarda no cache', async () => {
    const dir = tmpProject();
    const { call, close } = await connect();
    try {
      const r = await call('project_read', { dir });
      expect(r.isError).toBe(false);
      expect(r.text).toMatch(/\nversão: [0-9a-f]{12} \(passe baseVersion ao gravar\)$/);
      const v = /versão: ([0-9a-f]{12})/.exec(r.text)![1];
      expect(v).toBe(projectVersion(dir));
      expect(recallVersion(dir, v)).toMatchObject({ scenes: expect.any(Array) });
    } finally {
      await close();
    }
  });
});
