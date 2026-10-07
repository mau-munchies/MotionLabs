// Brand kits: defineBrand validation, the effective style (brand over its base), and precedence
// (explicit > brand > style > engine) in the catalog and the SDK. The brand here is fictional: client kits stay out
// of the repo.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import type { Asset, Layer, Project } from '../../src/model/schema';
import { ProjectSchema } from '../../src/model/schema';
import { newTextLayer } from '../../src/model/project';
import { project, scene, style } from '../../src/sdk';
import { STYLES, type Brand } from '../../src/styles';
import { brandLogo, brandStyle, defineBrand, projectStyle } from '../../src/styles/brand';
import { contrast } from '../../src/styles/color';

const POMAR: Brand = {
  id: 'pomar',
  name: 'Pomar Sucos',
  base: 'ludico-jovem',
  fonts: { display: { family: 'Archivo Black', weight: 400, caps: false, tracking: -0.01 } },
  palette: { background: '#FFF6E5', ink: '#2B1D0E', signature: '#E4572E', accent: '#2E7D32' },
  files: { logo: 'logo.svg', logoOnDark: 'logo-branco.svg', product: ['garrafa.png'], fonts: [] },
  tone: 'alegre, direto, fala de fruta de verdade',
  never: { text: 'Nunca o logo em azul.', rules: [{ kind: 'logo-color', forbidden: ['#1E40AF'] }] },
};

const ASSETS: Asset[] = [
  { id: 'a_logo', originalName: 'logo.svg', relativePath: 'assets/logo.svg', type: 'svg', hash: 'h1' },
  { id: 'a_logo_dark', originalName: 'logo-branco.svg', relativePath: 'assets/logo-branco.svg', type: 'svg', hash: 'h2' },
  { id: 'a_garrafa', originalName: 'garrafa.png', relativePath: 'assets/garrafa.png', type: 'image', hash: 'h3', width: 400, height: 900 },
] as Asset[];
const BRAND_ASSETS = { logo: 'a_logo', logoOnDark: 'a_logo_dark', product: ['a_garrafa'] };

const branded = (o: { style?: string } = {}): Project =>
  project({ name: 'b', aspect: '9:16', assets: ASSETS, brand: { ...POMAR, assets: BRAND_ASSETS }, scenes: [scene('a', 4, []), scene('b', 4, [])], ...o });
const texts = (ls: Layer[]) => ls.filter((l): l is Extract<Layer, { type: 'text' }> => l.type === 'text');
const params = (l: Layer) => (l as Extract<Layer, { type: 'component' }>).props.params as Record<string, unknown>;

describe('brand: defineBrand', () => {
  it('fills the base and refuses a bad kit with every problem listed', () => {
    expect(defineBrand({ id: 'x', name: 'X' }).base).toBe('minimal-corporativo');
    expect(defineBrand(POMAR).base).toBe('ludico-jovem');
    expect(() => defineBrand({ id: 'Minha Marca', name: 'M', palette: { signature: 'vermelho' } }))
      .toThrow(/marca "Minha Marca" inválida: id: slug.*palette\.signature: cor/);
    expect(() => defineBrand({ id: 'x', name: 'X', base: 'nada' })).toThrow(/base/);
  });
});

