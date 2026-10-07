/**
 * Fonts bundled with the engine (all SIL Open Font License, via @fontsource), so agents and editors can use display
 * type without importing font files. Use the family name in `fontFamily` (text layers, procedural `font` params).
 * Weights a family doesn't have snap to the nearest one it has (never a synthetic bold).
 */
export interface BundledFont {
  family: string;
  weights: number[];
  /** CSS family of its variable version (@fontsource-variable, axis wght 100–900): any weight, animatable */
  variable?: string;
  /** when to use it (shown in the editor and the guide) */
  use: string;
}

export const BUNDLED_FONTS: BundledFont[] = [
  { family: 'Inter', weights: [400, 500, 600, 700, 800], variable: 'Inter Variable', use: 'texto de apoio, UI, números; neutra e legível' },
  { family: 'Anton', weights: [400], use: 'títulos de impacto condensados (tipografia cinética, Reels)' },
  { family: 'Bebas Neue', weights: [400], use: 'títulos em caixa-alta condensados, esportivo/editorial' },
  { family: 'Archivo Black', weights: [400], use: 'títulos largos e pesados, marca forte' },
  { family: 'Oswald', weights: [400, 500, 600, 700], variable: 'Oswald Variable', use: 'títulos condensados com pesos variados' },
  { family: 'Space Grotesk', weights: [400, 500, 700], variable: 'Space Grotesk Variable', use: 'tech/SaaS, títulos médios e UI moderna' },
  { family: 'Playfair Display', weights: [400, 700, 900], variable: 'Playfair Display Variable', use: 'serifada elegante: premium, moda, citações' },
  { family: 'DM Serif Display', weights: [400], use: 'serifada de display: títulos sofisticados, beleza, gastronomia' },
  { family: 'Unbounded', weights: [400, 700, 900], variable: 'Unbounded Variable', use: 'display arredondada e larga: jovem, lúdica, tech divertida' },
  { family: 'JetBrains Mono', weights: [400, 700], variable: 'JetBrains Mono Variable', use: 'monoespaçada: código, dados, terminal' },
];

const BY_NAME = new Map(BUNDLED_FONTS.map((f) => [f.family.toLowerCase(), f]));

export function bundledFont(family: string): BundledFont | undefined {
  return BY_NAME.get(family.replace(/["']/g, '').trim().toLowerCase());
}

/** The weight actually drawn: the nearest one the bundled family has (unknown families keep the requested weight). */
export function effectiveWeight(family: string, weight: number): number {
  const f = bundledFont(family);
  if (!f) return weight;
  return f.weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), f.weights[0]);
}

/** Variable-axis range of the bundled variable faces (@fontsource-variable "wght" files). */
const VAR_MIN = 100;
const VAR_MAX = 900;

/**
 * The face actually drawn for (family, weight). A weight the static family has → that static face (so existing
 * projects render exactly as before); any other weight of a family with a variable version → the variable face at
 * that exact weight (in-between weights and animated weight, 400 → 800, move smoothly); otherwise the nearest static.
 */
export function fontFace(family: string, weight: number): { family: string | null; weight: number } {
  const f = bundledFont(family);
  if (!f) return { family: null, weight };
  if (f.weights.includes(weight)) return { family: null, weight };
  if (f.variable) return { family: f.variable, weight: Math.min(VAR_MAX, Math.max(VAR_MIN, Math.round(weight))) };
  return { family: null, weight: effectiveWeight(family, weight) };
}

/** Bundled families mentioned anywhere in a project (text layers, procedural params, component params…). */
export function bundledFamiliesIn(projectJson: string): BundledFont[] {
  const lower = projectJson.toLowerCase();
  return BUNDLED_FONTS.filter((f) => lower.includes(f.family.toLowerCase()));
}
