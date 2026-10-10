import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangeDetector, WATCH_DEBOUNCE_MS } from '../../server/watch';

let dir: string;
let file: string;
const read = () => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};
beforeEach(() => {
  vi.useFakeTimers();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-watch-'));
  file = path.join(dir, 'project.json');
  fs.writeFileSync(file, '{"v":1}');
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('vigia do project.json', () => {
  it('rajada de eventos vira UMA checagem depois do debounce', () => {
    const onChange = vi.fn();
    const d = new ChangeDetector(read, onChange);
    fs.writeFileSync(file, '{"v":2}');
    for (let i = 0; i < 5; i++) {
      d.notify();
      vi.advanceTimersByTime(WATCH_DEBOUNCE_MS / 4);
    }
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(WATCH_DEBOUNCE_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('evento repetido com o mesmo conteúdo não avisa de novo', () => {
    const onChange = vi.fn();
    const d = new ChangeDetector(read, onChange);
    fs.writeFileSync(file, '{"v":2}');
    d.notify();
    vi.advanceTimersByTime(WATCH_DEBOUNCE_MS + 1);
    d.notify();
    vi.advanceTimersByTime(WATCH_DEBOUNCE_MS + 1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('a gravação do próprio Studio (markOwn) é ignorada', () => {
    const onChange = vi.fn();
    const d = new ChangeDetector(read, onChange);
    fs.writeFileSync(file, '{"v":"studio"}');
    d.markOwn();
    d.notify();
    vi.advanceTimersByTime(WATCH_DEBOUNCE_MS + 1);
    expect(onChange).not.toHaveBeenCalled();
    // e uma gravação de fora depois dela ainda é vista
    fs.writeFileSync(file, '{"v":"agente"}');
    d.notify();
    vi.advanceTimersByTime(WATCH_DEBOUNCE_MS + 1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('arquivo sumido por um instante (troca atômica) não avisa', () => {
    const onChange = vi.fn();
    const d = new ChangeDetector(read, onChange);
    fs.rmSync(file);
    d.notify();
    vi.advanceTimersByTime(WATCH_DEBOUNCE_MS + 1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
