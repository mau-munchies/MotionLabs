import type { VectorItem } from '../../model/schema';
import { fromPoints, type BezierPath, type Vec2 } from '../../vector';
import type { ProceduralModule } from '../runtime';
import { arcPath, ellipse, fill, group, path, stroke, trim } from './util';

/**
 * Layout shared by the bars and their labels. Values may be negative (bars grow down from a zero line); `max`
 * below the data clamps the bars (the value text keeps the real number). Room for values/labels only when shown.
 */
function barLayoutCore(a: Parameters<NonNullable<ProceduralModule['generate']>>[0], legend: number) {
  const p = a.params;
  const vals: number[] = (p.values as number[]).filter((v) => Number.isFinite(v));
  const labels = String(p.labels ?? '').split('|').map((s: string) => s.trim());
  const hasLabels = labels.some(Boolean);
  const slot = a.w / Math.max(1, vals.length);
  const fs = p.fontSize > 0 ? p.fontSize : Math.max(12, Math.min(slot * 0.3, a.h * 0.07));
  const hasNeg = vals.some((v) => v < 0);
  // the end pill and the baseline note: labelSize when set, else the value text's size (pill) and 0.8 of it (note)
  // (capped: the pill is at most a quarter of the chart's height — a giant labelSize would cover the bars)
  const cap = (a.h * 0.25) / 1.6;
  // auto pill: at least 9% of the chart's height — the end label is a headline, not a footnote (QA: small in 9:16)
  const pillFs = Math.min(cap, p.labelSize > 0 ? p.labelSize : Math.max(fs, a.h * 0.09));
  const noteFs = Math.min(cap, p.labelSize > 0 ? p.labelSize : fs * 0.8);
  // room on top for the values and (only when there is one) the end pill: its height plus the gap over the bar
  const top = (p.showValues ? fs * 1.5 : 0) + (String(p.endLabel ?? '').trim() ? pillFs * 1.6 + fs * 0.4 : 0);
  // from the bottom up: the label rows, then (with negative bars) a band for their values, then the chart
  const labelSpace = hasLabels ? fs * (p.labelLines > 1 ? 2.9 : 1.7) : 0;
  const negSpace = p.showValues && hasNeg ? fs * 1.5 : 0;
  // (and under everything, when the reference label found no place by its line: the legend row)
  const bottom = labelSpace + negSpace + legend;
  const hi = p.max > 0 ? p.max : Math.max(0, ...vals);
  const lo = Math.min(0, ...vals);
  const range = Math.max(1e-9, hi - lo);
  // with values shown, leave room on top for the outBack overshoot (~10%) so the tallest value stays inside the box
  const avail = Math.max(1, a.h - top - bottom);
  const chartH = avail / (p.showValues ? 1.1 : 1);
  const zeroY = top + (avail - chartH) + (hi / range) * chartH;
  return {
    vals, labels, hasLabels, slot, fs, pillFs, noteFs, top, bottom, chartH, zeroY,
    /** height of the legend row at the bottom (0 = the reference label sits by its line) */
    legend,
    /** y where the label rows start */
    base: a.h - legend - labelSpace,
    bw: slot * (1 - p.gap),
    /** signed bar length in px at full growth, clamped to the chart (a max below the data does not overflow) */
    extent: (v: number) => (v >= 0 ? Math.min(v, hi) : Math.max(v, lo)) / range * chartH,
    progress: (i: number) => a.stagger(i, p.stagger, p.grow, a.ease.outBack, p.delay),
    /** when the last bar has finished growing */
    barsEnd: p.delay + Math.max(0, vals.length - 1) * p.stagger + p.grow,
  };
}

/**
 * The layout, plus room for the reference label when it has no free place by its line (bars, values, labels and the
 * end pill all around it — "antes da Pauta" under a chart of tall bars): a legend row under the chart (dashed swatch +
 * label), the bars a little shorter. Decided here, with estimated text widths, so the bars (generate) leave the room.
 */
function barLayout(a: Parameters<NonNullable<ProceduralModule['generate']>>[0]) {
  const L = barLayoutCore(a, 0);
  const text = String(a.params.baselineLabel ?? '').trim();
  if (!a.params.baseline || !text || !L.vals.length || baselineSpot(a, L, estimate, text).free) return L;
  return barLayoutCore(a, L.noteFs * 1.9);
}

/** text width: the canvas while drawing, an estimate in the layout (generate has no canvas) */
type Measure = (text: string, weight: number, size: number) => number;
const estimate: Measure = (t, weight, size) => t.length * size * (weight >= 700 ? 0.62 : 0.57);
const measureWith = (ctx: Ctx2D, font: string): Measure => (t, weight, size) => {
  ctx.font = `${weight} ${size}px "${font}"`;
  return ctx.measureText(t).width;
};

/** pt-BR number with a fixed number of decimals: thousands separator and decimal mark. */
export function formatValue(v: number, dec: number, sep: string, mark: string): string {
  const [int, frac] = Math.abs(v).toFixed(dec).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const neg = v < 0 && Number(Math.abs(v).toFixed(dec)) !== 0;
  return `${neg ? '−' : ''}${grouped}${frac ? mark + frac : ''}`;
}

