/** Text on a path (props.onPath): circular badge, text running along a wave, a title revealed on an arc. */
import { z } from 'zod';
import type { BezierPathData } from '../../model/schema';
import { ease, layer as L, textAnim, v } from '../../sdk';
import { E, PALETTE, color, fitSize, minText, move, num, text, textSize } from '../helpers';
import { recipe } from '../types';

const point = (def: number, what: string) => num(def, 0, 1, what);

const badge = recipe({
  id: 'circular-badge-text', name: 'Selo com texto em círculo', category: 'texto', tags: ['texto em curva', 'texto em caminho', 'caminho', 'path', 'selo', 'círculo', 'girar', 'badge', 'carimbo'], energy: 'calma',
  description: 'Uma frase dá a volta num círculo e gira devagar em torno de um disco com estrela — selo de "feito à mão", "novo", "edição limitada".',
  target: 'scene',
  params: z.object({
    text: text('FEITO POR AGENTES · MOTIONLABS · ', 'frase (dá a volta inteira; termine com um separador)'),
    color: color(PALETTE.paper, 'cor do texto'), accent: color(PALETTE.accent, 'cor do disco'),
    radius: num(0.3, 0.12, 0.45, 'raio (fração do lado menor)'), speed: num(24, 0, 120, 'giro (graus por segundo)'),
    x: point(0.5, 'centro x'), y: point(0.45, 'centro y'),
  }),
  apply: (p, ctx) => {
    const r = Math.min(ctx.width, ctx.height) * p.radius;
    const min = minText(ctx);
    // letters sit outside the circle (baseline on it): fill the circumference without overlapping at the seam
    const pathR = r * 0.86;
    const size = Math.max(min, fitSize(p.text, r * 0.3, 2 * Math.PI * pathR * 0.965));
    const cx = p.x * ctx.width;
    const cy = p.y * ctx.height;
    const spin = { rotation: move(0, ctx.duration, 0, p.speed * ctx.duration, ease.linear) };
    const pop = { scale: move(0, 0.7, 0, 1, E.soft) };
    return {
      layers: [
        L.vector([v.group('disco', [v.circle(r * 0.78), v.fill(p.accent)]), v.group('estrela', [v.star(5, r * 0.36, r * 0.16, { outerRoundness: 10 }), v.fill(p.color)])],
          { name: 'Selo · disco', x: cx, y: cy, keys: { ...pop, rotation: move(0, 0.9, -60, 0, E.soft) } }),
        L.text(p.text, { name: 'Selo · texto', x: cx, y: cy, size, weight: 800, color: p.color,
          onPath: { path: v.shape.circle(pathR), align: 'start' }, keys: { ...spin, opacity: move(0.15, 0.4, 0, 1, E.out) } }),
      ],
      notes: 'a frase precisa encher o círculo: com texto curto, repita-a com separadores (· ✦ —)',
    };
  },
  preview: { duration: 3 },
});

/** A gentle wave across the frame (local space, centered on the layer), wider than the frame so the ends stay off-screen. */
function wavePath(width: number, amp: number, waves: number): BezierPathData {
  const n = Math.max(2, Math.round(waves * 2));
  const pts: [number, number][] = Array.from({ length: n + 1 }, (_, i) => [-width / 2 + (i * width) / n, i % 2 ? -amp : amp]);
  return v.shape.points(pts, { smooth: 1 });
}

const wave = recipe({
  id: 'text-along-wave', name: 'Texto correndo na onda', category: 'texto', tags: ['texto em curva', 'texto em caminho', 'caminho', 'path', 'onda', 'faixa', 'correr', 'marquee', 'fluido'], energy: 'média',
  description: 'A frase entra por um lado e atravessa a tela deslizando sobre uma onda suave — chamada leve, vibe divertida, verão.',
  target: 'scene',
  params: z.object({
    text: text('frete grátis em todo o site ~ só esta semana', 'frase'), color: color(PALETTE.gold, 'cor'),
    amplitude: num(0.06, 0, 0.2, 'altura da onda (fração da altura)'), waves: num(1.5, 0.5, 4, 'quantas ondas na largura'),
    y: point(0.5, 'altura na tela'), size: num(0.08, 0.03, 0.15, 'tamanho da letra (fração da altura; 0,08 = o tamanho de título no 9:16)'),
    length: z.number().min(1).max(30).optional().describe('tempo da travessia (s); padrão: a cena inteira'),
  }),
  apply: (p, ctx) => {
    const size = Math.max(minText(ctx), Math.round(ctx.height * p.size));
    const pathW = ctx.width * 1.3;
    const tw = textSize(p.text, size).width;
    const d = p.length ?? ctx.duration;
    // offset is measured from the path start (off-screen left): start past the right end, finish once the text has left
    const along = pathW * 1.25;
    return {
      layers: [L.text(p.text, { name: 'Texto na onda', x: ctx.width / 2, y: ctx.height * p.y, size, weight: 800, color: p.color,
        onPath: { path: wavePath(pathW, ctx.height * p.amplitude, p.waves), align: 'start' },
        keys: { 'props.onPath.offset': move(0, d, along * 0.62, -tw * 0.35, ease.linear) } })],
      notes: 'a travessia é linear de propósito (é uma faixa); para ler parado, use text-on-arc-reveal',
    };
  },
  preview: { duration: 4.5 },
});

const arc = recipe({
  id: 'text-on-arc-reveal', name: 'Título em arco', category: 'texto', tags: ['texto em curva', 'texto em caminho', 'caminho', 'path', 'arco', 'título', 'letras', 'revelar', 'curva'], energy: 'média',
  description: 'O título fica sobre um arco e as letras estalam uma a uma no lugar — títulos com cara de selo, aberturas, logotipos tipográficos.',
  target: 'scene',
  params: z.object({
    text: text('NOVA COLEÇÃO', 'título (curto)'), color: color(PALETTE.paper, 'cor'),
    bend: num(0.5, -1, 1, 'curvatura (positivo = arco para cima, negativo = sorriso)'), width: num(0.8, 0.3, 0.95, 'largura do arco (fração da largura)'),
    x: point(0.5, 'centro x'), y: point(0.42, 'centro y'),
  }),
  apply: (p, ctx) => {
    const w = ctx.width * p.width;
    const h = w * 0.32 * p.bend;
    const path: BezierPathData = {
      vertices: [[-w / 2, h / 2], [0, -h / 2], [w / 2, h / 2]], inTangents: [[0, 0], [-w * 0.3, 0], [0, 0]], outTangents: [[0, 0], [w * 0.3, 0], [0, 0]], closed: false,
    };
    const size = Math.max(minText(ctx), fitSize(p.text, ctx.height * 0.09, w * 0.92));
    return {
      layers: [L.text(p.text, { name: 'Título em arco', x: p.x * ctx.width, y: p.y * ctx.height, size, weight: 800, color: p.color,
        onPath: { path, align: 'center' }, animate: textAnim.pop({ delay: 0.1, stagger: 0.045 }) })],
    };
  },
  preview: { duration: 3 },
});

export const TEXTPATH_RECIPES = [badge, wave, arc];
