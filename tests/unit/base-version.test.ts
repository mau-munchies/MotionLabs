// baseVersion: a gravação é recusada quando o projeto mudou depois da leitura do agente; recusas do MCP com motivo e dica.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { refusalFromError, refuse } from '../../mcp/reply';
import { ConflictError, createProject, readProject, writeProject } from '../../src/node/io';
import { editProject } from '../../src/node/edit';
import { projectVersion } from '../../src/node/projectVersion';
import { layer, project, scene } from '../../src/sdk';

const closers: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function setup() {
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'base-version-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false, structured: r.structuredContent };
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-basever-'));
  closers.push(async () => {
    await client.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'base', aspect: '9:16' });
  const p = project({ name: 'base', aspect: '9:16', scenes: [scene('a', 6, [layer.rect({ id: 'r', width: 100, height: 100, x: 100, start: 0, duration: 4 })])] });
  writeProject(dir, p);
  const current = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  return { call, dir, project: current };
}

/** "a pessoa" grava por fora (como o Studio), depois da leitura do agente */
function editOutside(dir: string) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  p.scenes[0].name = 'Mudada no Studio';
  p.scenes[0].layers[0].props.width = 333;
  writeProject(dir, p);
  return p;
}

describe('baseVersion no motor', () => {
  it('writeProject recusa sem gravar quando o projeto mudou, e diz o que mudou', async () => {
    const { call, dir } = await setup();
    const v = (await call('project_read', { dir })).text.match(/versão: (\w{12})/)![1];
    const mine = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
    editOutside(dir);
    const after = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
    mine.name = 'do agente';
    let err: unknown;
    try {
      writeProject(dir, mine, { baseVersion: v });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ConflictError);
    const c = err as ConflictError;
    expect(c.base).toBe(v);
    expect(c.current).toBe(projectVersion(dir));
    expect(c.changes).not.toBeNull();
    expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).toBe(after);
  });

  it('editProject repassa baseVersion', async () => {
    const { dir } = await setup();
    const v = projectVersion(dir)!;
    editOutside(dir);
    expect(() => editProject(dir, { op: 'delete', layer: 'r' }, { baseVersion: v })).toThrow(ConflictError);
    expect(readProject(dir).scenes[0].layers).toHaveLength(1);
  });

  it('depois de gravar a versão fica guardada (rememberVersion)', async () => {
    const { dir } = await setup();
    const v = projectVersion(dir)!;
    expect(fs.existsSync(path.join(dir, '.motionlabs', 'versions', `${v}.json`))).toBe(true);
  });
});

describe('baseVersion no MCP', () => {
  it('grava por fora e recusa', async () => {
    const { call, dir } = await setup();
    const v = (await call('project_read', { dir })).text.match(/versão: (\w{12})/)![1];
    const p = editOutside(dir);
    const r = await call('project_write', { dir, project: p, baseVersion: v });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^Recusado \(conflict\): /);
    expect(r.text).toContain('o projeto mudou desde a versão');
    expect(r.text).toContain('"Retângulo" (r)');
    expect(r.text).toMatch(/\n→ leia de novo \(project_read\)/);
    expect(r.structured).toMatchObject({ ok: false, kind: 'conflict' });
    expect(r.structured!.hint).toMatch(/^leia de novo/);
  });

  it('base desconhecida: recusa sem diff e sem exceção crua', async () => {
    const { call, dir, project: p } = await setup();
    const r = await call('project_write', { dir, project: p, baseVersion: 'abcdefabcdef' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^Recusado \(conflict\): .*\n→ leia de novo/s);
    expect(r.text).toContain('não sei dizer o que mudou');
  });

  it('base certa grava e devolve a versão nova', async () => {
    const { call, dir, project: p } = await setup();
    const v = projectVersion(dir)!;
    const r = await call('project_write', { dir, project: { ...p, name: 'x' }, baseVersion: v });
    expect(r.isError).toBe(false);
    const nova = r.text.match(/\nversão: ([0-9a-f]{12})/)![1];
    expect(nova).not.toBe(v);
    expect(nova).toBe(projectVersion(dir));
  });

  it('baseVersion com formato inválido é recusado pelo esquema', async () => {
    const { call, dir, project: p } = await setup();
    const r = await call('project_write', { dir, project: p, baseVersion: 'zzz' });
    expect(r.isError).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).name).toBe('base');
  });

  it('timeline_edit e motion_apply respeitam baseVersion', async () => {
    const { call, dir } = await setup();
    const old = projectVersion(dir)!;
    editOutside(dir);
    const t = await call('timeline_edit', { dir, op: 'delete', layer: 'r', baseVersion: old });
    expect(t.isError).toBe(true);
    expect(t.text).toMatch(/^Recusado \(conflict\): /);
    const m = await call('motion_apply', { dir, id: 'toast', baseVersion: old });
    expect(m.isError).toBe(true);
    expect(m.text).toMatch(/^Recusado \(conflict\): /);
    const f = await call('motion_apply', { dir, id: 'finish', baseVersion: old });
    expect(f.isError).toBe(true);
    expect(f.text).toMatch(/^Recusado \(conflict\): /);
    expect(readProject(dir).scenes[0].layers).toHaveLength(1);
    // com a versão atual as duas gravam e devolvem a versão nova
    const now = projectVersion(dir)!;
    const ok = await call('motion_apply', { dir, id: 'toast', baseVersion: now });
    expect(ok.isError).toBe(false);
    // a linha "Desfazer" do envelope vem depois da versão
    expect(ok.text).toMatch(/\nversão: [0-9a-f]{12}(\n|$)/);
    const v2 = projectVersion(dir)!;
    const ok2 = await call('timeline_edit', { dir, op: 'delete', layer: 'r', baseVersion: v2 });
    expect(ok2.isError).toBe(false);
    expect(ok2.text).toContain(`versão: ${projectVersion(dir)}`);
  });

  it('sem baseVersion continua como na 1.3', async () => {
    const { call, dir, project: p } = await setup();
    editOutside(dir);
    const r = await call('project_write', { dir, project: { ...p, name: 'sem base' } });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/^Gravado em /);
    expect(readProject(dir).name).toBe('sem base');
  });
});