/**
 * decimals −1 = automatic, decided by the DATA value (the counting value is fractional mid-animation): the fewest
 * decimals, up to 2, that show it exactly — 3 → "3", 1.5 → "1,5" (not "1,50"), 1.25 → "1,25", 1.333 → "1,33".
 */
export const decimalsFor = (data: number, decimals: number) => {
  if (decimals >= 0) return Math.round(decimals);
  for (let d = 0; d < 2; d++) if (Math.abs(Math.round(data * 10 ** d) - data * 10 ** d) < 1e-6) return d;
  return 2;
};

/** A label that fits `maxW`: kept, wrapped on words into `lines` lines, or cut with "…". */
function fitLabel(ctx: Ctx2D, text: string, maxW: number, lines: number): string[] {
  if (ctx.measureText(text).width <= maxW) return [text];
  const out: string[] = [];
  const words = text.split(/\s+/);
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  const kept = out.slice(0, Math.max(1, lines));
  if (out.length > kept.length || kept.some((l) => ctx.measureText(l).width > maxW)) {
    // the last kept line carries the rest and is cut to fit
    let last = out.slice(kept.length - 1).join(' ');
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    kept[kept.length - 1] = `${last.trimEnd()}…`;
  }
  return kept;
}

type Ctx2D = Parameters<NonNullable<ProceduralModule['draw']>>[0];

/** Bar chart that grows in with a stagger — vector items (rounded rects + fill), labels/values drawn on top. */
export const bars: ProceduralModule = {
  description: 'Gráfico de barras que cresce em sequência (negativos crescem para baixo de uma linha do zero), com rótulos embaixo e valores em cima (opcionais). As barras são formas vetoriais.',
  tags: ['dados', 'gráfico', 'entrada'],
  params: {
    values: { type: 'numbers', default: [40, 72, 55, 90, 64], label: 'Valores (negativos crescem para baixo)' },
    max: { type: 'number', default: 0, min: 0, label: 'Máximo (0 = automático; menor que os valores = a barra para no topo)' },
    color: { type: 'color', default: '#FBC751', label: 'Cor' },
    negativeColor: { type: 'color', default: '#FF7A45', label: 'Cor dos valores negativos' },
    highlight: { type: 'number', default: -1, step: 1, label: 'Barra em destaque (índice, -1 = nenhuma)' },
    highlightColor: { type: 'color', default: '#FF7A45', label: 'Cor do destaque' },
    gap: { type: 'number', default: 0.35, min: 0, max: 0.9, label: 'Espaço entre barras (fração)' },
    radius: { type: 'number', default: 14, min: 0, label: 'Arredondamento' },
    stagger: { type: 'number', default: 0.08, min: 0, label: 'Atraso entre barras (s)' },
    grow: { type: 'number', default: 0.7, min: 0.05, label: 'Duração do crescimento (s)' },
    delay: { type: 'number', default: 0, min: 0, max: 30, label: 'Atraso antes da 1ª barra (s). As barras terminam em delay + (n − 1) × stagger + grow: um chart.counter com o total deve terminar aí também' },
    labels: { type: 'string', default: '', label: 'Rótulos embaixo das barras (separe com |, ex.: Jan|Fev|Mar)' },
    labelLines: { type: 'number', default: 2, min: 1, max: 2, step: 1, label: 'Linhas por rótulo (rótulo longo quebra; o que não cabe ganha "…")' },
    showValues: { type: 'boolean', default: false, label: 'Mostrar o valor de cada barra (entra já com o número final quando a barra assenta — nunca um valor de passagem)' },
    prefix: { type: 'string', default: '', label: 'Antes do valor (ex.: R$ )' },
    suffix: { type: 'string', default: '', label: 'Depois do valor (ex.: %)' },
    decimals: { type: 'number', default: -1, min: -1, max: 4, step: 1, label: 'Casas decimais (-1 = automático: inteiros sem casas, senão até 2)' },
    separator: { type: 'string', default: '.', label: 'Separador de milhar' },
    decimalMark: { type: 'string', default: ',', label: 'Separador decimal' },
    textColor: { type: 'color', default: '#FFFFFF', label: 'Cor dos rótulos e valores' },
    fontSize: { type: 'number', default: 0, min: 0, max: 300, label: 'Tamanho do texto (0 = automático)' },
    labelSize: { type: 'number', default: 0, min: 0, max: 300, label: 'Tamanho do selo (endLabel) e do rótulo da referência (baselineLabel); sem eles não muda nada (0 = acompanha o texto; no máximo 1/4 da altura do gráfico)' },
    font: { type: 'string', default: 'Inter', label: 'Fonte (Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display, DM Serif Display, Unbounded, JetBrains Mono, ou uma importada)' },
    baseline: { type: 'number', default: 0, label: 'Linha de referência tracejada neste valor (0 = sem linha), ex.: o "antes"' },
    baselineLabel: { type: 'string', default: '', label: 'Rótulo da linha de referência (pequeno, junto da linha, sem cobrir valores; sem lugar livre ali vira uma legenda embaixo do gráfico)' },
    baselineColor: { type: 'color', default: '#FFFFFF', label: 'Cor da linha de referência' },
    trend: { type: 'boolean', default: false, label: 'Linha de tendência pelo topo das barras (desenhada depois delas, com um ponto na ponta)' },
    trendColor: { type: 'color', default: '#FFFFFF', label: 'Cor da tendência' },
    endLabel: { type: 'string', default: '', label: 'Selo no fim acima da barra em destaque (ou da última), ex.: "+6h livres"' },
    endColor: { type: 'color', default: '#FFFFFF', label: 'Cor do selo' },
    endTextColor: { type: 'color', default: '#14213D', label: 'Cor do texto do selo' },
    closeAt: { type: 'number', default: 0, min: 0, max: 60, label: 'Até quando (s, tempo da camada) a referência, a tendência e o selo já entraram (0 = automático: 80% da duração da camada). Eles vêm depois das barras; com delay alto ou camada curta, adiantam-se (e encurtam) para o selo nunca ficar de fora' },
  },
  generate(a) {
    const p = a.params;
    const L = barLayout(a);
    const items: VectorItem[] = [];
    // no values: nothing to draw (not a phantom bar)
    L.vals.forEach((v, i) => {
      const k = L.progress(i);
      const len = L.extent(v) * k;
      const h = Math.abs(len);
      if (h <= 0) return;
      const color = i === p.highlight ? p.highlightColor : v < 0 ? p.negativeColor : p.color;
      items.push({
        type: 'group', name: `bar${i}`, x: 0, y: 0, anchorX: 0, anchorY: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
        items: [
          { type: 'rect', name: 'r', x: L.slot * i + L.slot / 2, y: L.zeroY - len / 2, width: L.bw, height: h, roundness: Math.min(p.radius, L.bw / 2, h / 2) },
          { type: 'fill', name: 'f', color, opacity: 1 },
        ],
      } as VectorItem);
    });
    return items;
  },
  draw(ctx, a) {
    const p = a.params;
    const L = barLayout(a);
    if (!L.vals.length) return;
    // lines under the texts (values stay readable), the end pill on top of everything
    drawBarExtras(ctx, a, L, 'lines');
    if (p.showValues || L.hasLabels) drawBarTexts(ctx, a, L);
    drawBarExtras(ctx, a, L, 'pill');
  },
};

