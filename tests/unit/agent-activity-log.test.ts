// Atividade do agente: fases agrupadas (modelo puro) e o arquivo .motionlabs/activity.jsonl.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { groupPhases, isPhaseOpen, ORPHAN_MS, ORPHAN_RENDER_MS, splitSessions, type ActivityEvent, type ActivityKind } from '../../src/model/agentActivity';
import { ACTIVITY_KEEP, ACTIVITY_MAX, activityAllowed, activityFile, appendActivity, readActivity } from '../../src/node/activity';
import { createProject } from '../../src/node/io';

const T0 = 1_000_000;
const ev = (kind: ActivityKind, phase: 'start' | 'end', atMs: number, call: string): ActivityEvent => ({
  at: new Date(T0 + atMs).toISOString(),
  call,
  tool: `tool_${kind}`,
  kind,
  phase,
});
const pair = (kind: ActivityKind, startMs: number, endMs: number, call: string) => [ev(kind, 'start', startMs, call), ev(kind, 'end', endMs, call)];

describe('groupPhases / splitSessions', () => {
  it('groupPhases junta chamadas seguidas do mesmo kind', () => {
    const p = groupPhases([...pair('read', 0, 100, 'a'), ...pair('read', 200, 300, 'b'), ...pair('read', 400, 500, 'c'), ...pair('write', 600, 900, 'd')]);
    expect(p.map((x) => [x.kind, x.label, x.count])).toEqual([
      ['read', 'Olhou o projeto', 3],
      ['write', 'Escreveu na timeline', 1],
    ]);
    expect(p[0].ms).toBe(500);
    expect(p[1].ms).toBe(300);
    expect(p.every((x) => !x.open)).toBe(true);
  });
  it('groupPhases não junta através de outro kind e marca a fase aberta', () => {
    const p = groupPhases([...pair('read', 0, 10, 'a'), ...pair('write', 20, 30, 'b'), ev('read', 'start', 40, 'c')]);
    expect(p.map((x) => x.kind)).toEqual(['read', 'write', 'read']);
    expect(p[2].open).toBe(true);
    expect(p[2].activeLabel).toBe('Olhando o projeto…');
  });
  it('chamadas intercaladas: o end de uma fase anterior a fecha, sem fase nova', () => {
    const p = groupPhases([ev('read', 'start', 0, 'A'), ev('write', 'start', 10, 'B'), ev('read', 'end', 20, 'A'), ev('write', 'end', 30, 'B')]);
    expect(p.map((x) => [x.kind, x.count, x.open])).toEqual([['read', 1, false], ['write', 1, false]]);
    expect(p[0].endAt).toBe(new Date(T0 + 20).toISOString());
    expect(p[0].ms).toBe(20);
  });
  it('chamada intercalada sem end continua aberta só na sua fase', () => {
    const p = groupPhases([ev('read', 'start', 0, 'A'), ev('write', 'start', 10, 'B'), ev('write', 'end', 20, 'B')]);
    expect(p.map((x) => [x.kind, x.open])).toEqual([['read', true], ['write', false]]);
  });
  it('render e pergunta têm rótulo próprio; end órfão conta 1', () => {
    expect(groupPhases(pair('render', 0, 10, 'a'))[0].label).toBe('Renderizou');
    expect(groupPhases([ev('ask', 'end', 5, 'x')])[0]).toMatchObject({ label: 'Perguntou a você', count: 1 });
  });
  it('com `now`, um start órfão (> 30 s; 15 min no render) não deixa a fase aberta', () => {
    const start = [ev('write', 'start', 0, 'w')];
    expect(groupPhases(start)[0].open).toBe(true); // sem `now`: como antes
    expect(groupPhases(start, T0 + ORPHAN_MS - 1)[0].open).toBe(true);
    expect(groupPhases(start, T0 + ORPHAN_MS)[0].open).toBe(false);
    const render = [ev('render', 'start', 0, 'r')];
    expect(groupPhases(render, T0 + ORPHAN_MS + 1)[0].open).toBe(true);
    expect(groupPhases(render, T0 + ORPHAN_RENDER_MS)[0].open).toBe(false);
  });
  it('isPhaseOpen: aberta só com o agente ocupado e a chamada não órfã', () => {
    const [phase] = groupPhases([ev('write', 'start', 0, 'w')]);
    expect(isPhaseOpen(phase, T0 + 1_000, true)).toBe(true);
    expect(isPhaseOpen(phase, T0 + 1_000, false)).toBe(false); // agente parado: ninguém está escrevendo
    expect(isPhaseOpen(phase, T0 + ORPHAN_MS, true)).toBe(false); // órfã
    expect(isPhaseOpen({ ...phase, open: false }, T0 + 1_000, true)).toBe(false);
  });
  it('splitSessions corta em pausa ≥ 120 s', () => {
    expect(splitSessions([ev('read', 'start', 0, 'a'), ev('read', 'end', 119_999, 'a'), ev('read', 'start', 239_999, 'b')]).map((s) => s.length)).toEqual([2, 1]);
  });
});