describe('brand: effective style', () => {
  const s = brandStyle(defineBrand(POMAR));
  const base = STYLES['ludico-jovem'];

  it('keeps the base rhythm/transitions/finish, takes the brand fonts and colors', () => {
    expect(s.id).toBe('ludico-jovem');
    expect(s.brand).toBe('pomar');
    expect(s.name).toBe('Pomar Sucos');
    expect(s.transitions).toEqual(base.transitions);
    expect(s.timing).toEqual(base.timing);
    expect(s.fonts.display.family).toBe('Archivo Black');
    // one family given → it plays the other roles too
    expect(s.fonts.support.family).toBe('Archivo Black');
    expect(s.fonts.label.family).toBe('Archivo Black');
    expect(s.palette.signature).toBe('#E4572E');
    expect(s.palette.neutral).toBe('#FFF6E5');
  });

  it('derives a readable onSignature and swaps the base colors baked into cta/chart', () => {
    expect(contrast(s.palette.onSignature, s.palette.signature)).toBeGreaterThanOrEqual(3);
    const baseHexes = new Set(Object.values(base.palette).map((c) => String(c).toUpperCase()));
    const brandHexes = new Set(Object.values(s.palette).map((c) => String(c).toUpperCase()));
    for (const v of [...Object.values(s.cta), ...Object.values(s.chart)])
      if (typeof v === 'string' && v.startsWith('#') && baseHexes.has(v.toUpperCase())) expect(brandHexes.has(v.toUpperCase()), v).toBe(true);
    expect(base.chart.font).toBe(base.fonts.display.family);
    expect(s.chart.font).toBe('Archivo Black');
    expect(brandStyle(defineBrand({ ...POMAR, cta: { label: 'Peça já' } })).cta.label).toBe('Peça já');
  });

  it('adds the brand never to the base, dropping base rules that would flag the brand own font', () => {
    expect(s.never.text).toMatch(/^Nunca o logo em azul\. /);
    expect(s.never.rules).toContainEqual({ kind: 'logo-color', forbidden: ['#1E40AF'] });
    for (const r of base.never.rules) expect(s.never.rules).toContainEqual(r);
    const inter = brandStyle(defineBrand({ id: 'i', name: 'I', fonts: { display: { family: 'Inter', weight: 800, caps: false, tracking: 0 } } }));
    expect(inter.never.rules.some((r) => r.kind === 'display-font' && r.fonts.includes('Inter'))).toBe(false);
  });

  it('picks the logo that reads on the background', () => {
    expect(brandLogo(BRAND_ASSETS, '#FFF6E5')).toBe('a_logo');
    expect(brandLogo(BRAND_ASSETS, '#111111')).toBe('a_logo_dark');
    expect(brandLogo({ logo: 'a_logo' }, '#111111')).toBe('a_logo');
  });
});

describe('brand: SDK', () => {
  it('project({ brand }) embeds the snapshot with asset ids, the id and the background', () => {
    const p = branded();
    expect(ProjectSchema.safeParse(p).success).toBe(true);
    expect(p.brand?.id).toBe('pomar');
    expect(p.brand?.assets.logo).toBe('a_logo');
    expect(p.settings.brand).toBe('pomar');
    expect(p.settings.background).toBe('#FFF6E5');
    expect(() => project({ name: 'b', brand: { ...POMAR, assets: { logo: 'sumiu' } }, scenes: [scene('a', 2, [])] })).toThrow(/brand\.assets\.logo = "sumiu"/);
    expect(() => project({ name: 'b', brand: { ...POMAR, id: 'Pomar!' }, scenes: [scene('a', 2, [])] })).toThrow(/slug/);
  });

  it('the brand wins over style; an explicit background wins over the brand', () => {
    const p = branded({ style: 'tech-ousado' });
    expect(p.settings.background).toBe('#FFF6E5');
    expect(projectStyle(p)?.brand).toBe('pomar');
    expect(project({ name: 'b', background: '#000000', brand: POMAR, scenes: [scene('a', 2, [])] }).settings.background).toBe('#000000');
  });

  it('style(brand) gives the kit in the brand fonts and colors', () => {
    const k = style(POMAR);
    const t = k.title('Suco de verdade') as { props: { fontFamily: string; color: string } };
    expect(t.props.fontFamily).toBe('Archivo Black');
    expect(t.props.color).toBe('#2B1D0E');
    expect(k.transition(0)).toBe(STYLES['ludico-jovem'].transitions[0]);
  });

  it('a new text layer in the editor takes the brand display font', () => {
    const p = branded();
    const l = newTextLayer(p, p.scenes[0]) as Extract<Layer, { type: 'text' }>;
    expect(l.props.fontFamily).toBe('Archivo Black');
  });
});

