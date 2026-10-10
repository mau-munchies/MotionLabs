/** Recipes that add layers: transitions, UI moments, backgrounds, parallax and whole scenes. */
import { z } from 'zod';
import { rand } from '../../model/ml';
import { uid } from '../../model/project';
import type { Keyframe } from '../../model/schema';
import { ease, expr, fx, kf, layer as L, textAnim, transitions, v, type LayerSpec } from '../../sdk';
import { E, PALETTE, color, fitSize, fitText, hex6, minText, move, num, push, pushGroup, scatter, text, textSize } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const lengthParam = (def: number, min: number, max: number) => num(def, min, max, 'duração da cobertura (s)');
const point = (def: number, what: string) => num(def, 0, 1, what);
/** diameter that covers the whole frame from any point */
const coverDiameter = (ctx: RecipeContext) => 2 * Math.hypot(ctx.width, ctx.height) + 40;
const minSide = (ctx: RecipeContext) => Math.min(ctx.width, ctx.height);

// ---------- transitions (placed at the END of the scene; the next scene should start on `color`) ----------
const circleTr = recipe({
  id: 'circle-cover', name: 'Transição círculo', category: 'transicao', tags: ['transição', 'círculo', 'cobertura', 'objeto'], energy: 'média',
  description: 'Um círculo nasce de um ponto (de preferência de um objeto da cena) e cobre o quadro na cor da próxima cena. Não o faça nascer dentro de um card ou da tela do celular (lê como um furo); se precisar, dê uma borda (ring).',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent, 'cor (= fundo da próxima cena)'), x: point(0.5, 'origem x (fração)'), y: point(1, 'origem y (fração; padrão 1 = borda de baixo: nasce de fora do conteúdo, não em cima do título)'), length: lengthParam(0.45, 0.3, 0.8),
    ring: z.string().regex(/^(#[0-9a-fA-F]{3,8})?$/, 'cor hex (#RRGGBB) ou vazio').default('').describe('borda do círculo (cor; vazio = sem borda) — use quando ele nasce dentro de um card') }),
  apply: (p, ctx) => ({
    layers: [transitions.circle({ color: p.color, width: ctx.width, height: ctx.height, cx: p.x * ctx.width, cy: p.y * ctx.height, length: p.length, ...(p.ring ? { ring: p.ring } : {}) })],
    notes: `comece a próxima cena com fundo ${p.color}`,
  }),
  preview: { duration: 2, next: true },
});

const barTr = recipe({
  id: 'bar-cover', name: 'Transição barra', category: 'transicao', tags: ['transição', 'barra', 'painel', 'cobertura'], energy: 'média',
  description: 'Um painel de borda arredondada sobe (ou entra pelo lado) e cobre o quadro.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent2, 'cor (= fundo da próxima cena)'), from: z.enum(['bottom', 'top', 'left', 'right']).default('bottom').describe('de onde vem'),
    length: lengthParam(0.38, 0.28, 0.7), radius: num(160, 0, 400, 'arredondamento da borda (px)') }),
  apply: (p, ctx) => ({
    layers: [transitions.bar({ color: p.color, width: ctx.width, height: ctx.height, from: p.from, length: p.length, radius: p.radius })],
    notes: `comece a próxima cena com fundo ${p.color}`,
  }),
  preview: { duration: 2, next: true },
});

const stripesTr = recipe({
  id: 'stripes-cover', name: 'Transição faixas', category: 'transicao', tags: ['transição', 'faixas', 'diagonal', 'energia', 'cores'], energy: 'intensa',
  description: 'Três faixas diagonais varrem o quadro em cascata; a última cor fica cobrindo.',
  target: 'scene',
  params: z.object({ a: color(PALETTE.gold, '1ª faixa'), b: color(PALETTE.accent, '2ª faixa'), c: color(PALETTE.accent2, 'última faixa (= fundo da próxima cena)'),
    length: lengthParam(0.5, 0.35, 0.8), angle: num(-12, -30, 30, 'inclinação (graus)') }),
  apply: (p, ctx) => ({
    layers: transitions.stripes({ colors: [p.a, p.b, p.c], width: ctx.width, height: ctx.height, length: p.length, angle: p.angle }),
    notes: `comece a próxima cena com fundo ${p.c}`,
  }),
  preview: { duration: 2, next: true },
});

const floodContract = recipe({
  id: 'flood-contract', name: 'Inunda e recolhe', category: 'transicao', tags: ['transição', 'círculo', 'duas partes', 'objeto', 'fluido'], energy: 'média',
  description: 'A cor inunda o quadro a partir de um ponto e, já na próxima cena, recolhe para outro ponto revelando-a.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent, 'cor da inundação'), x: point(0.5, 'origem x'), y: point(0.7, 'origem y'),
    toX: point(0.5, 'ponto de recolha x (próxima cena)'), toY: point(0.3, 'ponto de recolha y (próxima cena)'), length: lengthParam(0.45, 0.3, 0.8) }),
  apply: (p, ctx) => {
    const d = coverDiameter(ctx);
    return {
      layers: [L.ellipse({ name: 'Inundação', x: p.x * ctx.width, y: p.y * ctx.height, width: d, height: d, color: p.color, fromEnd: p.length,
        keys: { scale: move(0, p.length - 1 / ctx.fps, 0, 1, E.in) } })],
      nextLayers: [L.ellipse({ name: 'Recolhe', x: p.toX * ctx.width, y: p.toY * ctx.height, width: d, height: d, color: p.color, start: 0, duration: 0.6,
        keys: { scale: move(0, 0.55, 1, 0, E.out) } })],
    };
  },
  preview: { duration: 2, next: true, nextBg: PALETTE.accent2 },
});

