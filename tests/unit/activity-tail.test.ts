import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVITY_DEBOUNCE_MS, ActivityTail } from '../../server/activityTail';
import type { ActivityEvent } from '../../src/node/activity';

let dir: string;
let file: string;
const ev = (call: string, sec: number): ActivityEvent => ({
  at: new Date(Date.UTC(2026, 11, 2, 12, 0, sec)).toISOString(),
  call,
  tool: 'project_read',
  kind: 'read',
  phase: 'start',
});
const line = (e: ActivityEvent) => JSON.stringify(e) + '\n';
const appendLine = (e: ActivityEvent) => fs.appendFileSync(file, line(e));

beforeEach(() => {
  vi.useFakeTimers();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-tail-'));
  file = path.join(dir, 'activity.jsonl');
  fs.writeFileSync(file, '');
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ActivityTail', () => {
  it('rajada de notify vira UMA leitura 100 ms depois, só com as linhas novas', () => {
    appendLine(ev('old', 0));
    const onEvents = vi.fn();
    const t = new ActivityTail(file, onEvents);
    appendLine(ev('e1', 1));
    appendLine(ev('e2', 2));
    t.notify();
    t.notify();
    t.notify();
    vi.advanceTimersByTime(ACTIVITY_DEBOUNCE_MS - 1);
    expect(onEvents).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onEvents).toHaveBeenCalledTimes(1);
    expect((onEvents.mock.calls[0][0] as ActivityEvent[]).map((e) => e.call)).toEqual(['e1', 'e2']);
    t.dispose();
  });

  it('linha pela metade espera o resto', () => {
    const t = new ActivityTail(file, vi.fn());
    const full = line(ev('half', 1));
    fs.appendFileSync(file, full.slice(0, 12));
    expect(t.check()).toEqual([]);
    fs.appendFileSync(file, full.slice(12));
    expect(t.check().map((e) => e.call)).toEqual(['half']);
    expect(t.check()).toEqual([]);
    t.dispose();
  });

  it('não reemite o que já leu e só chama onEvents com lista não vazia', () => {
    const onEvents = vi.fn();
    const t = new ActivityTail(file, onEvents);
    t.notify();
    vi.advanceTimersByTime(ACTIVITY_DEBOUNCE_MS);
    expect(onEvents).not.toHaveBeenCalled();
    appendLine(ev('a', 1));
    t.notify();
    vi.advanceTimersByTime(ACTIVITY_DEBOUNCE_MS);
    t.notify();
    vi.advanceTimersByTime(ACTIVITY_DEBOUNCE_MS);
    expect(onEvents).toHaveBeenCalledTimes(1);
    t.dispose();
  });

  it('arquivo cortado (menor que o deslocamento): sem exceção e sem reenviar os antigos', () => {
    const t = new ActivityTail(file, vi.fn());
    appendLine(ev('a', 1));
    appendLine(ev('b', 2));
    appendLine(ev('c', 3));
    expect(t.check().map((e) => e.call)).toEqual(['a', 'b', 'c']);
    fs.writeFileSync(file, line(ev('c', 3)) + line(ev('d', 4)));
    expect(t.check().map((e) => e.call)).toEqual(['d']);
    appendLine(ev('e', 5));
    expect(t.check().map((e) => e.call)).toEqual(['e']);
    t.dispose();
  });

  it('arquivo ausente: check() === [] e não lança', () => {
    const t = new ActivityTail(path.join(dir, 'nao-existe', 'activity.jsonl'), vi.fn());
    expect(t.check()).toEqual([]);
    t.dispose();
  });

  it('arquivo que aparece depois do tail: lê tudo o que chegou', () => {
    const missing = path.join(dir, 'sub', 'activity.jsonl');
    const t = new ActivityTail(missing, vi.fn());
    fs.mkdirSync(path.dirname(missing));
    fs.writeFileSync(missing, line(ev('x', 1)));
    expect(t.check().map((e) => e.call)).toEqual(['x']);
    t.dispose();
  });

  it('dispose cancela a leitura pendente', () => {
    const onEvents = vi.fn();
    const t = new ActivityTail(file, onEvents);
    appendLine(ev('a', 1));
    t.notify();
    t.dispose();
    vi.advanceTimersByTime(ACTIVITY_DEBOUNCE_MS * 2);
    expect(onEvents).not.toHaveBeenCalled();
  });
});
