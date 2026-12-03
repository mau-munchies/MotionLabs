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

/** O círculo de rotação da seleção (Preview): raio visual 7 px, 26 px acima do meio da borda de cima, na direção "para cima" da camada. */
export const HANDLE = 7;
export const ROT_OFFSET = 26;

/**
 * Os cantos (px de tela) mais o ponto do círculo de rotação, com uma folga: a faixa fica acima disto, não por cima do
 * círculo. Os cantos vêm na ordem do `layerCorners`: topo-esq, topo-dir, base-dir, base-esq.
 */
export function withRotHandle(c: Pt[]): Pt[] {
  if (c.length < 4) return c;
  const top: Pt = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], bot: Pt = [(c[3][0] + c[2][0]) / 2, (c[3][1] + c[2][1]) / 2];
  const len = Math.hypot(top[0] - bot[0], top[1] - bot[1]) || 1;
  const reach = ROT_OFFSET + HANDLE + 2;
  return [...c, [top[0] + ((top[0] - bot[0]) / len) * reach, top[1] + ((top[1] - bot[1]) / len) * reach]];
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
 * baixo, presa para não sair pela borda de baixo. Tudo em px da área (`area`). `inset`: faixa de cima e da esquerda
 * ocupada por outra coisa (as réguas, quando ligadas): a faixa não entra nela. `bounds`: o que flutua sobre o palco em cima
 * (a doca de ferramentas) e embaixo (a barra do player); soma-se à margem só no eixo y, e a faixa nunca fica sob essas peças.
 */
export function stripPlacement(b: Rect, strip: { w: number; h: number }, area: { w: number; h: number }, inset = 0, bounds = { top: 0, bottom: 0 }): { x: number; y: number; below: boolean } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const min = STRIP_MARGIN + inset;
  const minY = min + bounds.top;
  const x = clamp(b.x + b.w / 2 - strip.w / 2, min, Math.max(min, area.w - strip.w - STRIP_MARGIN));
  const above = b.y - strip.h - STRIP_GAP;
  if (above >= minY) return { x, y: above, below: false };
  return { x, y: Math.min(b.y + b.h + STRIP_GAP, area.h - strip.h - STRIP_MARGIN - bounds.bottom), below: true };
}

/** Extensões que "Trocar mídia" aceita, por tipo de camada (conferidas antes de importar, para não deixar asset órfão). */
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'svg'];
export const VIDEO_EXTS = ['mp4', 'mov', 'm4v', 'webm'];
export const mediaFits = (kind: 'image' | 'video', fileName: string): boolean =>
  (kind === 'video' ? VIDEO_EXTS : IMAGE_EXTS).includes(fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase());

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const unit4 = (n: number) => Math.round(clamp01(n) * 10000) / 10000;

/** "Apontar para mover": origem e destino em px do projeto → 0–1 sobre o quadro, presos em [0, 1], 4 casas. */
export function moveTarget(from: [number, number], to: [number, number], size: { w: number; h: number }): { from: [number, number]; to: [number, number] } {
  const n = ([x, y]: [number, number]): [number, number] => [unit4(x / size.w), unit4(y / size.h)];
  return { from: n(from), to: n(to) };
}