const irisTr = recipe({
  id: 'iris', name: 'Íris', category: 'transicao', tags: ['transição', 'íris', 'máscara', 'cinema', 'duas partes'], energy: 'calma',
  description: 'O quadro se fecha num círculo sobre um ponto de interesse e se abre na próxima cena — íris de cinema.',
  target: 'scene',
  params: z.object({ color: color('#000000', 'cor do fechamento'), x: point(0.5, 'centro x'), y: point(0.5, 'centro y'), length: lengthParam(0.5, 0.35, 0.9),
    feather: num(6, 0, 60, 'borda suave (px)') }),
  apply: (p, ctx) => {
    // just enough to clear the farthest corner from the center, so the whole close is visible
    const cx = p.x * ctx.width;
    const cy = p.y * ctx.height;
    const d = 2 * Math.max(Math.hypot(cx, cy), Math.hypot(ctx.width - cx, cy), Math.hypot(cx, ctx.height - cy), Math.hypot(ctx.width - cx, ctx.height - cy)) + p.feather * 2 + 8;
    const hole = Math.round(minSide(ctx) * 0.12);
    const lx = p.x * ctx.width - ctx.width / 2;
    const ly = p.y * ctx.height - ctx.height / 2;
    const panel = (name: string, keys: Record<string, Keyframe[]>, timing: { fromEnd?: number; start?: number; duration?: number }) =>
      L.rect({ name, x: ctx.width / 2, y: ctx.height / 2, width: ctx.width + 4, height: ctx.height + 4, color: p.color, ...timing, keys,
        masks: [{ name: 'iris', mode: 'add', inverted: true, feather: p.feather, opacity: 1, shape: 'ellipse', x: lx, y: ly, width: d, height: d, roundness: 0 }] });
    return {
      // no dead air at the cut: the close accelerates into it (no slow dot on a dark frame) and the next scene is already
      // opening from a small hole on its first frame (QA: ~0.35 s of a dot on black at the cut)
      // at most ONE frame mostly in the iris color: the close accelerates into the cut and reaches the small hole only
      // on the last frame of the scene; the next scene's first frame already shows a third of the frame opening (QA:
      // 4 frames almost all black at the cut read as dead air)
      layers: [panel('Íris fecha', { 'masks.iris.width': move(0, p.length - 1 / ctx.fps, d, hole, E.in), 'masks.iris.height': move(0, p.length - 1 / ctx.fps, d, hole, E.in) },
        { fromEnd: p.length })],
      nextLayers: [panel('Íris abre', { 'masks.iris.width': move(0, 0.45, d * 0.34, d, E.out), 'masks.iris.height': move(0, 0.45, d * 0.34, d, E.out) }, { start: 0, duration: 0.5 })],
    };
  },
  preview: { duration: 2, next: true, nextBg: PALETTE.paper },
});

const pushTr = recipe({
  id: 'push', name: 'Empurrão lateral', category: 'transicao', tags: ['transição', 'empurrar', 'painel', 'lateral', 'sombra'], energy: 'média',
  description: 'Um painel entra pela lateral com sombra e uma faixa de cor na borda, empurrando a cena para fora.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.paper, 'cor do painel (= fundo da próxima cena)'), edge: color(PALETTE.accent, 'cor da faixa da borda'),
    from: z.enum(['right', 'left']).default('right').describe('de onde vem'), length: lengthParam(0.5, 0.35, 0.8) }),
  apply: (p, ctx) => {
    const s = p.from === 'right' ? 1 : -1;
    const w = ctx.width + 40;
    const id = uid('ly');
    const panel = L.rect({ id, name: 'Painel', x: ctx.width / 2, y: ctx.height / 2, width: w, height: ctx.height + 40, color: p.color, fromEnd: p.length,
      effects: [fx.dropShadow({ name: 'sombra', angle: s > 0 ? 180 : 0, distance: 0, softness: 40, opacity: 0.4 })],
      keys: { x: move(0, p.length - 1 / ctx.fps, ctx.width / 2 + s * (w + 80), ctx.width / 2, E.inOut) } });
    const strip = L.rect({ name: 'Faixa da borda', parent: id, x: -s * (w / 2 + 14), y: 0, width: 28, height: ctx.height + 40, color: p.edge, fromEnd: p.length });
    return { layers: [panel, strip] };
  },
  preview: { duration: 2, next: true },
});

const whipTr = recipe({
  id: 'whip', name: 'Chicote', category: 'transicao', tags: ['transição', 'chicote', 'motion blur', 'rápido', 'energia'], energy: 'intensa',
  description: 'Riscos e um painel cruzam o quadro em alta velocidade com motion blur — corte com energia.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent, 'cor do painel (= fundo da próxima cena)'), streak: color(PALETTE.gold, 'cor dos riscos'), streak2: color(PALETTE.paper, 'cor do segundo risco'),
    from: z.enum(['left', 'right']).default('left').describe('de onde vem'), length: lengthParam(0.3, 0.2, 0.45) }),
  apply: (p, ctx) => {
    const s = p.from === 'left' ? -1 : 1;
    const len = p.length;
    const streak = (name: string, y: number, h: number, delay: number, c: string) =>
      L.rect({ name, x: 0, y, width: ctx.width * 0.9, height: h, radius: h / 2, color: c, motionBlur: true, fromEnd: len - delay,
        keys: { x: move(0, len - delay - 1 / ctx.fps, ctx.width / 2 + s * ctx.width * 1.2, ctx.width / 2 - s * ctx.width * 1.2, E.in) } });
    return {
      layers: [
        streak('Risco 1', ctx.height * 0.38, minSide(ctx) * 0.05, 0, p.streak),
        streak('Risco 2', ctx.height * 0.62, minSide(ctx) * 0.03, 0.05, p.streak2),
        L.rect({ name: 'Painel', x: 0, y: ctx.height / 2, width: ctx.width + 60, height: ctx.height + 40, color: p.color, motionBlur: true, fromEnd: len - 0.1,
          keys: { x: move(0, len - 0.1 - 1 / ctx.fps, ctx.width / 2 + s * ctx.width * 1.3, ctx.width / 2, E.in) } }),
      ],
    };
  },
  preview: { duration: 2, next: true },
});

const zoomThrough = recipe({
  id: 'zoom-through', name: 'Mergulho no portal', category: 'transicao', tags: ['transição', 'zoom', 'portal', 'anel', 'profundidade'], energy: 'intensa',
  description: 'Um portal com anel de cor cresce do centro e a câmera "mergulha" nele até a cor da próxima cena.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent2, 'cor de dentro (= fundo da próxima cena)'), ring: color(PALETTE.gold, 'cor do anel'),
    x: point(0.5, 'centro x'), y: point(0.5, 'centro y'), length: lengthParam(0.5, 0.35, 0.8) }),
  apply: (p, ctx) => {
    const base = 200;
    const target = coverDiameter(ctx) / base;
    return {
      layers: [L.vector([v.circle(base / 2, { name: 'disco' }), v.fill(p.color, { name: 'fill' }),
        v.group('anel', [v.circle(base / 2 + 10, { name: 'c' }), v.stroke(p.ring, 14, { name: 'stroke' })])], {
        name: 'Portal', x: p.x * ctx.width, y: p.y * ctx.height, fromEnd: p.length,
        keys: { scale: move(0, p.length - 1 / ctx.fps, 0.02, target, E.in), rotation: move(0, p.length, 0, 40, E.in) } })],
    };
  },
  preview: { duration: 2, next: true },
});

const matchCut = recipe({
  id: 'match-cut', name: 'Match cut por objeto', category: 'transicao', tags: ['transição', 'match cut', 'objeto', 'continuidade', 'duas partes'], energy: 'média',
  description: 'Uma forma pousa sobre o objeto no fim da cena e reaparece no mesmo lugar no início da próxima — a cena muda, o objeto continua.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.gold, 'cor da forma'), shape: z.enum(['circle', 'square']).default('circle').describe('forma'),
    x: point(0.5, 'posição x (sobre o objeto)'), y: point(0.5, 'posição y'), size: num(0.3, 0.08, 0.7, 'tamanho (fração do lado menor)') }),
  apply: (p, ctx) => {
    const s = minSide(ctx) * p.size;
    const shape = (name: string, keys: Record<string, Keyframe[]>, timing: { fromEnd?: number; start?: number; duration?: number }) =>
      L.rect({ name, x: p.x * ctx.width, y: p.y * ctx.height, width: s, height: s, radius: p.shape === 'circle' ? s / 2 : s * 0.18, color: p.color, ...timing, keys });
    return {
      layers: [shape('Objeto (fim)', { scale: move(0, 0.45, 0.3, 1, E.out) }, { fromEnd: 0.6 })],
      nextLayers: [shape('Objeto (início)', { scale: move(0.4, 0.35, 1, 0, E.in) }, { start: 0, duration: 0.8 })],
      notes: 'posicione x/y sobre o objeto da cena; a próxima cena começa com a forma no mesmo lugar',
    };
  },
  preview: { duration: 2, next: true, nextBg: PALETTE.accent2 },
});

