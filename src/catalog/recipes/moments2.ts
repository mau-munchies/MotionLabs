/**
 * Momentos premiados (v1.3 A3b): três cenas que tiraram nota alta em avaliações às cegas, agora receitas.
 *  - bar-to-cta: a barra destacada do gráfico cresce até cobrir o quadro e vira o fundo da chamada (duas partes)
 *  - chart-delta-callout: cota "+N" entre duas barras, contando junto com o crescimento da barra de chegada
 *  - hook-question-answer: gancho em que uma palavra da pergunta é trocada no lugar pela resposta
 */
import { z } from 'zod';
import { contrast } from '../../styles/color';
import { kf, layer as L, textAnim, v, type LayerSpec } from '../../sdk';
import { E, PALETTE, autoSize, color, fitSize, minText, move, num, push, pushGroup, text, textSize, wrapHeadline } from '../helpers';
import { RecipeRefusal, recipe } from '../types';

/** every recipe of this file finds "anúncio mobile" (the collection tag, see docs/guide/catalogo.md) */
export const MOBILE_AD_TAG = 'anúncio mobile';

const parseValues = (s: string) => s.split(/[,;\s]+/).map(Number).filter((n) => Number.isFinite(n)).slice(0, 12);
const valuesParam = (def: string) => z.string().regex(/^\s*-?\d+(\.\d+)?(\s*[,;\s]\s*-?\d+(\.\d+)?)*\s*$/, 'números separados por vírgula').default(def).describe('valores separados por vírgula');
const readable = (bg: string) => (contrast(PALETTE.paper, bg) >= contrast(PALETTE.ink, bg) ? PALETTE.paper : PALETTE.ink);

/** bar-grow's timing: bar i starts at 0.25 + i × 0.08 and takes 0.6 s (expoOut) */
export const BAR_START = (i: number) => 0.25 + i * 0.08;
export const BAR_GROW = 0.6;

