// CSRF no Studio: um site de fora não pode mandar POST (ex.: text/plain "simples", sem preflight) para as rotas /api — o
// upload cru (assets, marcas) aceitava. CLI, MCP e scripts (sem Origin) continuam valendo, e o próprio Studio também.
import http from 'node:http';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crossSiteGuard } from '../../server/csrf';

let server: Server;
let port = 0;
beforeAll(async () => {
  const app = express();
  app.use('/api', crossSiteGuard(() => `http://127.0.0.1:${port}`));
  app.post('/api/assets', express.raw({ type: '*/*' }), (_req, res) => void res.json({ ok: true }));
  app.get('/api/config', (_req, res) => void res.json({ ok: true }));
  app.post('/outra', (_req, res) => void res.json({ ok: true }));
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  port = (server.address() as { port: number }).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

/** http.request: deixa mandar Origin e Sec-Fetch-Site como um navegador mandaria */
function send(method: string, path: string, headers: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { 'content-type': 'text/plain', ...headers } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end(method === 'GET' ? undefined : 'x');
  });
}

describe('crossSiteGuard', () => {
  it('POST de outro site (Sec-Fetch-Site cross-site) é recusado com 403', async () => {
    expect(await send('POST', '/api/assets', { 'sec-fetch-site': 'cross-site', origin: 'https://mal.example' })).toBe(403);
    expect(await send('POST', '/api/assets', { 'sec-fetch-site': 'cross-site' })).toBe(403);
  });

  it('Origin presente e diferente do Studio: 403 (outra porta do localhost, null, outro site)', async () => {
    expect(await send('POST', '/api/assets', { origin: 'https://mal.example' })).toBe(403);
    expect(await send('POST', '/api/assets', { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-site' })).toBe(403);
    expect(await send('POST', '/api/assets', { origin: 'null' })).toBe(403);
    expect(await send('PUT', '/api/assets', { origin: 'https://mal.example' })).toBe(403);
    expect(await send('DELETE', '/api/assets', { origin: 'https://mal.example' })).toBe(403);
  });

  it('o próprio Studio (mesma origem, qualquer nome de loopback na porta) passa', async () => {
    expect(await send('POST', '/api/assets', { origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' })).toBe(200);
    expect(await send('POST', '/api/assets', { origin: `http://localhost:${port}` })).toBe(200);
  });

  it('sem Origin (CLI, MCP, scripts, testes) passa; GET nunca é barrado', async () => {
    expect(await send('POST', '/api/assets')).toBe(200);
    expect(await send('GET', '/api/config', { origin: 'https://mal.example', 'sec-fetch-site': 'cross-site' })).toBe(200);
  });
});
