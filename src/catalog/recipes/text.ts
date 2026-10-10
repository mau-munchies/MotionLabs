/** Kinetic typography and data recipes (they add layers). */
import { z } from 'zod';
import { easingFn } from '../../model/easing';
import type { Comp, Keyframe } from '../../model/schema';
import { comp, ease, expr, kf, layer as L, textAnim, v, type LayerSpec } from '../../sdk';
import { E, PALETTE, autoSize, color, fitSize, fitText, hex6, minText, move, num, text, textSize, wrapHeadline } from '../helpers';
import { recipe } from '../types';

const weight = z.number().int().min(400).max(800).default(800).describe('peso da fonte (Inter 400–800)');
const yPos = (def = 0.5) => num(def, 0.1, 0.9, 'posição vertical (fração da altura)');
/** size param: 0 = automatic (the design size at 1080, bigger in 9:16 — never under the title size there) */
const sizeP = (design: number, max: number, extra = '') => num(0, 0, max, `tamanho (px; 0 = automático: ${design} px num quadro de 1080, maior no 9:16 para ler no celular${extra})`);

// ---------- counter (shared by "counter" and "stat-counter") ----------
/** Number formatting with Brazilian separators: 12.500,5 */
function fmtNumber(n: number, decimals: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/**
 * A precomp with one text layer per step (the number eases out like a slot machine settling), then the final
 * value held. Text content cannot be keyframed, so each value is its own short layer inside the comp.
 */
export function counterComp(o: {
  from: number; to: number; duration: number; hold: number; fps: number; size: number; color: string; weight: number;
  prefix: string; suffix: string; decimals: number;
}): { comp: Comp; width: number; height: number } {
  const steps = Math.max(2, Math.min(40, Math.round(o.duration * o.fps * 0.6)));
  const longest = [o.from, o.to].map((n) => `${o.prefix}${fmtNumber(n, o.decimals)}${o.suffix}`).sort((a, b) => b.length - a.length)[0];
  const width = Math.ceil(textSize(longest, o.size, 1).width + o.size);
  const height = Math.ceil(o.size * 1.4);
  const ease = (p: number) => 1 - Math.pow(1 - p, 3); // values settle like expoOut
  const layers: LayerSpec[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const value = o.from + (o.to - o.from) * ease(p);
    const last = i === steps;
    layers.push(
      L.text(`${o.prefix}${fmtNumber(value, o.decimals)}${o.suffix}`, {
        name: last ? 'valor final' : `passo ${i}`, x: width / 2, y: height / 2, size: o.size, weight: o.weight, color: o.color,
        start: p * o.duration, duration: last ? o.hold : o.duration / steps,
      }),
    );
  }
  return { comp: comp('Contador', { width, height, duration: o.duration + o.hold }, layers), width, height };
}

// ---------- text ----------
const riseLetters = recipe({
  id: 'text-rise-letters', name: 'Título letra a letra', category: 'texto', tags: ['título', 'letras', 'máscara', 'cinético', 'clássico'], energy: 'média',
  description: 'Cada letra sobe de dentro da linha com stagger curto — o título cinético padrão, com saída opcional.',
  target: 'scene',
  params: z.object({
    text: text('Movimento', 'texto (\\n quebra linha)'), size: sizeP(150, 320, '; reduz sozinho para caber'), weight,
    color: color(PALETTE.paper, 'cor do texto'), y: yPos(), stagger: num(0.035, 0.015, 0.08, 'intervalo entre letras (s)'),
    exit: z.boolean().default(false).describe('sai para cima no fim'),
  }),
  apply: (p, ctx) => {
    // 0 = the design size for the frame; a tall frame breaks a long title into lines before shrinking it
    const t = wrapHeadline(p.text, autoSize(ctx, p.size, 150), ctx.width * 0.84, ctx.height > ctx.width, { family: 'Inter', weight: p.weight });
    return {
      layers: [L.text(t.text, {
        name: `Título · ${p.text.split('\n')[0].slice(0, 20)}`, x: ctx.width / 2, y: ctx.height * p.y, size: t.size, fit: { width: Math.round(ctx.width * 0.84) },
        weight: p.weight, color: p.color, animate: textAnim.rise({ stagger: p.stagger, out: p.exit ? textAnim.exitUp() : null }),
      })],
    };
  },
  preview: { duration: 2.4 },
});

const wordByWord = recipe({
  id: 'text-word-by-word', name: 'Palavra a palavra', category: 'texto', tags: ['frase', 'palavras', 'legenda', 'narrativa'], energy: 'calma',
  description: 'As palavras sobem uma a uma no ritmo da fala — para frases, promessas e legendas de impacto.',
  target: 'scene',
  params: z.object({
    text: text('Feito para quem\ncria todo dia', 'frase (\\n quebra linha)'), size: sizeP(96, 200), weight,
    color: color(PALETTE.paper, 'cor'), y: yPos(), stagger: num(0.09, 0.05, 0.2, 'intervalo entre palavras (s)'),
  }),
  apply: (p, ctx) => {
    const t = wrapHeadline(p.text, autoSize(ctx, p.size, 96), ctx.width * 0.86, ctx.height > ctx.width, { family: 'Inter', weight: p.weight });
    return {
      layers: [L.text(t.text, {
        name: 'Frase', x: ctx.width / 2, y: ctx.height * p.y, size: t.size, fit: { width: Math.round(ctx.width * 0.86) }, weight: p.weight, color: p.color,
        lineHeight: 1.15, animate: textAnim.words({ stagger: p.stagger }),
      })],
    };
  },
  preview: { duration: 3 },
});

const typewriter = recipe({
  id: 'typewriter-cursor', name: 'Máquina de escrever com cursor', category: 'texto', tags: ['digitação', 'cursor', 'terminal', 'busca', 'tech'], energy: 'calma',
  description: 'Letras aparecem em ritmo de digitação com um cursor que acompanha e pisca no fim — buscas, prompts e terminais.',
  target: 'scene',
  params: z.object({
    text: text('como fazer um vídeo?', 'texto (no 9:16 quebra em linhas se for longo)'), size: sizeP(72, 140), color: color(PALETTE.paper, 'cor'),
    cursor: color(PALETTE.accent, 'cor do cursor'), y: yPos(), speed: num(0.06, 0.03, 0.15, 'segundos por letra'), delay: num(0.3, 0, 2, 'espera antes de digitar (s)'),
  }),
  apply: (p, ctx) => {
    const content = p.text.replace(/\n/g, ' ');
    // Courier New: every glyph is 0.6 em wide, so the cursor can follow exactly. 0 = the design size for the frame; a
    // tall frame breaks a long line into lines (big) instead of one shrunk line — the cursor goes down with them
    const cw = 0.6;
    const t = wrapHeadline(content, autoSize(ctx, p.size, 72), ctx.width * 0.84, ctx.height > ctx.width, undefined, cw);
    const size = t.size;
    const lines = t.text.split('\n');
    const lh = size * 1.2;
    const longest = Math.max(...lines.map((l) => l.length));
    const left = (ctx.width - longest * size * cw) / 2;
    const y = ctx.height * p.y;
    const y0 = y - ((lines.length - 1) / 2) * lh;
    // cursor x (and line) after each visible letter, at the moment that letter appears
    const xs: Keyframe[] = [kf(0, left, ease.hold)];
    const ys: Keyframe[] = [kf(0, y0, ease.hold)];
    let rank = 0;
    lines.forEach((ln, li) => {
      [...ln].forEach((ch, i) => {
        if (!ch.trim()) return;
        const at = p.delay + rank * p.speed + 0.01;
        xs.push(kf(at, left + (i + 1) * size * cw, ease.hold));
        if (li > 0 && ys[ys.length - 1].value !== y0 + li * lh) ys.push(kf(at, y0 + li * lh, ease.hold));
        rank++;
      });
    });
    const typed = p.delay + rank * p.speed + 0.01;
    const textLayer = L.text(t.text, {
      name: 'Digitação', x: left, y, anchorX: 0, align: 'left', size, weight: 700, font: 'Courier New', color: p.color, lineHeight: 1.2,
      animate: textAnim.typewriter({ delay: p.delay, stagger: p.speed }),
    });
    const cursor = L.rect({
      name: 'Cursor', x: left, y: y0, anchorX: 0, width: Math.max(4, size * 0.08), height: size * 1.05, color: p.cursor,
      keys: { x: xs, ...(ys.length > 1 ? { y: ys } : {}), opacity: [kf(typed, 1, ease.hold), kf(typed + 0.45, 0, ease.hold), kf(typed + 0.9, 1)] },
      expressions: { opacity: expr.loop('cycle') },
    });
    return { layers: [textLayer, cursor] };
  },
  preview: { duration: 3 },
});

const kineticStack = recipe({
  id: 'kinetic-stack', name: 'Pilha cinética', category: 'texto', tags: ['manchete', 'pilha', 'palavras', 'impacto', 'reels'], energy: 'intensa',
  description: 'Linhas empilhadas que entram em cascata, cada uma do tamanho máximo da largura — manchete de reels.',
  target: 'scene',
  params: z.object({
    lines: text('FAÇA\nMAIS COM\nMENOS', 'linhas (\\n separa)'), color: color(PALETTE.paper, 'cor'), accent: color(PALETTE.accent, 'cor da linha de destaque'),
    highlight: z.number().int().min(0).max(9).default(2).describe('linha destacada (0 = primeira)'), gap: num(0.12, 0.06, 0.3, 'intervalo entre linhas (s)'),
  }),
  apply: (p, ctx) => {
    const lines = p.lines.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
    const sizes = lines.map((l) => Math.min(ctx.height * 0.16, fitSize(l, 400, ctx.width * 0.86)));
    const lh = 1.02;
    const total = sizes.reduce((s, x) => s + x * lh, 0);
    let y = ctx.height / 2 - total / 2;
    const layers = lines.map((line, i) => {
      const h = sizes[i] * lh;
      const cy = y + h / 2;
      y += h;
      return L.text(line, {
        name: `Linha ${i + 1}`, x: ctx.width / 2, y: cy, size: sizes[i], weight: 800, lineHeight: 1, color: i === p.highlight ? p.accent : p.color,
        start: i * p.gap, animate: textAnim.rise({ stagger: 0.025, duration: 0.5 }),
      });
    });
    return { layers };
  },
  preview: { duration: 2.6 },
});

const counter = recipe({
  id: 'counter', name: 'Contador numérico', category: 'texto', tags: ['número', 'contador', 'estatística', 'preço', 'dados'], energy: 'média',
  description: 'Um número que corre até o valor final e assenta (desacelera no fim) — preços, métricas e marcos.',
  target: 'scene',
  params: z.object({
    from: num(0, -1e9, 1e9, 'valor inicial'), to: num(12500, -1e9, 1e9, 'valor final'), decimals: z.number().int().min(0).max(3).default(0).describe('casas decimais'),
    prefix: z.string().max(8).default('').describe('prefixo (ex.: R$ )'), suffix: z.string().max(8).default('').describe('sufixo (ex.: %, +)'),
    duration: num(1.4, 0.6, 3, 'tempo de contagem (s)'), size: num(180, 60, 360, 'tamanho (px)'), color: color(PALETTE.paper, 'cor'), y: yPos(),
  }),
  apply: (p, ctx) => {
    const c = counterComp({ ...p, hold: Math.max(1, ctx.duration), fps: ctx.fps, weight: 800 });
    const scale = Math.min(1, (ctx.width * 0.9) / c.width);
    return {
      comps: [c.comp],
      layers: [L.comp(c.comp, { name: 'Contador', x: ctx.width / 2, y: ctx.height * p.y, loop: false, scale,
        keys: { opacity: move(0, 0.2, 0, 1), y: move(0, 0.5, ctx.height * p.y + 40, ctx.height * p.y) } })],
    };
  },
  preview: { duration: 2.6 },
});

const highlightSweep = recipe({
  id: 'highlight-sweep', name: 'Marca-texto', category: 'texto', tags: ['destaque', 'marca-texto', 'sublinhado', 'ênfase'], energy: 'média',
  description: 'Uma faixa de marca-texto corre por trás da palavra-chave logo depois que ela entra — ênfase sem gritar.',
  target: 'scene',
  params: z.object({
    text: text('sem esforço', 'palavra ou frase curta (uma linha)'), size: sizeP(130, 260), weight,
    color: color(PALETTE.paper, 'cor do texto'), marker: color(PALETTE.accent, 'cor do marca-texto'), y: yPos(), delay: num(0.45, 0.2, 1.5, 'atraso do marca-texto (s)'),
  }),
  apply: (p, ctx) => {
    const content = p.text.replace(/\n/g, ' ');
    const font = { family: 'Inter', weight: p.weight };
    // a tall frame breaks a long phrase into lines (big) instead of one shrunk line; one marker under each line
    const t = wrapHeadline(content, autoSize(ctx, p.size, 130), ctx.width * 0.8, ctx.height > ctx.width, font);
    const size = t.size;
    const lines = t.text.split('\n');
    const lh = size * 1.1;
    const y = ctx.height * p.y;
    const markers = lines.map((line, i) => {
      const w = textSize(line, size, 1, undefined, font).width * 1.08 + size * 0.3;
      const ly = y + (i - (lines.length - 1) / 2) * lh;
      const at = p.delay + i * 0.35; // the stroke continues on the next line
      return L.rect({
        name: lines.length > 1 ? `Marca-texto ${i + 1}` : 'Marca-texto', x: ctx.width / 2 - w / 2, y: ly + size * 0.22, anchorX: 0, width: w, height: size * 0.42, radius: size * 0.08,
        color: p.marker, opacity: 0.85, keys: { scaleX: move(at, 0.55, 0, 1, E.out), opacity: move(at, 0.08, 0, 0.85) },
      });
    });
    const word = L.text(t.text, { name: 'Destaque', x: ctx.width / 2, y, size, weight: p.weight, color: p.color, lineHeight: 1.1,
      animate: textAnim.rise({ stagger: 0.02, duration: 0.5 }) });
    return { layers: [...markers, word] };
  },
  preview: { duration: 2.4 },
});

// ---------- data ----------
const parseValues = (s: string) => s.split(/[,;\s]+/).map(Number).filter((n) => Number.isFinite(n)).slice(0, 12);
const valuesParam = (def: string) => z.string().regex(/^\s*-?\d+(\.\d+)?(\s*[,;\s]\s*-?\d+(\.\d+)?)*\s*$/, 'números separados por vírgula').default(def).describe('valores separados por vírgula');

const barGrow = recipe({
  id: 'bar-grow', name: 'Barras crescendo', category: 'dados', tags: ['gráfico', 'barras', 'dados', 'comparação', 'crescimento'], energy: 'média',
  description: 'Barras nascem da linha de base em sequência e a maior ganha a cor de destaque — comparação instantânea.',
  target: 'scene',
  params: z.object({
    values: valuesParam('35, 55, 48, 80, 100'), color: color(PALETTE.muted, 'cor das barras'), accent: color(PALETTE.accent, 'cor da maior barra'),
    width: num(0.78, 0.4, 0.92, 'largura do gráfico (fração)'), height: num(0.32, 0.15, 0.6, 'altura do gráfico (fração)'), y: yPos(0.62),
    counter: z.boolean().default(true).describe('rótulo do valor da maior barra contando de 0 ao valor final junto com o crescimento dela (mesmo início, duração e easing) — mostra o número de `values` como está, então os valores têm de ser os da peça (o mesmo número do título/app); barras só ilustrativas ou número já em outro lugar = false'),
    prefix: z.string().max(8).default('').describe('antes do número do rótulo (ex.: R$ )'), suffix: z.string().max(8).default('').describe('depois do número do rótulo (ex.: %, mil)'),
  }),
  apply: (p, ctx) => {
    const vals = parseValues(p.values);
    const max = Math.max(...vals.map(Math.abs), 1);
    const W = ctx.width * p.width;
    const H = ctx.height * p.height;
    const base = ctx.height * p.y + H / 2;
    const slot = W / vals.length;
    const bw = slot * 0.62;
    const x0 = ctx.width / 2 - W / 2;
    const top = vals.indexOf(Math.max(...vals));
    const axis = L.vector([v.lineDraw([[0, 0], [W, 0]], { name: 'eixo', width: 4, color: p.color, duration: 0.5 })], {
      name: 'Eixo', x: x0, y: base + 2, opacity: 0.6 });
    // the highlighted bar breathes after it settles (scaleY 1 -> 1.03, anchored on the base) until a second before the end
    // (final-hold keeps ~1 s still); the counter label follows its top
    const SB = 1.03;
    const topEnd = 0.25 + top * 0.08 + 0.6;
    const breathe: Keyframe[] = [];
    for (let t = topEnd; t + 1.2 <= ctx.duration - 1.0 + 1e-6; t += 1.2) breathe.push(kf(t + 0.6, SB, E.inOut), kf(t + 1.2, 1, E.inOut));
    const bars = vals.map((val, i) =>
      L.rect({
        name: `Barra ${i + 1}`, x: x0 + slot * (i + 0.5), y: base, anchorY: 1, width: bw, height: Math.max(2, (Math.abs(val) / max) * H), radius: Math.min(16, bw * 0.18),
        color: i === top ? p.accent : p.color, keys: { scaleY: [...move(0.25 + i * 0.08, 0.6, 0, 1, E.out), ...(i === top ? breathe : [])] },
      }),
    );
    // the number counts with the biggest bar: same start (0.25 + i × 0.08), same 0.6 s and the same easing (expoOut, the
    // counter's own) — blind round 4: "o número do gráfico nunca conta"
    const maxV = vals[top];
    const layers = [axis, ...bars];
    if (p.counter && maxV > 0) {
      const dec = Number.isInteger(maxV) ? 0 : 1;
      const chars = `${p.prefix}${maxV.toFixed(dec)}${p.suffix}`.length + Math.floor(maxV.toFixed(0).length / 3);
      const size = Math.max(minText(ctx), Math.round(Math.min(ctx.height * 0.05, (slot * 1.5) / (chars * 0.62 + 0.4))));
      const barH = (maxV / max) * H;
      layers.push(L.procedural('chart.counter', {
        name: 'Valor da maior barra', x: x0 + slot * (top + 0.5), y: base - barH - size * 1.05, width: Math.min(ctx.width * 0.9, size * (chars * 0.64 + 1)), height: size * 1.6,
        params: { from: 0, to: maxV, decimals: dec, prefix: p.prefix, suffix: p.suffix, separator: '.', decimalMark: ',', size, weight: 800, font: 'Inter', color: p.accent,
          duration: 0.6, delay: 0.25 + top * 0.08, pop: false, fit: true },
        keys: {
          opacity: move(0.25 + top * 0.08, 0.1, 0, 1, E.out),
          ...(breathe.length ? { y: [kf(topEnd, base - barH - size * 1.05), ...breathe.map((k) => kf(k.time, base - barH * Number(k.value) - size * 1.05, E.inOut))] } : {}),
        } }));
    }
    return { layers };
  },
  preview: { duration: 2.4 },
});

const lineChart = recipe({
  id: 'line-draw-chart', name: 'Gráfico de linha desenhado', category: 'dados', tags: ['gráfico', 'linha', 'tendência', 'dados', 'crescimento'], energy: 'calma',
  description: 'A linha da tendência se desenha da esquerda para a direita, pontos acendem quando ela passa e a área ganha cor.',
  target: 'scene',
  params: z.object({
    values: valuesParam('20, 34, 30, 52, 47, 70, 92'), color: color(PALETTE.accent, 'cor da linha'), duration: num(1.4, 0.8, 3, 'tempo de desenho (s)'),
    width: num(0.8, 0.4, 0.92, 'largura (fração)'), height: num(0.3, 0.15, 0.6, 'altura (fração)'), y: yPos(0.55),
  }),
  apply: (p, ctx) => {
    const vals = parseValues(p.values);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const W = ctx.width * p.width;
    const H = ctx.height * p.height;
    const pts = vals.map((val, i): [number, number] => [(i / Math.max(1, vals.length - 1) - 0.5) * W, (0.5 - (val - lo) / (hi - lo || 1)) * H]);
    const cx = ctx.width / 2;
    const cy = ctx.height * p.y;
    const t0 = 0.2;
    const area = L.vector([
      v.path([...pts, [W / 2, H / 2 + 4], [-W / 2, H / 2 + 4]], { name: 'area', closed: true }),
      v.fill(v.linearGradient([hex6(p.color), `${hex6(p.color)}00`], { x1: 0, y1: -H / 2, x2: 0, y2: H / 2 }), { name: 'fill' }),
    ], { name: 'Área', x: cx, y: cy, opacity: 0, keys: { opacity: move(t0 + p.duration * 0.7, 0.6, 0, 0.35, E.out) } });
    const line = L.vector([v.lineDraw(pts, { name: 'linha', width: 10, color: p.color, at: t0, duration: p.duration, easing: E.inOut })], {
      name: 'Linha', x: cx, y: cy });
    // each dot lights up when the (eased) trim reaches its share of the polyline length
    const seg = pts.slice(1).map(([x, y], i) => Math.hypot(x - pts[i][0], y - pts[i][1]));
    const total = seg.reduce((s, l) => s + l, 0) || 1;
    const ease = easingFn(E.inOut);
    const reach = (f: number) => {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 30; k++) (ease((lo + hi) / 2) < f ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2));
      return hi;
    };
    let acc = 0;
    const dots = pts.map(([x, y], i) => {
      if (i) acc += seg[i - 1];
      return L.ellipse({ name: `Ponto ${i + 1}`, x: cx + x, y: cy + y, width: 26, height: 26, color: PALETTE.paper, stroke: p.color, strokeWidth: 6,
        keys: { scale: move(t0 + p.duration * reach(acc / total), 0.35, 0, 1, E.out) } });
    });
    return { layers: [area, line, ...dots] };
  },
  preview: { duration: 2.8 },
});

