import { describe, expect, it } from 'vitest';
import { formatSec, formatSpan } from '../../src/model/timeRange';
import { activeRange, advanceClock, enterRange, inOutKey, jkl, jklStep, loadInOut, markedRange, marksOnDirChange, markIn, markOut, saveInOut, setPlayback, soundtrackRate, togglePlay, usePlayer } from '../../src/editor/player';
import { useEditor } from '../../src/state/store';

const base = { end: 10, fps: 30, loop: false, range: null };
it('tempos em pt-BR', () => {
  expect(formatSec(3)).toBe('3,0 s');
  expect(formatSec(6.64)).toBe('6,6 s');
  expect(formatSpan(6.6, 8.2)).toBe('6,6–8,2 s');
});
describe('J/K/L', () => {
  const paused = { playing: false, direction: 1 as const, rate: 1 as const };
  it('L toca e dobra até 4×', () => {
    let s = jklStep(paused, 'L');
    expect(s).toEqual({ playing: true, direction: 1, rate: 1 });
    s = jklStep(s, 'L'); expect(s.rate).toBe(2);
    s = jklStep(s, 'L'); expect(s.rate).toBe(4);
    expect(jklStep(s, 'L').rate).toBe(4);
  });
  it('J inverte a 1× e dobra', () => {
    const fwd2 = { playing: true, direction: 1 as const, rate: 2 as const };
    expect(jklStep(fwd2, 'J')).toEqual({ playing: true, direction: -1, rate: 1 });
    expect(jklStep(jklStep(fwd2, 'J'), 'J')).toEqual({ playing: true, direction: -1, rate: 2 });
  });
  it('K pausa e volta a 1× para frente', () => {
    expect(jklStep({ playing: true, direction: -1, rate: 4 }, 'K')).toEqual({ playing: false, direction: 1, rate: 1 });
  });
});
describe('relógio', () => {
  it('anda pela velocidade nos dois sentidos', () => {
    expect(advanceClock({ ...base, t0: 1, elapsed: 0.5, direction: 1, rate: 1 }).t).toBeCloseTo(1.5, 9);
    expect(advanceClock({ ...base, t0: 1, elapsed: 0.5, direction: 1, rate: 2 }).t).toBeCloseTo(2, 9);
    expect(advanceClock({ ...base, t0: 2, elapsed: 0.5, direction: -1, rate: 1 }).t).toBeCloseTo(1.5, 9);
  });
  it('para nas pontas sem repetir', () => {
    expect(advanceClock({ ...base, t0: 0.2, elapsed: 0.5, direction: -1, rate: 1 })).toEqual({ t: 0, stop: true, wrapped: false });
    expect(advanceClock({ ...base, t0: 9.9, elapsed: 0.2, direction: 1, rate: 1 })).toEqual({ t: 10, stop: true, wrapped: false });
  });
  it('repete o vídeo inteiro ou só o trecho; sem repetir ignora o trecho', () => {
    expect(advanceClock({ ...base, loop: true, t0: 0.2, elapsed: 0.5, direction: -1, rate: 1 })).toEqual({ t: 10 - 1 / 30, stop: false, wrapped: true });
    const range = { from: 3, to: 5.8 };
    expect(advanceClock({ ...base, loop: true, range, t0: 5.7, elapsed: 0.2, direction: 1, rate: 1 })).toEqual({ t: 3, stop: false, wrapped: true });
    expect(advanceClock({ ...base, loop: true, range, t0: 3.05, elapsed: 0.1, direction: -1, rate: 1 })).toEqual({ t: 5.8 - 1 / 30, stop: false, wrapped: true });
    expect(advanceClock({ ...base, range, t0: 5.7, elapsed: 0.2, direction: 1, rate: 1 }).t).toBeCloseTo(5.9, 9);
  });
  it('trecho menor que um quadro é ignorado: o relógio não dá a volta a cada tick', () => {
    const degenerate = { from: 0, to: 0 };
    expect(advanceClock({ ...base, loop: true, range: degenerate, t0: 1, elapsed: 0.1, direction: 1, rate: 1 })).toEqual({ t: 1.1, stop: false, wrapped: false });
    expect(advanceClock({ ...base, loop: true, range: { from: 4, to: 4 + 1 / 60 }, t0: 5, elapsed: 0.1, direction: -1, rate: 1 }).wrapped).toBe(false);
    expect(enterRange(2, 1, degenerate, true, 30)).toBe(2);
    expect(enterRange(2, -1, { from: 7, to: 7 }, true, 30)).toBe(2);
  });
  it('começa dentro do trecho quando repete', () => {
    const range = { from: 3, to: 5.8 };
    expect(enterRange(1, 1, range, true, 30)).toBe(3);
    expect(enterRange(7, -1, range, true, 30)).toBe(5.8 - 1 / 30);
    expect(enterRange(4, 1, range, true, 30)).toBe(4);
    expect(enterRange(1, 1, range, false, 30)).toBe(1);
  });
});
describe('entrada e saída', () => {
  it('marcar uma ponta do lado errado descarta a outra', () => {
    expect(markIn({ inPoint: null, outPoint: 5 }, 6)).toEqual({ inPoint: 6, outPoint: null });
    expect(markIn({ inPoint: null, outPoint: 5 }, 2)).toEqual({ inPoint: 2, outPoint: 5 });
    expect(markOut({ inPoint: 3, outPoint: null }, 1)).toEqual({ inPoint: null, outPoint: 1 });
  });
  it('trecho ativo', () => {
    expect(activeRange({ inPoint: null, outPoint: null }, 10)).toBeNull();
    expect(activeRange({ inPoint: 2, outPoint: null }, 10)).toEqual({ from: 2, to: 10 });
    expect(activeRange({ inPoint: null, outPoint: 3 }, 10)).toEqual({ from: 0, to: 3 });
  });
  it('lembra por pasta; lixo e tempos fora do projeto viram vazio; sem storage não lança', () => {
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    expect(inOutKey('D:/p')).toBe('ml.inout:D:/p');
    saveInOut('D:/p', { inPoint: 2, outPoint: 3 });
    expect(loadInOut('D:/p', 10)).toEqual({ inPoint: 2, outPoint: 3 });
    expect(loadInOut('D:/p', 2.5)).toEqual({ inPoint: 2, outPoint: null });
    mem.set(inOutKey('D:/p'), '{x');
    expect(loadInOut('D:/p', 10)).toEqual({ inPoint: null, outPoint: null });
    delete g.localStorage;
    expect(loadInOut('D:/p', 10)).toEqual({ inPoint: null, outPoint: null });
  });
  it('par invertido, valores negativos e JSON que não é objeto não quebram', () => {
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const load = (raw: string) => { mem.set(inOutKey('D:/q'), raw); return loadInOut('D:/q', 10); };
    expect(load('{"inPoint":5,"outPoint":3}')).toEqual({ inPoint: 5, outPoint: null });
    expect(load('{"inPoint":-1,"outPoint":-2}')).toEqual({ inPoint: null, outPoint: null });
    expect(load('{"inPoint":-1,"outPoint":4}')).toEqual({ inPoint: null, outPoint: 4 });
    expect(load('null')).toEqual({ inPoint: null, outPoint: null });
    expect(load('5')).toEqual({ inPoint: null, outPoint: null });
    delete g.localStorage;
  });
});
describe('pausar volta a 1× para frente na hora', () => {
  it('J, depois Espaço e Espaço retoma a 1× para frente (sem esperar o tick do relógio)', () => {
    useEditor.getState().setPlaying(false);
    usePlayer.setState({ direction: 1, rate: 1 });
    jkl('J');
    expect(usePlayer.getState()).toMatchObject({ direction: -1, rate: 1 });
    expect(useEditor.getState().playing).toBe(true);
    togglePlay();                                              // pausa
    expect(useEditor.getState().playing).toBe(false);
    expect(usePlayer.getState()).toMatchObject({ direction: 1, rate: 1 });
    togglePlay();                                              // retoma
    expect(useEditor.getState().playing).toBe(true);
    expect(usePlayer.getState()).toMatchObject({ direction: 1, rate: 1 });
    togglePlay();
  });
  it('de ré a 4×, uma pausa só já zera', () => {
    useEditor.getState().setPlaying(false);
    jkl('J'); jkl('J'); jkl('J');
    expect(usePlayer.getState()).toMatchObject({ direction: -1, rate: 4 });
    setPlayback(false);
    expect(usePlayer.getState()).toMatchObject({ direction: 1, rate: 1 });
  });
});
it('som da prévia só a 1×/2×/4× para frente e sem mudo', () => {
  expect(soundtrackRate({ muted: false, direction: 1, rate: 2 })).toBe(2);
  expect(soundtrackRate({ muted: true, direction: 1, rate: 1 })).toBeNull();
  expect(soundtrackRate({ muted: false, direction: -1, rate: 1 })).toBeNull();
});
describe('marcas ao trocar de pasta', () => {
  const marks = { inPoint: 2, outPoint: 3 };
  const store = () => {
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    return { mem, off: () => { delete g.localStorage; } };
  };
  it('o mesmo projeto salvo pela primeira vez (ou em outra pasta) leva as marcas junto', () => {
    const { off } = store();
    expect(marksOnDirChange({ dir: 'D:/novo', duration: 10, current: marks, sameProject: true })).toEqual(marks);
    off();
  });
  it('outro projeto carrega o que a pasta lembra, ou fica sem marcas', () => {
    const { mem, off } = store();
    expect(marksOnDirChange({ dir: 'D:/b', duration: 10, current: marks, sameProject: false })).toEqual({ inPoint: null, outPoint: null });
    mem.set(inOutKey('D:/b'), '{"inPoint":4,"outPoint":6}');
    expect(marksOnDirChange({ dir: 'D:/b', duration: 10, current: marks, sameProject: false })).toEqual({ inPoint: 4, outPoint: 6 });
    expect(marksOnDirChange({ dir: null, duration: 10, current: marks, sameProject: false })).toEqual({ inPoint: null, outPoint: null });
    off();
  });
});
describe('trecho utilizável para mostrar', () => {
  it('esconde trecho invertido, menor que um quadro e inexistente', () => {
    expect(markedRange({ inPoint: 5, outPoint: 3 }, 10, 30)).toBeNull();
    expect(markedRange({ inPoint: 0, outPoint: 0 }, 10, 30)).toBeNull();
    expect(markedRange({ inPoint: 9, outPoint: null }, 4, 30)).toBeNull();
    expect(markedRange({ inPoint: null, outPoint: null }, 10, 30)).toBeNull();
    expect(markedRange({ inPoint: 2, outPoint: null }, 10, 30)).toEqual({ from: 2, to: 10 });
  });
});
