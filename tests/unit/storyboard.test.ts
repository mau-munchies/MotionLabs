import { describe, expect, it } from 'vitest';
import { formatStoryboard, keyTimes } from '../../src/node/storyboard';

const p = (scenes: [number, number][], durationSec = scenes.reduce((s, [, d]) => s + d, 0)) =>
  ({ settings: { durationSec, fps: 30 }, scenes: scenes.map(([start, duration], i) => ({ start, duration, name: `S${i}` })) }) as never;

describe('storyboard (the formal step before the MP4)', () => {
  it('4 key stills: hook by 0.6 s, the two longest middle scenes (in time order), the last frame', () => {
    const t = keyTimes(p([[0, 2], [2, 3], [5, 5], [10, 1], [11, 4]]));
    expect(t[0]).toBeCloseTo(0.6);
    expect(t).toHaveLength(4);
    expect(t[1]).toBeGreaterThan(2);
    expect(t[1]).toBeLessThan(5);
    expect(t[2]).toBeGreaterThan(5);
    expect(t[2]).toBeLessThan(10);
    expect(t[3]).toBeCloseTo(15 - 1 / 30);
  });
  it('a one-scene video still gets distinct key times inside the video', () => {
    const t = keyTimes(p([[0, 6]]));
    expect(t.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...t)).toBeLessThan(6);
  });
  it('the text lists scenes, the beat map and the questions to check against the brief', () => {
    const txt = formatStoryboard({
      dir: '', times: [0.6, 3, 8, 14.97],
      scenes: [
        { index: 1, name: 'Gancho', start: 0, end: 2, duration: 2, line: 'CAOS', onBeat: null },
        { index: 2, name: 'Produto', start: 2, end: 5, duration: 3, line: 'pauta', onBeat: false },
      ],
      beat: { bpm: 120, beats: 30, cuts: 1, cutsOnBeat: 0 },
    });
    expect(txt).toContain('ANTES do render');
    expect(txt).toContain('corte FORA da batida');
    expect(txt).toContain('0/1 cortes na batida');
    expect(txt).toContain('o gancho mostra o que o briefing pede?');
  });
});
