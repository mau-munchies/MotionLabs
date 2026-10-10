/** Kinetic typography v2: blur, tracking, per-unit color and range selectors (karaoke, waves, focus pulls). */
import { z } from 'zod';
import type { Keyframe, TextAnimator, TextAnimPhase, TextSelector } from '../../model/schema';
import { ease, expr, kf, layer as L } from '../../sdk';
import { E, PALETTE, autoSize, color, move, num, text, wrapHeadline } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const weight = z.number().int().min(400).max(800).default(800).describe('peso da fonte (Inter 400–800)');
const yPos = (def = 0.5) => num(def, 0.1, 0.9, 'posição vertical (fração da altura)');

const PHASE: TextAnimPhase = { delay: 0, duration: 0.6, stagger: 0.03, easing: E.out, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
const phase = (o: Partial<TextAnimPhase>): TextAnimPhase => ({ ...PHASE, ...o });
const SEL: TextSelector = { start: 0, end: 100, offset: 0, shape: 'square', amount: 1, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, blur: 0, spread: 0 };
const selector = (o: Partial<TextSelector>): TextSelector => ({ ...SEL, ...o });
const animator = (o: Partial<TextAnimator>): TextAnimator => ({ unit: 'letter', order: 'forward', seed: 1, clip: false, in: null, out: null, ...o });

/** size param: 0 = automatic (the design size at 1080, bigger in 9:16 — never under the title size there) */
const sizeP = (design: number, max: number) => num(0, 0, max, `tamanho (px; 0 = automático: ${design} px num quadro de 1080, maior no 9:16 para ler no celular)`);

/**
 * A text layer centered horizontally within 86% of the width (`fit` keeps it there if the text changes). `size` 0 =
 * the design size for the frame; in a tall frame a long phrase breaks into 2–3 lines before it shrinks.
 */
function headline(ctx: RecipeContext, content: string, size: number, design: number, o: { y: number; color: string; weight?: number; animate: TextAnimator; keys?: Record<string, Keyframe[]>; expressions?: Record<string, ReturnType<typeof expr.loop>[]>; name?: string; start?: number; duration?: number; floor?: number }) {
  const t = wrapHeadline(content, autoSize(ctx, size, design, o.floor), ctx.width * 0.86, ctx.height > ctx.width, { family: 'Inter', weight: o.weight ?? 800 });
  return L.text(t.text, {
    name: o.name ?? content.split('\n')[0].slice(0, 24), x: ctx.width / 2, y: ctx.height * o.y, size: t.size,
    fit: { width: Math.round(ctx.width * 0.86) }, weight: o.weight ?? 800, color: o.color, lineHeight: 1.1, animate: o.animate, keys: o.keys, expressions: o.expressions, start: o.start, duration: o.duration,
  });
}

const blurTracking = recipe({
  id: 'blur-tracking-in', name: 'Desfoque com tracking', category: 'texto', tags: ['texto', 'desfoque', 'tracking', 'premium', 'cinema'], energy: 'calma',
  description: 'As letras chegam desfocadas e espaçadas do centro para fora e se juntam nítidas — título de trailer.',
  target: 'scene',
  params: z.object({ text: text('LANÇAMENTO', 'texto'), size: sizeP(140, 300), weight, color: color(PALETTE.paper, 'cor'), y: yPos(),
    spread: num(1.2, 0.2, 3, 'espaçamento inicial'), blur: num(0.5, 0.1, 1.2, 'desfoque inicial (em)') }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 140, { y: p.y, color: p.color, weight: p.weight,
      animate: animator({ order: 'center', in: phase({ delay: 0.05, duration: 0.9, opacity: 0, blur: p.blur, spread: p.spread }) }) })],
  }),
  preview: { duration: 2.6 },
});

const blurExit = recipe({
  id: 'text-blur-exit', name: 'Texto que se dissolve', category: 'texto', tags: ['texto', 'saída', 'desfoque', 'tracking'], energy: 'calma',
  description: 'O texto entra palavra a palavra e sai se espalhando e desfocando — fecha uma frase com suavidade.',
  target: 'scene',
  params: z.object({ text: text('menos esforço, mais motion', 'frase'), size: sizeP(96, 220), weight, color: color(PALETTE.paper, 'cor'), y: yPos() }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 96, { y: p.y, color: p.color, weight: p.weight,
      animate: animator({ unit: 'word', clip: true, in: phase({ delay: 0.15, duration: 0.5, stagger: 0.07, y: 1.1 }),
        out: phase({ delay: 0.1, duration: 0.45, stagger: 0.02, easing: E.in, opacity: 0, blur: 0.4, spread: 0.6 }) }) })],
  }),
  preview: { duration: 3, next: true },
});

