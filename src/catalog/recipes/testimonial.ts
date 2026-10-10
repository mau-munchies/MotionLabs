/**
 * "Depoimento rico" (testimonial-rich): social proof as one big card — stars that pop in one by one, the quote revealed
 * word by word with a highlighter band drawing itself behind a chosen phrase (one band per line it spans), the author
 * with an avatar (image or initial) and role, and an optional live counter that counts up and slows down, in the
 * card's footer. Everything is parented to the card, so one slow push keeps the whole set alive after the entrances.
 *
 * Sizing: the quote gets the biggest size whose card still fits the frame's target height (≈70% of a 9:16 frame,
 * ≈86% of a square or wide one); the stars follow the quote size. The author line (avatar, name, role) and the counter
 * follow it only up to a cap and always fit the card's width: a short quote grows the quote, not the author.
 */
import { z } from 'zod';
import { uid } from '../../model/project';
import type { Keyframe } from '../../model/schema';
import { expr, kf, layer as L, mask, textAnim, v, type KeyMap, type LayerSpec } from '../../sdk';
import { E, color, fitSize, fitText, minText, move, num, push, text, textSize, type TextFont } from '../helpers';
import { RecipeRefusal, recipe } from '../types';

const BODY_FONT: TextFont = { family: 'Inter', weight: 600 };
const NAME_FONT: TextFont = { family: 'Inter', weight: 800 };
// a no-break space draws like a space (the metrics tables only know the plain one)
const width = (s: string, size: number, font: TextFont) => textSize(s.replace(/\u00a0/g, ' '), size, 1, undefined, font).width;
/** widest line of a text that may have been broken in two */
const linesWidth = (s: string, size: number, font: TextFont) => Math.max(...s.split('\n').map((l) => width(l, size, font)));
/** the author line follows the quote size up to this fraction of the frame's short side */
const AUTHOR_CAP = 0.085;

/** quote words; a currency sign or a number stays glued to the next word ("R$ 4 mil" never breaks) with a no-break space */
function quoteWords(quote: string): string[] {
  const raw = quote.trim().split(/\s+/);
  const out: string[] = [];
  for (const w of raw) {
    const prev = out[out.length - 1];
    if (prev !== undefined && /(^|\u00a0)(R\$|US\$|\$|€|£|\d[\d.,]*%?)$/.test(prev)) out[out.length - 1] = `${prev}\u00a0${w}`;
    else out.push(w);
  }
  return out;
}

/** the real words of the glued groups ("R$\u00a02.480\u00a0sem" holds "R$", "2.480" and "sem"), in order */
const rawWords = (words: string[]) => words.flatMap((w) => w.split('\u00a0'));

/**
 * The smallest run of whole words containing the phrase, as [first, last] indices into rawWords (null = not found /
 * empty). Real words, not glued groups: "sem nem perceber" after "R$ 2.480" marks "sem", never the money glued to it.
 */
function markRange(words: string[], highlight: string): [number, number] | null {
  const h = highlight.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!h) return null;
  const raw = rawWords(words);
  const has = (i: number, j: number) => raw.slice(i, j + 1).join(' ').toLowerCase().includes(h);
  const j = raw.findIndex((_, k) => has(0, k));
  if (j < 0) return null;
  let i = j;
  while (!has(i, j)) i--;
  return [i, j];
}

/**
 * The marked part of one line, as drawn (no-break spaces kept): the text before the first marked word with the space
 * after it, the marked text, and the glued group of its last word; null when the line has none of the marked words.
 */
function markedSpan(words: string[], line: number[], range: [number, number]): { lead: string; marked: string; lastGroup: number } | null {
  let r = rawWords(words.slice(0, line[0])).length; // raw index of the line's first word
  let text = '';
  let lead = '';
  let marked = '';
  let lastGroup = -1;
  line.forEach((g, gi) => {
    words[g].split('\u00a0').forEach((w, si) => {
      const sep = si > 0 ? '\u00a0' : gi > 0 ? ' ' : '';
      if (r >= range[0] && r <= range[1]) {
        if (!marked) lead = text + sep;
        marked += marked ? sep + w : w;
        lastGroup = g;
      }
      text += sep + w;
      r++;
    });
  });
  return marked ? { lead, marked, lastGroup } : null;
}