type BarLayout = ReturnType<typeof barLayout>;
type BarApi = Parameters<NonNullable<ProceduralModule['draw']>>[1];

/** Where each value text sits once its bar has grown (the box of its glyphs, about one value size tall). */
function valueBoxes(ctx: Ctx2D, a: BarApi, L: BarLayout): { x0: number; x1: number; y0: number; y1: number }[] {
  const p = a.params;
  if (!p.showValues) return [];
  const finalText = (v: number) => `${p.prefix}${formatValue(v, decimalsFor(v, p.decimals), p.separator, p.decimalMark)}${p.suffix}`;
  // the same size drawBarTexts picks: shrink (down to 60%) until the widest value fits its slot
  ctx.font = `800 ${L.fs}px "${p.font}"`;
  const widest = Math.max(1, ...L.vals.map((v) => ctx.measureText(finalText(v)).width));
  const fs = L.fs * Math.max(0.6, Math.min(1, (L.slot * 0.98) / widest));
  ctx.font = `800 ${fs}px "${p.font}"`;
  return L.vals.map((v, i) => {
    const x = L.slot * i + L.slot / 2;
    const w = Math.min(L.slot * 0.98, ctx.measureText(finalText(v)).width);
    const len = L.extent(v);
    // positive: bottom baseline over the bar's end; negative: top baseline under it (as drawBarTexts draws them)
    const y = v >= 0 ? Math.max(L.fs * 1.1, L.zeroY - len - L.fs * 0.3) - fs : Math.min(L.base - fs * 1.1, L.zeroY - len + L.fs * 0.3);
    return { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + fs };
  });
}

