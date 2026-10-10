// Text recipes read in 9:16 (cf: small text in 9:16 costs the grade): size 0 = automatic (the design size, never under
// the title size in a tall frame), and a long phrase breaks into balanced lines before it shrinks.
import { describe, expect, it } from 'vitest';
import { CATALOG, applyRecipe } from '../../src/catalog';
import { textSize, titleMin, wrapHeadline } from '../../src/catalog/helpers';
import { previewProject } from '../../src/catalog/preview';
import type { Layer } from '../../src/model/schema';
import { project, scene } from '../../src/sdk';

type Text = Extract<Layer, { type: 'text' }>;
const INTER = { family: 'Inter', weight: 800 };
// not titles: a caption, lettering around a seal, a title bent on an arc (its path, not a line, sets the width)
const NOT_TITLES: Record<string, number> = { 'karaoke-words': 0.03, 'circular-badge-text': 0.03, 'text-on-arc-reveal': 0.03 };

describe('wrapHeadline', () => {
  it('a tall frame breaks before shrinking, balanced, without a lone word on a line', () => {
    const t = wrapHeadline('Feito para quem cria todo dia', 154, 929, true, INTER);
    expect(t.size).toBe(154);
    const lines = t.text.split('\n');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.split(' ').length >= 2)).toBe(true);
    for (const l of lines) expect(textSize(l, 154, 1, undefined, INTER).width).toBeLessThanOrEqual(929);
  });

  it('a wide frame keeps one line (shrinking if it must); the author\'s breaks stay when they fit', () => {
    expect(wrapHeadline('rápido, fácil, seu', 120, 1651, false, INTER)).toEqual({ text: 'rápido, fácil, seu', size: 120 });
    expect(wrapHeadline('Feito para\nquem cria', 120, 929, true, INTER).text).toBe('Feito para\nquem cria');
    // breaks that would shrink a tall headline are redone
    expect(wrapHeadline('Feito para quem\ncria todo dia', 154, 929, true, INTER).size).toBe(154);
  });

  it('monospace (the typewriter): measured with its char width', () => {
    const t = wrapHeadline('como fazer um vídeo?', 154, 907, true, undefined, 0.6);
    for (const l of t.text.split('\n')) expect(l.length * 0.6 * t.size).toBeLessThanOrEqual(907 + 1e-6);
  });
});

describe('text recipes in 9:16 (default params)', () => {
  const recipes = CATALOG.filter((r) => r.category === 'texto' && r.target === 'scene');
  for (const r of recipes)
    it(`${r.id}: its biggest text reads as a title`, () => {
      const { project: p } = previewProject(r);
      const { width: W, height: H } = p.settings;
      const texts = p.scenes[0].layers.filter((l): l is Text => l.type === 'text' && !/^Cena [AB]$/.test(l.name));
      if (!texts.length) return;
      const big = texts.reduce((a, l) => (l.props.fontSize * l.scale > a.props.fontSize * a.scale ? l : a));
      const size = big.props.fontSize * big.scale;
      if (r.id in NOT_TITLES) return expect(size).toBeGreaterThanOrEqual(NOT_TITLES[r.id] * H);
      // a single word as wide as the frame cannot get bigger
      const widest = Math.max(...big.props.content.split('\n').map((l) => textSize(l, big.props.fontSize, 1, undefined, { family: big.props.fontFamily, weight: big.props.fontWeight }).width));
      if (!big.props.content.trim().includes(' ') && widest >= 0.75 * W) return;
      expect(size, `${r.id}: "${big.props.content}"`).toBeGreaterThanOrEqual(titleMin({ width: W, height: H }) * 0.95);
    });
});

describe('size: explicit wins; 16:9 keeps its design sizes', () => {
  const sizeOf = (id: string, params: Record<string, unknown>, aspect: '9:16' | '16:9') => {
    const p = project({ name: 't', aspect, scenes: [scene('A', 3, [])] });
    applyRecipe(p, id, params, { scene: 0 });
    return Math.max(...p.scenes[0].layers.filter((l): l is Text => l.type === 'text').map((l) => l.props.fontSize));
  };
  it('16:9 defaults are the old design sizes', () => {
    expect(sizeOf('word-pop', {}, '16:9')).toBe(120);
    expect(sizeOf('headline-swap', {}, '16:9')).toBe(120);
    expect(sizeOf('highlight-sweep', {}, '16:9')).toBe(130);
  });
  it('an explicit size is kept (it still breaks lines in a tall frame instead of shrinking)', () => {
    expect(sizeOf('word-pop', { size: 100 }, '16:9')).toBe(100);
    expect(sizeOf('word-pop', { size: 100 }, '9:16')).toBe(100);
    expect(sizeOf('word-pop', {}, '9:16')).toBeGreaterThanOrEqual(154);
  });
});
