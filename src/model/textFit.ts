/**
 * `props.fit` on text: the font size shrinks (never grows) so the longest line fits `width` px in the layer's own
 * space — measured with the bundled fonts' real advance widths, so swapping in a longer name (a client's brand) keeps
 * it inside the frame. Pure and deterministic: the same props give the same size in the editor, the export and the lint.
 */
import type { TextProps } from './schema';
import { textWidthEm } from '../render/textMetrics';
import { activeSpans, spanLines } from './textAnimatorLive';

/** `fit: true` (no width): this fraction of the container width (frame, comp or component) — the 5% safe margins */
export const FIT_SAFE_FRACTION = 0.9;

/** estimate for fonts without metrics (imported/system), the same the lint uses */
const FALLBACK_EM = 0.58;

/** Width in em of each line, measured per run for rich text (each span with its weight). */
export function lineEms(p: Pick<TextProps, 'content' | 'spans' | 'fontFamily' | 'fontWeight'>): { line: string; em: number }[] {
  const em = (s: string, weight: number) => textWidthEm(s, p.fontFamily, weight) ?? FALLBACK_EM * [...s].length;
  const spans = activeSpans(p);
  if (spans)
    return spanLines(spans).map((segs) => ({ line: segs.map((s) => s.text).join(''), em: segs.reduce((w, s) => w + em(s.text, s.weight ?? p.fontWeight), 0) }));
  return p.content.split('\n').map((line) => ({ line, em: em(line, p.fontWeight) }));
}

/** The font size after `fit` (the unchanged fontSize when there is no fit or the text already fits). */
export function fittedFontSize(p: Pick<TextProps, 'content' | 'spans' | 'fontFamily' | 'fontSize' | 'fontWeight' | 'letterSpacing' | 'fit'>): number {
  const fit = p.fit;
  const width = fit && fit !== true ? fit.width : undefined;
  if (!fit || fit === true || !width || width <= 0) return p.fontSize;
  let size = p.fontSize;
  for (const { line, em } of lineEms(p)) {
    const n = [...line].length;
    if (!n) continue;
    const spacing = p.letterSpacing * Math.max(0, n - 1);
    if (em * size + spacing > width && em > 0) size = Math.max(0, (width - spacing) / em);
  }
  if (size >= p.fontSize) return p.fontSize;
  // 0.1 px steps: stable across tiny width changes
  size = Math.floor(size * 10) / 10;
  return Math.max(Math.min(p.fontSize, fit.minSize ?? 1), size);
}