// ---------- UI / product ----------
/** Rounded button that grows to fit its label at a readable size. */
function pill(ctx: RecipeContext, o: { name: string; x: number; y: number; label: string; color: string; ink: string; keys?: Record<string, Keyframe[]> }) {
  const size = Math.max(minText(ctx), Math.round(minSide(ctx) * 0.06));
  const label = o.label.replace(/\n/g, ' ');
  const bw = Math.min(ctx.width * 0.9, Math.max(minSide(ctx) * 0.56, textSize(label, size, 1).width + size * 2.4));
  // the label fits the button: shrinks to the minimum, then two lines (a taller button); last resort below the minimum
  const fitted = fitText(label, size, bw * 0.84, minText(ctx));
  const lines = fitted.text.split('\n').length;
  const ls = Math.min(fitted.size, fitSize(fitted.text, fitted.size, bw * 0.84));
  const bh = Math.max(size * 2.4, ls * (1.15 * lines + 1.25));
  const id = uid('ly');
  return {
    bw, bh,
    layers: [
      L.rect({ id, name: o.name, x: o.x, y: o.y, width: bw, height: bh, radius: bh / 2, color: o.color, keys: o.keys }),
      L.text(fitted.text, { name: `${o.name} · texto`, parent: id, x: 0, y: 0, size: ls, lineHeight: 1.15, weight: 700, color: o.ink }),
    ],
  };
}

const pressKeys = (enter: number, press: number): Keyframe[] => [
  kf(enter, 0.86, E.out), kf(enter + 0.55, 1), kf(press, 1, E.out), kf(press + 0.1, 0.94, E.soft), kf(press + 0.5, 1),
];

const cursorClick = recipe({
  id: 'cursor-click', name: 'Cursor clica no botão', category: 'ui', tags: ['ui', 'cursor', 'clique', 'botão', 'demo', 'saas'], energy: 'média',
  description: 'O cursor desliza até o botão, clica, o botão afunda e uma onda se espalha — demos de produto e SaaS.',
  target: 'scene',
  params: z.object({ label: text('Começar agora', 'texto do botão'), x: point(0.5, 'botão x'), y: point(0.55, 'botão y'),
    color: color(PALETTE.accent, 'cor do botão'), ink: color(PALETTE.ink, 'cor do texto do botão'), click: num(1.2, 0.8, 3, 'momento do clique (s)') }),
  apply: (p, ctx) => {
    const bx = p.x * ctx.width;
    const by = p.y * ctx.height;
    const b = pill(ctx, { name: 'Botão', x: bx, y: by, label: p.label, color: p.color, ink: p.ink, keys: { scale: pressKeys(0, p.click), opacity: move(0, 0.3, 0, 1) } });
    // mobile frames (9:16, 4:5): a fingertip tapping the button's lower-right corner, clear of its text; else a mouse
    const touch = ctx.height >= ctx.width * 1.2;
    // near the middle of the button (lint tap-off-center: a tap on its edge reads as a miss); a fingertip may cover part of the label
    const tip: [number, number] = touch ? [bx + b.bw * 0.1, by + b.bh * 0.12] : [bx + b.bw * 0.18, by + b.bh * 0.15];
    const size = minSide(ctx) * (touch ? 0.09 : 0.07);
    return {
      layers: [
        ...b.layers,
        L.vector([v.circle(b.bh * 0.55, { name: 'c' }), v.stroke(PALETTE.paper, Math.max(4, b.bh * 0.05), { name: 'stroke' })], {
          name: 'Onda do clique', x: tip[0], y: tip[1], start: p.click, duration: 0.6,
          keys: { scale: move(0, 0.5, 0.2, 1, E.out), opacity: move(0, 0.5, 0.8, 0, E.out) } }),
        L.cursor({ name: 'Cursor', size, color: PALETTE.paper, start: 0.2, ...(touch ? { style: 'touch' as const } : {}), points: [
          { time: 0, x: tip[0] + ctx.width * 0.3, y: tip[1] + ctx.height * 0.22 }, { time: p.click - 0.35, x: tip[0], y: tip[1] }], clicks: [p.click - 0.2] }),
      ],
    };
  },
  preview: { duration: 2.6 },
});

const toast = recipe({
  id: 'toast', name: 'Notificação (toast)', category: 'ui', tags: ['ui', 'notificação', 'toast', 'sucesso', 'app'], energy: 'calma',
  description: 'Um card de notificação desce do topo com mola calma, o ícone de sucesso se desenha e o texto entra em cascata.',
  target: 'scene',
  params: z.object({ title: text('Pagamento aprovado', 'título'), body: text('Seu pedido já está a caminho', 'texto'),
    icon: color(PALETTE.mint, 'cor do ícone'), card: color(PALETTE.paper, 'cor do card'), ink: color(PALETTE.ink, 'cor do texto'),
    y: num(0.16, 0.08, 0.8, 'posição vertical (fração)'), hold: num(1.8, 0.8, 6, 'tempo parado antes de sair (s)') }),
  apply: (p, ctx) => {
    const cw = ctx.width * 0.88;
    const min = minText(ctx);
    const icon = Math.round(min * 1.15);
    const pad = min * 0.9;
    const left = -cw / 2 + pad + icon * 2 + pad * 0.8;
    const textW = cw / 2 - left - pad;
    const title = fitText(p.title, Math.round(min * 1.15), textW, min);
    const body = fitText(p.body, min, textW, min);
    const tH = title.text.split('\n').length * title.size * 1.15;
    const bH = body.text.split('\n').length * body.size * 1.15;
    const ch = Math.max(icon * 2 + pad * 2, tH + bH + pad * 2.2);
    const cy = Math.max(ctx.height * p.y, ch / 2 + ctx.height * 0.05);
    const id = uid('ly');
    const exit = 0.55 + p.hold;
    const top = -ch / 2 + pad * 1.1;
    return {
      layers: [
        L.rect({ id, name: 'Card', x: ctx.width / 2, y: cy, width: cw, height: ch, radius: Math.min(ch * 0.2, 48), color: p.card, duration: exit + 0.4,
          effects: [fx.dropShadow({ name: 'sombra', angle: 90, distance: 10, softness: 30, opacity: 0.25 })],
          keys: { y: [kf(0, -ch, E.soft), kf(0.6, cy), kf(exit, cy, E.in), kf(exit + 0.35, -ch)] } }),
        L.vector([v.circle(icon, { name: 'disco' }), v.fill(p.icon, { name: 'fill' }), v.check(icon * 1.1, { name: 'check', color: p.card, width: icon * 0.18, draw: { at: 0.45, duration: 0.4 } })], {
          name: 'Ícone', parent: id, x: -cw / 2 + pad + icon, y: 0, duration: exit + 0.4, keys: { scale: move(0.3, 0.45, 0, 1, E.soft) } }),
        L.text(title.text, { name: 'Título', parent: id, x: left, y: top, anchorX: 0, anchorY: 0, align: 'left', size: title.size, weight: 700, color: p.ink, duration: exit + 0.4,
          lineHeight: 1.15, keys: { opacity: move(0.38, 0.35, 0, 1, E.out) } }),
        L.text(body.text, { name: 'Texto', parent: id, x: left, y: top + tH + pad * 0.2, anchorX: 0, anchorY: 0, align: 'left', size: body.size, weight: 500, color: p.ink,
          lineHeight: 1.15, duration: exit + 0.4, keys: { opacity: move(0.48, 0.35, 0, 0.8, E.out) } }),
      ],
    };
  },
  preview: { duration: 3.4 },
});

