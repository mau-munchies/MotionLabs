// chart.bars value labels (wave 3 friction: decimals -1 showed "1,50h")
import { describe, expect, it } from 'vitest';
import { decimalsFor, formatValue } from '../../src/procedural/library/charts';

const label = (v: number, decimals = -1) => `${formatValue(v, decimalsFor(v, decimals), '.', ',')}h`;

describe('chart.bars: decimals', () => {
  it('-1 (automatic) uses the fewest decimals, up to 2, that show the value exactly', () => {
    expect(label(1.5)).toBe('1,5h');
    expect(label(3)).toBe('3h');
    expect(label(1.25)).toBe('1,25h');
    expect(label(1.333)).toBe('1,33h');
    expect(label(12500)).toBe('12.500h');
    expect(label(-0.5)).toBe('−0,5h');
  });

  it('an explicit count is respected', () => {
    expect(label(1.5, 2)).toBe('1,50h');
    expect(label(1.5, 0)).toBe('2h');
  });

  it('while counting up, the label keeps the final value\'s decimals (no width jumps)', () => {
    const dec = decimalsFor(1.5, -1);
    expect(formatValue(0.73, dec, '.', ',')).toBe('0,7');
  });
});