describe('recusas do MCP', () => {
  it('projeto inexistente vira not_found com dica', async () => {
    const { call } = await setup();
    const r = await call('project_read', { dir: path.join(os.tmpdir(), 'ml-nao-existe-xyz.motion') });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^Recusado \(not_found\): project\.json não encontrado/);
    expect(r.text).toContain('\n→ confira o caminho do projeto (dir)');
    expect(r.structured).toMatchObject({ ok: false, kind: 'not_found' });
  });

  it('erro de receita ou de edição vira invalid; o texto continua começando pela mensagem', async () => {
    const { call, dir } = await setup();
    const r = await call('motion_apply', { dir, id: 'receita-que-nao-existe' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^Recusado \(invalid\): /);
    expect(r.text).toContain('\n→ corrija o que a mensagem aponta');
    const e = await call('timeline_edit', { dir, op: 'delete', layer: 'nao-existe' });
    expect(e.text).toMatch(/^Recusado \(invalid\): camada inexistente/);
  });

  it('refusalFromError: exceção crua e prefixo "Erro:" não vazam', () => {
    const r = refusalFromError(new Error('Erro: algo quebrou'));
    expect(r.structuredContent).toMatchObject({ ok: false, kind: 'invalid', reason: 'algo quebrou' });
    expect(refusalFromError('texto').content[0].text).toMatch(/^Recusado \(invalid\): texto\n→ /);
    expect(refuse('conflict', 'r', 'h').content[0].text).toBe('Recusado (conflict): r\n→ h');
  });
});

describe('baseVersion na CLI', () => {
  it('apply --base-version velha recusa com código 3 e não grava', async () => {
    const { dir } = await setup();
    const before = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
    const r = spawnSync(process.execPath, ['bin/motionlabs.mjs', 'apply', dir, 'toast', '--base-version', 'abcdefabcdef'], { encoding: 'utf8' });
    expect(r.status).toBe(3);
    // a CLI recompilada avisa antes no stderr ("recompilando a CLI"): a recusa é a linha que importa, não a primeira
    expect(r.stderr).toMatch(/^Recusado \(conflict\): /m);
    expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).toBe(before);
  }, 60000);

  it('info e validate mostram a versão do projeto (fonte do --base-version)', async () => {
    const { dir } = await setup();
    const v = projectVersion(dir)!;
    for (const cmd of ['info', 'validate']) {
      const r = spawnSync(process.execPath, ['bin/motionlabs.mjs', cmd, dir], { encoding: 'utf8' });
      expect(r.status, `${cmd}: ${r.stderr}`).toBe(0);
      expect(r.stdout, cmd).toContain(`versão: ${v}`);
    }
  }, 60000);
});
