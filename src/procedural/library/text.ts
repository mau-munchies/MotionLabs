import type { ProceduralModule, ProceduralApi, Ctx } from '../runtime';

interface Word {
  text: string;
  /** start time (s) */
  at: number;
}

/** Words of `text` with their start times: explicit `times`, or spread evenly over [start, start + span]. */
function timedWords(a: ProceduralApi): Word[] {
  const p = a.params;
  const words = String(p.text ?? '').split(/\s+/).filter(Boolean);
  const times: number[] = p.times ?? [];
  const n = words.length;
  return words.map((text, i) => ({ text, at: times[i] ?? p.start + (n > 0 ? (i * p.span) / n : 0) }));
}

interface Placed {
  word: Word;
  index: number;
  x: number;
  y: number;
  w: number;
}

/** Wraps a page of words into centered lines inside maxW, measuring with the current font. */
function layout(ctx: Ctx, page: { word: Word; index: number }[], cx: number, cy: number, maxW: number, lineH: number): Placed[] {
  // a little more than a space: highlighted words grow and Inter's space is narrow at heavy weights
  const space = ctx.measureText(' ').width * 1.3 + parseFloat(String(ctx.font).match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '0') * 0.04;
  const lines: { items: { word: Word; index: number; w: number }[]; width: number }[] = [];
  let cur: { items: { word: Word; index: number; w: number }[]; width: number } = { items: [], width: 0 };
  for (const it of page) {
    const w = ctx.measureText(it.word.text).width;
    const next = cur.items.length ? cur.width + space + w : w;
    if (cur.items.length && next > maxW) {
      lines.push(cur);
      cur = { items: [], width: 0 };
    }
    cur.width = cur.items.length ? cur.width + space + w : w;
    cur.items.push({ ...it, w });
  }
  if (cur.items.length) lines.push(cur);
  const out: Placed[] = [];
  const top = cy - ((lines.length - 1) * lineH) / 2;
  lines.forEach((ln, li) => {
    let x = cx - ln.width / 2;
    for (const it of ln.items) {
      out.push({ word: it.word, index: it.index, x, y: top + li * lineH, w: it.w });
      x += it.w + space;
    }
  });
  return out;
}

