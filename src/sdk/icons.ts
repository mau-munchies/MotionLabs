/**
 * Built-in icons drawn in code (no fonts, no emoji, no third-party set): the same picture on every machine.
 * One style: a 24 px grid, 2 px round strokes, drawn inside the 2–22 square. `style: 'solid'` fills the parts whose
 * silhouette reads filled (bolt, star, heart, play, bell, sparkle, user); details stay stroked.
 *
 *   icon.bolt({ x: 540, y: 400, size: 120, color: '#FBC751' })     // a vector layer
 *   icon.check({ size: 64, color: '#7BDCB5', stroke: 2.5 })
 *   icon.items('star', { size: 48 })                               // vector items, to compose inside another vector
 *   icon.svg('bell', { size: 32, color: '#fff' })                  // an <svg> string, for html layers
 */
import type { VectorItem } from '../model/schema';
import type { BezierPath } from '../vector/path';
import { parsePathData } from '../vector/svg';
import { layer, type LayerOptions, type LayerSpec } from './index';
import { v } from './vector';

/** one part of an icon: stroked by default; `solid` = filled in the solid style; `fill` = always filled (dots, levels) */
interface Part {
  d: string;
  solid?: boolean;
  fill?: boolean;
}

const circle = (cx: number, cy: number, r: number) => `M${cx + r} ${cy} A${r} ${r} 0 1 1 ${cx - r} ${cy} A${r} ${r} 0 1 1 ${cx + r} ${cy} Z`;
const rrect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
/** five-pointed star around (12, 12.4), outer radius 10, inner 4.3 */
const star = () => {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? 4.3 : 10;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(`${(12 + r * Math.cos(a)).toFixed(3)} ${(12.4 + r * Math.sin(a)).toFixed(3)}`);
  }
  return `M${pts.join(' L')} Z`;
};
/** arc of radius r around (12, 20) from −45° to 45° of the vertical (the wifi waves) */
const wave = (r: number) => {
  const dx = (r * Math.SQRT1_2).toFixed(3);
  const y = (20 - r * Math.SQRT1_2).toFixed(3);
  return `M${12 - Number(dx)} ${y} A${r} ${r} 0 0 1 ${12 + Number(dx)} ${y}`;
};