describe('brand: catalog precedence (explicit > brand > style > engine)', () => {
  it('recipes take the brand colors and fonts for what is not given', () => {
    const p = branded();
    const r = applyRecipe(p, 'hook-kinetic', { line1: 'Suco', line2: 'de fruta', line3: 'de verdade' }, { scene: 0 });
    const fonts = new Set(texts(r.added).map((l) => l.props.fontFamily));
    expect(fonts).toEqual(new Set(['Archivo Black']));
    // ludico-jovem paints the hook in its signature: the brand's signature here, unless a color is given
    const bgOf = (res: typeof r) => (res.added.find((l) => l.name === 'Fundo') as { props: { color?: string } } | undefined)?.props.color;
    expect(bgOf(r)).toBe('#E4572E');
    const r2 = applyRecipe(p, 'hook-kinetic', { line1: 'A', line2: 'B', line3: 'C', background: '#000000' }, { scene: 1 });
    expect(bgOf(r2)).toBe('#000000');
  });

  it('the logo recipe gets the brand logo (the version for the background); an explicit one wins', () => {
    const p = branded();
    expect(params(applyRecipe(p, 'logo-sting-end', {}, { scene: 0 }).added.find((l) => l.type === 'component')!).logo).toMatch(/^a_logo/);
    const dark = applyRecipe(p, 'logo-sting-end', { color: '#101010' }, { scene: 0 }).added.find((l) => l.type === 'component')!;
    expect(params(dark).logo).toBe('a_logo_dark');
    const own = applyRecipe(p, 'logo-sting-end', { logo: '' }, { scene: 1 }).added.find((l) => l.type === 'component')!;
    expect(params(own).logo).toBe('');
  });

  it('a brand with only the logo for light backgrounds: a dark disc turns to a light palette color (and its text reads on it)', () => {
    const p = project({
      name: 'b', aspect: '9:16', assets: ASSETS, scenes: [scene('a', 4, [])],
      brand: { ...POMAR, palette: { ...POMAR.palette, accent: '#FBC751' }, assets: { logo: 'a_logo' } },
    });
    const l = applyRecipe(p, 'logo-sting-end', { color: '#2B1D0E' }, { scene: 0 }).added.find((x) => x.type === 'component')!;
    expect(params(l).color).toBe('#2B1D0E'); // given: kept
    const auto = applyRecipe(p, 'logo-sting-end', {}, { scene: 0 }).added.find((x) => x.type === 'component')!;
    const disc = String(params(auto).color);
    expect(contrast('#000000', disc)).toBeGreaterThan(contrast('#FFFFFF', disc));
    expect(params(auto).logo).toBe('a_logo');
    expect(contrast(String(params(auto).text), disc)).toBeGreaterThanOrEqual(4.5);
  });

  it('product-hero gets the brand product', () => {
    const p = branded();
    const r = applyRecipe(p, 'product-hero', {}, { scene: 0 });
    expect(r.added.some((l) => l.type === 'image' && (l.props as { assetId: string }).assetId === 'a_garrafa')).toBe(true);
  });

  it('an explicit style option overrides the brand look; without a brand, settings.style applies', () => {
    const p = branded();
    const r = applyRecipe(p, 'hook-kinetic', { line1: 'A', line2: 'B', line3: 'C' }, { scene: 0, style: 'tech-ousado' });
    expect(texts(r.added).some((l) => l.props.fontFamily === STYLES['tech-ousado'].fonts.display.family)).toBe(true);
    const plain = project({ name: 'p', aspect: '9:16', style: 'premium-suave', scenes: [scene('a', 4, [])] });
    expect(projectStyle(plain)?.id).toBe('premium-suave');
    expect(projectStyle(plain)?.brand).toBeUndefined();
  });
});