const selectorWave = recipe({
  id: 'selector-wave', name: 'Onda nas letras', category: 'texto', tags: ['texto', 'onda', 'seletor', 'destaque', 'loop', 'divertido'], energy: 'média',
  description: 'Uma onda passa pelas letras levantando, crescendo e colorindo cada uma — destaque divertido de marca.',
  target: 'scene',
  params: z.object({ text: text('motion em ondas', 'texto'), size: sizeP(130, 260), weight, color: color(PALETTE.paper, 'cor'),
    accent: color(PALETTE.gold, 'cor da crista'), y: yPos(), period: num(1.6, 0.6, 4, 'tempo de uma passada (s)'), loop: z.boolean().default(true).describe('repetir') }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 130, {
      y: p.y, color: p.color, weight: p.weight,
      animate: animator({ in: phase({ delay: 0.05, duration: 0.5, opacity: 0, y: 0.4 }),
        selector: selector({ start: 0, end: 30, offset: -30, shape: 'smooth', y: -0.45, scale: 1.25, color: p.accent }) }),
      keys: { 'props.animator.selector.offset': move(0.6, p.period, -30, 100, E.inOut) },
      expressions: p.loop ? { 'props.animator.selector.offset': [expr.loop('cycle')] } : undefined,
    })],
  }),
  preview: { duration: 3 },
});

const karaoke = recipe({
  id: 'karaoke-words', name: 'Legenda karaokê', category: 'texto', tags: ['texto', 'legenda', 'karaokê', 'fala', 'reels', 'seletor'], energy: 'média',
  description: 'Cada palavra muda de cor no ritmo da fala, como legenda de karaokê — reels falados e tutoriais.',
  target: 'scene',
  params: z.object({ text: text('cada palavra no tempo certo', 'frase (até ~8 palavras por tela)'), size: sizeP(92, 200),
    color: color(PALETTE.paper, 'cor'), accent: color(PALETTE.gold, 'cor da palavra falada'), y: yPos(0.72), wordTime: num(0.32, 0.12, 1, 'tempo por palavra (s)') }),
  apply: (p, ctx) => {
    const words = p.text.trim().split(/\s+/);
    const n = words.length;
    const t0 = 0.35;
    // selector.end steps one word at a time (hold): words up to the current one take the accent color
    const keys: Keyframe[] = [kf(0, 0, ease.hold), ...words.map((_, i) => kf(t0 + i * p.wordTime, ((i + 1) / n) * 100, ease.hold))];
    return {
      layers: [headline(ctx, p.text, p.size, 92, {
        floor: Math.round(ctx.height * 0.03), // a caption, not a title: the UI message minimum
        y: p.y, color: p.color, weight: 800,
        animate: animator({ unit: 'word', in: phase({ delay: 0, duration: 0.3, stagger: 0.03, opacity: 0, y: 0.3 }),
          // color only: a scaled word would grow into its neighbours' spaces (QA P3-41)
          selector: selector({ start: 0, end: 0, color: p.accent }) }),
        keys: { 'props.animator.selector.end': keys },
      })],
    };
  },
  preview: { duration: 3 },
});

const colorWords = recipe({
  id: 'color-per-word', name: 'Palavras que esfriam', category: 'texto', tags: ['texto', 'cor', 'palavras', 'destaque'], energy: 'média',
  description: 'Cada palavra sobe da máscara na cor de destaque e esfria para a cor do texto — energia sem bagunça.',
  target: 'scene',
  params: z.object({ text: text('Feito para quem\ncria rápido', 'frase (\\n quebra linha)'), size: sizeP(110, 240), weight,
    color: color(PALETTE.paper, 'cor final'), accent: color(PALETTE.accent, 'cor de entrada'), y: yPos() }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 110, { y: p.y, color: p.color, weight: p.weight,
      animate: animator({ unit: 'word', clip: true, in: phase({ delay: 0.05, duration: 0.9, stagger: 0.14, y: 1, color: p.accent }) }) })],
  }),
  preview: { duration: 3.6 },
});

const focusPull = recipe({
  id: 'focus-pull', name: 'Foco que corre', category: 'texto', tags: ['texto', 'foco', 'desfoque', 'cinema', 'seletor'], energy: 'calma',
  description: 'O texto está desfocado e o foco corre da esquerda para a direita, deixando-o nítido — puxada de foco de cinema.',
  target: 'scene',
  params: z.object({ text: text('o detalhe faz a marca', 'texto'), size: sizeP(100, 220), weight, color: color(PALETTE.paper, 'cor'),
    y: yPos(), duration: num(1.2, 0.5, 3, 'tempo da puxada (s)'), blur: num(0.35, 0.1, 0.8, 'desfoque (em)') }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 100, {
      y: p.y, color: p.color, weight: p.weight,
      animate: animator({ in: phase({ duration: 0.4, stagger: 0, opacity: 0 }),
        selector: selector({ start: 0, end: 100, offset: 0, shape: 'rampUp', blur: p.blur, opacity: 0.55 }) }),
      keys: { 'props.animator.selector.offset': move(0.4, p.duration, 0, 100, E.inOut) },
    })],
  }),
  preview: { duration: 2.8 },
});

