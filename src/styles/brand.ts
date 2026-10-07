/**
 * Brand kits on top of the ready-made styles: `brandStyle(brand)` is the effective Style (the base style's rhythm,
 * transitions, finish and details, with the brand's fonts, colors and "never"), so everything that takes a Style
 * (catalog, SDK kit, lint) takes a brand too. Precedence: explicit > brand > style > engine — `projectStyle` picks it.
 * Browser-safe (no node:*): loading `_brands/<id>/brand.json` and copying its files is in src/node.
 */
import { BrandSchema, type Project } from '../model/schema';
import { contrast } from './color';
import { getStyle, STYLES } from './index';
import type { Brand, BrandAssets, Style, StyleFont, StyleId } from './types';

/** the base when a brand names none: neutral rhythm, crisp transitions, no textures */
export const DEFAULT_BRAND_BASE: StyleId = 'minimal-corporativo';

/**
 * Validates a brand kit (as written in brand.json or by an agent) and fills the defaults: throws a readable error
 * listing every problem. The base defaults to minimal-corporativo; a font given for one role only also sets the
 * roles left out (a brand usually has one family).
 */
export function defineBrand(o: unknown): Brand {
  const r = BrandSchema.safeParse(o);
  if (!r.success) {
    const where = (o as { id?: unknown })?.id ? ` "${String((o as { id?: unknown }).id)}"` : '';
    throw new Error(`marca${where} inválida: ${r.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`);
  }
  const b = r.data as Brand;
  return { ...b, base: b.base ?? DEFAULT_BRAND_BASE };
}

const hexOf = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c.toUpperCase() : undefined);

/**
 * The effective Style of a brand: the base style with the brand's fonts and palette on top. Colors and fonts the base
 * wrote into its cta/chart/finish params are swapped for the brand's (role by role), then the brand's own cta/chart
 * win. Missing contrast pairs are derived (onSignature = whatever reads on the signature). The base's "never" rules
 * that would flag the brand's own fonts are dropped; the brand's are added.
 */
export function brandStyle(brand: Brand): Style {
  const base = getStyle(brand.base ?? DEFAULT_BRAND_BASE) ?? STYLES[DEFAULT_BRAND_BASE];
  const bf = brand.fonts ?? {};
  // one family given → it plays the roles left out (keeping the base's caps/tracking for labels)
  const anyFont = bf.display ?? bf.support ?? bf.label;
  const role = (k: 'display' | 'support' | 'label'): StyleFont =>
    bf[k] ?? (anyFont ? { ...base.fonts[k], family: anyFont.family, weight: k === 'display' ? anyFont.weight : Math.min(anyFont.weight, base.fonts[k].weight) } : base.fonts[k]);
  const fonts = { display: role('display'), support: role('support'), label: role('label') };

  const P = { ...base.palette, ...(brand.palette ?? {}) };
  const given = brand.palette ?? {};
  const best = (bg: string, options: string[]) => options.reduce((a, c) => (contrast(c, bg) > contrast(a, bg) ? c : a));
  if (given.signature && !given.onSignature) P.onSignature = contrast(P.background, P.signature) >= 3 ? P.background : best(P.signature, [P.ink, P.background, '#FFFFFF', '#111111']);
  if (given.background && !given.ink) P.ink = contrast(base.palette.ink, P.background) >= 4.5 ? base.palette.ink : best(P.background, ['#111111', '#FFFFFF']);
  if (given.background && !given.neutral) P.neutral = P.background;
  const palette: Style['palette'] = P;

  // base colors/fonts baked into its params → the brand's, by role
  const swap = new Map<string, string>();
  for (const k of Object.keys(base.palette) as (keyof Style['palette'])[]) {
    const from = hexOf(base.palette[k]);
    const to = palette[k];
    if (from && to && !swap.has(from)) swap.set(from, to);
  }
  const fontSwap = new Map<string, string>();
  for (const k of ['display', 'support', 'label'] as const) if (!fontSwap.has(base.fonts[k].family)) fontSwap.set(base.fonts[k].family, fonts[k].family);
  const rebrand = (params: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) {
      const hex = hexOf(v);
      out[k] = hex && swap.has(hex) ? swap.get(hex) : typeof v === 'string' && fontSwap.has(v) && /font/i.test(k) ? fontSwap.get(v) : v;
    }
    return out;
  };

  // base rules that would flag the brand's own choices (its display font, a font it sets in caps) do not apply
  const capsFamilies = new Set(Object.values(fonts).filter((f) => f.caps).map((f) => f.family));
  const baseRules = base.never.rules.filter((r) =>
    !(r.kind === 'display-font' && r.fonts.includes(fonts.display.family)) && !(r.kind === 'caps-font' && r.fonts.some((f) => capsFamilies.has(f))));
  return {
    ...base,
    name: brand.name,
    use: `Marca ${brand.name} (sobre o estilo ${base.name})${brand.tone ? `. Tom: ${brand.tone}` : ''}`,
    brand: brand.id,
    fonts,
    palette,
    cta: { ...rebrand(base.cta), ...(brand.cta ?? {}) },
    chart: { ...rebrand(base.chart), ...(brand.chart ?? {}) },
    finish: base.finish.map((f) => (f.params ? { ...f, params: rebrand(f.params) } : f)),
    never: {
      text: [brand.never?.text, base.never.text].filter(Boolean).join(' '),
      rules: [...baseRules, ...(brand.never?.rules ?? [])],
    },
  };
}

/** the project's brand snapshot with its asset ids (project.brand), if any */
export function projectBrand(project: Pick<Project, 'brand'>): (Brand & { assets: BrandAssets }) | undefined {
  return (project.brand as (Brand & { assets: BrandAssets }) | undefined) ?? undefined;
}

/**
 * The style that applies to a project: an explicit style id wins (a caller asking for a look), then the project's
 * brand, then settings.style. undefined = no style (engine defaults).
 */
export function projectStyle(project: Pick<Project, 'brand' | 'settings'>, explicit?: string): Style | undefined {
  if (explicit) return getStyle(explicit);
  const b = projectBrand(project);
  return b ? brandStyle(b) : getStyle(project.settings.style);
}

/** the logo asset that reads on this background: logoOnDark on dark backgrounds when the brand has one */
export function brandLogo(assets: BrandAssets | undefined, background: string | undefined): string | undefined {
  if (!assets) return undefined;
  if (assets.logoOnDark && background && contrast('#FFFFFF', background) > contrast('#000000', background)) return assets.logoOnDark;
  return assets.logo ?? assets.logoOnDark;
}
