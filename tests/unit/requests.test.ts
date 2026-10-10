import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addRequests, formatRequests, markRequestsDone, MAX_REQUESTS, readRequests, readSelection, writeSelection, type NewRequest } from '../../src/node/requests';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-requests-'));
  dirs.push(d);
  return d;
};
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const point = (text: string, extra: Partial<NewRequest> = {}): NewRequest => ({ kind: 'point', text, time: 1.5, sceneId: 's1', sceneName: 'Gancho', points: [[0.25, 0.5]], ...extra });

describe('pedidos do humano', () => {
  it('grava e lê, com status pendente e id', () => {
    const dir = tmp();
    expect(readRequests(dir)).toEqual([]);
    const added = addRequests(dir, [point('mais contraste'), { kind: 'layer', text: 'maior', time: 2, layerId: 'l1', layerName: 'Título' }]);
    expect(added).toHaveLength(2);
    const all = readRequests(dir);
    expect(all.map((r) => r.status)).toEqual(['pendente', 'pendente']);
    expect(all[0]).toMatchObject({ kind: 'point', text: 'mais contraste', time: 1.5, points: [[0.25, 0.5]] });
    expect(all[0].id).toMatch(/^rq_/);
    expect(fs.existsSync(path.join(dir, '.motionlabs', 'requests.json'))).toBe(true);
  });

  it('acumula envios, não repete id e põe o caminho do PNG quando pedido', () => {
    const dir = tmp();
    addRequests(dir, [point('a', { id: 'x1' })], { images: true });
    const [second] = addRequests(dir, [point('b', { id: 'x1' })], { images: true });
    expect(second.id).not.toBe('x1');
    const all = readRequests(dir);
    expect(all.map((r) => r.image)).toEqual(['.motionlabs/requests/x1.png', `.motionlabs/requests/${second.id}.png`]);
  });

  it(`aceita no máximo ${MAX_REQUESTS} por envio e exige texto`, () => {
    const dir = tmp();
    const many = Array.from({ length: MAX_REQUESTS + 1 }, (_, i) => point(`p${i}`));
    expect(() => addRequests(dir, many)).toThrow(/No máximo/);
    expect(readRequests(dir)).toEqual([]);
    expect(() => addRequests(dir, many.slice(0, MAX_REQUESTS))).not.toThrow();
    expect(() => addRequests(dir, [point('  ')])).toThrow(/texto/);
    expect(() => addRequests(dir, [])).toThrow();
  });

  it('marca como feito com nota, filtra por status e avisa ids desconhecidos', () => {
    const dir = tmp();
    const [a, b] = addRequests(dir, [point('a'), point('b')]);
    const r = markRequestsDone(dir, [a.id, 'nao-existe'], ' texto maior ');
    expect(r.done.map((x) => x.id)).toEqual([a.id]);
    expect(r.missing).toEqual(['nao-existe']);
    expect(readRequests(dir, { status: 'pendente' }).map((x) => x.id)).toEqual([b.id]);
    const done = readRequests(dir, { status: 'feito' });
    expect(done).toHaveLength(1);
    expect(done[0].note).toBe('texto maior');
    expect(done[0].doneAt).toBeTruthy();
    expect(formatRequests(dir, readRequests(dir, { status: 'pendente' }))).toContain(b.id);
    expect(formatRequests(dir, [])).toMatch(/Nenhum/);
  });

  it('publica e lê a seleção do humano', () => {
    const dir = tmp();
    expect(readSelection(dir)).toBeNull();
    writeSelection(dir, { project: 'Demo', sceneId: 's1', sceneName: 'Gancho', time: 0.8, layerIds: ['a', 'b'], layerNames: ['Título', 'Botão'] });
    expect(readSelection(dir)).toMatchObject({ project: 'Demo', time: 0.8, layerIds: ['a', 'b'], layerNames: ['Título', 'Botão'] });
    expect(readSelection(dir)!.updatedAt).toBeTruthy();
  });
});