const toggle = recipe({
  id: 'toggle', name: 'Interruptor', category: 'ui', tags: ['ui', 'toggle', 'switch', 'liga', 'configuração'], energy: 'calma',
  description: 'Um interruptor entra, o botão desliza para "ligado" e o trilho muda de cor — configurações e antes/depois.',
  target: 'scene',
  params: z.object({ label: z.string().max(40).default('Modo turbo').describe('rótulo acima (pode ficar vazio)'), on: color(PALETTE.mint, 'cor ligado'),
    off: color('#4A505C', 'cor desligado'), x: point(0.5, 'x'), y: point(0.5, 'y'), at: num(0.9, 0.5, 4, 'momento em que liga (s)') }),
  apply: (p, ctx) => {
    const tw = minSide(ctx) * 0.34;
    const th = tw * 0.52;
    const k = th * 0.8;
    const id = uid('ly');
    const travel = tw / 2 - th / 2;
    const layers: LayerSpec[] = [
      L.rect({ id, name: 'Trilho', x: p.x * ctx.width, y: p.y * ctx.height, width: tw, height: th, radius: th / 2, color: p.off,
        keys: { scale: move(0, 0.55, 0.86, 1, E.out), opacity: move(0, 0.3, 0, 1), color: move(p.at, 0.3, p.off, p.on, E.inOut) } }),
      L.ellipse({ name: 'Botão', parent: id, x: -travel, y: 0, width: k, height: k, color: PALETTE.paper,
        keys: { opacity: move(0, 0.3, 0, 1), x: move(p.at, 0.35, -travel, travel, E.out), scaleX: [kf(p.at, 1, E.out), kf(p.at + 0.12, 1.15, E.soft), kf(p.at + 0.45, 1)] } }),
    ];
    if (p.label.trim())
      layers.push(L.text(p.label, { name: 'Rótulo', x: p.x * ctx.width, y: p.y * ctx.height - th * 1.05, size: fitSize(p.label, th * 0.5, ctx.width * 0.8), weight: 600,
        color: PALETTE.paper, keys: { opacity: move(0.15, 0.4, 0, 1, E.out) } }));
    return { layers };
  },
  preview: { duration: 2.4 },
});

const buttonPress = recipe({
  id: 'button-press', name: 'Toque no botão', category: 'ui', tags: ['ui', 'toque', 'mobile', 'botão', 'tap'], energy: 'média',
  description: 'Um dedo virtual toca o botão: o ponto de toque encolhe, o botão afunda e volta com mola calma — demos mobile.',
  target: 'scene',
  params: z.object({ label: text('Comprar', 'texto do botão'), color: color(PALETTE.paper, 'cor do botão'), ink: color(PALETTE.ink, 'cor do texto'),
    x: point(0.5, 'x'), y: point(0.6, 'y'), tap: num(1, 0.6, 3, 'momento do toque (s)') }),
  apply: (p, ctx) => {
    const bx = p.x * ctx.width;
    const by = p.y * ctx.height;
    const b = pill(ctx, { name: 'Botão', x: bx, y: by, label: p.label, color: p.color, ink: p.ink, keys: { scale: pressKeys(0, p.tap), opacity: move(0, 0.3, 0, 1) } });
    const dot = b.bh * 0.7;
    return {
      layers: [
        ...b.layers,
        L.ellipse({ name: 'Ponto de toque', x: bx + b.bw * 0.2, y: by + b.bh * 0.1, width: dot, height: dot, color: PALETTE.muted, start: p.tap - 0.3, duration: 0.8,
          keys: { scale: [kf(0, 1.6, E.out), kf(0.3, 1, E.out), kf(0.5, 1, E.in), kf(0.75, 0.6)], opacity: [kf(0, 0, E.out), kf(0.2, 0.55, E.out), kf(0.5, 0.55, E.in), kf(0.75, 0)] } }),
      ],
    };
  },
  preview: { duration: 2.4 },
});

const cardStack = recipe({
  id: 'card-stack', name: 'Pilha de cards', category: 'ui', tags: ['ui', 'cards', 'pilha', 'produto', 'galeria'], energy: 'média',
  description: 'Três cards sobem em cascata e pousam empilhados com leves rotações — galerias, planos e recursos.',
  target: 'scene',
  params: z.object({ a: color(PALETTE.accent2, 'card de trás'), b: color(PALETTE.accent, 'card do meio'), c: color(PALETTE.paper, 'card da frente'),
    gap: num(0.12, 0.06, 0.25, 'intervalo entre cards (s)'), y: point(0.5, 'y') }),
  apply: (p, ctx) => {
    const cw = minSide(ctx) * 0.62;
    const ch = cw * 1.25;
    const cy = p.y * ctx.height;
    const spec = [
      { c: p.a, rot: -8, dy: -40 },
      { c: p.b, rot: 5, dy: -18 },
      { c: p.c, rot: 0, dy: 0 },
    ];
    return {
      layers: spec.flatMap((s, i) => {
        const id = uid('ly');
        const t = i * p.gap;
        const line = (n: number, w: number) => L.rect({ name: `Card ${i + 1} · linha ${n}`, parent: id, x: -cw / 2 + cw * 0.1 + (cw * w) / 2, y: -ch * 0.28 + n * ch * 0.1,
          width: cw * w, height: ch * 0.04, radius: ch * 0.02, color: i === 2 ? PALETTE.ink : PALETTE.paper, opacity: 0.25 });
        return [
          L.rect({ id, name: `Card ${i + 1}`, x: ctx.width / 2, y: cy + s.dy, width: cw, height: ch, radius: cw * 0.08, color: s.c,
            effects: [fx.dropShadow({ name: 'sombra', angle: 90, distance: 16, softness: 36, opacity: 0.3 })],
            keys: { y: move(t, 0.65, ctx.height + ch * 0.75, cy + s.dy, E.soft), rotation: move(t, 0.65, s.rot * 3, s.rot, E.soft) } }),
          line(0, 0.5), line(1, 0.72), line(2, 0.6),
        ];
      }),
    };
  },
  preview: { duration: 2.4 },
});