const ringProgress = recipe({
  id: 'ring-progress', name: 'Anel de progresso', category: 'dados', tags: ['progresso', 'porcentagem', 'anel', 'meta', 'dados'], energy: 'calma',
  description: 'Um anel se completa até a porcentagem enquanto o número aparece no centro — metas, progresso, satisfação.',
  target: 'scene',
  params: z.object({
    percent: num(78, 1, 100, 'porcentagem'), label: z.string().max(40).default('de satisfação').describe('legenda abaixo (pode ficar vazia)'),
    color: color(PALETTE.accent, 'cor do anel'), text: color(PALETTE.paper, 'cor do texto'), radius: num(0.26, 0.12, 0.42, 'raio (fração da largura)'), y: yPos(0.48),
  }),
  apply: (p, ctx) => {
    const r = ctx.width * p.radius;
    const cx = ctx.width / 2;
    const cy = ctx.height * p.y;
    const ring = L.vector([
      v.group('trilho', [v.circle(r, { name: 'circle' }), v.stroke(p.color, r * 0.14, { name: 'stroke', opacity: 0.18 })]),
      v.ring(r, { name: 'progresso', width: r * 0.14, color: p.color, progress: p.percent, draw: { at: 0.2, duration: 1.2, easing: E.inOut } }),
    ], { name: 'Anel', x: cx, y: cy });
    const pct = L.text(`${Math.round(p.percent)}%`, { name: 'Porcentagem', x: cx, y: cy, size: r * 0.62, weight: 800, color: p.text,
      keys: { scale: move(0.55, 0.6, 0.85, 1, E.out), opacity: move(0.55, 0.35, 0, 1, E.out) } });
    const layers: LayerSpec[] = [ring, pct];
    if (p.label.trim())
      layers.push(L.text(p.label, { name: 'Legenda', x: cx, y: cy + r + r * 0.36, size: Math.max(minText(ctx), fitSize(p.label, Math.max(minText(ctx), r * 0.22), ctx.width * 0.86)), weight: 500, color: p.text,
        keys: { opacity: move(0.8, 0.5, 0, 0.85, E.out), y: move(0.8, 0.5, cy + r * 1.36 + 20, cy + r * 1.36, E.out) } }));
    return { layers };
  },
  preview: { duration: 2.6 },
});

