import { describe, expect, it } from 'vitest';
import { stillTimes, uniformNotes } from '../../src/node/engineState';

const frames = (ts: number[], fps: number) => ts.map((t) => Math.round(t * fps));

describe('stillTimes', () => {
  it('sem opções: um quadro a cada 0,5 s', () => {
    expect(stillTimes(2, 30, {})).toEqual([0, 0.5, 1, 1.5].map((t) => Math.round(t * 30) / 30));
  });

  it('cuts: de -0,3 s a +0,5 s a cada 0,1 s em volta de cada início de cena > 0', () => {
    const ts = stillTimes(6, 30, { cuts: true }, [0, 2.5]);
    expect(ts).toHaveLength(9);
    expect(frames(ts, 30)).toEqual([66, 69, 72, 75, 78, 81, 84, 87, 90]);
    for (const t of ts) expect(Math.abs(t * 30 - Math.round(t * 30))).toBeLessThan(1e-6);
    expect(Math.abs(ts[0] - 2.2)).toBeLessThan(1e-9);
    expect(Math.abs(ts[8] - 3)).toBeLessThan(1e-9);
  });

  it('cuts: três cortes dão 18 quadros (o início 0 não conta)', () => {
    expect(stillTimes(8, 30, { cuts: true }, [0, 2.5, 4.2])).toHaveLength(18);
  });

  it('cuts: ignora every e times; sem repetir quadros e dentro do vídeo', () => {
    const ts = stillTimes(3, 30, { cuts: true, every: 1, times: [1] }, [0, 0.1, 2.9]);
    expect(new Set(frames(ts, 30)).size).toBe(ts.length);
    expect(Math.min(...ts)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ts)).toBeLessThanOrEqual(3 - 1 / 30 + 1e-9);
    expect(ts.length).toBeGreaterThan(9);
  });

  it('cuts: no máximo 200 quadros', () => {
    const starts = Array.from({ length: 60 }, (_, i) => 1 + i * 1.5);
    expect(stillTimes(120, 30, { cuts: true }, starts)).toHaveLength(200);
  });

  it('cuts sem cortes (uma cena só) cai no padrão', () => {
    expect(stillTimes(2, 30, { cuts: true }, [0])).toEqual(stillTimes(2, 30, {}));
  });
});

describe('uniformNotes', () => {
  it('uma linha por cor, com os instantes', () => {
    expect(uniformNotes([])).toEqual([]);
    expect(uniformNotes([{ time: 0, color: '#0f1115' }, { time: 2.4, color: '#0f1115' }])).toEqual([
      'Quadro quase uniforme (#0f1115) em 0.00, 2.40 s: buraco ou pico de cobertura? Confira; se for buraco, traga conteúdo para esse instante.',
    ]);
    expect(uniformNotes([{ time: 0, color: '#000000' }, { time: 1, color: '#ffffff' }])).toHaveLength(2);
  });
});
