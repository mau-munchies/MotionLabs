import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { createProject, formatMeasure, measureLayer, writeProject } from '../../src/node';
import { comp, kf, layer, project, scene } from '../../src/sdk';

const caixa = layer.rect({ id: 'caixa', x: 540, y: 960, width: 200, height: 100, color: '#ff0000', keys: { x: [kf(0, 540), kf(1, 640)] } });
const titulo = layer.text('Olá', { id: 'titulo', x: 540, y: 300, size: 100, font: 'Inter' });
const p = project({ name: 'm', aspect: '9:16', scenes: [scene('Abre', 2, [caixa])] });
const zoom = project({ name: 'z', aspect: '9:16', scenes: [scene('Abre', 2, [titulo, layer.camera({ zoom: 2 })])] });

describe('measureLayer', () => {
  it('caixa exata no tempo do filme', () => {
    const m = measureLayer(p, { layer: 'caixa', at: 1 });
    expect(m.box).toEqual({ x0: 540, y0: 910, x1: 740, y1: 1010, w: 200, h: 100, cx: 640, cy: 960 });
    expect([m.inside, m.opacity, m.color]).toEqual([1, 1, '#ff0000']);
    expect(m.active).toBe(true);
  });

  it('tamanho de fonte na tela inclui o zoom da câmera', () => {
    expect(measureLayer(zoom, { layer: 'titulo', at: 0.5 }).font).toMatchObject({ family: 'Inter', size: 100, screenSize: 200, measured: true });
  });

  it('nome errado sugere', () => {
    expect(() => measureLayer(p, { layer: 'caxa', at: 1 })).toThrow(/você quis dizer "caixa"/);
  });

  it('fonte não embutida vem como estimada', () => {
    const q = project({ name: 'e', aspect: '9:16', scenes: [scene('Abre', 2, [layer.text('Olá', { id: 't', x: 540, y: 300, size: 80, font: 'Fonte Inventada' })])] });
    const m = measureLayer(q, { layer: 't', at: 0 });
    expect(m.font?.measured).toBe(false);
    expect(formatMeasure(m)).toContain('(estimada)');
  });

  it('caixa fora do quadro: fração dentro', () => {
    const fora = layer.rect({ id: 'fora', x: 1080, y: 960, width: 200, height: 100, color: '#fff' });
    const q = project({ name: 'f', aspect: '9:16', scenes: [scene('Abre', 2, [fora])] });
    expect(measureLayer(q, { layer: 'fora', at: 0 }).inside).toBe(0.5);
  });

  it('o texto do formatMeasure segue o modelo', () => {
    const m = measureLayer(zoom, { layer: 'titulo', at: 0.5 });
    expect(formatMeasure(m)).toMatch(/^"Olá" \(text\) em 0\.50s · cena 1 "Abre" \+0\.50 · caixa -?[\d.]+,-?[\d.]+ → -?[\d.]+,-?[\d.]+ \([\d.]+×[\d.]+\) · \d+% no quadro · opacidade 1 · cor #[0-9a-f]{6} · Inter \d+ 100 px \(na tela 200 px\)$/i);
  });

  describe('camada fora de lugar', () => {
    const two = project({
      name: 't',
      aspect: '9:16',
      scenes: [
        scene('A', 2, [layer.rect({ id: 'logo', name: 'Logo', x: 540, y: 960, width: 50, height: 50, color: '#fff' })]),
        scene('B', 2, [layer.rect({ id: 'outra', x: 540, y: 960, width: 50, height: 50, color: '#fff' })]),
        scene('C', 2, [layer.rect({ id: 'logo3', name: 'Logo', x: 540, y: 960, width: 50, height: 50, color: '#fff' })]),
      ],
    });
    it('em outra cena: diz em quais está', () => {
      expect(() => measureLayer(two, { layer: 'Logo', at: 3 })).toThrow('"Logo" não está na cena 2 em 3.00s; está nas cenas 1, 3');
    });
    it('um instante em que está: usa a cena daquele instante', () => {
      const m = measureLayer(two, { layer: 'Logo', at: 5 });
      expect([m.scene, m.layerId, m.localTime]).toEqual([2, 'logo3', 1]);
    });
  });

  it('camada só dentro de comps: manda medir a camada comp', () => {
    const cartao = comp('Cartão', { id: 'cc', width: 400, height: 400, duration: 2 }, [layer.rect({ id: 'dentro', x: 200, y: 200, width: 50, height: 50, color: '#fff' })]);
    const q = project({ name: 'c', aspect: '9:16', comps: [cartao], scenes: [scene('A', 2, [layer.comp(cartao, { id: 'cartao', x: 540, y: 960 })])] });
    expect(() => measureLayer(q, { layer: 'dentro', at: 0 })).toThrow(/camada dentro de composição: meça a camada comp/);
  });
});

describe('MCP layer_measure', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });
  async function connect() {
    const server = buildMcpServer();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'measure-test', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
      return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
    };
    return { call, close: () => client.close() };
  }

  it('devolve o texto de formatMeasure e recusa com dica', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-'));
    dirs.push(root);
    const dir = path.join(root, 'proj');
    createProject(dir, { name: 'm', aspect: '9:16' });
    writeProject(dir, p);
    const { call, close } = await connect();
    try {
      const ok = await call('layer_measure', { dir, layer: 'caixa', at: 'f30' });
      expect(ok.isError).toBe(false);
      expect(ok.text).toBe(formatMeasure(measureLayer(p, { layer: 'caixa', at: 1 })));
      const bad = await call('layer_measure', { dir, layer: 'caxa', at: 1 });
      expect(bad.isError).toBe(true);
      expect(bad.text).toMatch(/você quis dizer "caixa"/);
    } finally {
      await close();
    }
  });
});
