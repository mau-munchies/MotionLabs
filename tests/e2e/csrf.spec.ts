import { expect, test } from '@playwright/test';

// CSRF: o servidor de verdade recusa POST de outro site (upload cru incluso) e segue aceitando o próprio Studio e a CLI.
test('POST de outro site nas rotas /api: 403; o Studio e clientes sem Origin seguem valendo', async ({ request, page }) => {
  const evil = await request.post('/api/workdir', { headers: { origin: 'https://mal.example', 'sec-fetch-site': 'cross-site', 'content-type': 'text/plain' }, data: 'x' });
  expect(evil.status()).toBe(403);
  const upload = await request.post('/api/assets?dir=x&name=a.txt', { headers: { origin: 'https://mal.example', 'content-type': 'text/plain' }, data: 'x' });
  expect(upload.status()).toBe(403);
  expect((await request.post('/api/workdir', { data: {} })).ok()).toBe(true); // sem Origin (CLI, MCP, scripts)
  await page.goto('/');
  const fromStudio = await page.evaluate(async () => (await fetch('/api/workdir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status);
  expect(fromStudio).toBe(200);
});