/** Labels under the bars and values on top (or below, for negatives). */
function drawBarTexts(ctx: Ctx2D, a: BarApi, L: BarLayout) {
    const p = a.params;
    ctx.fillStyle = p.textColor;
    ctx.textAlign = 'center';
    // one size for all labels and one for all values: shrink (down to 60%) until the widest fits its slot
    const fit = (weight: number, texts: string[], room: number) => {
      ctx.font = `${weight} ${L.fs}px "${p.font}"`;
      const widest = Math.max(1, ...texts.map((t) => ctx.measureText(t).width));
      return L.fs * Math.max(0.6, Math.min(1, room / widest));
    };
    const finalText = (v: number) => `${p.prefix}${formatValue(v, decimalsFor(v, p.decimals), p.separator, p.decimalMark)}${p.suffix}`;
    const labelFs = fit(600, L.labels.flatMap((l) => l.split(/\s+/)), L.slot * 0.96);
    const valueFs = fit(800, L.vals.map(finalText), L.slot * 0.98);
    L.vals.forEach((v, i) => {
      const k = L.progress(i);
      const x = L.slot * i + L.slot / 2;
      const shown = Math.min(1, Math.max(0, k * 3)); // text fades in with the start of its bar
      if (shown <= 0) return;
      ctx.globalAlpha = shown;
      if (L.labels[i]) {
        ctx.font = `600 ${labelFs}px "${p.font}"`;
        ctx.textBaseline = 'top';
        const lines = fitLabel(ctx, L.labels[i], L.slot * 0.96, Math.round(p.labelLines));
        lines.forEach((line, j) => ctx.fillText(line, x, L.base + L.fs * 0.45 + j * labelFs * 1.15));
      }
      // the value: its final number, fading in as the bar reaches its height — a count running with the growth showed
      // passing values ("4h", "3h", "0h" on bars of 5, 5, 6) that read as wrong data (QA round 3)
      const settle = Math.min(1, Math.max(0, (k - 0.85) / 0.15));
      if (p.showValues && settle > 0) {
        const len = L.extent(v) * k;
        const text = finalText(v);
        ctx.globalAlpha = shown * settle;
        ctx.font = `800 ${valueFs}px "${p.font}"`;
        if (v >= 0) {
          ctx.textBaseline = 'bottom';
          ctx.fillText(text, x, Math.max(L.fs * 1.1, L.zeroY - len - L.fs * 0.3), L.slot * 0.98);
        } else {
          ctx.textBaseline = 'top';
          ctx.fillText(text, x, Math.min(L.base - valueFs * 1.1, L.zeroY - len + L.fs * 0.3), L.slot * 0.98);
        }
      }
    });
    ctx.globalAlpha = 1;
}

/**
 * Boxes taken by the bars (at full growth), their value texts, their labels underneath and the end pill — what the
 * baseline label must not cover.
 */
function barBoxes(measure: Measure, a: BarApi, L: BarLayout): { x: number; y: number; w: number; h: number; value?: boolean }[] {
  const out: { x: number; y: number; w: number; h: number; value?: boolean }[] = [];
  L.vals.forEach((v, i) => {
    const x = L.slot * i + (L.slot - L.bw) / 2;
    const len = L.extent(v);
    out.push({ x, y: Math.min(L.zeroY, L.zeroY - len), w: L.bw, h: Math.abs(len) });
    if (a.params.showValues) {
      // the value text sits just outside the bar's end, about one font size tall
      const ty = v >= 0 ? L.zeroY - len - L.fs * 1.4 : L.zeroY - len + L.fs * 0.3;
      out.push({ x: L.slot * i, y: ty, w: L.slot, h: L.fs * 1.1, value: true });
    }
    // the label rows under the bar (the last bar's "Abr" sat under the label when the line ran low)
    if (L.labels[i]) out.push({ x: L.slot * i, y: L.base, w: L.slot, h: a.h - L.legend - L.base, value: true });
  });
  const pill = endPill(measure, a, L);
  if (pill) out.push({ x: pill.cx - pill.w / 2, y: pill.cy - pill.h / 2, w: pill.w, h: pill.h, value: true });
  return out;
}

/** Where the end pill sits (center, size) at full scale, or null without an end label. */
function endPill(measure: Measure, a: BarApi, L: BarLayout) {
  const p = a.params;
  const label = String(p.endLabel).trim();
  if (!label || !L.vals.length) return null;
  const i = p.highlight >= 0 && p.highlight < L.vals.length ? Math.round(p.highlight) : L.vals.length - 1;
  const fs = L.pillFs;
  const tw = measure(label, 800, fs);
  const w = tw + fs * 1.2;
  const h = fs * 1.6;
  const top = L.zeroY - Math.max(0, L.extent(L.vals[i]));
  const cx = Math.min(a.w - w / 2, Math.max(w / 2, L.slot * i + L.slot / 2));
  const cy = Math.max(h / 2, top - (p.showValues ? L.fs * 1.6 : L.fs * 0.4) - h / 2);
  return { label, cx, cy, w, h };
}