const splitCenter = recipe({
  id: 'split-center', name: 'Abre do centro', category: 'texto', tags: ['texto', 'centro', 'tracking', 'expandir'], energy: 'média',
  description: 'As letras nascem juntas no centro e se abrem até o espaçamento certo — palavra única de impacto.',
  target: 'scene',
  params: z.object({ text: text('EXPANDA', 'palavra'), size: sizeP(160, 320), weight, color: color(PALETTE.paper, 'cor'), y: yPos() }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 160, { y: p.y, color: p.color, weight: p.weight,
      animate: animator({ order: 'center', in: phase({ delay: 0.15, duration: 0.8, stagger: 0.02, opacity: 0, scale: 0.8, spread: -0.6 }) }) })],
  }),
  preview: { duration: 2.4 },
});

const headlineSwap = recipe({
  id: 'headline-swap', name: 'Troca de manchete', category: 'texto', tags: ['texto', 'troca', 'antes e depois', 'sequência'], energy: 'média',
  description: 'Uma frase sobe, segura para leitura e se dissolve enquanto a segunda chega no mesmo lugar — "antes / agora".',
  target: 'scene',
  params: z.object({ first: text('Antes: horas', 'primeira frase'), second: text('Agora: minutos', 'segunda frase'), size: sizeP(120, 260), weight,
    color: color(PALETTE.muted, 'cor da primeira'), accent: color(PALETTE.paper, 'cor da segunda'), y: yPos(), hold: num(1.2, 0.6, 4, 'tempo parado da primeira para leitura (s)') }),
  apply: (p, ctx) => {
    // hold counts from the end of the first phrase's entrance: that is the time it can be read
    const swap = 0.15 + 0.55 + 0.08 * (p.first.trim().split(/\s+/).length - 1) + p.hold;
    return {
      layers: [
        headline(ctx, p.first, p.size, 120, { y: p.y, color: p.color, weight: p.weight, name: 'Primeira', duration: swap + 0.45,
          animate: animator({ unit: 'word', clip: true, in: phase({ delay: 0.15, duration: 0.55, stagger: 0.08, y: 1.1 }),
            out: phase({ delay: 0, duration: 0.4, stagger: 0.02, easing: E.in, opacity: 0, blur: 0.4, spread: 0.4 }) }) }),
        headline(ctx, p.second, p.size, 120, { y: p.y, color: p.accent, weight: p.weight, name: 'Segunda', start: swap + 0.3,
          animate: animator({ order: 'center', in: phase({ delay: 0, duration: 0.8, stagger: 0.025, opacity: 0, blur: 0.4, spread: 0.8 }) }) }),
      ],
    };
  },
  preview: { duration: 4.4 },
});

const wordPop = recipe({
  id: 'word-pop', name: 'Palavras que estalam', category: 'texto', tags: ['texto', 'pop', 'palavras', 'mola', 'bouncy', 'energia'], energy: 'intensa',
  description: 'Cada palavra estala do zero com uma mola viva e um flash de cor — chamadas curtas e animadas (bouncy).',
  target: 'scene',
  params: z.object({ text: text('rápido, fácil, seu', 'frase curta'), size: sizeP(120, 260), weight, color: color(PALETTE.paper, 'cor'),
    accent: color(PALETTE.gold, 'cor do flash'), y: yPos() }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 120, { y: p.y, color: p.color, weight: p.weight,
      animate: animator({ unit: 'word', in: phase({ delay: 0.15, duration: 0.6, stagger: 0.12, easing: E.bouncy, scale: 0, rotation: -12, opacity: 0, color: p.accent }) }) })],
  }),
  preview: { duration: 2.6 },
});

const shine = recipe({
  id: 'shine-sweep', name: 'Brilho que passa', category: 'texto', tags: ['texto', 'brilho', 'marca', 'seletor', 'premium'], energy: 'calma',
  description: 'Uma faixa de cor clara atravessa as letras de uma vez, como luz batendo no nome — marcas e títulos premium.',
  target: 'scene',
  params: z.object({ text: text('Motionlabs', 'texto'), size: sizeP(150, 300), weight, color: color(PALETTE.muted, 'cor do texto'),
    accent: color('#FFFFFF', 'cor do brilho'), y: yPos(), at: num(0.6, 0.2, 3, 'quando o brilho passa (s)'), duration: num(0.9, 0.4, 2, 'duração da passada (s)') }),
  apply: (p, ctx) => ({
    layers: [headline(ctx, p.text, p.size, 150, {
      y: p.y, color: p.color, weight: p.weight,
      animate: animator({ in: phase({ delay: 0.05, duration: 0.5, stagger: 0.02, opacity: 0, blur: 0.2 }),
        selector: selector({ start: 0, end: 25, offset: -25, shape: 'smooth', color: p.accent, scale: 1.03 }) }),
      keys: { 'props.animator.selector.offset': move(p.at, p.duration, -25, 100, E.inOut) },
    })],
  }),
  preview: { duration: 2.6 },
});

export const TEXT2_RECIPES = [blurTracking, blurExit, selectorWave, karaoke, colorWords, focusPull, splitCenter, headlineSwap, wordPop, shine];
