/**
 * Recipes with the v1.1 light, easings and live text by default: a title a sheen sweeps once, a CTA that lands with a
 * back ease and blooms on the click, a word that swaps in place, and a prompt typed with a caret (rich-text highlight).
 */
import { z } from 'zod';
import { uid } from '../../model/project';
import { ease, fx, kf, layer as L, textAnim, type LayerSpec } from '../../sdk';
import { contrast } from '../../styles/color';
import { backOut } from '../../model/easing';
import { RIPPLE_DURATION } from '../../render/geometry';
import { E, blockWidth, color, fitHeadline, fitSize, minText, move, num, push, pushGroup, text, textSize, titleMin, type TextFont } from '../helpers';
import { RecipeRefusal, recipe } from '../types';

/** greedy word wrap at `size`: lines no wider than `maxWidth` (a single word longer than it stays alone on its line) */
function wrap(content: string, size: number, maxWidth: number, font: TextFont): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of content.replace(/\n/g, ' ').split(' ').filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (!cur || textSize(next, size, 1, undefined, font).width <= maxWidth) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------- title-sheen ----------
const titleSheen = recipe({
  id: 'title-sheen', name: 'Título com brilho que passa', category: 'texto', tags: ['título', 'brilho', 'sheen', 'luz', 'reflexo', 'premium'], energy: 'calma',
  description: 'O título sobe letra a letra e, quando assenta, uma faixa de luz (sheen) o atravessa uma vez — lançamento, premium, logo-texto.',
  target: 'scene',
  params: z.object({
    text: text('Novo lançamento', 'título'), at: num(0, 0, 20, 'início (s)'),
    color: color('#8FA2FF', 'cor do título (a luz soma: em branco puro o brilho não aparece)'), shine: color('#FFFFFF', 'cor da faixa de luz'),
    angle: num(20, -80, 80, 'direção da faixa (graus)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const tall = H > W;
    // a headline: ≥ 8% of the frame height (two big lines in 9:16 rather than one small one)
    const t = fitHeadline(p.text, Math.max(titleMin(ctx), Math.round(Math.min(W, H) * 0.13), tall ? Math.round(H * 0.095) : 0), Math.max(blockWidth(ctx), W * 0.82));
    const lines = t.text.split('\n').length;
    const landed = p.at + 0.45 + 0.035 * Math.min(24, p.text.length);
    // the band crosses twice (as it lands, and again before the cut) — wide and bright enough to read as light
    const sweep = 0.45 + 0.12 * lines;
    const again = Math.max(landed + sweep + 0.4, D - sweep - 0.25);
    const progress = [kf(landed, 0, E.inOut), kf(landed + sweep, 1, E.hold),
      ...(again + sweep <= D - 0.05 ? [kf(again, 0, E.inOut), kf(again + sweep, 1)] : [])];
    const notes: string[] = [];
    if (contrast(p.color, '#FFFFFF') < 1.25) notes.push('o título é quase branco: o brilho é luz somada e quase não aparece — use uma cor um pouco mais escura ou colorida');
    return {
      layers: [
        L.text(t.text, { name: 'Título', x: W / 2, y: H / 2, size: t.size, weight: 800, color: p.color, lineHeight: 1.08,
          animate: textAnim.rise({ delay: p.at, stagger: 0.035 }),
          effects: [fx.sheen({ name: 'brilho', width: Math.round(t.size * 2), intensity: 2.2, color: p.shine, angle: p.angle, progress: 0, keys: { progress } })],
          keys: { scale: push(landed, D - 0.05, 0.06) } }),
      ],
      notes: notes.join('; ') || undefined,
    };
  },
  preview: { duration: 3.2 },
});

// ---------- cta-bounce ----------
const ctaBounce = recipe({
  id: 'cta-bounce', name: 'CTA que quica e acende', category: 'ui', tags: ['cta', 'botão', 'clique', 'bounce', 'back', 'bloom', 'luz', 'chamada', 'anúncio mobile'], energy: 'média',
  description: 'O botão entra com overshoot (ease.back) e, no clique, afunda e acende (bloom em luz linear), depois segue pulsando de leve até o fim — a chamada final que pede o toque (tap: um dedo toca o centro no clique).',
  target: 'scene',
  params: z.object({
    label: text('Comece agora', 'texto do botão'), click: num(1.55, 0.6, 20, 'quando clica (s)'),
    color: color('#3B6CFF', 'cor do botão'), text: color('#FFFFFF', 'cor do texto'), glow: color('#8FB0FF', 'cor da luz no clique'),
    keepAlive: z.boolean().default(true).describe('depois do clique o botão segue pulsando de leve (com a luz) até o fim, em vez de parar'),
    tap: z.boolean().default(false).describe('um dedo (cursor de toque; seta em quadro largo) vem e toca o centro do botão no clique'),
    posX: num(0.5, 0, 1, 'centro do botão: posição horizontal (fração da largura)'),
    posY: num(0.62, 0, 1, 'centro do botão: posição vertical (fração da altura)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const min = minText(ctx);
    const tall = H > W;
    // the button takes most of the block width (≈ 80% of a tall frame): label size from the width it must fill
    const em = textSize(p.label, 100, 1, undefined, { family: 'Inter', weight: 700 }).width / 100;
    const target = blockWidth(ctx) * (tall ? 0.95 : W / H < 1.2 ? 0.75 : 0.6);
    const size = Math.max(min, Math.min(Math.round(target / (em + 2.6)), Math.round(H * (tall ? 0.06 : 0.08)), fitSize(p.label, 400, W * 0.78, undefined, { family: 'Inter', weight: 700 })));
    const bw = Math.min(W * 0.9, textSize(p.label, size, 1, undefined, { family: 'Inter', weight: 700 }).width + size * 2.6);
    const bh = size * 2.3;
    const id = uid('ly');
    const c = p.click;
    const D = ctx.duration;
    // keep alive: after the press settles, a gentle pulse (±4% every 0.9 s, the glow breathing with it) until the end —
    // slow enough to read as life, not as a new move (no "main" motion right before the cut)
    const settled = c + 0.45;
    const beats = p.keepAlive ? Math.floor((D - 0.05 - settled) / 0.9) : 0;
    const pulse = Array.from({ length: beats }, (_, i) => [kf(settled + i * 0.9 + 0.45, 1.04, E.inOut), kf(settled + (i + 1) * 0.9, 1, E.inOut)]).flat();
    const glowPulse = Array.from({ length: beats }, (_, i) => [kf(settled + i * 0.9 + 0.45, 1.5, E.inOut), kf(settled + (i + 1) * 0.9, 1, E.inOut)]).flat()
      .filter((k) => k.time > c + 0.9 + 1e-6);
    // where the button sits (QA blind round 2: agents moved every layer by hand to place it under a countdown)
    const bx = W * p.posX;
    const by = H * p.posY;
    // the tap: near the middle of the button (a tap on its edge reads as a miss), arriving just before the press
    const touch = H >= W * 1.2;
    // the tap lands on the button's center and stays there while its ripple plays (the ripple follows the cursor:
    // leaving right after the click dragged it below the button — QA round 3), then the finger goes away (a fingertip
    // resting on the label hid it until the end)
    const tip: [number, number] = [bx, by];
    const f0 = Math.max(0, c - 0.75);
    const finger = p.tap
      ? [L.cursor({ name: 'Toque', size: Math.round(Math.min(W, H) * (touch ? 0.09 : 0.07)), color: '#FFFFFF', start: f0, ...(touch ? { style: 'touch' as const } : {}), smoothing: false,
        points: [{ time: 0, x: tip[0] + W * 0.25, y: tip[1] + H * 0.18 }, { time: c - 0.15 - f0, x: tip[0], y: tip[1] }, { time: c + RIPPLE_DURATION - f0, x: tip[0], y: tip[1] },
          { time: c + RIPPLE_DURATION + 0.35 - f0, x: tip[0] + W * 0.3, y: tip[1] + H * 0.3 }], clicks: [c - f0], duration: Math.min(D, c + RIPPLE_DURATION + 0.4) - f0 })]
      : [];
    // the landing overshoot peaks inside the safe area (QA round 3: a wide button burst past the frame's sides): the
    // back strength is the biggest (up to 3.5) whose peak keeps the button within 90% of the width
    const room = (0.9 * W) / bw;
    const peak = (s: number) => { const f = backOut(s); let m = 0; for (let k = 0; k <= 60; k++) m = Math.max(m, f(k / 60)); return 0.18 + 0.82 * m; };
    let back = 3.5;
    if (peak(back) > room) {
      let lo = 0;
      for (let k = 0; k < 24; k++) { const mid = (lo + back) / 2; if (peak(mid) > room) back = mid; else lo = mid; }
      back = lo;
    }
    return {
      layers: [
        L.rect({ id, name: 'Botão', x: bx, y: by, width: bw, height: bh, radius: bh / 2, color: p.color,
          effects: [fx.bloom({ name: 'luz', threshold: 0.08, intensity: 0, radius: Math.round(bh * 1.6), scales: 4, color: p.glow })],
          keys: {
            // on screen from frame 0 (a pop from 18%), lands well past full size and comes back (back 3.5:
            // ≈ 30% over), then the press sinks and springs back past 1 again
            scale: [kf(0, 0.18, ease.back(back)), kf(0.55, 1, E.hold), kf(c, 1, E.out), kf(c + 0.1, 0.88, ease.back(3)), kf(c + 0.45, 1, E.inOut),
              ...(beats ? pulse : [kf(D - 0.05, 1.04)])],
            'effects.luz.intensity': [kf(c, 0, E.out), kf(c + 0.15, 2.6, E.inOut), kf(c + 0.9, 1, E.inOut), ...glowPulse],
          } }),
        L.text(p.label, { name: 'Botão · texto', parent: id, x: 0, y: 0, size, weight: 700, color: p.text }),
        ...finger,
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
    at: num(0, 0, 20, 'início (s)'), color: color('#F5F1E8', 'cor da frase'), accent: color('#FBC751', 'cor da palavra'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const min = minText(ctx);
    const given = p.words.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 5);
    if (given.length < 2) given.push(given[0] ?? 'nova');
    const lead = p.lead.trim();
    const longest = given.reduce((a, w) => (w.length > a.length ? w : a), '');
    const tall = H > W;
    // a headline (≥ 8% of the height; 13% in wide/square frames); one line when it fits, else the lead above the word
    const font = { family: 'Inter', weight: 800 };
    const want = Math.max(titleMin(ctx), Math.round(H * (tall ? 0.085 : 0.13)));
    const oneLine = `${lead} ${longest}`.trim();
    const wide = textSize(oneLine, want, 1, undefined, font).width < W * 0.84;
    // stacked: the lead may take two lines above the word (big type instead of one shrunk line)
    const leadFit = lead && !wide ? fitHeadline(lead, want, W * 0.86, font) : null;
    const size = Math.max(min, Math.min(want, fitSize(wide ? oneLine : longest, 400, W * 0.84, undefined, font),
      leadFit ? leadFit.size : lead ? fitSize(lead, 400, W * 0.84, undefined, font) : Infinity));
    const leadText = leadFit ? leadFit.text : lead;
    const leadLines = leadText ? leadText.split('\n').length : 0;
    const leadW = lead ? textSize(`${lead} `, size, 1, undefined, font).width : 0;
    const wordW = textSize(longest, size, 1, undefined, font).width;
    // the whole line (lead + the longest word) is centered; the word is left-aligned after the lead. Stacked, the
    // block (lead lines + the word) is centered vertically
    const x0 = wide ? W / 2 - (leadW + wordW) / 2 : W / 2 - wordW / 2;
    const top = H / 2 - (size * 1.1 * (leadLines + 1)) / 2;
    const yLead = wide ? H / 2 : top + (size * 1.1 * leadLines) / 2;
    const yWord = wide ? H / 2 : top + size * 1.1 * leadLines + size * 0.55;
    const swapLen = 0.4 + 0.03 * longest.length;
    const first = p.at + 0.9;
    // as many words as the scene holds: each one readable (gap ≥ swap + 0.5 s) and the last swap done ~0.65 s before
    // the end (3 s with 3 words swapped the last one 0.38 s before the cut: no rest)
    const fits = Math.max(2, 2 + Math.floor((D - 0.65 - swapLen - first) / (swapLen + 0.5)));
    const words = given.slice(0, fits);
    const gap = Math.max(swapLen + 0.5, Math.min((D - first - 0.6) / Math.max(1, words.length - 1), words.length > 2 ? (D - 0.65 - swapLen - first) / (words.length - 2) : Infinity));
    const layers: LayerSpec[] = [];
    if (lead)
      layers.push(L.text(leadText, { name: 'Frase', x: wide ? x0 + leadW / 2 : W / 2, y: yLead, size, weight: 800, lineHeight: 1.1, color: p.color, animate: textAnim.words({ delay: p.at }) }));
    // one layer per word: it shows its word, then swaps (letter by letter) into the next one; the next layer takes over
    let t = p.at + 0.15;
    for (let i = 0; i < words.length; i++) {
      const last = i === words.length - 1;
      // a single swap (2 words) waits for the first word to be read (0.4 s + 0.05 s per letter after its rise) — in a
      // longer run the quick turns read as kinetic type, alone it was a word you could not read
      const swapAt = words.length === 2 ? Math.max(first, Math.min(D - 0.65 - swapLen, p.at + 0.8 + 0.4 + 0.05 * words[0].length)) : first + i * gap;
      const end = last ? D : swapAt + swapLen;
      const local = swapAt - t;
      layers.push(L.text(words[i], {
        name: `Palavra ${i + 1}`, x: wide ? x0 + leadW : x0, y: yWord, anchorX: 0, align: 'left', size, weight: 800, color: p.accent, start: t, duration: end - t,
        ...(i === 0
          ? { animate: textAnim.rise({ delay: 0, stagger: 0.03, ...(last ? {} : { swap: { to: words[i + 1], at: local, duration: 0.4, stagger: 0.03 } }) }) }
          : last ? {} : { animate: textAnim.swap(words[i + 1], local, { duration: 0.4, stagger: 0.03 }) }),
      }));
      t = end;
    }
    // the phrase and its words push in together (a slow zoom between swaps instead of held frames)
    const notes = words.length < given.length ? `word-swap: em ${D.toFixed(1)} s cabem ${words.length} palavras (${given.slice(words.length).join(', ')} ficou de fora): aumente a cena ou use menos palavras` : undefined;
    return { layers: pushGroup(layers, { x: W / 2, y: H / 2, from: p.at + 0.5, to: D - 0.05, amount: 0.08, name: 'Frase' }), notes };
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
    const bw = Math.max(blockWidth(ctx), tall ? W * 0.88 : 0);
    const send = Math.round(Math.max(min * 1.6, bw * 0.09));
    const textW = bw - send * 2.1 - bw * 0.08;
    // measured in the highlight's weight (the widest). Big text wrapped on several lines (up to 4 in a tall frame)
    // reads; one long line shrunk to fit did not (v1.1 review, 9:16)
    const font = { family: 'Inter', weight: 800 };
    const want = Math.max(min, Math.round(H * (tall ? 0.046 : 0.055)));
    const maxLines = tall ? 4 : W / H < 1.2 ? 3 : 2;
    let size = want;
    let wrapped = wrap(p.prompt, size, textW, font);
    while (size > min && (wrapped.length > maxLines || wrapped.some((l) => textSize(l, size, 1, undefined, font).width > textW))) {
      size -= 2;
      wrapped = wrap(p.prompt, size, textW, font);
    }
    // never wider than the box (last resort: under the minimum size — the lint says so)
    const t = { text: wrapped.join('\n'), size: Math.min(size, fitSize(wrapped.join('\n'), size, textW, undefined, font)) };
    const lines = wrapped.length;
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
    // the whole prompt must stay readable (0.4 s + 0.05 s per letter, the lint's reading time) before the end: a short
    // scene types faster (up to 60 letters/s); when even that does not fit, say how long the scene must be
    const read = 0.4 + 0.05 * letters;
    const fastest = (letters - 1) / 60;
    if (fastest + read + 0.1 > ctx.duration)
      throw new RecipeRefusal(`prompt longo demais para ${ctx.duration.toFixed(1)} s: digitar e dar tempo de ler pede ~${Math.ceil(fastest + read + 0.1 + 0.4)} s; aumente a cena ou encurte o prompt`);
    // a start too late for that is moved earlier (said in the notes)
    const at = Math.min(p.at, ctx.duration - read - 0.1 - fastest);
    const room = ctx.duration - read - at - 0.1;
    const cps = Math.min(60, Math.max(p.cps, (letters - 1) / room));
    const done = at + (letters - 1) / cps;
    const notes = [
      ...(h && i < 0 ? [`o destaque "${h}" não está no prompt: o texto saiu sem destaque`] : []),
      ...(at < p.at ? [`a digitação começa em ${at.toFixed(2)} s (não ${p.at} s) para dar tempo de ler o prompt antes do fim`] : []),
      ...(cps > p.cps ? [`digitação acelerada para ${Math.round(cps)} letras/s para dar tempo de ler o prompt em ${ctx.duration.toFixed(1)} s`] : []),
    ].join('; ') || undefined;
    return {
      layers: [
        L.rect({ id, name: 'Caixa do prompt', x: W / 2, y: H / 2, width: bw, height: bh, radius: Math.min(bh / 2, send), color: p.box,
          effects: [fx.edgeGlow({ name: 'borda', color: p.accent, width: Math.round(send * 0.35), intensity: 0.8, inner: 0.15 })],
          // on screen from frame 0; after the pop it keeps a slow push-in (no held frame while the prompt sits there)
          keys: { scale: [kf(0, 0.9, ease.back(1.6)), kf(0.5, 1, E.inOut), ...(ctx.duration - 0.05 > 0.8 ? [kf(ctx.duration - 0.05, 1.07)] : [])],
            'effects.borda.intensity': [kf(done, 0.8, E.out), kf(done + 0.3, 1.4, E.inOut), kf(done + 1, 0.8)] } }),
        L.text(spans, { name: 'Prompt', parent: id, x: -bw / 2 + bw * 0.05, y: 0, anchorX: 0, align: 'left', size: t.size, weight: 500, color: p.color, lineHeight: 1.2,
          animate: textAnim.typewriter({ cps, delay: at, caret: { color: p.accent } }) }),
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