const ICONS = {
  bolt: [{ d: 'M13 2 L4.5 13.5 H11 L10 22 L19.5 10 H13 Z', solid: true }],
  check: [{ d: 'M4.5 12.5 L9.5 17.5 L19.5 6.5' }],
  x: [{ d: 'M6 6 L18 18 M18 6 L6 18' }],
  plus: [{ d: 'M12 5 V19 M5 12 H19' }],
  minus: [{ d: 'M5 12 H19' }],
  star: [{ d: star(), solid: true }],
  heart: [{ d: 'M12 20 C6.2 15.6 3 12.5 3 8.9 C3 6.2 5.1 4.2 7.7 4.2 C9.4 4.2 11 5.1 12 6.5 C13 5.1 14.6 4.2 16.3 4.2 C18.9 4.2 21 6.2 21 8.9 C21 12.5 17.8 15.6 12 20 Z', solid: true }],
  'arrow-right': [{ d: 'M4 12 H19.5 M13.5 6 L19.5 12 L13.5 18' }],
  'arrow-left': [{ d: 'M20 12 H4.5 M10.5 6 L4.5 12 L10.5 18' }],
  'arrow-up': [{ d: 'M12 20 V4.5 M6 10.5 L12 4.5 L18 10.5' }],
  'arrow-down': [{ d: 'M12 4 V19.5 M6 13.5 L12 19.5 L18 13.5' }],
  'chevron-right': [{ d: 'M9 5 L16 12 L9 19' }],
  play: [{ d: 'M8 4.8 L19 12 L8 19.2 Z', solid: true }],
  pause: [{ d: 'M9 5 V19 M15 5 V19' }],
  bell: [
    { d: 'M6 16.5 V11 C6 7.7 8.7 5 12 5 C15.3 5 18 7.7 18 11 V16.5 L19.5 18.5 H4.5 Z', solid: true },
    { d: 'M10 21 C10.5 21.7 11.2 22 12 22 C12.8 22 13.5 21.7 14 21 M12 3 V5' },
  ],
  lock: [{ d: rrect(5, 10.5, 14, 10.5, 2) }, { d: 'M8 10.5 V7.5 C8 5.3 9.8 3.5 12 3.5 C14.2 3.5 16 5.3 16 7.5 V10.5 M12 14.5 V17' }],
  clock: [{ d: circle(12, 12, 9) }, { d: 'M12 7 V12 L15.5 14' }],
  'chart-up': [{ d: 'M4 4 V20 H20' }, { d: 'M7.5 15.5 L11 12 L14 14.5 L19.5 8.5 M15.5 8.5 H19.5 V12.5' }],
  sparkle: [{ d: 'M12 2.5 C12.7 7.6 16.4 11.3 21.5 12 C16.4 12.7 12.7 16.4 12 21.5 C11.3 16.4 7.6 12.7 2.5 12 C7.6 11.3 11.3 7.6 12 2.5 Z', solid: true }],
  wifi: [{ d: `${wave(12)} ${wave(8)} ${wave(4)}` }, { d: circle(12, 20, 1.3), fill: true }],
  battery: [{ d: rrect(2.5, 7.5, 16.5, 9, 2) }, { d: 'M21.5 10.5 V13.5' }, { d: rrect(5, 10, 9, 4, 0.8), fill: true }],
  signal: [{ d: 'M5 19 V16.5 M9 19 V13.5 M13 19 V10.5 M17 19 V7' }],
  search: [{ d: circle(10.5, 10.5, 6.5) }, { d: 'M15.3 15.3 L20 20' }],
  user: [{ d: circle(12, 8, 4), solid: true }, { d: 'M4.5 20.5 C5.5 16.6 8.4 14.2 12 14.2 C15.6 14.2 18.5 16.6 19.5 20.5 Z', solid: true }],
  home: [{ d: 'M3.5 11.5 L12 4 L20.5 11.5 M6 9.5 V20 H18 V9.5' }, { d: 'M10 20 V15 H14 V20' }],
  mail: [{ d: rrect(3, 5.5, 18, 13, 2) }, { d: 'M3.5 7 L12 13 L20.5 7' }],
  calendar: [{ d: rrect(3.5, 5.5, 17, 15, 2) }, { d: 'M3.5 10 H20.5 M8 3.5 V7.5 M16 3.5 V7.5' }],
  cart: [{ d: 'M2.5 4 H5.5 L8 15.5 H18.5 L20.5 7.5 H6.5' }, { d: circle(9.5, 19.5, 1.3), fill: true }, { d: circle(17, 19.5, 1.3), fill: true }],
  download: [{ d: 'M12 4 V15 M7 10.5 L12 15.5 L17 10.5 M5 19.5 H19' }],
} satisfies Record<string, Part[]>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export interface IconOptions extends LayerOptions {
  /** drawn size in px (the 24 px grid scaled; default 96) */
  size?: number;
  color?: string;
  /** stroke width in grid units (default 2 = 2 px at 24 px) */
  stroke?: number;
  /** line (default) or solid */
  style?: 'line' | 'solid';
}

function scaledPaths(d: string, s: number): BezierPath[] {
  // grid (0–24, center 12,12) → layer-local px centered on (0,0)
  return parsePathData(d).map((p) => ({
    ...p,
    vertices: p.vertices.map(([x, y]) => [(x - 12) * s, (y - 12) * s] as [number, number]),
    inTangents: p.inTangents.map(([x, y]) => [x * s, y * s] as [number, number]),
    outTangents: p.outTangents.map(([x, y]) => [x * s, y * s] as [number, number]),
  }));
}

function spec(name: string): Part[] {
  const parts = (ICONS as Record<string, Part[]>)[name];
  if (!parts) throw new Error(`ícone desconhecido: ${name} (use: ${ICON_NAMES.join(', ')})`);
  return parts;
}

