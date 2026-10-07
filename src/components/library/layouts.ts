import { ease, fx, kf, layer, motion, v, type LayerSpec } from '../../sdk';
import type { ComponentModule } from '../runtime';
import { C, clampN, splitList, wrap } from './util';

const mark = (ok: boolean, color: string) =>
  ok
    ? [v.circle(22, { name: 'fundo' }), v.fill(color, { name: 'cor' }), v.path([[-10, 1], [-3, 9], [11, -8]], { name: 'check' }), v.stroke(C.ink, 5, { name: 'traço' })]
    : [v.circle(22, { name: 'fundo' }), v.fill('#ffffff1a', { name: 'cor' }), v.path([[-8, -8], [8, 8]], { name: 'x1' }), v.path([[8, -8], [-8, 8]], { name: 'x2' }), v.stroke('#FF6B6B', 5, { name: 'traço' })];

/** Two-column comparison: columns slide in, rows appear one by one with ✗ / ✓, the right column is highlighted. */
export const comparison: ComponentModule = {
  description: 'Comparação em duas colunas: as colunas entram, as linhas aparecem uma a uma com ✗ e ✓, e a coluna da direita ganha destaque (nós vs. eles, antes vs. depois).',
  tags: ['comparação', 'lista', 'argumento', 'entrada'],
  width: 1000,
  height: 1120,
  duration: 4,
  protectIn: 1.8,
  protectOut: 0.4,
  params: {
    leftTitle: { type: 'string', default: 'Do jeito antigo', label: 'Título da esquerda' },
    rightTitle: { type: 'string', default: 'Depois', label: 'Título da direita' },
    left: { type: 'string', default: 'Dias de edição|Ajuste manual|Arquivo pesado|Sem padrão', label: 'Itens da esquerda (separe com |)' },
    right: { type: 'string', default: 'Minutos|Agente faz|MP4 leve|Marca sempre igual', label: 'Itens da direita (separe com |)' },
    accent: { type: 'color', default: C.mint, label: 'Cor de destaque' },
    panel: { type: 'color', default: '#1B2640', label: 'Cor das colunas' },
    text: { type: 'color', default: C.white, label: 'Cor do texto' },
    textScale: { type: 'number', default: 1, min: 1, max: 2, step: 0.05, label: 'Tamanho do texto (1 = original; as receitas aumentam no 9:16, para Reels)' },
  },
  build(p) {
    const end = 4;
    const out = 3.6;
    // bigger text (textScale > 1): titles and items wrap inside their column (the canvas stays the same)
    const t = clampN(p.textScale, 1, 2, 1);
    const big = t !== 1;
    const titleOf = (s: string) => (big ? wrap(s, Math.max(6, Math.floor(17 / t)), 2) : s);
    const itemOf = (s: string) => (big ? wrap(s, Math.max(6, Math.floor(18 / t)), 2) : s);
    const L = splitList(p.left, 8);
    const R = splitList(p.right, 8);
    const rows = Math.max(L.length, R.length, 1);
    const top = 250;
    const rowH = Math.min(170, 780 / rows);
    const fadeOut = [kf(out, 1, ease.expoIn), kf(end, 0)];
    const col = (side: 0 | 1) => {
      const x = side ? 750 : 250;
      const hl = side === 1;
      const enter = motion.slideIn(x, 560, side ? 60 : -60, 0, side * 0.15, 0.6);
      return [
        layer.rect({
          name: side ? 'coluna direita' : 'coluna esquerda', x, y: 560, width: 470, height: 1100, radius: 40, color: p.panel,
          stroke: hl ? p.accent : p.panel, strokeWidth: hl ? 6 : 0, ...(hl ? { effects: [fx.glow({ radius: 30, intensity: 0.2, color: p.accent })] } : {}),
          keys: { ...enter, opacity: [kf(side * 0.15, 0, ease.out), kf(side * 0.15 + 0.4, 1), ...fadeOut], ...(hl ? { scale: [kf(1.5, 1, ease.backOut), kf(1.8, 1.03)] } : {}) },
        }),
        layer.text(titleOf(side ? p.rightTitle : p.leftTitle), {
          name: side ? 'título direita' : 'título esquerda', x, y: 110, size: big ? Math.round(46 * t) : 46, weight: 800, color: hl ? p.accent : p.text, ...(big ? { lineHeight: 1.05 } : {}),
          keys: { ...enter, opacity: [kf(side * 0.15 + 0.1, 0, ease.out), kf(side * 0.15 + 0.5, 1), ...fadeOut] },
        }),
      ];
    };
    const layers: LayerSpec[] = [...col(0), ...col(1)];
    for (let i = 0; i < rows; i++) {
      const y = top + rowH * (i + 0.5);
      const at = 0.6 + i * 0.2;
      for (const side of [0, 1] as const) {
        const item = (side ? R : L)[i];
        if (!item) continue;
        const x = side ? 750 : 250;
        const show = { opacity: [kf(at + side * 0.08, 0, ease.out), kf(at + side * 0.08 + 0.3, 1), ...fadeOut] };
        layers.push(
          layer.vector(mark(side === 1, p.accent), { name: `marca ${side ? 'd' : 'e'}${i + 1}`, x: x - 180, y, keys: { ...show, scale: [kf(at + side * 0.08, 0, ease.backOut), kf(at + side * 0.08 + 0.35, big ? Math.min(t, 1.3) : 1)] } }),
          layer.text(itemOf(item), { name: `item ${side ? 'd' : 'e'}${i + 1}`, x: x - 140, y, size: big ? Math.round(38 * t) : 38, weight: side ? 700 : 500, color: p.text, opacity: side ? 1 : 0.75, align: 'left', anchorX: 0, ...(big ? { lineHeight: 1.1 } : {}), keys: { ...show, ...motion.slideIn(x - 140, y, 24, 0, at + side * 0.08, 0.4) } }),
        );
      }
    }
    return layers;
  },
};

