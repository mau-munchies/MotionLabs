/**
 * Recipes with the v1.1 light, easings and live text by default: a title a sheen sweeps once, a CTA that lands with a
 * back ease and blooms on the click, a word that swaps in place, and a prompt typed with a caret (rich-text highlight).
 */
import { z } from 'zod';
import { uid } from '../../model/project';
import { ease, fx, kf, layer as L, textAnim, type LayerSpec } from '../../sdk';
import { contrast } from '../../styles/color';
import { E, color, fitSize, fitText, minText, move, num, push, text, textSize } from '../helpers';
import { recipe } from '../types';

// ---------- title-sheen ----------
const titleSheen = recipe({
  id: 'title-sheen', name: 'Título com brilho que passa', category: 'texto', tags: ['título', 'brilho', 'sheen', 'luz', 'reflexo', 'premium'], energy: 'calma',
  description: 'O título sobe letra a letra e, quando assenta, uma faixa de luz (sheen) o atravessa uma vez — lançamento, premium, logo-texto.',
  target: 'scene',
  params: z.object({
    text: text('Novo lançamento', 'título'), at: num(0.2, 0, 20, 'início (s)'),
    color: color('#8FA2FF', 'cor do título (a luz soma: em branco puro o brilho não aparece)'), shine: color('#FFFFFF', 'cor da faixa de luz'),
    angle: num(20, -80, 80, 'direção da faixa (graus)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const min = minText(ctx);
    const t = fitText(p.text, Math.round(Math.min(W, H) * 0.13), W * 0.82, min);
    const lines = t.text.split('\n').length;
    const landed = p.at + 0.45 + 0.035 * Math.min(24, p.text.length);
    const notes: string[] = [];
    if (contrast(p.color, '#FFFFFF') < 1.25) notes.push('o título é quase branco: o brilho é luz somada e quase não aparece — use uma cor um pouco mais escura ou colorida');
    return {
      layers: [
        L.text(t.text, { name: 'Título', x: W / 2, y: H / 2, size: t.size, weight: 800, color: p.color, lineHeight: 1.08,
          animate: textAnim.rise({ delay: p.at, stagger: 0.035 }),
          effects: [fx.sheen({ name: 'brilho', at: landed, duration: 0.6 + 0.15 * lines, width: Math.round(t.size * 1.3), intensity: 1.3, color: p.shine, angle: p.angle })],
          keys: { scale: push(landed, ctx.duration - 0.05, 0.04) } }),
      ],
      notes: notes.join('; ') || undefined,
    };
  },
  preview: { duration: 2.6 },
});

// ---------- cta-bounce ----------
const ctaBounce = recipe({
  id: 'cta-bounce', name: 'CTA que quica e acende', category: 'ui', tags: ['cta', 'botão', 'clique', 'bounce', 'back', 'bloom', 'luz', 'chamada'], energy: 'média',
  description: 'O botão entra com overshoot (ease.back) e, no clique, afunda e acende (bloom em luz linear) — a chamada final que pede o toque.',
  target: 'scene',
  params: z.object({
    label: text('Comece agora', 'texto do botão'), click: num(1.3, 0.6, 20, 'quando clica (s)'),
    color: color('#3B6CFF', 'cor do botão'), text: color('#FFFFFF', 'cor do texto'), glow: color('#8FB0FF', 'cor da luz no clique'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const min = minText(ctx);
    const u = Math.min(W, H);
    const size = Math.max(min, Math.min(Math.round(u * 0.065), fitSize(p.label, Math.round(u * 0.065), W * 0.62)));
    const bw = Math.min(W * 0.86, textSize(p.label, size, 1).width + size * 2.6);
    const bh = size * 2.3;
    const id = uid('ly');
    const c = p.click;
    return {
      layers: [
        L.rect({ id, name: 'Botão', x: W / 2, y: H * 0.62, width: bw, height: bh, radius: bh / 2, color: p.color,
          effects: [fx.bloom({ name: 'luz', threshold: 0.08, intensity: 0, radius: Math.round(bh * 1.6), scales: 4, color: p.glow })],
          keys: {
            // lands past full size and comes back (back 2.5 ≈ 25 % overshoot), then the press
            scale: [kf(0, 0, ease.back(2.5)), kf(0.6, 1, E.hold), kf(c, 1, E.out), kf(c + 0.12, 0.92, E.soft), kf(c + 0.45, 1, E.inOut), kf(ctx.duration - 0.05, 1.03)],
            'effects.luz.intensity': [kf(c, 0, E.out), kf(c + 0.15, 2.6, E.inOut), kf(c + 0.9, 1)],
          } }),
        L.text(p.label, { name: 'Botão · texto', parent: id, x: 0, y: 0, size, weight: 700, color: p.text, keys: { opacity: move(0.15, 0.25, 0, 1) } }),
      ],
    };
  },
  preview: { duration: 2.6 },
});

// ---------- word-swap ----------
const wordSwap = recipe({
  id: 'word-swap', name: 'Troca de palavra no lugar', category: 'texto', tags: ['troca', 'palavra', 'swap', 'rotação de palavras', 'título', 'benefícios'], energy: 'média',
  description: 'Uma frase fixa com a palavra de destaque trocando no lugar, letra a letra ("Feito para quem cria → edita → publica") — animador swap, sem camadas empilhadas.',
  target: 'scene',
  params: z.object({
    lead: z.string().max(60).default('Feito para quem').describe('parte fixa (vazio = só a palavra)'),
    words: z.string().min(1).max(120).default('cria|edita|publica').describe('palavras que se revezam, separadas por | (2–5)'),
    at: num(0.2, 0, 20, 'início (s)'), color: color('#F5F1E8', 'cor da frase'), accent: color('#FBC751', 'cor da palavra'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const min = minText(ctx);
    const words = p.words.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 5);
    if (words.length < 2) words.push(words[0] ?? 'nova');
    const lead = p.lead.trim();
    const longest = words.reduce((a, w) => (w.length > a.length ? w : a), '');
    const tall = H > W;
    // one line when it fits; in a tall frame the lead goes above the word
    const oneLine = `${lead} ${longest}`.trim();
    const wide = !tall || textSize(oneLine, Math.round(Math.min(W, H) * 0.1), 1, undefined, { family: 'Inter', weight: 800 }).width < W * 0.84;
    const size = Math.max(min, Math.min(Math.round(Math.min(W, H) * (tall ? 0.12 : 0.1)), fitSize(wide ? oneLine : longest, 400, W * 0.84, undefined, { family: 'Inter', weight: 800 }),
      lead ? fitSize(lead, 400, W * 0.84, undefined, { family: 'Inter', weight: 800 }) : Infinity));
    const font = { family: 'Inter', weight: 800 };
    const leadW = lead ? textSize(`${lead} `, size, 1, undefined, font).width : 0;
    const wordW = textSize(longest, size, 1, undefined, font).width;
    // the whole line (lead + the longest word) is centered; the word is left-aligned after the lead
    const x0 = wide ? W / 2 - (leadW + wordW) / 2 : W / 2 - wordW / 2;
    const yLead = wide ? H / 2 : H / 2 - size * 0.62;
    const yWord = wide ? H / 2 : H / 2 + size * 0.62;
    const swapLen = 0.4 + 0.03 * longest.length;
    const first = p.at + 0.9;
    const gap = Math.max(swapLen + 0.5, (D - first - 0.6) / Math.max(1, words.length - 1));
    const layers: LayerSpec[] = [];
    if (lead)
      layers.push(L.text(lead, { name: 'Frase', x: wide ? x0 + leadW / 2 : W / 2, y: yLead, size, weight: 800, color: p.color, animate: textAnim.words({ delay: p.at }) }));
    // one layer per word: it shows its word, then swaps (letter by letter) into the next one; the next layer takes over
    let t = p.at + 0.15;
    for (let i = 0; i < words.length; i++) {
      const last = i === words.length - 1;
      const swapAt = first + i * gap;
      const end = last ? D : swapAt + swapLen;
      const local = swapAt - t;
      layers.push(L.text(words[i], {
        name: `Palavra ${i + 1}`, x: wide ? x0 + leadW : x0, y: yWord, anchorX: 0, align: 'left', size, weight: 800, color: p.accent, start: t, duration: end - t,
        ...(i === 0
          ? { animate: textAnim.rise({ delay: 0, stagger: 0.03, ...(last ? {} : { swap: { to: words[i + 1], at: local, duration: 0.4, stagger: 0.03 } }) }) }
          : last ? {} : { animate: textAnim.swap(words[i + 1], local, { duration: 0.4, stagger: 0.03 }) }),
        ...(last ? { keys: { scale: push(0, D - t - 0.05, 0.03) } } : {}),
      }));
      t = end;
    }
    return { layers };
  },
  preview: { duration: 4.2 },
});

// ---------- prompt-typing ----------
const promptTyping = recipe({
  id: 'prompt-typing', name: 'Prompt sendo digitado', category: 'ui', tags: ['prompt', 'digitação', 'ia', 'chat', 'busca', 'cursor', 'typing'], energy: 'média',
  description: 'Uma caixa de prompt com borda luminosa; o texto é digitado com cursor (animador typing) e o trecho de destaque sai colorido (texto rico); no fim o botão de enviar pula.',
  target: 'scene',
  params: z.object({
    prompt: z.string().min(1).max(140).default('Crie um vídeo de lançamento para a minha padaria').describe('texto digitado'),
    highlight: z.string().max(60).default('vídeo de lançamento').describe('trecho em destaque (vazio = sem)'),
    cps: num(18, 4, 60, 'letras por segundo'), at: num(0.4, 0, 20, 'início da digitação (s)'),
    box: color('#14161C', 'caixa'), color: color('#F4F6FB', 'texto'), accent: color('#8FA2FF', 'destaque, cursor e borda'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const min = minText(ctx);
    const tall = H > W;
    const bw = tall ? W * 0.88 : Math.min(W * 0.7, H * 1.3);
    const send = Math.round(Math.max(min * 1.6, bw * 0.09));
    const textW = bw - send * 2.1 - bw * 0.08;
    // measured in the highlight's weight (the widest); two big lines read better than one small one
    const font = { family: 'Inter', weight: 800 };
    const want = Math.max(min, Math.round(Math.min(W, H) * 0.058));
    const f = fitText(p.prompt, want, textW, Math.max(min, Math.round(want * 0.85)), font);
    // never wider than the box (last resort: under the minimum size — the lint says so)
    const t = { text: f.text, size: Math.min(f.size, fitSize(f.text, f.size, textW, undefined, font)) };
    const lines = t.text.split('\n').length;
    const bh = Math.max(send * 1.6, t.size * 1.25 * lines + t.size * 1.4);
    const id = uid('ly');
    // the highlight as a rich-text span (the line break, if any, may fall inside it)
    const flat = t.text.replace(/\n/g, ' ');
    const h = p.highlight.trim();
    const i = h ? flat.toLowerCase().indexOf(h.toLowerCase()) : -1;
    const spans = i >= 0
      ? [t.text.slice(0, i), { text: t.text.slice(i, i + h.length), color: p.accent, weight: 800 }, t.text.slice(i + h.length)].filter((s) => (typeof s === 'string' ? s : s.text))
      : [t.text];
    const letters = p.prompt.replace(/\s/g, '').length;
    const done = p.at + (letters - 1) / p.cps;
    const notes = h && i < 0 ? `o destaque "${h}" não está no prompt: o texto saiu sem destaque` : undefined;
    return {
      layers: [
        L.rect({ id, name: 'Caixa do prompt', x: W / 2, y: H / 2, width: bw, height: bh, radius: Math.min(bh / 2, send), color: p.box,
          effects: [fx.edgeGlow({ name: 'borda', color: p.accent, width: Math.round(send * 0.35), intensity: 0.8, inner: 0.15 })],
          keys: { scale: [kf(0, 0.9, ease.back(1.6)), kf(0.5, 1)], opacity: move(0, 0.25, 0, 1), 'effects.borda.intensity': [kf(done, 0.8, E.out), kf(done + 0.3, 1.4, E.inOut), kf(done + 1, 0.8)] } }),
        L.text(spans, { name: 'Prompt', parent: id, x: -bw / 2 + bw * 0.05, y: 0, anchorX: 0, align: 'left', size: t.size, weight: 500, color: p.color, lineHeight: 1.2,
          animate: textAnim.typewriter({ cps: p.cps, delay: p.at, caret: { color: p.accent } }) }),
        L.ellipse({ name: 'Enviar', parent: id, x: bw / 2 - send * 0.95, y: 0, width: send, height: send, color: p.accent,
          keys: { scale: [kf(0, 0, ease.back(2)), kf(0.5, 1, E.hold), kf(done + 0.1, 1, ease.back(2.5)), kf(done + 0.45, 1.18, E.inOut), kf(done + 0.8, 1)] } }),
        L.text('↑', { name: 'Enviar · seta', parent: id, x: bw / 2 - send * 0.95, y: 0, size: Math.round(send * 0.6), weight: 800, color: p.box, keys: { opacity: move(0.3, 0.2, 0, 1) } }),
      ],
      notes,
    };
  },
  preview: { duration: 6 },
});

export const LIVE_RECIPES = [titleSheen, ctaBounce, wordSwap, promptTyping];