/** No place by the line: a legend row under the chart — a dashed swatch drawing on with the line, then the label. */
function drawLegend(ctx: Ctx2D, a: BarApi, L: BarLayout, text: string, u: number) {
  const p = a.params;
  // right under the bar labels actually drawn (a second label line is reserved but often unused), else at the bottom
  let my = a.h - L.legend / 2;
  if (L.hasLabels) {
    ctx.font = `600 ${L.fs}px "${p.font}"`;
    const widest = Math.max(1, ...L.labels.flatMap((l) => l.split(/\s+/)).map((t) => ctx.measureText(t).width));
    const labelFs = L.fs * Math.max(0.6, Math.min(1, (L.slot * 0.96) / widest)); // as drawBarTexts sizes them
    ctx.font = `600 ${labelFs}px "${p.font}"`;
    const rows = Math.max(1, ...L.labels.map((l) => (l ? fitLabel(ctx, l, L.slot * 0.96, Math.round(p.labelLines)).length : 0)));
    my = Math.min(my, L.base + L.fs * 0.45 + rows * labelFs * 1.15 + L.fs * 0.35 + L.noteFs / 2);
  }
  const x0 = L.fs * 0.2;
  const sw = L.fs * 1.2; // two whole dashes
  ctx.strokeStyle = p.baselineColor;
  ctx.lineWidth = Math.max(1.5, L.fs * 0.08);
  ctx.globalAlpha = 0.75;
  ctx.setLineDash([L.fs * 0.45, L.fs * 0.3]);
  ctx.beginPath();
  ctx.moveTo(x0, my);
  ctx.lineTo(x0 + sw * u, my);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.85 * u;
  ctx.fillStyle = p.baselineColor;
  ctx.font = `600 ${L.noteFs}px "${p.font}"`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x0 + sw + L.fs * 0.4, my, a.w - x0 - sw - L.fs * 0.6);
  ctx.globalAlpha = 1;
}

/**
 * Where the reference label goes: the first free spot hugging the line (above-left, above-right, below-left,
 * below-right), then the same sides a step further away (up to ~3 text heights) — when the line runs through a value
 * ("antes" at the first bar's height) the label leaves it instead of covering it. `free` = no bar, value, bar label or
 * pill under it; otherwise `spot` is the least covered one.
 */
function baselineSpot(a: BarApi, L: BarLayout, measure: Measure, text: string) {
  const p = a.params;
  const lfs = L.noteFs;
  const tw = Math.min(a.w * 0.6, measure(text, 600, lfs));
  const y = L.zeroY - L.extent(p.baseline);
  const gap = L.fs * 0.25;
  const xl = L.fs * 0.2;
  const xr = a.w - L.fs * 0.2 - tw;
  const spots: { x: number; y: number }[] = [
    { x: xl, y: y - gap - lfs }, { x: xr, y: y - gap - lfs }, { x: xl, y: y + gap }, { x: xr, y: y + gap },
  ];
  for (let k = 1; k <= 6; k++) {
    const off = k * lfs * 0.5;
    spots.push({ x: xr, y: y - gap - lfs - off }, { x: xl, y: y - gap - lfs - off }, { x: xr, y: y + gap + off }, { x: xl, y: y + gap + off });
  }
  const busy = barBoxes(measure, a, L);
  // never inside the label rows under the bars (always taken by a bar's label) nor the legend row
  const floor = L.hasLabels ? L.base : a.h - L.legend;
  const inBox = spots.filter((b) => b.y >= 0 && b.y + lfs <= floor);
  // a little air around every bar, more around a value text: "antes" must not touch the "40" next to it (QA round 3:
  // "sem Pauta" sat right on the "5h" of the bar the line runs through)
  const cover = (b: { x: number; y: number }, o: { x: number; y: number; w: number; h: number; value?: boolean }) => {
    const m = L.fs * (o.value ? 0.5 : 0.2);
    return Math.max(0, Math.min(b.x + tw, o.x + o.w + m) - Math.max(b.x, o.x - m)) * Math.max(0, Math.min(b.y + lfs, o.y + o.h + m) - Math.max(b.y, o.y - m));
  };
  // covering a value text is much worse than crossing a bar
  const overlap = (b: { x: number; y: number }) => busy.reduce((s, o) => s + cover(b, o) * (o.value ? 4 : 1), 0);
  const free = inBox.find((b) => overlap(b) === 0);
  const spot = free ?? (inBox.length ? inBox : spots).reduce((x, b) => (overlap(b) < overlap(x) ? b : x));
  return { spot, free: !!free, tw, lfs };
}

/**
 * When the extras start (after the bars) and how fast they run (f = 1: their own lengths). They must be in by
 * `closeAt` (auto: 80% of the layer's duration): a chart with a long delay ended its scene before the pill showed
 * (QA round 3) — then they start earlier, over the last bars, and, with no room at all, run faster.
 */
export function extrasTiming(a: BarApi, L: BarLayout): { t0: number; f: number; end: number } {
  const p = a.params;
  const total = (p.baseline ? 0.3 : 0) + (p.trend && L.vals.length > 1 ? 0.7 : 0) + (String(p.endLabel ?? '').trim() ? 0.4 : p.baseline ? 0.2 : 0);
  const cap = p.closeAt > 0 ? p.closeAt : a.duration * 0.8;
  if (!total || L.barsEnd + total <= cap) return { t0: L.barsEnd, f: 1, end: L.barsEnd + total };
  if (cap >= total) return { t0: cap - total, f: 1, end: cap };
  const f = Math.max(0.2, cap / total);
  return { t0: 0, f, end: total * f };
}

/**
 * After the bars: the dashed reference line (left → right), then the trend line through the bar tops (drawn on, with a
 * dot at its head), then the end pill popping above the highlighted bar (or the last). Each one only when asked for.
 */