// ---------- backgrounds (placed at the back) ----------
const gradientShift = recipe({
  id: 'gradient-shift', name: 'Gradiente vivo', category: 'fundo', tags: ['fundo', 'gradiente', 'ambiente', 'sutil', 'loop'], energy: 'calma',
  description: 'Fundo em gradiente cujo ângulo respira devagar — nunca parado, nunca chamando atenção.',
  target: 'scene',
  params: z.object({ from: color('#1E2C66', 'cor 1'), to: color('#6A2148', 'cor 2'), speed: num(0.1, 0.03, 0.4, 'ciclos por segundo') }),
  apply: (p, ctx) => {
    const w = ctx.width;
    const h = ctx.height;
    const g = 'props.items.bg.items.fill.gradient';
    return {
      placement: 'bottom',
      layers: [L.vector([v.group('bg', [v.rect(w * 1.2, h * 1.2, { name: 'rect' }),
        v.fill(v.linearGradient([p.from, p.to], { x1: -w / 2, y1: -h / 2, x2: w / 2, y2: h / 2 }), { name: 'fill' })])], {
        name: 'Fundo gradiente', x: w / 2, y: h / 2,
        expressions: {
          [`${g}.x1`]: expr.oscillate(p.speed, w * 0.6), [`${g}.y2`]: expr.oscillate(p.speed, h * 0.4, 0.25),
          [`${g}.x2`]: expr.oscillate(p.speed, w * 0.35, 0.5),
        } })],
    };
  },
  preview: { duration: 3 },
});

const floatingShapes = recipe({
  id: 'floating-shapes', name: 'Formas flutuando', category: 'fundo', tags: ['fundo', 'formas', 'flutuar', 'ambiente', 'geométrico'], energy: 'calma',
  description: 'Formas suaves espalhadas que flutuam e giram devagar, em baixa opacidade — profundidade sem ruído.',
  target: 'scene',
  params: z.object({ count: z.number().int().min(3).max(16).default(8).describe('quantidade'), seed: z.number().int().min(0).max(9999).default(7).describe('semente'),
    a: color(PALETTE.accent, 'cor 1'), b: color(PALETTE.accent2, 'cor 2'), c: color(PALETTE.gold, 'cor 3'), opacity: num(0.22, 0.08, 0.5, 'opacidade') }),
  apply: (p, ctx) => {
    const colors = [p.a, p.b, p.c];
    const r = (i: number) => rand(p.seed, i);
    const spots = scatter(p.count, p.seed, rand);
    const s = minSide(ctx);
    return {
      placement: 'bottom',
      layers: Array.from({ length: p.count }, (_, i) => {
        const size = s * (0.08 + r(i * 7) * 0.16);
        const kind = i % 3;
        const c = colors[i % 3];
        const x = ctx.width * (0.06 + spots[i][0] * 0.88);
        const y = ctx.height * (0.05 + spots[i][1] * 0.9);
        const items = kind === 0 ? [v.circle(size / 2), v.fill(c)]
          : kind === 1 ? [v.rect(size, size, { roundness: size * 0.22 }), v.fill(c)]
          : [v.circle(size / 2), v.stroke(c, size * 0.12)];
        return L.vector(items, {
          name: `Forma ${i + 1}`, x, y, opacity: 0, rotation: r(i * 7 + 3) * 90,
          keys: { opacity: move(i * 0.07, 0.8, 0, p.opacity, E.out) },
          expressions: { y: expr.oscillate(0.12 + r(i * 7 + 4) * 0.12, 18 + r(i * 7 + 5) * 24, r(i * 7 + 6)), rotation: expr.wiggle(0.3, 10, i + 1) },
        });
      }),
    };
  },
  preview: { duration: 3 },
});

const gridDots = recipe({
  id: 'grid-dots', name: 'Grade de pontos', category: 'fundo', tags: ['fundo', 'pontos', 'grade', 'tech', 'textura'], energy: 'calma',
  description: 'Uma grade de pontos discreta que deriva devagar — textura tech para fundos lisos.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.paper, 'cor dos pontos'), spacing: num(60, 30, 160, 'espaçamento (px)'), size: num(8, 2, 16, 'diâmetro (px)'), opacity: num(0.42, 0.05, 0.8, 'opacidade') }),
  apply: (p, ctx) => {
    const cols = Math.ceil(ctx.width / p.spacing) + 2;
    const rows = Math.ceil(ctx.height / p.spacing) + 2;
    const grid = L.vector([
      v.group('grade', [
        v.group('linha', [v.circle(p.size / 2, { name: 'ponto' }), v.fill(p.color, { name: 'fill' }), v.repeater(cols, { name: 'colunas', x: p.spacing })]),
        v.repeater(rows, { name: 'linhas', y: p.spacing }),
      ]),
    ], { name: 'Grade de pontos', x: -p.spacing, y: -p.spacing, opacity: 0,
      keys: { opacity: move(0, 1, 0, p.opacity, E.out) },
      expressions: { y: expr.oscillate(0.08, p.spacing * 0.3), x: expr.oscillate(0.06, p.spacing * 0.3, 0.25) } });
    return { placement: 'bottom', layers: [grid] };
  },
  preview: { duration: 3 },
});

// ---------- camera ----------
const parallax = recipe({
  id: 'parallax-layers', name: 'Parallax em camadas', category: 'camera', tags: ['câmera', 'parallax', 'profundidade', 'fundo', 'deriva'], energy: 'calma',
  description: 'Três planos de formas derivam em velocidades diferentes (o de perto mais rápido e desfocado) — profundidade de câmera.',
  target: 'scene',
  params: z.object({ seed: z.number().int().min(0).max(9999).default(3).describe('semente'), color: color(PALETTE.accent2, 'cor dos planos'),
    accent: color(PALETTE.gold, 'cor do plano da frente'), drift: num(1, 0.3, 2.5, 'intensidade da deriva'), toward: z.enum(['left', 'right']).default('left').describe('sentido') }),
  apply: (p, ctx) => {
    const s = minSide(ctx);
    const dir = p.toward === 'left' ? -1 : 1;
    const plane = (name: string, n: number, size: number, opacity: number, travel: number, c: string, salt: number, blur = 0) => {
      const spots = scatter(n, p.seed + salt, rand);
      const items = Array.from({ length: n }, (_, i) => {
        const r = (k: number) => rand(p.seed + salt, i * 5 + k);
        const d = size * (0.6 + r(0) * 0.8);
        return v.group(`f${i}`, [v.circle(d / 2), v.fill(c)], { x: (spots[i][0] - 0.5) * ctx.width * 1.3, y: (spots[i][1] - 0.5) * ctx.height * 0.95 });
      });
      return L.vector(items, {
        name, x: ctx.width / 2, y: ctx.height / 2, opacity,
        ...(blur ? { effects: [fx.blur(blur, { name: 'profundidade' })] } : {}),
        keys: { x: move(0, ctx.duration, ctx.width / 2 - dir * travel / 2, ctx.width / 2 + dir * travel / 2, ease.linear) },
        // constant speed on purpose: a camera already moving (the cut hides start and stop)
      });
    };
    return {
      placement: 'bottom',
      layers: [
        plane('Plano fundo', 5, s * 0.4, 0.12, 40 * p.drift, p.color, 1),
        plane('Plano meio', 7, s * 0.16, 0.22, 120 * p.drift, p.color, 2),
        plane('Plano frente', 6, s * 0.06, 0.5, 260 * p.drift, p.accent, 3, 3),
      ],
    };
  },
  preview: { duration: 3 },
});

