// render_video / render_wait / project_read no MCP, sem navegador: o que não precisa renderizar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { refuseRender } from '../../mcp/reply';
import { createProject } from '../../src/node';
import { classifyRenderFailure } from '../../src/node/renderFailure';
import { renderFingerprint, writeRenderMeta } from '../../src/node/renderMeta';

async function connect() {
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'render-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false, sc: r.structuredContent };
  };
  return { call, close: () => client.close() };
}

describe('render no MCP', () => {
  it('project_read: a linha do último export vem antes da versão; sem meta, nenhuma linha', async () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-rmcp-')), 'p.motion');
    createProject(dir, { name: 'p' });
    const { call, close } = await connect();
    try {
      expect((await call('project_read', { dir })).text).not.toContain('último export');
      const out = path.join(dir, 'exports', 'p.mp4');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, 'x');
      const opts = { format: 'mp4' as const, transparent: false, draft: false };
      writeRenderMeta(dir, {
        out, status: 'done', fingerprint: renderFingerprint(dir, opts), opts, width: 2, height: 2, fps: 30, durationSec: 1, frames: 30,
        startedAt: Date.now(), finishedAt: Date.now(), seconds: 1, bytes: 1,
      });
      const t = (await call('project_read', { dir })).text;
      expect(t).toMatch(/último export: .*p\.mp4 · mp4 · atualizado\nversão: [0-9a-f]{12}/);
      // sem force, atualizado e sem job em curso: responde na hora, sem abrir navegador
      const again = await call('render_video', { dir, out });
      expect(again.isError).toBe(false);
      expect(again.text).toMatch(/^MP4 \(H\.264\): .*p\.mp4\n2×2 · 1s · 30 frames · render em 1\.0s\nJá estava renderizado e atualizado: nada mudou/);
      // o projeto muda: desatualizado
      const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
      p.name = 'outro';
      fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p));
      expect((await call('project_read', { dir })).text).toContain('desatualizado');
    } finally {
      await close();
    }
  });

  it('recusas: draft fora de mp4, job desconhecido e falha classificada', async () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-rmcp-')), 'p.motion');
    createProject(dir, { name: 'p' });
    const { call, close } = await connect();
    try {
      const d = await call('render_video', { dir, format: 'gif', draft: true });
      expect(d.isError).toBe(true);
      expect(d.text).toMatch(/^Recusado \(invalid\): draft só sai em mp4\n→ tire draft ou use format mp4/);
      const w = await call('render_wait', { job: 'rinexistente' });
      expect(w.text).toMatch(/^Recusado \(not_found\): job rinexistente não existe \(o servidor reiniciou ou ele terminou há mais de 10 min\)\n→ chame render_video/);
      expect(w.sc).toMatchObject({ kind: 'not_found' });
    } finally {
      await close();
    }
  });

  it('refuseRender: render_failed com o código; detalhe só em unknown/encoder_missing', () => {
    const disk = refuseRender(classifyRenderFailure({ message: 'x', code: 'ENOSPC' }));
    expect(disk.isError).toBe(true);
    expect(disk.content[0].text).toMatch(/^Recusado \(render_failed\): disk_full — .*\n→ libere espaço/);
    expect(disk.structuredContent).toMatchObject({ ok: false, kind: 'render_failed', code: 'disk_full' });
    const unk = refuseRender(classifyRenderFailure({ message: 'algo estranho', log: 'ultima linha do log' }));
    expect(unk.structuredContent.code).toBe('unknown');
    expect(unk.content[0].text).toMatch(/\n→ [^\n]*\n[\s\S]*ultima linha do log$/);
    expect(disk.content[0].text).not.toContain('\nx');
  });
});