function drawBarExtras(ctx: Ctx2D, a: BarApi, L: BarLayout, part: 'lines' | 'pill') {
  const p = a.params;
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  const xOf = (i: number) => L.slot * i + L.slot / 2;
  const { t0: start, f } = extrasTiming(a, L);
  let t0 = start;
  const lines = part === 'lines';
  if (p.baseline && lines) {
    const u = a.ease.inOut(clamp01((a.t - t0) / (0.5 * f)));
    if (u > 0) {
      const y = L.zeroY - L.extent(p.baseline);
      ctx.strokeStyle = p.baselineColor;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = Math.max(1.5, L.fs * 0.08);
      ctx.setLineDash([L.fs * 0.45, L.fs * 0.3]);
      ctx.beginPath();
      // the line breaks behind every value it would cross (a low bar's "6" under a reference at 9 stays readable)
      const pad = L.fs * 0.3;
      const gaps = valueBoxes(ctx, a, L)
        .filter((b) => y + ctx.lineWidth / 2 > b.y0 - pad * 0.5 && y - ctx.lineWidth / 2 < b.y1 + pad * 0.5)
        .map((b) => [b.x0 - pad, b.x1 + pad] as [number, number])
        .sort((m, n) => m[0] - n[0]);
      let from = 0;
      const end = a.w * u;
      for (const [g0, g1] of gaps) {
        if (g0 > from) {
          ctx.moveTo(from, y);
          ctx.lineTo(Math.min(g0, end), y);
        }
        from = Math.max(from, g1);
        if (from >= end) break;
      }
      if (from < end) {
        ctx.moveTo(from, y);
        ctx.lineTo(end, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const text = String(p.baselineLabel).trim();
      if (text && L.legend) drawLegend(ctx, a, L, text, u);
      else if (text) {
        ctx.globalAlpha = 0.85 * u;
        ctx.fillStyle = p.baselineColor;
        const lfs = L.noteFs;
        const { spot, free, tw } = baselineSpot(a, L, measureWith(ctx, p.font), text);
        ctx.font = `600 ${lfs}px "${p.font}"`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        if (!free) {
          // no free place at all: a chip behind the label keeps it readable over what it crosses
          const hex = String(p.baselineColor).replace('#', '');
          const full = hex.length < 6 ? hex.slice(0, 3).split('').map((c) => c + c).join('') : hex.slice(0, 6);
          const [r, g, bl] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
          const light = 0.2126 * r + 0.7152 * g + 0.0722 * bl > 0.5;
          ctx.save();
          ctx.globalAlpha = 0.9 * u;
          ctx.fillStyle = light ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.8)';
          ctx.beginPath();
          ctx.roundRect(spot.x - lfs * 0.25, spot.y - lfs * 0.1, tw + lfs * 0.5, lfs * 1.25, lfs * 0.3);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = p.baselineColor;
        }
        ctx.fillText(text, spot.x, spot.y, a.w * 0.6);
      }
      ctx.globalAlpha = 1;
    }
  }
  // the same timeline in both passes: baseline (0.3 s head start for the trend), trend (0.7 s), then the pill
  if (p.baseline) t0 += 0.3 * f;
  if (p.trend && L.vals.length > 1 && lines) {
    const pts = L.vals.map((v, i) => [xOf(i), L.zeroY - L.extent(v)] as [number, number]);
    const segs = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
    const total = segs.reduce((s, x) => s + x, 0);
    const u = a.ease.inOut(clamp01((a.t - t0) / (0.7 * f)));
    if (u > 0) {
      let left = total * u;
      ctx.strokeStyle = p.trendColor;
      ctx.lineWidth = Math.max(2, L.fs * 0.12);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      let head = pts[0];
      for (let i = 0; i < segs.length && left > 0; i++) {
        const f = Math.min(1, left / Math.max(1e-9, segs[i]));
        head = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
        ctx.lineTo(head[0], head[1]);
        left -= segs[i];
      }
      ctx.stroke();
      ctx.fillStyle = p.trendColor;
      ctx.beginPath();
      ctx.arc(head[0], head[1], Math.max(3, L.fs * 0.24), 0, a.TAU);
      ctx.fill();
    }
  }
  if (p.trend && L.vals.length > 1) t0 += 0.7 * f;
  if (String(p.endLabel).trim() && !lines) {
    const k = clamp01((a.t - (t0 + 0.05 * f)) / (0.35 * f));
    if (k > 0) {
      const s = a.ease.outBack(k);
      const { label, cx, cy, w, h } = endPill(measureWith(ctx, p.font), a, L)!; // leaves ctx.font = the pill's
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      ctx.fillStyle = p.endColor;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
      ctx.fillStyle = p.endTextColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }
}

/** Line chart drawn on with a trim, optional soft area below and dots that pop as the line reaches them. */
export const line: ProceduralModule = {
  description: 'Gráfico de linha que se desenha (trim), com área suave embaixo e pontos que aparecem quando a linha chega. Gera formas vetoriais.',
  tags: ['dados', 'gráfico', 'entrada'],
  params: {
    values: { type: 'numbers', default: [12, 18, 15, 26, 22, 34, 31, 45], label: 'Valores' },
    zero: { type: 'boolean', default: true, label: 'Começar o eixo no zero' },
    color: { type: 'color', default: '#7BDCB5', label: 'Cor' },
    width: { type: 'number', default: 8, min: 0.5, max: 60, label: 'Espessura' },
    smooth: { type: 'boolean', default: true, label: 'Curva suave' },
    area: { type: 'boolean', default: true, label: 'Área embaixo' },
    dots: { type: 'boolean', default: true, label: 'Pontos' },
    draw: { type: 'number', default: 1.6, min: 0.05, max: 30, label: 'Duração do desenho (s)' },
    delay: { type: 'number', default: 0.1, min: 0, max: 30, label: 'Atraso (s)' },
    padding: { type: 'number', default: 0.06, min: 0, max: 0.4, label: 'Margem (fração)' },
  },
  generate(a) {
    const p = a.params;
    const vals: number[] = p.values.length >= 2 ? p.values : [0, 1];
    const lo = p.zero ? Math.min(0, ...vals) : Math.min(...vals);
    const hi = Math.max(...vals, lo + 1e-6);
    const px = a.w * p.padding;
    const py = a.h * p.padding;
    const pts: Vec2[] = vals.map((v, i) => [px + (i / (vals.length - 1)) * (a.w - 2 * px), a.h - py - ((v - lo) / (hi - lo)) * (a.h - 2 * py)]);
    const curve = fromPoints(pts, { smooth: p.smooth ? 1 : 0 });
    const k = a.ease.inOut(a.clamp((a.t - p.delay) / p.draw, 0, 1));
    const items: VectorItem[] = [];
    if (p.area) {
      const n = curve.vertices.length;
      const area: BezierPath = {
        vertices: [...curve.vertices, [pts[n - 1][0], a.h - py], [pts[0][0], a.h - py]],
        inTangents: [[0, 0], ...curve.inTangents.slice(1), [0, 0], [0, 0]],
        outTangents: [...curve.outTangents.slice(0, n - 1), [0, 0], [0, 0], [0, 0]],
        closed: true,
      };
      const grad = { kind: 'linear' as const, x1: 0, y1: py, x2: 0, y2: a.h - py, r: 0, stops: [{ offset: 0, color: a.alpha(p.color, 0.45) }, { offset: 1, color: a.alpha(p.color, 0) }] };
      items.push(group('area', [path('shape', [area]), fill('fill', p.color, k * k, grad)]));
    }
    items.push(group('line', [path('curve', [curve]), trim('draw', 0, k * 100), stroke('stroke', p.color, p.width)]));
    if (p.dots) {
      const dots: VectorItem[] = [];
      pts.forEach(([x, y], i) => {
        const s = a.ease.outBack(a.clamp((k * (vals.length - 1) - i + 0.15) * 3, 0, 1));
        if (s > 0) dots.push(ellipse(`dot${i}`, x, y, p.width * 2.4 * s));
      });
      if (dots.length) items.push(group('dots', [...dots, fill('fill', p.color), stroke('ring', '#ffffff', p.width * 0.45)]));
    }
    return items;
  },
};

/** Pie or donut chart whose slices grow in sequence. */
export const pie: ProceduralModule = {
  description: 'Gráfico de pizza ou rosca com fatias que crescem em sequência. Gera formas vetoriais.',
  tags: ['dados', 'gráfico', 'entrada'],
  params: {
    values: { type: 'numbers', default: [38, 26, 20, 16], label: 'Valores' },
    colors: { type: 'colors', default: ['#FBC751', '#FF7A45', '#7BDCB5', '#3A5FA8'], label: 'Cores' },
    donut: { type: 'boolean', default: true, label: 'Rosca (anel)' },
    thickness: { type: 'number', default: 0.32, min: 0.02, max: 1, label: 'Espessura do anel (fração do raio)' },
    gap: { type: 'number', default: 2, min: 0, max: 30, label: 'Espaço entre fatias (°)' },
    rotation: { type: 'number', default: 0, min: -360, max: 360, label: 'Rotação inicial (°, 0 = topo)' },
    grow: { type: 'number', default: 0.9, min: 0.05, max: 20, label: 'Duração de cada fatia (s)' },
    stagger: { type: 'number', default: 0.15, min: 0, max: 10, label: 'Atraso entre fatias (s)' },
  },
  generate(a) {
    const p = a.params;
    const vals: number[] = (p.values.length ? p.values : [1]).map((v: number) => Math.max(0, v));
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    const total = vals.reduce((s, v) => s + v, 0) || 1;
    const R = (Math.min(a.w, a.h) / 2) * 0.94;
    const cx = a.w / 2;
    const cy = a.h / 2;
    const gapF = p.gap / 360;
    const items: VectorItem[] = [];
    let acc = 0;
    vals.forEach((v, i) => {
      const f0 = acc / total;
      acc += v;
      const f1 = acc / total;
      const k = a.stagger(i, p.stagger, p.grow, a.ease.expoOut);
      const s = f0 + gapF / 2;
      const e = Math.max(s, f1 - gapF / 2);
      const end = s + (e - s) * k;
      if (end - s <= 1e-6) return;
      const color = colors[i % colors.length];
      if (p.donut) {
        const th = R * p.thickness;
        items.push(group(`slice${i}`, [
          ellipse('ring', cx, cy, 2 * (R - th / 2)),
          trim('arc', s * 100, end * 100, p.rotation),
          stroke('stroke', color, th, { cap: 'butt' }),
        ]));
      } else {
        const a0 = -Math.PI / 2 + ((p.rotation * Math.PI) / 180) + s * a.TAU;
        const a1 = -Math.PI / 2 + ((p.rotation * Math.PI) / 180) + end * a.TAU;
        items.push(group(`slice${i}`, [path('wedge', [arcPath(cx, cy, R, a0, a1, true)]), fill('fill', color)]));
      }
    });
    return items;
  },
};

/** Animated number counter with pt-BR formatting and digits in fixed slots (no jitter). */
export const counter: ProceduralModule = {
  description: 'Contador de número animado (de/até), com formatação brasileira (1.280,5), prefixo/sufixo e dígitos em posições fixas (não treme).',
  tags: ['dados', 'texto', 'número', 'entrada'],
  params: {
    from: { type: 'number', default: 0, label: 'De' },
    to: { type: 'number', default: 1280, label: 'Até' },
    duration: { type: 'number', default: 1.6, min: 0.05, max: 60, label: 'Duração (s). Junto de um chart.bars: termine junto com as barras — início = start + delay do gráfico, duração = (n − 1) × stagger + grow (o total chegando depois de as barras pararem lê como dado errado)' },
    delay: { type: 'number', default: 0.1, min: 0, max: 60, label: 'Atraso (s)' },
    decimals: { type: 'number', default: 0, min: 0, max: 4, step: 1, label: 'Casas decimais' },
    prefix: { type: 'string', default: '', label: 'Prefixo (ex.: R$ )' },
    suffix: { type: 'string', default: '', label: 'Sufixo (ex.: %)' },
    separator: { type: 'string', default: '.', label: 'Separador de milhar' },
    decimalMark: { type: 'string', default: ',', label: 'Separador decimal' },
    size: { type: 'number', default: 160, min: 8, max: 1200, label: 'Tamanho da fonte' },
    weight: { type: 'number', default: 800, min: 100, max: 900, step: 100, label: 'Peso da fonte' },
    font: { type: 'string', default: 'Inter', label: 'Fonte (Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display, DM Serif Display, Unbounded, JetBrains Mono, ou uma importada)' },
    color: { type: 'color', default: '#ffffff', label: 'Cor' },
    pop: { type: 'boolean', default: true, label: 'Pulso ao terminar' },
    fit: { type: 'boolean', default: true, label: 'Reduzir para caber na largura' },
  },
  draw(ctx, a) {
    const p = a.params;
    const k = a.ease.expoOut(a.clamp((a.t - p.delay) / p.duration, 0, 1));
    const value = p.from + (p.to - p.from) * k;
    const dec = Math.max(0, Math.min(4, Math.round(p.decimals)));
    const [int, frac] = Math.abs(value).toFixed(dec).split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, p.separator);
    const text = `${value < 0 && Number(Math.abs(value).toFixed(dec)) !== 0 ? '-' : ''}${p.prefix}${grouped}${frac ? p.decimalMark + frac : ''}${p.suffix}`;
    ctx.font = `${p.weight} ${p.size}px ${p.font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = p.color;
    const digitW = ctx.measureText('0').width;
    const widths = [...text].map((c) => (c >= '0' && c <= '9' ? digitW : ctx.measureText(c).width));
    const total = widths.reduce((s, w) => s + w, 0);
    const endT = p.delay + p.duration;
    const bump = p.pop && a.t >= endT ? 1 + 0.06 * Math.sin(Math.PI * a.clamp((a.t - endT) / 0.35, 0, 1)) : 1;
    // the final value decides the fit, so the size does not change while counting
    const finalText = `${p.prefix}${Math.abs(p.to).toFixed(dec).split('.')[0].replace(/\B(?=(\d{3})+(?!\d))/g, p.separator)}${dec ? p.decimalMark + '0'.repeat(dec) : ''}${p.suffix}`;
    const finalW = [...finalText].reduce((s, c) => s + (c >= '0' && c <= '9' ? digitW : ctx.measureText(c).width), 0) + (p.to < 0 ? ctx.measureText('-').width : 0);
    const fitK = p.fit ? Math.min(1, (a.w * 0.92) / Math.max(1e-6, Math.max(total, finalW))) : 1;
    ctx.translate(a.w / 2, a.h / 2);
    ctx.scale(bump * fitK, bump * fitK);
    let x = -total / 2;
    [...text].forEach((c, i) => {
      // digits centered in equal slots so the number does not jitter while counting
      const cw = ctx.measureText(c).width;
      ctx.fillText(c, x + (widths[i] - cw) / 2, 0);
      x += widths[i];
    });
  },
};