/** the icon as vector items (one group per part), centered on (0,0), `size` px across */
function items(name: IconName, o: Omit<IconOptions, keyof LayerOptions> = {}): VectorItem[] {
  const size = o.size ?? 96;
  if (!(size > 0)) throw new Error(`ícone ${name}: size precisa ser > 0 (veio ${size})`);
  const sw = o.stroke ?? 2;
  if (!(sw > 0 && sw <= 6)) throw new Error(`ícone ${name}: stroke entre 0 e 6 (unidades da grade de 24; veio ${sw})`);
  const s = size / 24;
  const color = o.color ?? '#ffffff';
  return spec(name).map((p, i) => {
    const filled = p.fill || (o.style === 'solid' && p.solid);
    const paints: VectorItem[] = p.fill ? [v.fill(color)] : filled ? [v.fill(color), v.stroke(color, sw * s)] : [v.stroke(color, sw * s, { cap: 'round', join: 'round' })];
    return v.group(`${name} ${i + 1}`, [v.path(scaledPaths(p.d, s)), ...paints]);
  });
}

/** a vector layer with the icon centered on (x, y) */
function iconLayer(name: IconName, o: IconOptions = {}): LayerSpec {
  const { size, color, stroke, style, ...layerOpts } = o;
  return layer.vector(items(name, { size, color, stroke, style }), { name: `Ícone ${name}`, ...layerOpts });
}