/** greedy lines no wider than maxW (word indices per line) */
function wrap(words: string[], size: number, maxW: number, font: TextFont): number[][] {
  const lines: number[][] = [];
  let cur: number[] = [];
  for (let i = 0; i < words.length; i++) {
    if (cur.length && width([...cur, i].map((k) => words[k]).join(' '), size, font) > maxW) {
      lines.push(cur);
      cur = [i];
    } else cur.push(i);
  }
  if (cur.length) lines.push(cur);
  return lines;
}

/** same number of lines as the greedy wrap, but balanced: the narrowest width that still needs no more lines */
function balanced(words: string[], size: number, maxW: number, font: TextFont): number[][] {
  const greedy = wrap(words, size, maxW, font);
  let lo = Math.max(...words.map((t) => width(t, size, font)));
  let hi = maxW;
  if (greedy.length < 2 || lo >= hi) return greedy;
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2;
    if (wrap(words, size, mid, font).length <= greedy.length) hi = mid;
    else lo = mid;
  }
  return wrap(words, size, hi, font);
}

/** "+5.111 na lista de espera" → prefix "+", 5111, suffix " na lista de espera" (pt-BR digits); null = no number */
function parseCounter(s: string): { prefix: string; value: number; decimals: number; suffix: string } | null {
  const m = /^(\D*?)(\d[\d.]*(?:,\d+)?)(.*)$/.exec(s.trim());
  if (!m) return null;
  const [int, frac = ''] = m[2].split(',');
  return { prefix: m[1], value: Number(int.replace(/\./g, '') + (frac ? `.${frac}` : '')), decimals: frac.length, suffix: m[3] };
}

/** where the live counter starts: ~70% of the final value (never a "+0"); tiny values just show (nothing to count) */
function counterFrom(value: number, decimals: number): number {
  const k = 10 ** decimals;
  const from = Math.round(value * 0.7 * k) / k;
  return from > 0 && value >= 2 ? from : value;
}

