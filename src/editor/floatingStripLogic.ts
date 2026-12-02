// Faixa flutuante (v1.5 C5): que campos cada tipo de camada oferece e onde a faixa fica em relação à seleção. Puro.
import type { Layer } from '../model/schema';
import type { Pt, Rect } from './viewport';

export type StripField = 'font' | 'size' | 'weight' | 'color' | 'opacity' | 'fill' | 'media';

/** Campos de edição rápida por tipo; tipos sem campos (null, câmera, cursor...) só mostram as ações. */
export function stripFields(layer: Layer): StripField[] {
  switch (layer.type) {
    case 'text': return ['font', 'size', 'weight', 'color', 'opacity'];
    case 'shape': return ['fill', 'opacity'];
    case 'image':
    case 'video': return ['opacity', 'media'];
    default: return [];
  }
}

/** Folga entre a faixa e a caixa da seleção, e da faixa às bordas da área do palco (px de tela). */
export const STRIP_GAP = 8;
export const STRIP_MARGIN = 8;

/** Caixa de pontos (os cantos de uma camada, em qualquer espaço). */
export function pointsBounds(pts: Pt[]): Rect {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Canto superior esquerdo da faixa: centrada acima da caixa `b`; sem espaço em cima (`y < STRIP_MARGIN`) vai para
 * baixo, presa para não sair pela borda de baixo. Tudo em px da área (`area`).
 */
export function stripPlacement(b: Rect, strip: { w: number; h: number }, area: { w: number; h: number }): { x: number; y: number; below: boolean } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const x = clamp(b.x + b.w / 2 - strip.w / 2, STRIP_MARGIN, area.w - strip.w - STRIP_MARGIN);
  const above = b.y - strip.h - STRIP_GAP;
  if (above >= STRIP_MARGIN) return { x, y: above, below: false };
  return { x, y: Math.min(b.y + b.h + STRIP_GAP, area.h - strip.h - STRIP_MARGIN), below: true };
}