/** an <svg> string (viewBox 0 0 24 24) for html layers and anywhere markup is accepted */
function svg(name: IconName, o: { size?: number; color?: string; stroke?: number; style?: 'line' | 'solid' } = {}): string {
  const size = o.size ?? 24;
  const color = o.color ?? 'currentColor';
  const sw = o.stroke ?? 2;
  const paths = spec(name)
    .map((p) => {
      const filled = p.fill || (o.style === 'solid' && p.solid);
      return p.fill ? `<path d="${p.d}" fill="${color}" stroke="none"/>` : `<path d="${p.d}"${filled ? ` fill="${color}"` : ''}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

/** `icon.bolt({...})`, `icon.arrowRight({...})`, or `icon.layer('arrow-right', {...})`; plus `icon.items`, `icon.svg`, `icon.names` */
export const icon = {
  /** os nomes dos ícones (para `icon.layer(nome)`, `icon.items`, `icon.svg`) */
  names: ICON_NAMES,
  /** camada vector do ícone `name` centrada em (x, y): size (px, padrão 96), color, stroke (grade de 24; padrão 2), style line|solid + opções de camada */
  layer: iconLayer,
  /** os itens vetoriais do ícone (grupos v.*), centrados em (0,0) — para compor dentro de outro layer.vector */
  items,
  /** o ícone como string <svg> (viewBox 0 0 24 24; size, color, stroke, style) — para camadas html */
  svg,
  /** ícone raio (energia, rapidez) — camada vector; mesmas opções de icon.layer */
  bolt: (o?: IconOptions): LayerSpec => iconLayer('bolt', o),
  /** ícone visto (feito, aprovado) — camada vector; mesmas opções de icon.layer */
  check: (o?: IconOptions): LayerSpec => iconLayer('check', o),
  /** ícone xis (fechar, erro) — camada vector; mesmas opções de icon.layer */
  x: (o?: IconOptions): LayerSpec => iconLayer('x', o),
  /** ícone mais (adicionar) — camada vector; mesmas opções de icon.layer */
  plus: (o?: IconOptions): LayerSpec => iconLayer('plus', o),
  /** ícone menos (remover) — camada vector; mesmas opções de icon.layer */
  minus: (o?: IconOptions): LayerSpec => iconLayer('minus', o),
  /** ícone estrela (avaliação, destaque) — camada vector; mesmas opções de icon.layer */
  star: (o?: IconOptions): LayerSpec => iconLayer('star', o),
  /** ícone coração (curtir, favorito) — camada vector; mesmas opções de icon.layer */
  heart: (o?: IconOptions): LayerSpec => iconLayer('heart', o),
  /** ícone seta para a direita (avançar, CTA) — camada vector; mesmas opções de icon.layer */
  arrowRight: (o?: IconOptions): LayerSpec => iconLayer('arrow-right', o),
  /** ícone seta para a esquerda (voltar) — camada vector; mesmas opções de icon.layer */
  arrowLeft: (o?: IconOptions): LayerSpec => iconLayer('arrow-left', o),
  /** ícone seta para cima (subir, crescer) — camada vector; mesmas opções de icon.layer */
  arrowUp: (o?: IconOptions): LayerSpec => iconLayer('arrow-up', o),
  /** ícone seta para baixo (baixar, cair) — camada vector; mesmas opções de icon.layer */
  arrowDown: (o?: IconOptions): LayerSpec => iconLayer('arrow-down', o),
  /** ícone chevron (próximo, lista) — camada vector; mesmas opções de icon.layer */
  chevronRight: (o?: IconOptions): LayerSpec => iconLayer('chevron-right', o),
  /** ícone play (vídeo, começar) — camada vector; mesmas opções de icon.layer */
  play: (o?: IconOptions): LayerSpec => iconLayer('play', o),
  /** ícone pausa — camada vector; mesmas opções de icon.layer */
  pause: (o?: IconOptions): LayerSpec => iconLayer('pause', o),
  /** ícone sino (notificação) — camada vector; mesmas opções de icon.layer */
  bell: (o?: IconOptions): LayerSpec => iconLayer('bell', o),
  /** ícone cadeado (segurança, privacidade) — camada vector; mesmas opções de icon.layer */
  lock: (o?: IconOptions): LayerSpec => iconLayer('lock', o),
  /** ícone relógio (tempo, agenda) — camada vector; mesmas opções de icon.layer */
  clock: (o?: IconOptions): LayerSpec => iconLayer('clock', o),
  /** ícone gráfico subindo (crescimento, métrica) — camada vector; mesmas opções de icon.layer */
  chartUp: (o?: IconOptions): LayerSpec => iconLayer('chart-up', o),
  /** ícone brilho (IA, novidade) — camada vector; mesmas opções de icon.layer */
  sparkle: (o?: IconOptions): LayerSpec => iconLayer('sparkle', o),
  /** ícone wi-fi (status bar, conexão) — camada vector; mesmas opções de icon.layer */
  wifi: (o?: IconOptions): LayerSpec => iconLayer('wifi', o),
  /** ícone bateria (status bar) — camada vector; mesmas opções de icon.layer */
  battery: (o?: IconOptions): LayerSpec => iconLayer('battery', o),
  /** ícone sinal de celular (status bar) — camada vector; mesmas opções de icon.layer */
  signal: (o?: IconOptions): LayerSpec => iconLayer('signal', o),
  /** ícone lupa (busca) — camada vector; mesmas opções de icon.layer */
  search: (o?: IconOptions): LayerSpec => iconLayer('search', o),
  /** ícone pessoa (perfil, conta) — camada vector; mesmas opções de icon.layer */
  user: (o?: IconOptions): LayerSpec => iconLayer('user', o),
  /** ícone casa (início) — camada vector; mesmas opções de icon.layer */
  home: (o?: IconOptions): LayerSpec => iconLayer('home', o),
  /** ícone envelope (e-mail, mensagem) — camada vector; mesmas opções de icon.layer */
  mail: (o?: IconOptions): LayerSpec => iconLayer('mail', o),
  /** ícone calendário (data, agenda) — camada vector; mesmas opções de icon.layer */
  calendar: (o?: IconOptions): LayerSpec => iconLayer('calendar', o),
  /** ícone carrinho (compra) — camada vector; mesmas opções de icon.layer */
  cart: (o?: IconOptions): LayerSpec => iconLayer('cart', o),
  /** ícone download (baixar, instalar) — camada vector; mesmas opções de icon.layer */
  download: (o?: IconOptions): LayerSpec => iconLayer('download', o),
};