// ---------- whole scenes (bring their own background) ----------
const bg = (ctx: RecipeContext, c: string) => L.rect({ name: 'Fundo', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, color: c });

const hook = recipe({
  id: 'hook-kinetic', name: 'Gancho cinético', category: 'cena', tags: ['cena', 'gancho', 'abertura', 'reels', 'pergunta', 'tipografia'], energy: 'intensa',
  description: 'Abertura de reels em três batidas: frase curta, palavra gigante na cor de destaque e complemento, com traço que sublinha.',
  target: 'scene',
  params: z.object({ line1: text('Você ainda', 'linha 1 (curta)'), line2: text('perde horas', 'linha 2 (a palavra forte)'), line3: text('editando vídeo?', 'linha 3'),
    background: color(PALETTE.ink, 'fundo'), color: color(PALETTE.paper, 'texto'), accent: color(PALETTE.accent, 'destaque'),
    glitch: z.boolean().default(false).describe('golpes de glitch na palavra forte (quando ela pousa e perto do fim) — gancho tech/erro') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    // a style's display font: measured and set here (caps/tracking too), so its wider letters keep the size
    const tf = ctx.titleFont;
    const caseOf = (t: string) => (tf?.caps ? t.toUpperCase() : t);
    const [t1, t2, t3] = [caseOf(p.line1), caseOf(p.line2), caseOf(p.line3)];
    const font = tf ? { family: tf.family, weight: tf.weight } : undefined;
    const tall = ctx.height >= W;
    // the strong word follows the short side: in a wide frame 0.13·H reads as a portrait layout shrunk; in a tall frame
    // the two support lines are a little bigger (the hook reads as one block across the width)
    // the strong line rides its own push and the group's: at the end of both it stays inside the safe area (≤ 90% of
    // the width, Reels margins)
    const ownPush = 0.05;
    const groupPush = 0.04;
    const strongW = Math.floor((W * 0.9) / ((1 + ownPush) * (1 + groupPush)));
    const big = Math.min(ctx.height * (tall ? 0.13 : 0.2), fitSize(t2, 400, strongW, undefined, font));
    const small = Math.min(big * (tall ? 0.55 : 0.45), fitSize(t1, 200, W * 0.8, undefined, font));
    const mid = Math.min(big * (tall ? 0.62 : 0.55), fitSize(t3, 200, W * 0.84, undefined, font));
    const styled = (size: number, weight: number) => (tf ? { font: tf.family, weight: tf.weight, letterSpacing: Math.round(tf.tracking * size * 10) / 10 } : { weight });
    const cy = ctx.height * 0.47;
    const y1 = cy - big * 0.5 - small * 0.9;
    // the underline sits below descenders and cedillas (ç, g, p…), line 3 a little lower to keep its gap
    const underY = cy + big * 0.72;
    const y3 = Math.max(cy + big * 0.5 + mid * 1.05, underY + Math.max(8, big * 0.07) / 2 + mid * 0.8);
    const underline = W * 0.5;
    // optional type hits: when the strong word lands (end of its rise) and near the end; effect + overlay on the same times
    const hits = [1.0, Math.max(1.4, ctx.duration - 0.35)];
    const glitchFx = p.glitch ? { effects: [fx.glitch({ name: 'golpe', times: hits, duration: 0.22, amount: 0.1, rgbSplit: 16, slices: 7, seed: 3 })] } : {};
    return {
      placement: 'bottom',
      layers: [
        bg(ctx, p.background),
        // the three lines and the underline ride one slow push: long lines shrink, a push on one of them would be too small
        ...pushGroup([
        L.text(t1, { name: 'Linha 1', x: W / 2, y: y1, size: small, fit: { width: Math.round(W * 0.8) }, ...styled(small, 600), color: p.color, animate: textAnim.rise({ delay: 0.1, stagger: 0.02 }) }),
        L.text(t2, { name: 'Linha 2', x: W / 2, y: cy, size: big, fit: { width: strongW }, ...styled(big, 800), color: p.accent, animate: textAnim.rise({ delay: 0.4, stagger: 0.03, duration: 0.6 }),
          keys: { scale: push(1.15, ctx.duration - 0.05, ownPush) }, ...glitchFx }),
        // the third beat lands word by word from 1.2 s to ~2 s: the hook keeps moving through its first two seconds
        // (lint hook-static, QA round 3: done by 1.5 s, the frame sat still until the cut)
        L.text(t3, { name: 'Linha 3', x: W / 2, y: y3, size: mid, fit: { width: Math.round(W * 0.84) }, ...styled(mid, 600), color: p.color,
          animate: textAnim.words({ delay: 1.2, stagger: Math.min(0.16, 0.5 / Math.max(1, t3.trim().split(/\s+/).length - 1)) }) }),
        L.rect({ name: 'Sublinhado', x: W / 2 - underline / 2, y: underY, anchorX: 0, width: underline, height: Math.max(8, big * 0.07), radius: big * 0.035,
          color: p.accent, keys: { scaleX: move(0.95, 0.5, 0, 1, E.out), opacity: move(0.95, 0.08, 0, 1) } }),
        ], { x: W / 2, y: cy, from: 1.2, to: ctx.duration - 0.05, amount: groupPush, name: 'Gancho' }),
        ...(p.glitch
          ? [L.procedural('fx.glitch', { name: 'Glitch · artefatos', x: W / 2, y: ctx.height / 2, width: W, height: ctx.height, blend: 'screen',
              params: { times: hits, every: 0, duration: 0.22 } })]
          : []),
      ],
    };
  },
  preview: { duration: 3.2 },
});

const productHero = recipe({
  id: 'product-hero', name: 'Produto herói', category: 'cena', tags: ['cena', 'produto', 'herói', 'lançamento', 'sombra', 'flutuar'], energy: 'média',
  description: 'O produto sobe com mola sobre um brilho, ganha sombra que respira e flutua; título e apoio entram depois.',
  target: 'scene',
  params: z.object({
    assetId: z.string().default('').describe('id do asset do produto (vazio = forma de exemplo)'), productWidth: num(420, 120, 1400, 'largura do produto (px)'),
    productHeight: num(820, 120, 1800, 'altura do produto (px)'), title: text('Novo sabor', 'título'), subtitle: z.string().max(80).default('100% natural').describe('apoio (pode ficar vazio)'),
    background: color('#16263A', 'fundo'), glow: color(PALETTE.gold, 'cor do brilho'), color: color(PALETTE.paper, 'cor do texto'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    // wide frames: two columns — the product on the left, title + support on the right (left-aligned)
    const wide = W > H;
    const k = Math.min(1, (H * (wide ? 0.62 : 0.48)) / p.productHeight, (W * (wide ? 0.3 : 0.6)) / p.productWidth);
    const pw = p.productWidth * k;
    const ph = p.productHeight * k;
    const px = wide ? W * 0.3 : W / 2;
    const py = H * 0.5;
    // enters with a spring, then keeps a slow push-in until the scene ends
    const enter = { y: move(0.2, 0.75, H + ph * 0.7, py, E.soft), rotation: move(0.2, 0.75, 12, 0, E.soft), scale: push(0.95, ctx.duration - 0.05, 0.06) };
    const float = { y: expr.oscillate(0.4, 12, 0.25) };
    const product = p.assetId
      ? L.image(p.assetId, { name: 'Produto', x: px, y: py, width: pw, height: ph, keys: enter, expressions: float })
      : L.vector([
        v.group('corpo', [v.rect(pw, ph * 0.82, { name: 'r', y: ph * 0.09, roundness: pw * 0.22 }), v.fill(v.linearGradient([PALETTE.paper, '#D8D1C2'], { x1: -pw / 2, x2: pw / 2 }), { name: 'fill' })]),
        v.group('tampa', [v.rect(pw * 0.42, ph * 0.16, { name: 'r', y: -ph * 0.42, roundness: pw * 0.06 }), v.fill(PALETTE.accent, { name: 'fill' })]),
        v.group('rotulo', [v.rect(pw * 0.8, ph * 0.26, { name: 'r', y: ph * 0.12, roundness: pw * 0.04 }), v.fill(PALETTE.accent2, { name: 'fill' })]),
      ], { name: 'Produto (exemplo)', x: px, y: py, keys: enter, expressions: float });
    const title = wide ? Math.min(H * 0.13, fitSize(p.title, 220, W * 0.34)) : Math.min(H * 0.07, fitSize(p.title, 200, W * 0.84));
    // text column: centered above the product (portrait) or left-aligned at half the width (wide)
    const tx = wide ? W * 0.5 : W / 2;
    const ty = wide ? H * 0.47 - title * 0.3 : H * 0.14;
    const sub = Math.max(minText(ctx), Math.round(title * 0.45));
    const side = wide ? { align: 'left' as const, anchorX: 0 } : {};
    const layers: LayerSpec[] = [
      bg(ctx, p.background),
      L.vector([v.circle(Math.max(pw, ph) * 0.7, { name: 'c' }), v.fill(v.radialGradient([[0, `${hex6(p.glow)}88`], [1, `${hex6(p.glow)}00`]], { r: Math.max(pw, ph) * 0.7 }), { name: 'fill' })], {
        name: 'Brilho', x: px, y: py, keys: { scale: move(0, 0.9, 0.6, 1, E.out), opacity: move(0, 0.6, 0, 1, E.out) } }),
      L.ellipse({ name: 'Sombra', x: px, y: py + ph * 0.56, width: pw * 0.9, height: pw * 0.16, color: '#000000', opacity: 0.35,
        effects: [fx.blur(14, { name: 'suave' })], keys: { scaleX: move(0.2, 0.75, 0.3, 1, E.soft), opacity: move(0.35, 0.5, 0, 0.35, E.out) }, expressions: { scaleX: expr.oscillate(0.4, -0.05, 0.25) } }),
      product,
      L.text(p.title, { name: 'Título', x: tx, y: ty, size: title, weight: 800, color: p.color, ...side, animate: textAnim.rise({ delay: 0.75, stagger: 0.03 }),
        keys: { scale: push(1.4, ctx.duration - 0.05, 0.04) } }),
    ];
    if (p.subtitle.trim())
      layers.push(L.text(p.subtitle, { name: 'Apoio', x: tx, y: ty + title * (wide ? 0.95 : 1.05), size: wide ? sub : Math.round(title * 0.45), weight: 500, color: p.color, ...side,
        animate: textAnim.words({ delay: 1.05, stagger: 0.07 }) }));
    return { placement: 'bottom', layers };
  },
  preview: { duration: 3.4 },
});

const ICONS = [
  (c: string, s: number) => [v.check(s, { color: c, width: s * 0.16 })],
  (c: string, s: number) => [v.star(5, s * 0.45, s * 0.2, { outerRoundness: 20 }), v.fill(c)],
  (c: string, s: number) => [v.ring(s * 0.36, { color: c, width: s * 0.14, progress: 75 })],
  (c: string, s: number) => [v.path([[s * 0.08, -s * 0.45], [-s * 0.25, s * 0.05], [0, s * 0.05], [-s * 0.08, s * 0.45], [s * 0.25, -s * 0.05], [0, -s * 0.05]], { closed: true }), v.fill(c)],
];

const featureGrid = recipe({
  id: 'feature-grid', name: 'Grade de recursos', category: 'cena', tags: ['cena', 'recursos', 'benefícios', 'grade', 'produto', 'saas'], energy: 'média',
  description: 'Título e quatro cards de recurso (ícone + rótulo) que surgem em cascata numa grade 2×2.',
  target: 'scene',
  params: z.object({ title: text('Por que usar', 'título'), items: z.string().max(160).default('Rápido|Seguro|Simples|Bonito').describe('4 rótulos separados por |'),
    background: color(PALETTE.ink, 'fundo'), card: color(PALETTE.ink2, 'cor dos cards'), color: color(PALETTE.paper, 'texto'), accent: color(PALETTE.accent, 'ícones') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const labels = [...p.items.split('|').map((s) => s.trim()).filter(Boolean), '', '', '', ''].slice(0, 4);
    const portrait = H > W;
    // wide frames: two columns — the title (wrapped, left-aligned) on the left, the grid big on the right
    const wide = W > H;
    const cw = portrait ? W * 0.42 : wide ? H * 0.36 : W * 0.2;
    const ch = cw * 0.9;
    const gap = cw * 0.1;
    // wide: a title of several words goes on two balanced lines first, then shrinks only if it still does not fit
    const words = p.title.trim().split(/\s+/);
    const cut = words.length > 2 && !p.title.includes('\n')
      ? words.reduce((best, _, i) => (i && Math.abs(words.slice(0, i).join(' ').length * 2 - p.title.trim().length) < Math.abs(words.slice(0, best).join(' ').length * 2 - p.title.trim().length) ? i : best), 1)
      : 0;
    const stacked = cut ? `${words.slice(0, cut).join(' ')}\n${words.slice(cut).join(' ')}` : p.title;
    const head = wide ? { text: stacked, size: Math.max(minText(ctx), fitSize(stacked, Math.round(H * 0.11), W * 0.36)) } : { text: p.title, size: Math.min(H * 0.065, fitSize(p.title, 200, W * 0.84)) };
    const title = head.size;
    // title + two rows of cards, centered vertically as one block (wide: the grid alone, centered on the right column)
    const block = wide ? 2 * ch + gap : title * 1.8 + 2 * ch + gap;
    const top = (H - block) / 2 + (wide ? 0 : title * 1.8) + ch / 2;
    const gx = wide ? W * 0.7 : W / 2;
    const layers: LayerSpec[] = [
      bg(ctx, p.background),
      L.text(head.text, { name: 'Título', ...(wide ? { x: W * 0.08, y: H / 2, align: 'left' as const, anchorX: 0, lineHeight: 1.08 } : { x: W / 2, y: top - ch / 2 - title * 0.9 }),
        size: title, weight: 800, color: p.color, animate: textAnim.rise({ delay: 0, stagger: 0.025 }),
        keys: { scale: push(0.8, ctx.duration - 0.05, 0.05) } }),
    ];
    // the whole grid rides a slow push once the cascade is in: a long title shrinks, so its own push is too small to
    // carry the scene (pacing by area — the cards are what fills the frame)
    const grid = uid('ly');
    const gy = top + (ch + gap) / 2;
    layers.push(L.null({ id: grid, name: 'Grade', x: gx, y: gy, keys: { scale: push(1.3, ctx.duration - 0.05, 0.05) } }));
    labels.forEach((label, i) => {
      if (!label) return;
      const id = uid('ly');
      const x = (i % 2 ? 1 : -1) * (cw / 2 + gap / 2);
      const y = top + Math.floor(i / 2) * (ch + gap) - gy;
      // the cascade starts right after the cut: after a wipe the grid must not sit empty (transition-gap)
      const t = 0.2 + i * 0.1;
      const icon = cw * 0.3;
      layers.push(
        L.rect({ id, name: `Card ${i + 1}`, parent: grid, x, y, width: cw, height: ch, radius: cw * 0.1, color: p.card,
          keys: { scale: move(t, 0.6, 0.86, 1, E.out), opacity: move(t, 0.35, 0, 1, E.out) } }),
        L.vector(ICONS[i](p.accent, icon), { name: `Ícone ${i + 1}`, parent: id, x: 0, y: -ch * 0.14, keys: { scale: move(t + 0.15, 0.55, 0, 1, E.soft) } }),
        L.text(label, { name: `Rótulo ${i + 1}`, parent: id, x: 0, y: ch * 0.27, size: fitSize(label, cw * 0.15, cw * 0.84), weight: 700, color: p.color,
          keys: { opacity: move(t + 0.2, 0.35, 0, 1, E.out) } }),
      );
    });
    return { placement: 'bottom', layers };
  },
  preview: { duration: 3 },
});

const ctaFinal = recipe({
  id: 'cta-final', name: 'CTA final', category: 'cena', tags: ['cena', 'cta', 'fechamento', 'marca', 'botão', 'final'], energy: 'média',
  description: 'Fechamento: marca entra com mola calma, a tagline palavra a palavra e o botão de ação se abre e pulsa de leve.',
  target: 'scene',
  params: z.object({ brand: text('motionlabs', 'marca'), tagline: z.string().max(80).default('vídeos que se movem por você').describe('tagline (pode ficar vazia)'),
    cta: text('Teste grátis', 'texto do botão'), url: z.string().max(60).default('motionlabs.app').describe('endereço (pode ficar vazio)'),
    background: color(PALETTE.ink, 'fundo'), color: color(PALETTE.paper, 'texto'), accent: color(PALETTE.accent, 'botão'), ink: color(PALETTE.ink, 'texto do botão') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    // the brand carries the end card: bigger in square/landscape frames, where H is the short side
    const brand = Math.min(H * (H > W ? 0.1 : 0.17), fitSize(p.brand, 300, W * 0.8));
    const cy = H * 0.4;
    const min = minText(ctx);
    // the tagline sits under the brand and the button under the tagline (a big brand in a wide frame pushes them down)
    const tag = p.tagline.trim() ? fitText(p.tagline, Math.max(min, Math.round(brand * 0.4)), W * 0.84, min) : null;
    const tagH = tag ? tag.text.split('\n').length * tag.size * 1.15 : 0;
    const tagY = cy + brand * 0.75 + tagH / 2;
    const by = Math.max(H * 0.62, (tag ? tagY + tagH / 2 : cy + brand * 0.6) + Math.min(W, H) * 0.09);
    const b = pill(ctx, { name: 'Botão', x: W / 2, y: by, label: p.cta, color: p.accent, ink: p.ink,
      keys: { scaleX: move(0.1, 0.3, 0, 1, E.out) } });
    const [btn, label] = b.layers;
    // the cover opens on a finished call: the brand is whole from frame 0 (it only settles) and the rest follows within
    // ~0.6 s — a bare or brand-only frame after the cover reads as an empty end card (lint thin-after-cover)
    const layers: LayerSpec[] = [
      bg(ctx, p.background),
      L.text(p.brand, { name: 'Marca', x: W / 2, y: cy, size: brand, weight: 800, color: p.color,
        keys: { scale: [...move(0.05, 0.35, 0.85, 1, E.soft), ...push(0.8, ctx.duration - 0.05, 0.05).slice(1)] } }),
      { ...btn, expressions: { scale: expr.oscillate(1.1, 0.025) } },
      { ...label, keyframes: { opacity: move(0.25, 0.2, 0, 1, E.out) } },
    ];
    if (tag)
      layers.push(L.text(tag.text, { name: 'Tagline', x: W / 2, y: tagY, size: tag.size, weight: 500, color: p.color,
        lineHeight: 1.15, animate: textAnim.words({ delay: 0.05, stagger: 0.05 }) }));
    if (p.url.trim())
      layers.push(L.text(p.url, { name: 'Endereço', x: W / 2, y: by + b.bh * 1.05, size: Math.max(min, fitSize(p.url, min, W * 0.8)), weight: 500, color: p.color,
        keys: { opacity: move(0.3, 0.3, 0, 0.75, E.out) } }));
    // the whole end card rides a slow push once it is in (a long brand shrinks: its own push alone is too small)
    return { placement: 'bottom', layers: [layers[0], ...pushGroup(layers.slice(1), { x: W / 2, y: (cy + by) / 2, from: 1.5, to: ctx.duration - 0.05, name: 'Fechamento' })] };
  },
  preview: { duration: 3.4 },
});

export const SCENE_RECIPES = [
  circleTr, barTr, stripesTr, floodContract, irisTr, pushTr, whipTr, zoomThrough, matchCut,
  cursorClick, toast, toggle, buttonPress, cardStack,
  gradientShift, floatingShapes, gridDots, parallax,
  hook, productHero, featureGrid, ctaFinal,
];
