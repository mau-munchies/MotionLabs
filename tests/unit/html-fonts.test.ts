import { describe, expect, it } from 'vitest';
import { inUnicodeRange, matchWeight } from '../../src/render/assets';

// QA v1.1 R-11: an html layer embeds only the faces its text uses (the browser's own choice of weight and subset)
describe('html layer font faces', () => {
  it('reads CSS unicode-range lists, wildcards included', () => {
    const latin = 'U+0000-00FF, U+0131, U+2000-206F';
    expect(inUnicodeRange(latin, 'A'.codePointAt(0)!)).toBe(true);
    expect(inUnicodeRange(latin, 0x131)).toBe(true);
    expect(inUnicodeRange(latin, 0x2014)).toBe(true);
    expect(inUnicodeRange(latin, 0x26a1)).toBe(false); // ⚡: no Inter subset has it
    expect(inUnicodeRange('U+4??', 0x4ff)).toBe(true);
    expect(inUnicodeRange('U+4??', 0x500)).toBe(false);
  });

  it('picks the weight the CSS font matching would (exact, then the spec order)', () => {
    const w = [400, 500, 600, 700, 800].map((x) => [x, x] as [number, number]);
    expect(matchWeight(700, w)).toEqual([700, 700]);
    expect(matchWeight(900, w)).toEqual([800, 800]); // heavier first, then the heaviest below
    expect(matchWeight(300, [[400, 400], [700, 700]])).toEqual([400, 400]); // nothing lighter: the next heavier
    expect(matchWeight(450, [[400, 400], [600, 600]])).toEqual([400, 400]); // 400–500: up to 500, then lighter
    expect(matchWeight(450, [[480, 480], [400, 400]])).toEqual([480, 480]);
    expect(matchWeight(650, [[100, 900]])).toEqual([100, 900]); // a variable face covers it
    expect(matchWeight(400, [])).toBeNull();
  });
});