describe('activity.jsonl', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-act-'));
    createProject(dir, { name: 'act' });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lines = () => fs.readFileSync(activityFile(dir), 'utf8').split('\n').filter(Boolean).length;

  it('appendActivity grava uma linha JSON e readActivity lê na ordem (e filtra por since)', () => {
    appendActivity(dir, ev('read', 'start', 0, 'a'));
    appendActivity(dir, ev('read', 'end', 100, 'a'));
    appendActivity(dir, ev('write', 'start', 200, 'b'));
    expect(activityFile(dir)).toBe(path.join(dir, '.motionlabs', 'activity.jsonl'));
    expect(lines()).toBe(3);
    expect(readActivity(dir).map((e) => [e.call, e.phase])).toEqual([['a', 'start'], ['a', 'end'], ['b', 'start']]);
    expect(readActivity(dir, T0 + 1).length).toBe(2);
  });
  it('passa de 1000 linhas: fica com as últimas 500', () => {
    expect([ACTIVITY_MAX, ACTIVITY_KEEP]).toEqual([1000, 500]);
    for (let i = 0; i < 1000; i++) appendActivity(dir, ev('read', 'start', i, `c${i}`));
    expect(lines()).toBe(1000);
    appendActivity(dir, ev('read', 'start', 1000, 'c1000'));
    expect(lines()).toBe(500);
    expect(readActivity(dir).at(-1)!.call).toBe('c1000');
    expect(readActivity(dir)[0].call).toBe('c501');
  });
  it('linha corrompida é ignorada', () => {
    appendActivity(dir, ev('read', 'start', 0, 'a'));
    fs.appendFileSync(activityFile(dir), 'xx{\n');
    appendActivity(dir, ev('read', 'end', 1, 'a'));
    expect(readActivity(dir).length).toBe(2);
  });
  it('linha JSON válida mas com kind ou phase desconhecido é ignorada', () => {
    appendActivity(dir, ev('read', 'start', 0, 'a'));
    const bad = (kind: string, phase: string) => JSON.stringify({ at: new Date(T0).toISOString(), call: 'x', tool: 't', kind, phase }) + '\n';
    fs.appendFileSync(activityFile(dir), bad('foo', 'start') + bad('read', 'meio'));
    expect(readActivity(dir).map((e) => e.call)).toEqual(['a']);
  });
  it('readActivity sem arquivo devolve lista vazia', () => {
    expect(readActivity(dir)).toEqual([]);
  });
  it('sem project.json não cria nada e não lança', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-act-'));
    try {
      expect(() => appendActivity(empty, ev('read', 'start', 0, 'a'))).not.toThrow();
      expect(fs.existsSync(path.join(empty, '.motionlabs'))).toBe(false);
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });
  it('pasta sem permissão de escrita: não vale (e uma pasta que não existe também não)', () => {
    expect(activityAllowed(dir, null)).toBe(true);
    expect(activityAllowed(dir, null, () => false)).toBe(false);
    expect(activityAllowed(path.join(dir, 'nao-existe'), null)).toBe(false);
  });
  it('projeto dentro de examples/ do próprio pacote (modelo instalado): não ganha atividade', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-pkg-'));
    try {
      const inside = path.join(root, 'examples', 'projects', 'modelo.motion');
      createProject(inside, { name: 'modelo' });
      expect(activityAllowed(inside, root)).toBe(false);
      expect(activityAllowed(dir, root)).toBe(true);
      const sibling = path.join(root, 'examples-meus', 'x.motion');
      fs.mkdirSync(sibling, { recursive: true });
      expect(activityAllowed(sibling, root)).toBe(true); // só a pasta examples/ mesma
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it('um exemplo de verdade do pacote: nenhuma linha gravada', () => {
    const real = path.resolve(import.meta.dirname, '../../examples/projects/citacao.motion');
    const created = !fs.existsSync(path.join(real, '.motionlabs'));
    try {
      appendActivity(real, ev('read', 'start', 0, 'a'));
      expect(fs.existsSync(activityFile(real))).toBe(false);
    } finally {
      if (created) fs.rmSync(path.join(real, '.motionlabs'), { recursive: true, force: true });
    }
  });
});