const testimonialRich = recipe({
  id: 'testimonial-rich', name: 'Depoimento rico', category: 'cena', tags: ['cena', 'depoimento', 'prova social', 'avaliação', 'estrelas', 'citação', 'marca-texto', 'contador', 'anúncio mobile'], energy: 'média',
  description: 'Card grande de depoimento: estrelas que estouram uma a uma, a frase em letras grandes palavra a palavra com marca-texto se desenhando atrás do trecho escolhido, autor com avatar e cargo, e um contador ao vivo opcional.',
  target: 'scene',
  params: z.object({
    quote: z.string().min(1, 'escreva a frase do depoimento').max(220, 'frase longa demais para um depoimento (máx. 220 caracteres): encurte')
      .default('Guardei R$ 4 mil pra viagem sem nem perceber.').describe('frase do depoimento (até 220 caracteres; mais longa pede mais tempo de cena)'),
    highlight: z.string().max(80).default('sem nem perceber').describe('trecho da frase com marca-texto (vazio = sem)'),
    author: text('Marina Lopes', 'nome'),
    role: z.string().max(60).default('testadora do beta · SP').describe('cargo / contexto (pode ficar vazio)'),
    avatar: z.string().default('').describe('id do asset da foto (vazio = inicial do nome num círculo)'),
    rating: z.number().int('estrelas: use um número inteiro de 1 a 5').min(1, 'estrelas: no mínimo 1').max(5, 'estrelas: no máximo 5').default(5).describe('estrelas (inteiro, 1–5)'),
    counter: z.string().max(60).default('+5.111 na lista de espera').describe('contador ao vivo no rodapé do card, o número conta (vazio = sem)'),
    font: z.string().max(40).default('Inter').describe('fonte da frase (embutidas: Inter, Unbounded, Archivo Black, Anton, DM Serif Display…)'),
    weight: num(800, 400, 900, 'peso da frase'),
    markFont: z.string().max(40).default('Playfair Display').describe('fonte das aspas grandes'),
    background: color('#FFF4EA', 'fundo'), card: color('#FFFFFF', 'card'), color: color('#1B1A33', 'texto'),
    accent: color('#D9356F', 'estrelas, aspas e avatar'), marker: color('#FFE066', 'marca-texto'),
    assembled: z.boolean().optional().describe('card já montado no 1º quadro (frase, estrelas e autor na tela; só o marca-texto se desenha e o contador corre). Padrão: sim quando a cena abre com uma transição e a receita entra no corte (montar do zero logo depois do corte deixa o card vazio), não nos outros casos'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const u = Math.min(W, H);
    const min = minText(ctx);
    const tall = H > W;
    const wide = W > H;
    const QUOTE: TextFont = { family: p.font, weight: Math.round(p.weight / 100) * 100 };
    // 16:9: two columns in one wide card — stars + quote on the left (~60%), author + counter stacked on the right
    const cardW = tall ? W * 0.88 : wide ? Math.min(W * 0.86, H * 1.95) : W * 0.86;
    const targetH = H * (tall ? 0.7 : 0.86);
    const words = quoteWords(p.quote);
    const range = markRange(words, p.highlight);
    if (p.highlight.trim() && !range)
      throw new RecipeRefusal(`o trecho de destaque "${p.highlight.trim()}" não está na frase (confira acentos e pontuação, ou deixe highlight vazio)`);
    if (p.avatar && ctx.hasAsset && !ctx.hasAsset(p.avatar))
      throw new RecipeRefusal(`avatar: não há asset "${p.avatar}" no projeto (importe a foto e passe o id dela, ou deixe vazio para usar a inicial)`);
    // timing: the words come in, then the quote stays for its reading time (0.4 s + 0.05 s per character) before the end
    // (characters counted without spaces, like the lint's reading-time rule)
    const nStars = Math.round(p.rating);
    const read = 0.4 + 0.05 * p.quote.replace(/\s+/g, '').length;
    // assembled: everything on screen from the first frame (QA blind round 2 / round 3: built from nothing right after
    // a cover, the card read as empty for ~0.3 s); the marker and the counter still play
    const built = p.assembled ?? (!!ctx.opensWithCover && (ctx.at ?? 0) < 0.1);
    const pace = (start: number) => Math.min(0.07, (D - 0.3 - read - start - 0.5) / Math.max(1, words.length - 1));
    // the quote starts with the card, while the stars still pop (waiting for them left the card ~0.4 s without its
    // message — agent round 2); the stars are a quick accent above it
    const d0 = built ? 0 : 0.3;
    const st = built ? 0 : pace(d0);
    const room = built ? D - 0.3 - read : D - 0.3 - read - d0 - 0.5;
    if (room < 0 || (!built && st < 0.015))
      throw new RecipeRefusal(`frase longa demais para um depoimento de ${D.toFixed(1)} s: com tempo de leitura ela pede ~${Math.ceil(d0 + 0.5 + 0.015 * (words.length - 1) + read + 0.3)} s; encurte a frase ou aumente a duração da cena`);
    const n = Math.round(p.rating);
    const role = p.role.trim();
    const cnt = p.counter.trim() ? parseCounter(p.counter) : null;
    const hasCounter = !!p.counter.trim();

    // the author line at scale q (avatar, name, role), fitted to the width it has: shrinks (to the minimum text size,
    // then the role/name break in two lines; last resort below the minimum) — never wider than its column
    const authorLine = (q0: number, colW: number) => {
      // a smaller avatar before a broken line: first the biggest scale whose name and role fit on one line each
      for (let q = q0; q >= min; q -= 2) {
        const A = q * 1.5;
        const avail = wide ? colW : colW - A * 1.3;
        if (fitSize(p.author, Math.max(min, Math.round(q * 0.6)), avail, undefined, NAME_FONT) >= min && (!role || fitSize(role, Math.max(min, Math.round(q * 0.48)), avail, undefined, BODY_FONT) >= min)) {
          q0 = q;
          break;
        }
      }
      for (let q = q0; ; q -= 2) {
        const A = q * 1.5;
        const avail = wide ? colW : colW - A * 1.3;
        const name = fitText(p.author, Math.max(min, Math.round(q * 0.6)), avail, min, NAME_FONT);
        const roleT = role ? fitText(role, Math.max(min, Math.round(q * 0.48)), avail, min, BODY_FONT) : null;
        const wN = linesWidth(name.text, name.size, NAME_FONT);
        const wR = roleT ? linesWidth(roleT.text, roleT.size, BODY_FONT) : 0;
        if ((wN <= avail && wR <= avail) || q <= min) {
          if (wN > avail) name.size = Math.floor((name.size * avail) / wN);
          if (roleT && wR > avail) roleT.size = Math.floor((roleT.size * avail) / wR);
          const nameLines = name.text.split('\n').length;
          const roleLines = roleT ? roleT.text.split('\n').length : 0;
          const nameH = name.size * (1.2 + 1.15 * (nameLines - 1));
          const roleH = roleT ? roleT.size * (1.3 + 1.15 * (roleLines - 1)) : 0;
          return { q, A, name, role: roleT, nameH, roleH, textW: Math.max(Math.min(wN, avail), Math.min(wR, avail)) };
        }
      }
    };

    // every size follows the quote size Q; pick the biggest Q whose card fits the target height
    const layout = (Q: number) => {
      // the card's padding and the author line stop growing with a short quote
      const pad = Math.min(Q * 0.8, cardW * 0.09);
      const inner = cardW - 2 * pad;
      const gapCol = wide ? Q * 0.9 : 0;
      const leftW = wide ? inner * 0.6 : inner;
      const rightW = wide ? inner - leftW - gapCol : inner;
      const maxW = leftW * 0.94; // slack: the card's slow push and the lint's text box
      const lines = balanced(words, Q, maxW, QUOTE);
      // star size: as big as the quote, but the row (after the quote mark) always fits the column with a margin
      const S = Math.min(Q, (leftW - Q * 1.9) / (1.22 * (Math.round(p.rating) - 1) + 1));
      const au = authorLine(Math.min(Q, Math.max(min, Math.round(u * AUTHOR_CAP))), wide ? rightW : inner);
      const qa = au.q;
      const A = au.A;
      const C = Math.max(min, Math.round(qa * 0.6));
      const lh = Q * 1.2;
      const authorH = Math.max(A, au.nameH + au.roleH);
      const gapStars = S * 0.55;
      const gapQuote = Math.min(Q, qa * 1.4) * 0.65;
      const footer = hasCounter ? qa * 0.6 + C * 1.5 : 0;
      const leftH = S + gapStars + lines.length * lh;
      // the right column: avatar, name, role, counter, stacked and centered
      // (16:9 counter: the number big on its own line, its words under it)
      const rightH = A + qa * 0.35 + au.nameH + au.roleH + (hasCounter ? qa * 0.55 + C * 1.5 * 1.3 + (cnt?.suffix.trim() ? C * 1.4 : 0) : 0);
      const cardH = wide ? pad + Math.max(leftH, rightH) + pad : pad + leftH + gapQuote + authorH + footer + pad;
      const fits = Math.max(...words.map((t) => width(t, Q, QUOTE))) <= maxW && lines.length <= (tall ? 11 : 7) && cardH <= targetH;
      return { Q, pad, maxW, lines, S, A, au, qa, C, lh, authorH, gapStars, gapQuote, cardH, fits, leftW, rightW, gapCol, leftH, rightH };
    };
    const biggest = (maxLines: number) => {
      for (let Q = Math.max(min, Math.round(u * 0.15)); Q >= min; Q -= 2) {
        const l = layout(Q);
        if (l.fits && l.lines.length <= maxLines) return l;
      }
      return null;
    };
    const found = biggest(99);
    if (!found)
      throw new RecipeRefusal(`frase longa demais para caber no quadro com autor${hasCounter ? ' e contador' : ''} em letra legível: encurte a frase${hasCounter ? ' ou tire o contador' : ''}`);
    const best = found;
    let g = best;
    // fewer, fuller lines read better than one more line for a few pixels: take them while the size stays within 8%
    for (let k = 0; k < 2 && g.lines.length > 2; k++) {
      const fewer = biggest(g.lines.length - 1);
      if (!fewer || fewer.Q < best.Q * 0.92) break;
      g = fewer;
    }
    const { Q, pad, lines, S, A, au, qa, C, lh, authorH, gapStars, gapQuote, cardH, leftW, rightW, gapCol, leftH, rightH } = g;
    const nameSize = au.name.size;
    const innerLeft = -cardW / 2 + pad;
    const leftCx = wide ? innerLeft + leftW / 2 : 0;
    const rightCx = wide ? innerLeft + leftW + gapCol + rightW / 2 : 0;

    const cx = W / 2;
    const cardY = H / 2;
    const top = wide ? -leftH / 2 : -cardH / 2 + pad; // card-local y of the (left column's) content top
    const cardId = uid('ly');
    const layers: LayerSpec[] = [
      L.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: p.background }),
      // alive by default (blind round 4: "depoimento parado 6,5–10 s"): the whole card keeps drifting and tilting for the
      // whole scene (a slow oscillation, up to ~15 px/s), the quote mark rocks, the stars shine in a loop — in any 1 s
      // window something principal moves, with or without a counter
      L.rect({ id: cardId, name: 'Card', x: cx, y: cardY, width: cardW, height: cardH, radius: Q * 0.55, color: p.card,
        expressions: { y: expr.oscillate(0.4, u * 0.015), rotation: expr.oscillate(0.27, 0.5, 1.2) },
        keys: built ? { scale: push(0, D - 0.05, 0.06) } : { scale: [...move(0.05, 0.55, 0.94, 1, E.out), ...push(0.65, D - 0.05, 0.06).slice(1)], opacity: move(0.05, 0.3, 0, 1) } }),
      // 16:9: a vertical hairline between the columns
      ...(wide
        ? [L.rect({ name: 'Divisória', parent: cardId, x: innerLeft + leftW + gapCol / 2, y: 0, width: Math.max(2, Q * 0.03), height: cardH - 2 * pad, color: p.color, opacity: 0.12,
          ...(built ? {} : { keys: { scaleY: move(0.4, 0.6, 0, 1, E.out) } }) })]
        : []),
    ];

    // stars: pop in one by one, slight overshoot (≈8%), a small turn as they land; the quote mark at their left
    const starGap = S * 1.22;
    const quoteX = innerLeft + Q * 0.5;
    const quoteRight = quoteX + Q * 0.6;
    const rowShift = Math.max(0, quoteRight + S * 0.35 - (leftCx - ((n - 1) / 2) * starGap - S / 2));
    const starY = top + S / 2;
    layers.push(L.text('“', { name: 'Aspas', parent: cardId, x: quoteX, y: starY + Q * 0.25, size: Math.round(Q * 2.2), font: p.markFont, weight: 700, color: p.accent, opacity: 0.9,
      expressions: { rotation: expr.oscillate(0.5, 4) },
      ...(built ? {} : { keys: { opacity: move(0.1, 0.4, 0, 0.9, E.out), y: move(0.1, 0.5, starY + Q * 0.65, starY + Q * 0.25, E.out) } }) }));
    // the stars shine one after the other, again and again (the lint's final-hold wants ~1 s without keyed motion at the end: the card's oscillation carries the last second)
    const shineFrom = built ? 0.3 : 0.15 + n * 0.1 + 0.5;
    const shinePeriod = 1.7;
    const shine = (i: number): Keyframe[] => {
      const out: Keyframe[] = [];
      for (let t = shineFrom + i * 0.14; t + 0.45 < D - 1.05; t += shinePeriod) out.push(kf(t, 1, E.inOut), kf(t + 0.2, 1.25, E.inOut), kf(t + 0.45, 1, E.inOut));
      return out;
    };
    for (let i = 0; i < n; i++) {
      // the card is never empty: the stars start right after it (0.15 s), one every 0.1 s
      const t = 0.15 + i * 0.1;
      layers.push(L.vector([v.star(5, S / 2, S * 0.23, { outerRoundness: 14 }), v.fill(p.accent)], {
        name: `Estrela ${i + 1}`, parent: cardId, x: leftCx + (i - (n - 1) / 2) * starGap + rowShift, y: starY,
        keys: { scale: [...(built ? [] : [kf(t, 0, E.out), kf(t + 0.24, 1.08, E.inOut), kf(t + 0.46, 1)]), ...shine(i)], ...(built ? {} : { rotation: move(t, 0.46, -24, 0, E.out) }) },
      }));
    }

    // quote lines (left-aligned at their centered start), word by word; marker bands behind the phrase, line by line
    const q0 = top + S + gapStars;
    // the author enters right after the last word
    const tA = built ? 1.0 : d0 + words.length * st + 0.25; // assembled: the author line slides in ~0.8 s after the marker starts (a visible secondary beat)
    let bandEnd = 0;
    lines.forEach((line, li) => {
      const content = line.map((k) => words[k]).join(' ');
      const x0 = leftCx - width(content, Q, QUOTE) / 2;
      const y = q0 + li * lh + lh / 2;
      const start = d0 + line[0] * st;
      const span = range ? markedSpan(words, line, range) : null;
      if (span) {
        const px = span.lead ? width(span.lead, Q, QUOTE) : 0;
        const pw = width(span.marked, Q, QUOTE);
        // after its words are in, and after the previous line's band: one stroke that continues on the next line
        // (assembled: the band draws right after the cut — the one move inside the card, with the counter)
        let t = Math.max(built ? 0.25 : d0 + (span.lastGroup + 1) * st + 0.3, bandEnd);
        // never on the avatar's frame (two things starting together read as one jolt): just after it, before the name
        if (!built && Math.abs(t - tA) < 1 / ctx.fps) t = tA + 0.04;
        const dur = 0.25 + 0.3 * Math.min(1, pw / leftW);
        bandEnd = t + dur;
        layers.push(L.rect({ name: `Marca-texto ${li + 1}`, parent: cardId, x: x0 + px - Q * 0.12, y: y + Q * 0.04, anchorX: 0, width: pw + Q * 0.24, height: Q * 1.02,
          radius: Q * 0.16, color: p.marker, rotation: -1, keys: { scaleX: move(t, dur, 0, 1, E.inOut), opacity: move(t, 0.06, 0, 1) } }));
      }
      layers.push(L.text(content, { name: `Frase ${li + 1}`, parent: cardId, x: x0, y, size: Q, font: p.font, weight: QUOTE.weight, color: p.color, align: 'left', anchorX: 0,
        lineHeight: 1.1,
        // hidden until its first word starts: the word clip can leak a pixel of a waiting glyph
        ...(built ? {} : { animate: textAnim.words({ delay: start, stagger: st }), keys: { opacity: [kf(Math.max(0, start - 0.02), 0, E.hold), kf(start, 1)] } }) }));
    });

    // author: avatar + name/role as one centered row under the quote — or, in 16:9, stacked in the right column
    const rowW = A + A * 0.3 + au.textW;
    const rTop = -rightH / 2;
    const ay = wide ? rTop + A / 2 : q0 + lines.length * lh + gapQuote + authorH / 2;
    const ax = wide ? rightCx : -rowW / 2 + A / 2;
    const tx = wide ? rightCx : -rowW / 2 + A * 1.3;
    const side = wide ? {} : { align: 'left' as const, anchorX: 0 };
    // assembled: on screen from the first frame (a key at 0, 60%), then it slides and fills in at t
    const fade = (t: number, hi: number, lo: number): Keyframe[] => (built ? [kf(0, lo * hi), kf(t, lo * hi), kf(t + 0.4, hi, E.out)] : move(t, 0.4, 0, hi, E.out));
    const enter = (t: number, y: number): KeyMap => ({ opacity: fade(t, 1, 0.6), y: move(t, 0.5, y + qa * 0.4, y, E.out) });
    if (p.avatar)
      layers.push(L.image(p.avatar, { name: 'Avatar', parent: cardId, x: ax, y: ay, width: A, height: A, masks: [mask.ellipse({ name: 'círculo', width: A, height: A })], keys: enter(tA, ay) }));
    else {
      const aid = uid('ly');
      layers.push(
        L.ellipse({ id: aid, name: 'Avatar', parent: cardId, x: ax, y: ay, width: A, height: A, color: p.accent, keys: enter(tA, ay) }),
        // opacity is not inherited from the parent: the initial fades in with its circle
        L.text(p.author.trim().charAt(0).toUpperCase() || '?', { name: 'Avatar · inicial', parent: aid, x: 0, y: 0, size: Math.max(Math.round(A * 0.46), Math.min(min, Math.round(A * 0.66))), weight: 800, color: p.card,
          keys: { opacity: fade(tA, 1, 0.6) } }),
      );
    }
    // name over role, as one block centered on the avatar (16:9: under it)
    const blockTop = wide ? rTop + A + qa * 0.35 : ay - (au.nameH + au.roleH) / 2;
    const nameY = blockTop + au.nameH / 2;
    layers.push(L.text(au.name.text, { name: 'Autor', parent: cardId, x: tx, y: nameY, size: nameSize, weight: 800, color: p.color, lineHeight: 1.15, ...side, keys: enter(tA + 0.08, nameY) }));
    if (au.role) {
      const roleY = blockTop + au.nameH + au.roleH / 2;
      layers.push(L.text(au.role.text, { name: 'Cargo', parent: cardId, x: tx, y: roleY, size: au.role.size, weight: 500, color: p.color, opacity: 0.7, lineHeight: 1.15, ...side,
        keys: { ...enter(tA + 0.16, roleY), opacity: fade(tA + 0.16, 0.7, 0.8) } }));
    }

    // footer: a hairline, then the live counter (the number counts up and slows down; a dot keeps pulsing)
    if (hasCounter) {
      // assembled: the counter is there from the first frame and starts counting right after the cut
      const tC = built ? 0.2 : tA + 0.35;
      const lineY = ay + authorH / 2 + qa * 0.45;
      const colW = wide ? rightW : cardW - 2 * pad;
      const ccx = wide ? rightCx : 0;
      // 16:9: the column is narrow — the number alone, bigger, and the words ("na lista de espera") on a line below
      const split = wide && !!cnt && !!cnt.suffix.trim();
      const suffix = split ? cnt!.suffix.trim() : '';
      const sufSize = split ? Math.max(min, Math.min(Math.round(C * 0.95), fitSize(suffix, Math.round(C * 0.95), colW, undefined, BODY_FONT))) : 0;
      const numSize = wide && cnt ? Math.round(C * 1.5) : C;
      const cy = wide ? rightH / 2 - (split ? sufSize * 1.4 : 0) - numSize * 0.75 : lineY + qa * 0.15 + C * 0.75;
      const numText = cnt ? `${cnt.prefix}${cnt.value.toLocaleString('pt-BR', { minimumFractionDigits: cnt.decimals, maximumFractionDigits: cnt.decimals })}${split ? '' : cnt.suffix}` : p.counter.trim();
      // chart.counter gives every digit the width of a "0" (no jitter while counting): measure it the same way
      const cw = Math.min(colW, width(numText.replace(/\d/g, ''), numSize, NAME_FONT) + (numText.match(/\d/g)?.length ?? 0) * width('0', numSize, NAME_FONT));
      const dot = numSize * 0.3;
      const shift = dot * 1.7; // the dot + its gap sit left of the number: the pair stays centered
      const counter = cnt
        ? L.procedural('chart.counter', { name: 'Contador', parent: cardId, x: ccx + shift, y: cy, width: colW - shift * 2, height: numSize * 1.6, ...(built ? {} : { keys: { opacity: move(tC - 0.05, 0.3, 0, 1, E.out) } }),
          // it starts from a plausible ~70% of the final value: "+0 na lista de espera" on screen reads as an empty list (QA R-31)
          params: { from: counterFrom(cnt.value, cnt.decimals), to: cnt.value, decimals: cnt.decimals, prefix: cnt.prefix, suffix: split ? '' : cnt.suffix, separator: '.', decimalMark: ',', size: numSize, weight: 800, font: 'Inter',
            color: p.color, duration: Math.min(1.8, Math.max(0.6, D - tC - 0.6)), delay: tC, pop: false, fit: true } })
        : L.text(numText, { name: 'Contador', parent: cardId, x: ccx + shift, y: cy, size: Math.min(C, fitSize(numText, C, colW - shift * 2, undefined, NAME_FONT)), weight: 800, color: p.color,
          ...(built ? {} : { keys: { opacity: move(tC, 0.4, 0, 1, E.out) } }) });
      layers.push(
        ...(wide
          ? []
          : [L.rect({ name: 'Rodapé · linha', parent: cardId, x: 0, y: lineY, width: cardW - 2 * pad, height: Math.max(2, Q * 0.03), color: p.color, opacity: 0.12,
            ...(built ? {} : { keys: { scaleX: move(tC - 0.2, 0.5, 0, 1, E.out) } }) })]),
        counter,
        L.ellipse({ name: 'Ao vivo', parent: cardId, x: ccx + shift - Math.min(cw, colW - shift * 2) / 2 - dot * 2.2, y: cy, width: dot, height: dot, color: p.accent,
          ...(built ? {} : { keys: { opacity: move(tC, 0.3, 0, 1, E.out) } }), expressions: { scale: expr.oscillate(1.2, 0.22) } }),
        ...(split
          ? [L.text(suffix, { name: 'Contador · texto', parent: cardId, x: ccx, y: cy + numSize * 0.75 + sufSize * 0.8, size: sufSize, weight: 600, color: p.color, opacity: 0.75,
            ...(built ? {} : { keys: { opacity: move(tC + 0.1, 0.4, 0, 0.75, E.out) } }) })]
          : []),
      );
    }
    // proof chip under the card (child of it, so it drifts with it): the live counter is the footer when there is one; without it
    // a seal derived from the rating ("★★★★★ 5,0" — no invented number) pops in as a late secondary beat
    if (!hasCounter) {
      const room = (H - cardH) / 2;
      const cs = Math.min(Math.round(u * 0.042), Math.floor((room * 0.85) / 2.3));
      if (cs >= Math.max(24, min * 0.6)) {
        const label = `${'★'.repeat(n)} ${n.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}`;
        const cw = textSize(label, cs, 1, undefined, NAME_FONT).width + cs * 1.6;
        const tS = built ? 1.9 : tA + 0.9;
        const sy = cardH / 2 + cs * 0.4 + cs * 1.15;
        const pop = { scale: [kf(tS, 0, E.out), kf(tS + 0.24, 1.12, E.inOut), kf(tS + 0.45, 1)], opacity: move(tS, 0.15, 0, 1) };
        layers.push(
          L.rect({ name: 'Selo · fundo', parent: cardId, x: 0, y: sy, width: cw, height: cs * 2.1, radius: cs * 1.05, color: p.accent, keys: pop }),
          L.text(label, { name: 'Selo', parent: cardId, x: 0, y: sy, size: cs, weight: 800, color: p.card, keys: pop }),
        );
      }
    }
    return { placement: 'bottom', layers };
  },
  preview: { duration: 5 },
});

export const TESTIMONIAL_RECIPES = [testimonialRich];
