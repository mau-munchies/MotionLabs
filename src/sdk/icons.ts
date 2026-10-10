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
import { ICON_NAMES, iconParts, iconSvg, type IconName, type IconPart } from '../vector/icons';
import { layer, type LayerOptions, type LayerSpec } from './index';
import { v } from './vector';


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

const spec = (name: string): IconPart[] => iconParts(name);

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
  return iconSvg(name, o);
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

export type { IconName };
