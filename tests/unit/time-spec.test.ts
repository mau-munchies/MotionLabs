import { describe, expect, it } from 'vitest';
import { parseTime } from '../../src/model/timeSpec';

const base = { fps: 30, bpm: 120, offset: 0.1, beatsPerBar: 4 };

describe('flexible time notation (seconds, frames, beats)', () => {
  it('seconds as number or text', () => {
    expect(parseTime(2.4, base)).toBe(2.4);
    expect(parseTime('2.4', base)).toBe(2.4);
    expect(parseTime('2.4s', base)).toBe(2.4);
    expect(parseTime('250ms', base)).toBe(0.25);
  });
  it('frames at the project fps', () => {
    expect(parseTime('f72', base)).toBe(2.4);
    expect(parseTime('F15', { fps: 60 })).toBe(0.25);
  });
  it('beats and bars on the beat grid (offset counted once)', () => {
    expect(parseTime('b0', base)).toBe(0.1);
    expect(parseTime('b12', base)).toBe(6.1);
    expect(parseTime('bar2', base)).toBe(4.1);
    expect(parseTime('b12+f3', base)).toBe(6.2);
    expect(parseTime('bar2-0.1s', base)).toBe(4);
    expect(parseTime('b1+b1', base)).toBe(1.1);
  });
  it('readable errors', () => {
    expect(() => parseTime('b4', { fps: 30 })).toThrow(/grade de batidas/);
    expect(() => parseTime('xyz', base)).toThrow(/não entendido/);
    expect(() => parseTime('', base)).toThrow(/vazio/);
    expect(() => parseTime('f10', { fps: 0 })).toThrow(/fps/);
  });
});