/** Social-video captions in five styles (karaoke, pop, box, typewriter, minimal), laid out with real text widths. */
export const captions: ProceduralModule = {
  description: 'Legendas de vídeo social em 5 estilos (karaokê com palavra em destaque, pop por palavra, caixa, máquina de escrever, minimalista), quebradas em páginas.',
  tags: ['texto', 'legenda', 'social', 'fala'],
  params: {
    text: { type: 'string', default: 'Sua legenda aparece aqui, palavra por palavra, no ritmo da fala.', label: 'Texto' },
    style: { type: 'enum', default: 'karaoke', options: ['karaoke', 'pop', 'box', 'typewriter', 'minimal'], label: 'Estilo' },
    perPage: { type: 'number', default: 4, min: 1, max: 20, step: 1, label: 'Palavras por página' },
    start: { type: 'number', default: 0.2, min: 0, max: 600, label: 'Início da fala (s)' },
    span: { type: 'number', default: 3, min: 0.1, max: 600, label: 'Duração da fala (s)' },
    times: { type: 'numbers', default: [], label: 'Início de cada palavra (s, opcional — sincroniza com o áudio)' },
    size: { type: 'number', default: 76, min: 8, max: 400, label: 'Tamanho da fonte' },
    weight: { type: 'number', default: 800, min: 100, max: 900, step: 100, label: 'Peso' },
    font: { type: 'string', default: 'Inter', label: 'Fonte (Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display, DM Serif Display, Unbounded, JetBrains Mono, ou uma importada)' },
    color: { type: 'color', default: '#ffffff', label: 'Cor do texto' },
    highlight: { type: 'color', default: '#FBC751', label: 'Cor do destaque' },
    box: { type: 'color', default: '#14213DE6', label: 'Cor da caixa' },
    shadow: { type: 'boolean', default: true, label: 'Sombra para leitura' },
    uppercase: { type: 'boolean', default: false, label: 'Maiúsculas' },
  },
  draw(ctx, a) {
    const p = a.params;
    const words = timedWords(a).map((w) => (p.uppercase ? { ...w, text: w.text.toUpperCase() } : w));
    if (!words.length) return;
    const per = Math.max(1, Math.round(p.perPage));
    // current word = last one that has started; page = its group
    let cur = -1;
    for (let i = 0; i < words.length; i++) if (a.t >= words[i].at) cur = i;
    if (cur < 0) return;
    const pageIdx = Math.floor(cur / per);
    const first = pageIdx * per;
    const page = words.slice(first, first + per).map((word, k) => ({ word, index: first + k }));
    const pageStart = words[first].at;
    const nextStart = words[first + per]?.at ?? Infinity;
    const lastEnd = p.start + p.span + 0.6;
    ctx.font = `${p.weight} ${p.size}px ${p.font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const lineH = p.size * 1.2;
    const placed = layout(ctx, page, a.w / 2, a.h / 2, a.w * 0.9, lineH);
    // page in/out (minimal + box fade; others snap)
    const fadeIn = a.clamp((a.t - pageStart) / 0.15, 0, 1);
    const fadeOut = a.clamp((Math.min(nextStart, lastEnd) - a.t) / 0.15, 0, 1);
    const pageAlpha = p.style === 'minimal' || p.style === 'box' ? Math.min(fadeIn, fadeOut) : fadeOut;
    if (pageAlpha <= 0) return;
    if (p.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = p.size * 0.18;
      ctx.shadowOffsetY = p.size * 0.05;
    }
    if (p.style === 'box' && placed.length) {
      const pad = p.size * 0.35;
      const x0 = Math.min(...placed.map((q) => q.x)) - pad;
      const x1 = Math.max(...placed.map((q) => q.x + q.w)) + pad;
      const y0 = Math.min(...placed.map((q) => q.y)) - lineH / 2 - pad * 0.4;
      const y1 = Math.max(...placed.map((q) => q.y)) + lineH / 2 + pad * 0.4;
      const pop = a.ease.outBack(a.clamp((a.t - pageStart) / 0.25, 0, 1));
      ctx.save();
      ctx.globalAlpha = pageAlpha;
      ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
      ctx.scale(0.9 + 0.1 * pop, 0.9 + 0.1 * pop);
      ctx.fillStyle = p.box;
      ctx.beginPath();
      ctx.roundRect(-(x1 - x0) / 2, -(y1 - y0) / 2, x1 - x0, y1 - y0, p.size * 0.3);
      ctx.fill();
      ctx.restore();
    }
    for (const q of placed) {
      const started = a.t >= q.word.at;
      const active = q.index === cur;
      let alpha = pageAlpha;
      let scale = 1;
      let text = q.word.text;
      let color = p.color;
      if (p.style === 'karaoke') {
        if (active) {
          color = p.highlight;
          scale = 1 + 0.05 * a.ease.outBack(a.clamp((a.t - q.word.at) / 0.18, 0, 1));
        } else if (!started) alpha *= 0.55;
      } else if (p.style === 'pop') {
        if (!started) continue;
        scale = a.ease.outBack(a.clamp((a.t - q.word.at) / 0.22, 0, 1));
        if (active) color = p.highlight;
      } else if (p.style === 'typewriter') {
        if (!started) continue;
        const next = words[q.index + 1]?.at ?? q.word.at + 0.3;
        const k = a.clamp((a.t - q.word.at) / Math.max(0.05, (next - q.word.at) * 0.8), 0, 1);
        text = text.slice(0, Math.max(1, Math.ceil(text.length * k)));
      } else if (p.style === 'box') {
        if (active) color = p.highlight;
      }
      if (scale <= 0.001) continue;
      ctx.save();
      ctx.globalAlpha = a.clamp(alpha, 0, 1);
      ctx.translate(q.x + q.w / 2, q.y);
      ctx.scale(scale, scale);
      ctx.fillStyle = color;
      ctx.fillText(text, -q.w / 2, 0);
      ctx.restore();
    }
    // typewriter cursor
    if (p.style === 'typewriter') {
      const q = placed.find((x) => x.index === cur);
      if (q && Math.floor(a.t * 2.5) % 2 === 0) {
        ctx.globalAlpha = pageAlpha;
        ctx.fillStyle = p.highlight;
        ctx.fillRect(q.x + q.w + p.size * 0.08, q.y - p.size * 0.42, p.size * 0.08, p.size * 0.84);
      }
    }
  },
};

/** Seamless marquee: the text (with a separator) repeats across the width and scrolls. */
export const ticker: ProceduralModule = {
  description: 'Letreiro (marquee/ticker): o texto se repete com separador e rola sem emenda — faixas de oferta, notícias, avisos.',
  tags: ['texto', 'faixa', 'loop'],
  params: {
    text: { type: 'string', default: 'FRETE GRÁTIS', label: 'Texto' },
    separator: { type: 'string', default: '✦', label: 'Separador' },
    speed: { type: 'number', default: 160, min: -3000, max: 3000, label: 'Velocidade (px/s, negativo = para a direita)' },
    size: { type: 'number', default: 64, min: 8, max: 400, label: 'Tamanho da fonte' },
    weight: { type: 'number', default: 800, min: 100, max: 900, step: 100, label: 'Peso' },
    font: { type: 'string', default: 'Inter', label: 'Fonte (Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display, DM Serif Display, Unbounded, JetBrains Mono, ou uma importada)' },
    color: { type: 'color', default: '#14213D', label: 'Cor do texto' },
    accent: { type: 'color', default: '#FF7A45', label: 'Cor do separador' },
    gap: { type: 'number', default: 0.6, min: 0, max: 5, label: 'Espaço em volta do separador (em tamanhos de fonte)' },
  },
  draw(ctx, a) {
    const p = a.params;
    ctx.font = `${p.weight} ${p.size}px ${p.font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const text = String(p.text || ' ');
    const sep = String(p.separator ?? '');
    const tw = ctx.measureText(text).width;
    const sw = sep ? ctx.measureText(sep).width : 0;
    const gap = p.gap * p.size;
    const period = Math.max(1, tw + sw + 2 * gap);
    const shift = (((a.t * p.speed) % period) + period) % period;
    const y = a.h / 2;
    for (let x = -shift; x < a.w + period; x += period) {
      ctx.fillStyle = p.color;
      ctx.fillText(text, x, y);
      if (sep) {
        ctx.fillStyle = p.accent;
        ctx.fillText(sep, x + tw + gap, y);
      }
    }
  },
};
