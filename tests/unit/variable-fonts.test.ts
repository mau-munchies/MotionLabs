import { describe, expect, it } from 'vitest';
import { BUNDLED_FONTS, fontFace } from '../../src/render/bundledFonts';
import { fontCss } from '../../src/render/assets';

describe('variable fonts (@fontsource-variable)', () => {
  it('a weight the static family has keeps the static face (existing projects render as before)', () => {
    expect(fontFace('Inter', 700)).toEqual({ family: null, weight: 700 });
    expect(fontCss(700, 40, 'Inter')).not.toContain('Variable');
  });
  it('an in-between or out-of-set weight uses the variable face at the exact weight', () => {
    expect(fontFace('Inter', 650)).toEqual({ family: 'Inter Variable', weight: 650 });
    expect(fontFace('Unbounded', 812.4)).toEqual({ family: 'Unbounded Variable', weight: 812 });
    expect(fontFace('Oswald', 50)).toEqual({ family: 'Oswald Variable', weight: 100 });
    expect(fontCss(650, 40, 'Inter')).toMatch(/^650 40px "Inter Variable", /);
  });
  it('single-weight display fonts still snap (no synthetic bold)', () => {
    expect(fontFace('Anton', 800)).toEqual({ family: null, weight: 400 });
    expect(fontFace('Bebas Neue', 300)).toEqual({ family: null, weight: 400 });
  });
  it('unknown families are left alone; the 6 variable families are declared', () => {
    expect(fontFace('Minha Marca', 650)).toEqual({ family: null, weight: 650 });
    expect(BUNDLED_FONTS.filter((f) => f.variable).map((f) => f.family).sort()).toEqual(
      ['Inter', 'JetBrains Mono', 'Oswald', 'Playfair Display', 'Space Grotesk', 'Unbounded'],
    );
  });
});
