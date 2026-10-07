/**
 * How a style reaches the catalog (precedence: explicit param > style > recipe default):
 *   - styleParamDefaults: values for the color/font params a recipe has but the caller did not pass, by role
 *   - styleTextPass: the text layers a recipe added get the style's fonts (display for headlines, support for the rest),
 *     sized so they take no more width than the recipe measured (a wider display font shrinks instead of overflowing)
 */
import { textSize } from '../catalog/helpers';
import type { Layer } from '../model/schema';
import { contrast } from './color';
import type { FullScene, Style, StyleFont } from './types';

export { contrast };

/** scene recipes that are a "whole scene" moment: the style may paint them in its signature color */
const ROLE: Record<string, FullScene> = {
  'hook-kinetic': 'hook',
  'cta-final': 'cta',
  'signature-end': 'closing',
  'logo-sting-end': 'closing',
  'testimonial-quote': 'quote',
};

/** params the caller did not pass, from the style (only keys the recipe has) */
export function styleParamDefaults(style: Style, recipe: { id: string; category: string }, keys: string[], given: Record<string, unknown>): Record<string, unknown> {
  const P = style.palette;
  const role = ROLE[recipe.id];
  const full = !!role && style.fullScene.includes(role);
  const cover = recipe.category === 'transicao';
  const map: Record<string, unknown> = full
    ? { background: P.signature, color: P.onSignature, text: P.onSignature, accent: P.ink, ink: P.signature, card: P.background }
    : cover
      ? { color: P.signature, ring: P.accent, seam: P.accent, accent: P.accent, streak: P.accent, streak2: P.ink, edge: P.accent, stars: P.ink, a: P.signature, b: P.accent, c: P.ink }
      : {
        background: P.background, color: P.ink, text: P.ink, accent: P.signature, ink: P.onSignature, card: P.neutral,
        glow: P.accent, marker: P.accent2 ?? P.accent, star: P.signature, highlightColor: P.signature, peak: P.signature, valley: P.accent,
      };
  map.font = style.fonts.display.family;
  map.markFont = style.fonts.display.family;
  map.weight = style.fonts.display.weight;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in map && given[k] === undefined) out[k] = map[k];
  // every text color the style chose must read on what it is drawn over (≥ 3:1): else the palette color that reads
  const final = { ...out, ...given } as Record<string, string>;
  const candidates = [P.accent, P.ink, P.onSignature, P.background, P.signature, P.accent2, P.neutral].filter(Boolean) as string[];
  const fix = (fg: string, bg: string) => {
    if (!(fg in out) || typeof final[bg] !== 'string' || contrast(final[fg], final[bg]) >= 3) return;
    const pick = candidates.find((c) => contrast(c, final[bg]) >= 3) ?? candidates.reduce((a, c) => (contrast(c, final[bg]) > contrast(a, final[bg]) ? c : a));
    out[fg] = final[fg] = pick;
  };
  const under = 'card' in final ? 'card' : 'background';
  fix('color', 'background');
  fix('text', under);
  fix('accent', under);
  fix('ink', 'accent');
  // a highlighter band sits behind the text: it must let the text read (≥ 4.5:1 against the text color)
  if ('marker' in out && typeof final.color === 'string' && contrast(final.color, final.marker) < 4.5) {
    const band = [P.accent2, P.signature, P.accent, P.neutral, P.background].filter(Boolean) as string[];
    out.marker = band.find((c) => contrast(final.color, c) >= 4.5) ?? band.reduce((a, c) => (contrast(final.color, c) > contrast(final.color, a) ? c : a));
  }
  return out;
}

const RECIPE_FONT = { family: 'Inter', weight: 800 };

/** the style's fonts on the text layers a recipe added (when the recipe has no `font` param of its own) */
export function styleTextPass(style: Style, layers: Layer[], frame: { width: number; height: number }) {
  const u = Math.min(frame.width, frame.height);
  for (const l of layers) {
    if (l.type !== 'text' || l.props.onPath) continue;
    const p = l.props;
    // the recipe already set it in the style's display font (it measured the title in it): leave it as it is
    if (p.fontFamily === style.fonts.display.family && style.fonts.display.family !== 'Inter') continue;
    // a decorative glyph (quote marks, arrows) keeps its font
    if (!/[A-Za-zÀ-ÿ0-9]/.test(p.content)) continue;
    const isLabel = p.content === p.content.toUpperCase() && /[A-Z]/.test(p.content) && p.fontSize < 0.05 * u;
    const f: StyleFont = isLabel ? style.fonts.label : p.fontSize >= 0.06 * u ? style.fonts.display : style.fonts.support;
    const content = f.caps ? p.content.toUpperCase() : p.content;
    const before = textSize(p.content, p.fontSize, 1, undefined, { family: p.fontFamily || RECIPE_FONT.family, weight: p.fontWeight || RECIPE_FONT.weight }).width;
    const after = textSize(content, p.fontSize, 1, undefined, { family: f.family, weight: f.weight }).width + Math.abs(f.tracking) * p.fontSize * content.length;
    const size = after > before && after > 0 ? Math.floor((p.fontSize * before) / after) : p.fontSize;
    p.content = content;
    p.fontFamily = f.family;
    p.fontWeight = f.weight;
    p.fontSize = size;
    p.letterSpacing = Math.round(f.tracking * size * 10) / 10;
    if (f.lineHeight) p.lineHeight = f.lineHeight;
  }
}