const statCounter = recipe({
  id: 'stat-counter', name: 'Estatística em destaque', category: 'dados', tags: ['número', 'estatística', 'métrica', 'contador', 'prova social'], energy: 'média',
  description: 'Número grande que conta até o valor, com legenda e um traço de destaque que cresce embaixo — prova social.',
  target: 'scene',
  params: z.object({
    to: num(98, -1e9, 1e9, 'valor final'), prefix: z.string().max(8).default('+').describe('prefixo'), suffix: z.string().max(8).default('%').describe('sufixo'),
    decimals: z.number().int().min(0).max(3).default(0).describe('casas decimais'), label: text('dos clientes recomendam', 'legenda'),
    color: color(PALETTE.paper, 'cor do número'), accent: color(PALETTE.accent, 'cor do traço'), y: yPos(0.45),
  }),
  apply: (p, ctx) => {
    const size = Math.round(ctx.width * 0.22);
    const c = counterComp({ from: 0, to: p.to, duration: 1.3, hold: Math.max(1, ctx.duration), fps: ctx.fps, size, color: p.color, weight: 800,
      prefix: p.prefix, suffix: p.suffix, decimals: p.decimals });
    const scale = Math.min(1, (ctx.width * 0.9) / c.width);
    const cy = ctx.height * p.y;
    const lineW = ctx.width * 0.28;
    const labelSize = Math.max(minText(ctx), Math.round(ctx.width * 0.055));
    const label = fitText(p.label, labelSize, ctx.width * 0.86, minText(ctx));
    const labelY = cy + size * 0.75 + labelSize * 0.8 + (label.text.split('\n').length * label.size * 1.15) / 2;
    return {
      comps: [c.comp],
      layers: [
        L.comp(c.comp, { name: 'Número', x: ctx.width / 2, y: cy, loop: false, scale, keys: { opacity: move(0, 0.2, 0, 1) } }),
        L.rect({ name: 'Traço', x: ctx.width / 2, y: cy + size * 0.75, width: lineW, height: 10, radius: 5, color: p.accent,
          keys: { scaleX: move(0.5, 0.6, 0, 1, E.out) } }),
        L.text(label.text, { name: 'Legenda', x: ctx.width / 2, y: labelY, size: label.size, weight: 500, lineHeight: 1.15,
          color: p.color, keys: { opacity: move(0.7, 0.5, 0, 0.9, E.out), y: move(0.7, 0.5, labelY + 24, labelY, E.out) } }),
      ],
    };
  },
  preview: { duration: 2.8 },
});

export const TEXT_RECIPES = [riseLetters, wordByWord, typewriter, kineticStack, counter, highlightSweep];
export const DATA_RECIPES = [barGrow, lineChart, ringProgress, statCounter];