/** Vertical timeline: the line draws down, each step's dot pops and its label slides in; the current step glows. */
export const timeline: ComponentModule = {
  description: 'Linha do tempo vertical: a linha se desenha, o ponto de cada etapa estoura e o texto entra; a etapa atual brilha (processos, entregas, história).',
  tags: ['processo', 'etapas', 'lista', 'entrada'],
  width: 1000,
  height: 1400,
  duration: 4,
  protectIn: 2.3,
  protectOut: 0.4,
  params: {
    steps: { type: 'string', default: 'Pedido|Separação|Envio|Entrega', label: 'Etapas (separe com |)' },
    details: { type: 'string', default: 'hoje, 10h|hoje, 14h|amanhã|em 2 dias', label: 'Detalhes (separe com |, opcional)' },
    current: { type: 'number', default: 2, min: -1, max: 11, step: 1, label: 'Etapa atual (1 = primeira, 0 = nenhuma, -1 = todas feitas)' },
    accent: { type: 'color', default: C.yellow, label: 'Cor de destaque' },
    line: { type: 'color', default: '#ffffff40', label: 'Cor da linha' },
    text: { type: 'color', default: C.white, label: 'Cor do texto' },
  },
  build(p) {
    const end = 4;
    const out = 3.6;
    const steps = splitList(p.steps, 12);
    const details = splitList(p.details, 12);
    const n = Math.max(1, steps.length);
    const top = 140;
    const bottom = 1260;
    const gap = n > 1 ? (bottom - top) / (n - 1) : 0;
    const xLine = 160;
    const cur = Math.round(Number.isFinite(p.current) ? p.current : 0);
    const per = Math.min(0.45, 1.8 / n);
    const fadeOut = [kf(out, 1, ease.expoIn), kf(end, 0)];
    const layers: LayerSpec[] = [
      layer.vector([v.path([[0, top], [0, bottom]], { name: 'linha' }), v.trim({ name: 'desenho', end: 0 }), v.stroke(p.line, 8, { name: 'traço' })], {
        name: 'linha', x: xLine, y: 0, keys: { 'props.items.desenho.end': [kf(0.1, 0, ease.inOut), kf(0.1 + per * n, 100)], opacity: fadeOut },
      }),
    ];
    steps.forEach((label, i) => {
      const y = n > 1 ? top + i * gap : (top + bottom) / 2;
      const at = 0.1 + per * i;
      const done = cur === -1 || (cur > 0 && i + 1 < cur);
      const now = cur > 0 && i + 1 === cur;
      const dot = now ? p.accent : done ? p.accent : '#3B4256';
      layers.push(
        layer.vector([v.circle(now ? 30 : 22, { name: 'ponto' }), v.fill(dot, { name: 'cor' }), ...(done && !now ? [v.path([[-9, 1], [-3, 8], [10, -7]], { name: 'check' }), v.stroke(C.ink, 5, { name: 'traço' })] : [])], {
          name: `ponto${i + 1}`, x: xLine, y,
          ...(now ? { effects: [fx.glow({ radius: 26, intensity: 0.8, color: p.accent })] } : {}),
          keys: { scale: [kf(at, 0, ease.backOut), kf(at + 0.35, 1), ...(now ? [kf(at + 0.6, 1.12, ease.inOut), kf(at + 1, 1)] : [])], opacity: [kf(at, 1), ...fadeOut] },
        }),
        layer.text(label, { name: `etapa${i + 1}`, x: xLine + 70, y: details[i] ? y - 24 : y, size: 54, weight: 800, color: now ? p.accent : p.text, align: 'left', anchorX: 0, keys: { ...motion.slideIn(xLine + 70, details[i] ? y - 24 : y, 40, 0, at + 0.05, 0.45), opacity: [kf(at + 0.05, 0, ease.out), kf(at + 0.35, 1), ...fadeOut] } }),
      );
      if (details[i])
        layers.push(layer.text(details[i], { name: `detalhe${i + 1}`, x: xLine + 70, y: y + 34, size: 36, weight: 500, color: p.text, opacity: 0.6, align: 'left', anchorX: 0, keys: { opacity: [kf(at + 0.15, 0, ease.out), kf(at + 0.45, 0.6), kf(out, 0.6, ease.expoIn), kf(end, 0)] } }));
    });
    return layers;
  },
};