// ---------- bar-to-cta ----------
const barToCta = recipe({
  id: 'bar-to-cta', name: 'Barra que vira o fundo da chamada', category: 'dados',
  tags: ['gráfico', 'barras', 'transição', 'duas partes', 'cta', 'chamada', 'dados', 'continuidade', 'momento premiado', MOBILE_AD_TAG], energy: 'intensa',
  description: 'Barras nascem; no fim da cena a barra destacada cresce até cobrir o quadro e vira o fundo da cena seguinte, onde entra a chamada.',
  target: 'scene',
  params: z.object({
    values: valuesParam('28, 41, 36, 63, 100'), color: color(PALETTE.muted, 'cor das barras'),
    accent: color(PALETTE.accent, 'cor da barra destacada = fundo da cena da chamada'), textColor: color(PALETTE.paper, 'cor do título do gráfico'),
    highlight: z.number().int().min(-1).max(11).default(-1).describe('índice (0 = primeira) da barra que vira o fundo; -1 = a maior'),
    title: z.string().max(60).default('Resultado do mês').describe('título sobre o gráfico (vazio = sem título)'),
    cta: z.string().max(80).default('Comece agora').describe('chamada que entra na cena seguinte (vazio = só o fundo; ponha seu conteúdo na cena seguinte depois da receita)'),
    width: num(0.78, 0.4, 0.92, 'largura do gráfico (fração)'), height: num(0.4, 0.15, 0.6, 'altura do gráfico (fração)'), y: num(0.56, 0.3, 0.8, 'posição vertical do gráfico'),
    length: num(0.7, 0.5, 1, 'duração do crescimento até cobrir o quadro (s), no fim da cena'),
  }),
  apply: (p, ctx) => {
    const vals = parseValues(p.values);
    if (vals.length < 2) throw new RecipeRefusal('use ao menos 2 valores');
    if (ctx.duration < 2.6) throw new RecipeRefusal('a cena precisa de ao menos 2,6 s: barras nascendo (até ~1,8 s) e o crescimento até cobrir o quadro');
    const length = Math.min(p.length, Math.max(0.5, ctx.duration - 2.1));
    const max = Math.max(...vals.map(Math.abs), 1);
    const W = ctx.width * p.width;
    const H = ctx.height * p.height;
    const base = ctx.height * p.y + H / 2;
    const slot = W / vals.length;
    const bw = slot * 0.62;
    const x0 = ctx.width / 2 - W / 2;
    const hi = p.highlight >= 0 ? Math.min(p.highlight, vals.length - 1) : vals.indexOf(Math.max(...vals));
    const barH = (i: number) => Math.max(2, (Math.abs(vals[i]) / max) * H);
    const radius = Math.min(16, bw * 0.18);
    // slower than bar-grow so the chart is still being built after 1 s: the bars come one every `st`, then the highlighted one pops
    const st = Math.min(0.18, 1 / Math.max(1, vals.length - 1));
    const gt = 0.7;
    const popAt = 0.25 + (vals.length - 1) * st + gt + 0.02;
    const cover = ctx.duration - length;
    const layers: LayerSpec[] = [
      L.vector([v.lineDraw([[0, 0], [W, 0]], { name: 'eixo', width: 4, color: p.color, duration: 0.5 })], { name: 'Eixo', x: x0, y: base + 2, opacity: 0.6 }),
      ...vals.map((_, i) => L.rect({
        name: `Barra ${i + 1}`, x: x0 + slot * (i + 0.5), y: base, anchorY: 1, width: bw, height: barH(i), radius,
        color: i === hi ? p.accent : p.color,
        keys: { scaleY: move(0.25 + i * st, gt, 0, 1, E.out), ...(i === hi ? { scaleX: [kf(popAt, 1, E.out), kf(popAt + 0.15, 1.22, E.out), kf(popAt + 0.5, 1)] } : {}) } })),
    ];
    if (p.title.trim()) {
      const size = Math.max(minText(ctx), Math.round(Math.min(ctx.height * 0.05, fitSize(p.title, ctx.height * 0.05, ctx.width * 0.84))));
      layers.push(L.text(p.title, { name: 'Título do gráfico', x: ctx.width / 2, y: base - H - size * 2.2, size, weight: 700, color: p.textColor,
        keys: { opacity: [kf(cover - 0.05, 1, E.in), kf(cover + 0.2, 0)] } }));
    }
    // the highlighted bar again, from the cover's start: same box, then it grows to the whole frame (and a bit more) and takes
    // the frame's center; its end equals the first frame of the next scene (a full-frame rect of the same color)
    const bx = x0 + slot * (hi + 0.5);
    const by = base - barH(hi) / 2;
    const d = length - 1 / ctx.fps;
    layers.push(L.rect({
      name: 'Barra → fundo', x: bx, y: by, width: bw, height: barH(hi), radius, color: p.accent, fromEnd: length,
      keys: {
        x: move(0, d, bx, ctx.width / 2, E.inOut), y: move(0, d, by, ctx.height / 2, E.inOut),
        scaleX: move(0, d, 1, (ctx.width * 1.1) / bw, E.inOut), scaleY: move(0, d, 1, (ctx.height * 1.1) / barH(hi), E.inOut),
      } }));
    const ink = readable(p.accent);
    const next: LayerSpec[] = [L.rect({ name: 'Fundo da chamada', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, color: p.accent })];
    if (p.cta.trim()) {
      const t = wrapHeadline(p.cta.trim(), autoSize(ctx, 0, 120), ctx.width * 0.8, ctx.height > ctx.width);
      next.push(L.text(t.text, { name: 'Chamada', x: ctx.width / 2, y: ctx.height * 0.46, size: t.size, weight: 800, lineHeight: 1.1, color: ink,
        animate: textAnim.rise({ delay: 0, stagger: 0.02, duration: 0.5 }), keys: { scale: push(0.2, 1.7, 0.04) } }));
    }
    return { layers, nextLayers: next, notes: 'a cena seguinte começa com o fundo na cor da barra: ponha o conteúdo dela depois desta receita (camadas novas ficam por cima do fundo)' };
  },
  preview: { duration: 3, next: true, nextBg: PALETTE.accent, nextBare: true },
});

