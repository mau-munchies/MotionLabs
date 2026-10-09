/**
 * Ready-made styles in the SDK: `style('tech-ousado')` gives role helpers that set text in the style's fonts and
 * colors, the finishing overlays and the next transition of its family. Explicit options always win:
 *   const s = style('tech-ousado');
 *   s.title('Chegou', { y: 700 })   // Unbounded 900, ink color, letters rising with the style's stagger
 *   s.label('V2.0 · BETA')           // JetBrains Mono, caps, tracked
 *   ...s.finish({ width: 1080, height: 1920 })   // texture.grain overlay
 *   applyRecipe(p, s.transition(0), {}, { scene: 0 })
 */
import type { Project } from '../model/schema';
import { getStyle, STYLE_IDS, type Brand, type Style, type StyleFont, type StyleId } from '../styles';
import { brandStyle, defineBrand, projectStyle } from '../styles/brand';
import { ease, layer, scene, textAnim, type LayerSpec, type TextOptions } from './index';

/** the finish overlays are named "Acabamento · <fn>": applyFinish replaces them instead of doubling them */
const FINISH = 'Acabamento · ';

/** Options of the kit's text helpers: every layer.text option, plus the letter case. */
export interface StyleTextOptions extends TextOptions {
  /**
   * capitals: the style's choice by default (its label font is often in caps); `false` keeps the text as written,
   * `true` forces caps. In caps, words written in mixed case that start in lower case (iOS, iPhone, eBay, macOS) stay
   * as written
   */
  caps?: boolean;
}

/** "Novo no iOS" → "NOVO NO iOS": capitals, except brand words in mixed case starting in lower case */
const toCaps = (t: string) => t.split(/(\s+)/).map((w) => (/^[a-z]+[A-Z]/.test(w) ? w : w.toUpperCase())).join('');

export interface StyleKit {
  id: StyleId;
  style: Style;
  palette: Style['palette'];
  /**
   * headline in the display font (caps/tracking as the style says), ink color, entering with the style's rhythm.
   * `fit: true` by default (shrinks to 90% of the frame width when a wide display font would overflow; `fit: null` = off)
   */
  title(text: string, o?: StyleTextOptions): LayerSpec;
  /** body text in the support font */
  body(text: string, o?: StyleTextOptions): LayerSpec;
  /** micro-label in the label font (caps when the style wants — `caps: false` keeps "iOS"), muted */
  label(text: string, o?: StyleTextOptions): LayerSpec;
  /** the finishing overlays (grain, paper, light leaks…) covering a width × height frame, to put on top */
  finish(o: { width: number; height: number }): LayerSpec[];
  /** the i-th transition recipe id of the style's family (cycles: vary without leaving the family) */
  transition(i: number): string;
}

const fontOpts = (f: StyleFont, size: number) => ({ font: f.family, weight: f.weight, letterSpacing: Math.round(f.tracking * size * 10) / 10, ...(f.lineHeight ? { lineHeight: f.lineHeight } : {}) });

/**
 * A ready-made style's kit (tech-ousado, premium-suave, varejo-energetico, editorial-elegante, ludico-jovem,
 * minimal-corporativo): title/body/label in its role fonts and colors, its finish overlays and the transitions of its
 * family (`transition(i)`); `kit.style` has the whole definition (palette, timing, cta and chart params, "never").
 * Explicit options always win. Pair it with `project({ style })` so recipes take the same style.
 */
export function style(id: StyleId | string | Brand): StyleKit {
  // a brand kit: the same helpers in the brand's fonts and colors, with its base style's rhythm and transitions
  const s = typeof id === 'object' && id ? brandStyle(defineBrand(id)) : getStyle(id as string);
  if (!s) throw new Error(`style("${String(id)}"): estilo inexistente (existem: ${STYLE_IDS.join(', ')}) — ou passe uma marca (defineBrand)`);
  const land = s.timing.land === 'bouncy' ? ease.bouncy : s.timing.land === 'soft' ? ease.spring(170, 23) : ease.expoOut;
  const headlineAnim = () =>
    s.timing.land === 'bouncy'
      ? textAnim.pop({ stagger: s.timing.stagger })
      : s.timing.unit === 'word'
        ? textAnim.words({ stagger: s.timing.stagger, duration: s.timing.enter })
        : textAnim.rise({ stagger: s.timing.stagger, duration: s.timing.enter });
  const text = (f: StyleFont, size: number, color: string, content: string, opts: StyleTextOptions, animate?: TextOptions['animate']) => {
    const { caps, ...o } = opts;
    return layer.text((caps ?? f.caps) ? toCaps(content) : content, { size, color, ...fontOpts(f, o.size ?? size), ...(animate !== undefined ? { animate } : {}), ...o });
  };
  void land;
  return {
    id: s.id,
    style: s,
    palette: s.palette,
    // fit by default: a wide display font (Unbounded) in two lines at 96 px left the safe area
    title: (t, o = {}) => text(s.fonts.display, 140, s.palette.ink, t, { fit: true, ...o }, headlineAnim()),
    body: (t, o = {}) => text(s.fonts.support, 60, s.palette.ink, t, o, textAnim.words({ stagger: Math.max(0.04, s.timing.stagger), duration: s.timing.enter })),
    label: (t, o = {}) => text(s.fonts.label, 36, s.palette.ink, t, { opacity: 0.75, ...o }),
    finish: ({ width, height }) =>
      s.finish.map((f) =>
        layer.procedural(f.fn, { name: `${FINISH}${f.fn}`, x: width / 2, y: height / 2, width, height, blend: f.blend, opacity: f.opacity, params: f.params ?? {} })),
    transition: (i) => s.transitions[((Math.round(i) % s.transitions.length) + s.transitions.length) % s.transitions.length],
  };
}

/**
 * The finish of the project's style or brand (grain, paper, light leaks… — what `motionlabs apply <pasta> finish` and
 * motion_apply { id: "finish" } add) on top of the given scenes (default: all) of a project() already built, before
 * writeProject. The overlays cover each whole scene, above every layer; run it after the scenes are complete.
 * Idempotent: the scene's previous "Acabamento · …" layers are replaced, never doubled. Returns what each scene got.
 * Throws when the project has neither `style` nor `brand`.
 */
export function applyFinish(project: Project, scenes?: number[]): { scene: number; layers: string[] }[] {
  const st = projectStyle(project);
  if (!st) throw new Error('applyFinish: o projeto não tem estilo nem marca (project({ style }) / project({ brand })): não há acabamento para aplicar');
  const kit = style(project.brand ? (project.brand as never) : st.id);
  const { width, height } = project.settings;
  const which = scenes ?? project.scenes.map((_, i) => i);
  const out: { scene: number; layers: string[] }[] = [];
  for (const si of which) {
    const sc = project.scenes[si];
    if (!sc) throw new Error(`applyFinish: cena inexistente: ${si} (o projeto tem ${project.scenes.length}; índices começam em 0)`);
    sc.layers = sc.layers.filter((l) => !l.name.startsWith(FINISH));
    // placed like scene() places them: the whole scene, on top of everything
    const placed = scene(sc.name, sc.duration, kit.finish({ width, height })).layers;
    sc.layers.push(...placed);
    out.push({ scene: si, layers: placed.map((l) => l.name) });
  }
  return out;
}
