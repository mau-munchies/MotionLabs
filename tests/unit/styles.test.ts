// Ready-made styles: data that points at real recipes/procedurals/fonts, the SDK entry points, precedence
// (explicit > style > recipe default) in the catalog, and the demo of each style passing the lint.
import { describe, expect, it } from 'vitest';
import { applyRecipe, CATALOG } from '../../src/catalog';
import type { Layer } from '../../src/model/schema';
import { lintProject } from '../../src/node/lint';
import { validateProject } from '../../src/node/io';
import { BUILTIN_PROCEDURALS } from '../../src/procedural/library';
import { BUNDLED_FONTS } from '../../src/render/bundledFonts';
import { project, scene, style } from '../../src/sdk';
import { getStyle, STYLE_IDS, STYLES } from '../../src/styles';
import { styleDemo } from '../../src/styles/demo';

const texts = (p: ReturnType<typeof project>, si = 0) => p.scenes[si].layers.filter((l): l is Extract<Layer, { type: 'text' }> => l.type === 'text');

describe('styles: data', () => {
  it('six styles in a stable order; unknown ids give undefined', () => {
    expect(Object.keys(STYLES)).toEqual([...STYLE_IDS]);
    expect(getStyle('nada')).toBeUndefined();
    expect(getStyle(undefined)).toBeUndefined();
  });

  it('every transition is a catalog recipe, every finish a procedural, every font bundled', () => {
    const recipes = new Set(CATALOG.map((r) => r.id));
    const fonts = new Set((BUNDLED_FONTS as { family: string }[]).map((f) => f.family));
    for (const s of Object.values(STYLES)) {
      for (const t of s.transitions) expect(recipes.has(t), `${s.id} ${t}`).toBe(true);
      for (const f of s.finish) expect(f.fn in BUILTIN_PROCEDURALS, `${s.id} ${f.fn}`).toBe(true);
      for (const f of Object.values(s.fonts)) expect(fonts.has(f.family), `${s.id} ${f.family}`).toBe(true);
    }
  });
});

describe('styles: SDK', () => {
  it('project({ style }) saves settings.style and takes the background from it; an unknown style is refused', () => {
    const p = project({ name: 's', aspect: '9:16', style: 'premium-suave', scenes: [scene('a', 2, [])] });
    expect(p.settings.style).toBe('premium-suave');
    expect(p.settings.background).toBe('#F7F2EA');
    expect(project({ name: 's', aspect: '9:16', style: 'premium-suave', background: '#000000', scenes: [scene('a', 2, [])] }).settings.background).toBe('#000000');
    expect(() => project({ name: 's', style: 'nada', scenes: [scene('a', 2, [])] })).toThrow(/estilo inexistente.*tech-ousado/);
    expect(validateProject(JSON.parse(JSON.stringify(p))).ok).toBe(true);
  });

  it('style(id): title/body/label in the role fonts (caps, tracking), explicit options win; finish and transition(i)', () => {
    const v = style('varejo-energetico');
    const t = v.title('oferta', { size: 100 }) as Extract<Layer, { type: 'text' }>;
    expect(t.props).toMatchObject({ content: 'OFERTA', fontFamily: 'Anton', fontSize: 100 });
    expect(t.props.letterSpacing).toBeCloseTo(2, 5);
    expect((style('tech-ousado').title('Oi', { font: 'Inter' }) as Extract<Layer, { type: 'text' }>).props.fontFamily).toBe('Inter');
    expect((style('tech-ousado').label('beta') as Extract<Layer, { type: 'text' }>).props).toMatchObject({ content: 'BETA', fontFamily: 'JetBrains Mono' });
    expect(style('premium-suave').finish({ width: 1080, height: 1920 }).map((l) => (l as { props: { fn: string } }).props.fn)).toEqual(['texture.paper', 'light.leaks', 'texture.grain']);
    expect([0, 1, 2, 3].map((i) => style('tech-ousado').transition(i))).toEqual(['circle-cover', 'iris', 'zoom-through', 'circle-cover']);
  });
});

describe('styles: catalog (explicit > style > recipe default)', () => {
  const mk = (st?: string) => project({ name: 'r', aspect: '9:16', ...(st ? { style: st } : {}), scenes: [scene('a', 4, [])] });

  it('a styled project gives its colors to the params left out; a given param wins', () => {
    const p = mk('minimal-corporativo');
    applyRecipe(p, 'feature-grid', { card: '#123456' }, { scene: 0 });
    const bg = p.scenes[0].layers.find((l) => l.name === 'Fundo') as Extract<Layer, { type: 'shape' }>;
    expect(bg.props.color).toBe('#FFFFFF');
    expect((p.scenes[0].layers.find((l) => l.name === 'Card 1') as Extract<Layer, { type: 'shape' }>).props.color).toBe('#123456');
    // without a style: the recipe's own default
    const q = mk();
    applyRecipe(q, 'feature-grid', {}, { scene: 0 });
    expect((q.scenes[0].layers.find((l) => l.name === 'Fundo') as Extract<Layer, { type: 'shape' }>).props.color).not.toBe('#FFFFFF');
  });

  it('texts the recipe wrote take the style fonts (no wider than the recipe measured); an explicit style option overrides the project', () => {
    const p = mk('editorial-elegante');
    applyRecipe(p, 'hook-kinetic', {}, { scene: 0 });
    expect(texts(p).some((t) => t.props.fontFamily === 'Playfair Display')).toBe(true);
    const q = mk('editorial-elegante');
    applyRecipe(q, 'hook-kinetic', {}, { scene: 0, style: 'varejo-energetico' });
    expect(texts(q).every((t) => t.props.content === t.props.content.toUpperCase())).toBe(true);
  });

  it('a whole-scene moment in the signature color stays readable (tech hook: lime background)', () => {
    const p = mk('tech-ousado');
    applyRecipe(p, 'hook-kinetic', {}, { scene: 0 });
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? lintProject(v.project).filter((i) => i.rule === 'contrast' && i.severity === 'warn') : ['inválido']).toEqual([]);
    expect((p.scenes[0].layers.find((l) => l.name === 'Fundo') as Extract<Layer, { type: 'shape' }>).props.color).toBe('#B6FF3B');
  });
});

describe('styles: demo of each style', () => {
  for (const id of STYLE_IDS)
    it(`${id}: valid, ~15 s, lint without warnings and nothing off-style`, () => {
      const p = styleDemo(id);
      expect(p.settings.style).toBe(id);
      expect(p.settings.durationSec).toBeGreaterThan(14);
      const v = validateProject(JSON.parse(JSON.stringify(p)));
      expect(v.ok ? [] : v.issues).toEqual([]);
      if (v.ok)
        expect(lintProject(v.project, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn' || i.rule === 'off-style').map((i) => `${i.rule}: ${i.message}`)).toEqual([]);
    }, 30_000); // a full ~15 s project through the whole lint (~4 s since the round-3 rules)
});