// ---------- chart-delta-callout ----------
const fmtNumber = (n: number, decimals: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const chartDelta = recipe({
  id: 'chart-delta-callout', name: 'Cota "+N" no gráfico', category: 'dados',
  tags: ['gráfico', 'barras', 'cota', 'delta', 'diferença', 'anotação', 'crescimento', 'contador', 'dados', 'momento premiado', MOBILE_AD_TAG], energy: 'média',
  description: 'Barras com uma cota entre duas delas (antes → depois): linha de referência, colchete vertical e o rótulo "+N" contando junto com a barra de chegada.',
  target: 'scene',
  params: z.object({
    values: valuesParam('30, 42, 55, 70, 96'), color: color(PALETTE.muted, 'cor das barras'), accent: color(PALETTE.accent, 'cor da barra de chegada e do rótulo'),
    line: color(PALETTE.paper, 'cor da linha e do colchete da cota'),
    from: z.number().int().min(0).max(11).default(0).describe('índice da barra de partida (0 = primeira)'),
    to: z.number().int().min(-1).max(11).default(-1).describe('índice da barra de chegada (-1 = a última)'),
    percent: z.boolean().default(false).describe('true = mostra o crescimento em % ((chegada − partida) ÷ partida); false = a diferença dos valores'),
    prefix: z.string().max(8).default('').describe('depois do "+" e antes do número (ex.: R$ ) — só sem percent'), suffix: z.string().max(8).default('').describe('depois do número (ex.: mil); com percent é sempre " %"'),
    width: num(0.62, 0.4, 0.8, 'largura das barras (fração; o resto, à direita, fica para a cota e o rótulo)'), height: num(0.4, 0.15, 0.5, 'altura do gráfico (fração)'), y: num(0.6, 0.3, 0.8, 'posição vertical do gráfico'),
  }),
  apply: (p, ctx) => {
    const vals = parseValues(p.values).map(Math.abs);
    if (vals.length < 2) throw new RecipeRefusal('use ao menos 2 valores');
    const last = vals.length - 1;
    let to = p.to < 0 ? last : Math.min(p.to, last);
    let from = Math.min(p.from, last);
    // the bar of arrival is the taller one: swapped, or (same bar / same value) the first one against the tallest
    if (vals[from] > vals[to]) [from, to] = [to, from];
    if (vals[to] - vals[from] <= 0) {
      to = vals.indexOf(Math.max(...vals));
      from = vals.indexOf(Math.min(...vals));
    }
    if (vals[to] - vals[from] <= 0) throw new RecipeRefusal('os valores são todos iguais: não há diferença para cotar');
    const max = Math.max(...vals, 1);
    const W = ctx.width * p.width;
    const H = ctx.height * p.height;
    const base = ctx.height * p.y + H / 2;
    const slot = W / vals.length;
    const bw = slot * 0.62;
    const x0 = ctx.width * 0.08;
    const barH = (i: number) => Math.max(2, (vals[i] / max) * H);
    const barX = (i: number) => x0 + slot * (i + 0.5);
    const topY = (i: number) => base - barH(i);
    const delta = p.percent ? ((vals[to] - vals[from]) / vals[from]) * 100 : vals[to] - vals[from];
    const dec = Number.isInteger(delta) || Math.abs(delta) >= 100 ? 0 : 1;
    const finalText = `+${p.percent ? '' : p.prefix}${fmtNumber(Math.round(delta * 10 ** dec) / 10 ** dec, dec)}${p.percent ? ' %' : p.suffix}`;
    const sw = Math.max(4, Math.round(ctx.width * 0.005));
    const cotaX = barX(to) + bw / 2 + slot * 0.2;
    const t0 = BAR_START(to);
    const tf = BAR_START(from) + BAR_GROW * 0.75;
    // the bracket starts rising when the arrival bar's top passes the departure line (expoOut: 1 − 2^(−10u))
    const frac = vals[from] / vals[to];
    const u = Math.min(0.6, Math.max(0, -Math.log2(1 - frac) / 10));
    const tc = t0 + u * BAR_GROW;
    const dh = topY(from) - topY(to);

    const chars = finalText.length;
    const size = Math.max(minText(ctx), Math.round(Math.min(ctx.height * 0.06, (ctx.width * 0.3) / (chars * 0.62 + 0.8))));
    const lw = Math.min(ctx.width * 0.9, size * (chars * 0.64 + 1));
    const lx = Math.min(cotaX, ctx.width * 0.97 - lw / 2);
    const ly = topY(to) - size * 1.15;
    // the label breathes after it settles, until a second before the end
    const pulse: ReturnType<typeof kf>[] = [];
    for (let t = t0 + BAR_GROW + 0.2; t + 1.2 <= ctx.duration - 1.0 + 1e-6; t += 1.2) pulse.push(kf(t, 1, E.inOut), kf(t + 0.6, 1.05, E.inOut), kf(t + 1.2, 1, E.inOut));

    const layers: LayerSpec[] = [
      L.vector([v.lineDraw([[0, 0], [W + slot * 0.2, 0]], { name: 'eixo', width: 4, color: p.color, duration: 0.5 })], { name: 'Eixo', x: x0, y: base + 2, opacity: 0.6 }),
      ...vals.map((_, i) => L.rect({
        name: `Barra ${i + 1}`, x: barX(i), y: base, anchorY: 1, width: bw, height: barH(i), radius: Math.min(16, bw * 0.18),
        color: i === to ? p.accent : p.color, keys: { scaleY: move(BAR_START(i), BAR_GROW, 0, 1, E.out) } })),
      // reference line: from the top of the departure bar to the bracket
      L.vector([v.lineDraw([[0, 0], [cotaX - (barX(from) + bw / 2), 0]], { name: 'referência', width: Math.max(3, sw - 1), color: p.line, at: tf, duration: 0.5 })],
        { name: 'Linha de referência', x: barX(from) + bw / 2, y: topY(from), opacity: 0.6 }),
      // bracket: rises with the arrival bar, from the reference line to its top
      L.vector([v.lineDraw([[0, 0], [0, -dh]], { name: 'colchete', width: sw, color: p.line, at: tc, duration: Math.max(0.15, t0 + BAR_GROW - tc) })],
        { name: 'Colchete da cota', x: cotaX, y: topY(from) }),
      L.rect({ name: 'Ponta de baixo', x: cotaX, y: topY(from), width: sw * 5, height: sw, radius: sw / 2, color: p.line, keys: { opacity: move(tc, 0.1, 0, 1) } }),
      L.rect({ name: 'Ponta de cima', x: cotaX, y: topY(to), width: sw * 5, height: sw, radius: sw / 2, color: p.line, keys: { opacity: move(t0 + BAR_GROW * 0.8, 0.12, 0, 1) } }),
      // the label counts with the arrival bar: same start, same 0.6 s and the same easing (expoOut)
      L.procedural('chart.counter', {
        name: 'Cota +N', x: lx, y: ly, width: lw, height: size * 1.6,
        params: { from: 0, to: Math.abs(delta), decimals: dec, prefix: p.percent ? '+' : `+${p.prefix}`, suffix: p.percent ? ' %' : p.suffix, separator: '.', decimalMark: ',', size, weight: 800, font: 'Inter', color: p.accent,
          duration: BAR_GROW, delay: t0, pop: false, fit: true },
        keys: { opacity: move(t0, 0.1, 0, 1, E.out), ...(pulse.length ? { scale: pulse } : {}) } }),
    ];
    return { layers };
  },
  preview: { duration: 3 },
});

// ---------- hook-question-answer ----------
const hookQA = recipe({
  id: 'hook-question-answer', name: 'Gancho pergunta → resposta', category: 'cena',
  tags: ['cena', 'gancho', 'abertura', 'reels', 'pergunta', 'resposta', 'troca de palavra', 'tipografia', 'momento premiado', MOBILE_AD_TAG], energy: 'média',
  description: 'A pergunta já está no quadro 0; por volta de 1,5 s a última palavra sai e a resposta entra no mesmo ponto, com sublinhado — e a cena não para de se mover.',
  target: 'scene',
  params: z.object({
    question: text('seu troco sumiu?', 'a pergunta; a ÚLTIMA palavra é a que será trocada'), answer: text('guardado.', 'a palavra que entra no lugar da última da pergunta'),
    swapAt: num(1.4, 1, 1.6, 'quando a troca começa (s); termina ~0,7 s depois'),
    background: color(PALETTE.ink, 'fundo'), color: color(PALETTE.paper, 'texto da pergunta'), accent: color(PALETTE.accent, 'cor da resposta e do sublinhado'),
    font: z.string().min(1).max(60).default('Inter').describe('família da fonte (Inter 800 por padrão; um estilo/marca aplicado troca por sua fonte de título)'),
    size: num(0, 0, 400, 'tamanho (px; 0 = automático: 118 px num quadro de 1080, nunca abaixo do tamanho de título)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const tf = ctx.titleFont;
    const font = tf && p.font === 'Inter' ? { family: tf.family, weight: tf.weight } : { family: p.font, weight: 800 };
    const styled = tf && p.font === 'Inter' ? { font: tf.family, weight: tf.weight, letterSpacing: Math.round(tf.tracking * 100) / 10 } : { font: p.font, weight: 800 };
    const words = p.question.trim().split(/\s+/);
    const old = words.pop() as string;
    const head = words.join(' ');
    const answer = p.answer.trim();
    const tall = ctx.height >= W;
    const maxW = Math.floor((W * 0.86) / 1.05);
    // one size for every line: the widest of head, old word and answer decides
    const want = autoSize(ctx, p.size, 118);
    const wrapped = head ? wrapHeadline(head, want, maxW, tall, font) : { text: '', size: want };
    const size = Math.min(wrapped.size, fitSize(old, want, maxW, undefined, font), fitSize(answer, want, maxW, undefined, font));
    const headText = head ? wrapHeadline(head, size, maxW, tall, font).text : '';
    const n = headText ? headText.split('\n').length : 0;
    const lh = size * 1.12;
    const cy = ctx.height * 0.46;
    const kwY = cy + (n / 2) * lh;
    const swapAt = p.swapAt;
    const aw = textSize(answer, size, 1, undefined, font).width;
    const ow = textSize(old, size, 1, undefined, font).width;
    const under = Math.max(8, size * 0.07);
    const layers: LayerSpec[] = [
      ...pushGroup([
        ...(headText ? [L.text(headText, { name: 'Pergunta', x: W / 2, y: cy - lh / 2, size, lineHeight: 1.12, ...styled, color: p.color })] : []),
        // the old word is on screen from frame 0; the answer replaces it in place (same center)
        L.text(old, { name: 'Palavra trocada', x: W / 2, y: kwY, size, ...styled, color: p.color, animate: textAnim.swap(answer, swapAt, { color: p.accent, duration: 0.45 }) }),
        // the old word is struck out just before it is replaced (the gaze has something to follow from 0.65 s to the swap)
        L.rect({ name: 'Riscado', x: W / 2 - ow / 2, y: kwY + size * 0.04, anchorX: 0, width: ow, height: under, radius: under / 2, color: p.accent,
          keys: { scaleX: move(Math.max(0.65, swapAt - 0.75), 0.5, 0, 1, E.out), opacity: [kf(0, 0), kf(Math.max(0.65, swapAt - 0.75), 0), kf(Math.max(0.65, swapAt - 0.75) + 0.06, 1), kf(swapAt + 0.1, 1, E.in), kf(swapAt + 0.3, 0)] } }),
        L.rect({ name: 'Sublinhado', x: W / 2 - aw / 2, y: kwY + size * 0.62, anchorX: 0, width: aw, height: under, radius: under / 2, color: p.accent,
          keys: { scaleX: move(swapAt + 0.4, 0.45, 0, 1, E.out), opacity: move(swapAt + 0.4, 0.06, 0, 1) } }),
      ], { x: W / 2, y: cy, from: 0, to: Math.max(ctx.duration - 0.05, 2.4), amount: 0.05, name: 'Gancho' }),
    ];
    return {
      placement: 'bottom',
      layers: [L.rect({ name: 'Fundo', x: W / 2, y: ctx.height / 2, width: W, height: ctx.height, color: p.background }), ...layers],
      notes: `a pergunta fica legível até ${swapAt.toFixed(1)} s; a troca e o sublinhado terminam por volta de ${(swapAt + 0.85).toFixed(1)} s`,
    };
  },
  preview: { duration: 3.2 },
});

export const MOMENTS2_RECIPES = [barToCta, chartDelta, hookQA];
