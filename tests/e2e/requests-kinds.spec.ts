import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { readRequests } from '../../src/node/requests';

test('POST /api/requests/send aceita trecho, vão e movimento e recusa o inválido com 400', async ({ request }) => {
  const name = 'pedidos-tipos-e2e';
  const p = project({ name, width: 640, height: 360, scenes: [scene('s', 4, [layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' })])] });
  const saved = await request.post('/api/project/save-as', { data: { name, fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true });

  const send = (items: unknown[]) => request.post('/api/requests/send', { data: { dir, project: p, items } });
  const bad = await send([{ kind: 'range', text: 'x', time: 1, from: 2, to: 1 }]);
  expect(bad.status()).toBe(400);
  expect(await bad.text()).toContain('O pedido 1: trecho inválido');
  const unknown = await send([{ kind: 'banana', text: 'x', time: 1 }]);
  expect(unknown.status()).toBe(400);
  expect(((await unknown.json()) as { error: string }).error).toContain('tipo desconhecido "banana"');
  expect(readRequests(dir)).toEqual([]);

  const ok = await send([
    { kind: 'range', text: 'encurtar', time: 1.5, from: 1, to: 2, layerIds: ['box'] },
    { kind: 'gap', text: 'um título', time: 3.5, from: 3, to: 4, rowLayerId: 'box', before: 'box' },
    { kind: 'move', text: 'mais à direita', time: 1, layerId: 'box', points: [[0.5, 0.5], [0.8, 0.5]] },
  ]);
  expect(ok.ok(), await ok.text()).toBe(true);
  const { sent } = await ok.json() as { sent: string[] };
  expect(readRequests(dir).map((r) => [r.kind, r.from, r.to])).toEqual([['range', 1, 2], ['gap', 3, 4], ['move', undefined, undefined]]);
  for (const id of sent) expect(fs.existsSync(path.join(dir, '.motionlabs', 'requests', `${id}.png`)), id).toBe(true);
});

test('PNG de um pedido de movimento desenha a seta de onde a camada está até onde ir', async ({ request, page }) => {
  const name = 'pedido-movimento-png-e2e';
  const p = project({ name, width: 640, height: 360, scenes: [scene('s', 4, [layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' })])] });
  const saved = await request.post('/api/project/save-as', { data: { name, fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true });
  const ok = await request.post('/api/requests/send', { data: { dir, project: p, items: [{ kind: 'move', text: 'mais à direita', time: 1, layerId: 'box', points: [[0.5, 0.5], [0.8, 0.5]] }] } });
  expect(ok.ok(), await ok.text()).toBe(true);
  const { sent } = await ok.json() as { sent: string[] };
  const png = fs.readFileSync(path.join(dir, '.motionlabs', 'requests', `${sent[0]}.png`)).toString('base64');
  // pixels no meio da seta (fora da caixa) e logo antes da ponta: o traço âmbar/vermelho do pedido
  const rgb = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return [[450, 180], [505, 180]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3)));
  }, png);
  for (const [r, g, b] of rgb) expect([r > 180, g < 110, b < 130], JSON.stringify(rgb)).toEqual([true, true, true]); // #E5384F
});
