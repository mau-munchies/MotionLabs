/**
 * Ready-made styles in the SDK: `style('tech-ousado')` gives role helpers that set text in the style's fonts and
 * colors, the finishing overlays and the next transition of its family. Explicit options always win:
 *   const s = style('tech-ousado');
 *   s.title('Chegou', { y: 700 })   // Unbounded 900, ink color, letters rising with the style's stagger
 *   s.label('V2.0 · BETA')           // JetBrains Mono, caps, tracked
 *   ...s.finish({ width: 1080, height: 1920 })   // texture.grain overlay
 *   applyRecipe(p, s.transition(0), {}, { scene: 0 })
 */
import { getStyle, STYLE_IDS, type Brand, type Style, type StyleFont, type StyleId } from '../styles';
import { brandStyle, defineBrand } from '../styles/brand';
import { ease, layer, textAnim, type LayerSpec, type TextOptions } from './index';

export interface StyleKit {
  id: StyleId;
  style: Style;
  palette: Style['palette'];
  /** headline in the display font (caps/tracking as the style says), ink color, entering with the style's rhythm */
  title(text: string, o?: TextOptions): LayerSpec;
  /** body text in the support font */
  body(text: string, o?: TextOptions): LayerSpec;
  /** micro-label in the label font (caps when the style wants), muted */
  label(text: string, o?: TextOptions): LayerSpec;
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
  const text = (f: StyleFont, size: number, color: string, content: string, o: TextOptions, animate?: TextOptions['animate']) =>
    layer.text(f.caps ? content.toUpperCase() : content, { size, color, ...fontOpts(f, o.size ?? size), ...(animate !== undefined ? { animate } : {}), ...o });
  void land;
  return {
    id: s.id,
    style: s,
    palette: s.palette,
    title: (t, o = {}) => text(s.fonts.display, 140, s.palette.ink, t, o, headlineAnim()),
    body: (t, o = {}) => text(s.fonts.support, 60, s.palette.ink, t, o, textAnim.words({ stagger: Math.max(0.04, s.timing.stagger), duration: s.timing.enter })),
    label: (t, o = {}) => text(s.fonts.label, 36, s.palette.ink, t, { opacity: 0.75, ...o }),
    finish: ({ width, height }) =>
      s.finish.map((f) =>
        layer.procedural(f.fn, { name: `Acabamento · ${f.fn}`, x: width / 2, y: height / 2, width, height, blend: f.blend, opacity: f.opacity, params: f.params ?? {} })),
    transition: (i) => s.transitions[((Math.round(i) % s.transitions.length) + s.transitions.length) % s.transitions.length],
  };
}
