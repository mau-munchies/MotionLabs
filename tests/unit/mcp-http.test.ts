import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildMcpHttpApp, confineArgs, insideRoot } from '../../mcp/http';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-mcp-http-'));
fs.writeFileSync(path.join(root, 'hello.txt'), 'oi');
let base = '';
let close: () => void;

beforeAll(async () => {
  const app = buildMcpHttpApp({ root, token: 's3cr3t', requireToken: true });
  await new Promise<void>((res) => {
    const srv = app.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
      res();
    });
    close = () => srv.close();
  });
});
afterAll(() => close?.());

const rpc = (body: unknown, token = 's3cr3t') =>
  fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

describe('MCP over HTTP', () => {
  it('confines paths to the root', () => {
    expect(insideRoot(root, 'a/b.motion').ok).toBe(true);
    expect(insideRoot(root, '../fora').ok).toBe(false);
    expect(insideRoot(root, path.parse(root).root).ok).toBe(false);
    const args: Record<string, unknown> = { dir: 'x.motion', project: { dir: '/etc' } };
    expect(confineArgs(root, args)).toBeNull();
    expect(args.dir).toBe(path.join(root, 'x.motion'));
    expect(confineArgs(root, { dir: '../../etc' })).toMatch(/fora da pasta permitida/);
    // a relative output lands next to the project
    const out: Record<string, unknown> = { dir: 'p.motion', out: 'video.mp4' };
    expect(confineArgs(root, out)).toBeNull();
    expect(out.out).toBe(path.join(root, 'p.motion', 'video.mp4'));
    // lists of paths are confined too; raw SVG text is not a path
    expect(confineArgs(root, { files: ['ok.png', '../../x.png'] })).toMatch(/files: "..\/..\/x.png"/);
    const svg = { svg: '<svg viewBox="0 0 10 10"/>' };
    expect(confineArgs(root, svg)).toBeNull();
    expect(svg.svg).toBe('<svg viewBox="0 0 10 10"/>');
  });

  it('a link inside the root that points outside does not escape', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-outside-'));
    fs.writeFileSync(path.join(outside, 'segredo.txt'), 'x');
    const link = path.join(root, 'atalho');
    try {
      fs.symlinkSync(outside, link, 'junction');
    } catch {
      return; // no permission to create links here: nothing to test
    }
    expect(insideRoot(root, 'atalho/segredo.txt').ok).toBe(false);
    expect(insideRoot(root, 'atalho/novo.motion').ok).toBe(false);
  });

  it('localhost mode without token refuses foreign Host headers (DNS rebinding)', async () => {
    const app = buildMcpHttpApp({ root, requireToken: false, allowedHosts: ['127.0.0.1:1', 'localhost:1'] });
    await new Promise<void>((res) => {
      const srv = app.listen(0, '127.0.0.1', async () => {
        const port = (srv.address() as AddressInfo).port;
        const app2 = buildMcpHttpApp({ root, requireToken: false, allowedHosts: [`127.0.0.1:${port}`] });
        srv.close();
        const srv2 = app2.listen(port, '127.0.0.1', async () => {
          const ok = await fetch(`http://127.0.0.1:${port}/health`);
          expect(ok.status).toBe(200);
          const { request } = await import('node:http');
          const status = await new Promise<number>((r) => {
            request({ host: '127.0.0.1', port, path: '/health', headers: { Host: 'evil.example.com' } }, (resp) => r(resp.statusCode ?? 0)).end();
          });
          expect(status).toBe(403);
          srv2.close();
          res();
        });
      });
    });
  });

  it('refuses requests without the token', async () => {
    const r = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'errado');
    expect(r.status).toBe(401);
  });

  it('lists the same tools as the stdio server', async () => {
    const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(init.status).toBe(200);
    const r = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const text = await r.text();
    expect(text).toContain('project_validate');
  });

  it('refuses a tool call that points outside the root', async () => {
    const r = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'project_read', arguments: { dir: '../../../Windows' } } });
    expect(await r.text()).toMatch(/Recusado: dir/);
  });

  it('serves files inside the root only', async () => {
    const ok = await fetch(`${base}/files/hello.txt`, { headers: { Authorization: 'Bearer s3cr3t' } });
    expect(await ok.text()).toBe('oi');
    const out = await fetch(`${base}/files/..%2F..%2Fsecret`, { headers: { Authorization: 'Bearer s3cr3t' } });
    expect(out.status).toBe(404);
    const noTok = await fetch(`${base}/files/hello.txt`);
    expect(noTok.status).toBe(401);
  });
});
