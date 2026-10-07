/**
 * Text width from the bundled fonts' real advance widths (src/render/fontMetrics.ts, generated from the WOFF files):
 * the lint and the catalog's text fitting measure a line instead of guessing a fixed width per character — display
 * fonts differ up to ~2× (Bebas Neue ≈ 0.35 em per character, Unbounded ≈ 0.68). Kerning is ignored (< 2%).
 * Browser-safe (pure data).
 */
import { BUNDLED_FONTS, bundledFont, effectiveWeight } from './bundledFonts';
import { ADVANCES, CHARS } from './fontMetrics';

const INDEX = new Map([...CHARS].map((c, i) => [c, i]));

/**
 * The bundled family a name refers to — its static name ("Inter") or its variable face ("Inter Variable", the same
 * letterforms with in-between weights: measured with the nearest static weight). undefined when not bundled.
 */
export function bundledFamily(name: string) {
  const n = (name.split(',')[0] ?? '').replace(/["']/g, '').trim().toLowerCase();
  return bundledFont(n) ?? BUNDLED_FONTS.find((f) => (f as { variable?: string }).variable?.toLowerCase() === n);
}
const tables = new Map<string, { adv: number[]; avg: number }>();

function table(family: string, weight: number): { adv: number[]; avg: number } | null {
  // "Anton", 'Anton', sans-serif → Anton (the first family of a CSS list)
  const f = bundledFamily(family);
  if (!f) return null;
  const w = effectiveWeight(f.family, weight);
  const key = `${f.family}|${w}`;
  let t = tables.get(key);
  if (!t) {
    const raw = ADVANCES[f.family]?.[w];
    if (!raw) return null;
    const adv = raw.split(',').map((n) => Number(n) / 1000);
    const letters = adv.filter((a, i) => a > 0 && /[A-Za-z]/.test(CHARS[i]));
    t = { adv, avg: letters.reduce((s, a) => s + a, 0) / letters.length };
    tables.set(key, t);
  }
  return t;
}

/** Width of one line in em (× fontSize = px), or null when the family is not bundled (imported/system font). */
export function textWidthEm(line: string, family: string, weight: number): number | null {
  const t = table(family, weight);
  if (!t) return null;
  let em = 0;
  for (const ch of line) {
    const i = INDEX.get(ch);
    const a = i === undefined ? 0 : t.adv[i];
    em += a > 0 ? a : t.avg;
  }
  return em;
}
