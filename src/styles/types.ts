/**
 * Ready-made styles ("estilos prontos"): art direction decided up front — fonts by role, palette, recurring brand
 * details, a family of transitions, rhythm, finish, CTA and chart. Browser-safe data (no node:*), shared by the SDK,
 * the catalog, the lint (off-style / style-never), the CLI/MCP and the editor.
 */
import type { BlendMode } from '../model/schema';

export const STYLE_IDS = ['tech-ousado', 'premium-suave', 'varejo-energetico', 'editorial-elegante', 'ludico-jovem', 'minimal-corporativo'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

/** a font role: family (bundled), weight, ALL CAPS or not, tracking in em (letterSpacing = tracking × size) */
export interface StyleFont {
  family: string;
  weight: number;
  caps: boolean;
  tracking: number;
  /** line height for multi-line text in this role (default 1.1) */
  lineHeight?: number;
}

/** where the signature color takes a whole scene's background */
export type FullScene = 'hook' | 'cta' | 'closing' | 'quote';

/** a finishing overlay: a procedural on top of everything, with its blend and opacity */
export interface StyleFinish {
  fn: string;
  blend: BlendMode;
  opacity: number;
  params?: Record<string, unknown>;
}

/**
 * A machine-checkable "never" (lint `style-never`, warn):
 *   caps-font     — ALL CAPS text set in one of these fonts (rounded fonts do not shout)
 *   display-font  — a headline (≥ minSize px) set in one of these fonts alone (the "generic SaaS" look)
 *   procedural    — any of these procedurals (fx.glitch, light.leaks, particles.confetti…)
 *   effect        — any of these layer effects (glitch…)
 *   max-colors    — more than `count` saturated colors besides background/ink
 */
export type StyleNever =
  | { kind: 'caps-font'; fonts: string[] }
  | { kind: 'display-font'; fonts: string[]; minSize: number }
  | { kind: 'procedural'; fns: string[] }
  | { kind: 'effect'; types: string[] }
  | { kind: 'max-colors'; count: number }
  /** the logo (its asset, or a vector/image tinted) never in one of these colors */
  | { kind: 'logo-color'; forbidden: string[] };

export interface Style {
  id: StyleId;
  /** set when this is a brand's effective style (brandStyle): the brand id; `id` is then its base style */
  brand?: string;
  /** display name (pt-BR) */
  name: string;
  /** when to use it (one sentence) */
  use: string;
  fonts: { display: StyleFont; support: StyleFont; label: StyleFont };
  palette: {
    background: string;
    ink: string;
    signature: string;
    /** text on a signature-colored background */
    onSignature: string;
    accent: string;
    accent2?: string;
    neutral: string;
  };
  fullScene: FullScene[];
  timing: {
    /** entrance / exit durations (s) and the stagger between letters/words */
    enter: number;
    exit: number;
    stagger: number;
    /** how things land: expoOut (crisp), soft spring, bouncy spring (playful) */
    land: 'expoOut' | 'soft' | 'bouncy';
    /** text animator unit for headlines */
    unit: 'letter' | 'word' | 'line';
    /** typical scene length (s) */
    scene: [number, number];
  };
  /** transition recipe ids of the family, in the order style.transition(i) cycles them */
  transitions: string[];
  finish: StyleFinish[];
  /** recurring brand details, as advice (pt-BR) */
  details: string[];
  /** params for the cta-button component and the chart.bars procedural */
  cta: Record<string, unknown>;
  chart: Record<string, unknown>;
  /** what breaks the style: the advice (pt-BR) and the checkable rules */
  never: { text: string; rules: StyleNever[] };
}

/**
 * A brand kit: a ready-made style as the base (rhythm, transitions, finish, details) with the brand's own fonts and
 * colors on top, its files (logo, product, fonts) and its voice. Precedence everywhere: explicit > brand > style > engine.
 * Kept as `_brands/<id>/brand.json` + files; applying it copies the files into the project's assets and embeds a
 * snapshot in project.brand (with the asset ids), so a project stays self-contained.
 */
export interface Brand {
  /** slug, e.g. 'my-brand' */
  id: string;
  name: string;
  /** the ready-made style it starts from (default: minimal-corporativo) */
  base?: StyleId;
  /** only what differs from the base */
  fonts?: Partial<Record<'display' | 'support' | 'label', StyleFont>>;
  palette?: Partial<Style['palette']>;
  /** params for the cta-button / chart.bars, over the base's */
  cta?: Record<string, unknown>;
  chart?: Record<string, unknown>;
  /** files of the kit, relative to its folder: copied into the project's assets when the brand is applied */
  files?: {
    logo?: string;
    logoOnDark?: string;
    product?: string[];
    fonts?: { file: string; family: string; weight: number }[];
    extras?: string[];
  };
  /** how the brand speaks (free text for the agent) */
  tone?: string;
  /** added to the base style's "never" */
  never?: { text: string; rules: StyleNever[] };
}

/** the brand's files as project assets (ids), filled when the brand is applied to a project */
export interface BrandAssets {
  logo?: string;
  logoOnDark?: string;
  product?: string[];
}

