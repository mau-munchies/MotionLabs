// CLI/MCP time parameters in the flexible notation (PLANO-V2 P8): resolved with the project's fps and beat grid.
import { describe, expect, it } from 'vitest';
import { timeArg, timesArg } from '../../src/node/timeArg';

const withBeat = { settings: { fps: 30, beat: { bpm: 120, offset: 0.5, beatsPerBar: 4 } } } as never;
const noBeat = { settings: { fps: 25 } } as never;

describe('timeArg / timesArg', () => {
  it('seconds, frames, beats, bars and sums', () => {
    expect(timeArg('2.4', withBeat, '--at')).toBe(2.4);
    expect(timeArg(1.5, withBeat, '--at')).toBe(1.5);
    expect(timeArg('f60', withBeat, '--at')).toBe(2);
    expect(timeArg('f50', noBeat, '--at')).toBe(2);
    expect(timeArg('b4', withBeat, '--at')).toBe(2.5); // offset 0.5 + 4 × 0.5 s
    expect(timeArg('bar2', withBeat, '--at')).toBe(4.5);
    expect(timeArg('b2+f3', withBeat, '--at')).toBeCloseTo(1.6, 6);
    expect(timeArg('-f3', withBeat, '--delta')).toBeCloseTo(-0.1, 6);
    expect(timeArg(undefined, withBeat, '--at')).toBeUndefined();
    expect(timesArg('0,b4,f90', withBeat, '--times')).toEqual([0, 2.5, 3]);
    expect(timesArg(['b1', 2], withBeat, 'times')).toEqual([1, 2]);
  });
  it('beats without a grid, or nonsense: a readable error naming the option', () => {
    expect(() => timeArg('b8', noBeat, '--at')).toThrow(/^--at: tempo "b8": batidas precisam da grade de batidas/);
    expect(() => timesArg('1,xyz', withBeat, '--times')).toThrow(/^--times\[1\]: tempo "xyz" não entendido/);
  });
});
