/**
 * "Momentos premiados": three moments that scored 8.5+ in blind reviews, as recipes.
 *
 *   reveal-pullback    the frame is full of chaos (cards piled and tilted); the camera pulls back and the chaos turns out to be
 *                      the SCREEN of a phone, which settles in the middle (and the cards organize themselves)
 *   object-through-cuts  one object (coin or icon) crosses a cut: pose (x, y, size, angle) at the end of scene A = pose at the
 *                      start of scene B. Chain the recipe on the next scene to cross a second / third cut
 *   icon-match-cut     an icon grows and aligns in scene A and, at the cut, sits exactly where scene B has its badge/button;
 *                      there a disc blooms behind it (the icon "becomes" the seal)
 */
import { z } from 'zod';
import { rand } from '../../model/ml';
import { uid } from '../../model/project';
import type { Easing, Keyframe } from '../../model/schema';
import { RecipeRefusal, recipe, type RecipeContext } from '../types';
import { ICON_NAMES } from '../../vector/icons';
import { ease, icon as I, kf, layer as L, v, type LayerSpec } from '../../sdk';
import { E, PALETTE, color, fitText, minText, move, num, text } from '../helpers';

const minSide = (ctx: RecipeContext) => Math.min(ctx.width, ctx.height);
const bez = (x1: number, y1: number, x2: number, y2: number): Easing => ({ type: 'cubicBezier', x1, y1, x2, y2 });
/** accelerates into the cut / decelerates out of it: the speed at the cut is the same on both sides */
const INTO = bez(0.5, 0, 0.9, 0.7);
const OUTOF = bez(0.1, 0.3, 0.5, 1);
const SWOOP = bez(0.45, 0, 0.55, 1);

// ======================================================================================================================
// reveal-pullback
// ======================================================================================================================
/** the screen inside the phone-frame component (component px; the device is centered in its 1080×1920 canvas) */
const SCREEN = { w: 564, h: 1204, radius: 80 };

const revealPullback = recipe({
  id: 'reveal-pullback', name: 'O caos era a tela do celular', category: 'cena', tags: ['recuo', 'revelação', 'caos', 'celular', 'tela', 'aparelho', 'câmera', 'gancho', 'momento premiado', 'anúncio mobile'], energy: 'intensa',
  description: 'O quadro começa cheio de caos (cartões e notificações empilhados, girados, se mexendo); a câmera recua e o caos encolhe até se revelar a TELA de um celular, que assenta no centro — e os cartões se organizam. Revelação de "bagunça vira produto". Ocupa a cena inteira (o fundo da cena fica em volta do aparelho); a cena precisa ter ao menos ~2,5 s.',
  target: 'scene',
  params: z.object({
    items: text('Reunião 9h|Call com cliente|Pedido #4821|Pagamento|Fatura|Lembrete|3 novas mensagens|Entrega', 'itens do caos, separados por "|" (3 a 10; viram os cartões)'),
    card: color(PALETTE.paper, 'cor dos cartões'),
    ink: color(PALETTE.ink, 'cor do texto dos cartões'),
    accent: color(PALETTE.accent, 'cor da barrinha de cada cartão'),
    screen: color(PALETTE.ink2, 'cor da tela (fundo atrás dos cartões)'),
    frame: color('#454C5E', 'cor do aparelho'),
    at: num(1.1, 0.4, 4, 'momento em que o recuo começa (s); antes, o caos enche o quadro'),
    length: num(1.1, 0.6, 2, 'duração do recuo (s)'),
    tidy: z.boolean().default(true).describe('depois do recuo, os cartões se organizam em coluna na tela (e os repetidos saem)'),
    y: num(0.5, 0.35, 0.65, 'posição vertical do aparelho no fim (fração)'),
    seed: num(7, 0, 999, 'semente da bagunça (mesma semente = mesma bagunça)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const length = Math.min(p.length, Math.max(0.6, ctx.duration - 1.1));
    const at = Math.max(0.3, Math.min(p.at, ctx.duration - length - 0.5));
    if (ctx.duration < at + length + 0.4) throw new RecipeRefusal(`a cena tem ${ctx.duration.toFixed(1)} s: o recuo precisa de ao menos ${(at + length + 0.4).toFixed(1)} s`);
    const labels = p.items.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 10);
    while (labels.length < 3) labels.push(['Lembrete', 'Aviso', 'Tarefa'][labels.length]);
    const n = labels.length;
    // device scale at rest: as big as the frame allows
    const k = Math.min(1.25, (H * 0.86) / 1240, (W * 0.82) / 600);
    const cy = H * p.y;
    // starting scale: the screen region covers the frame (plus a margin; the bezel stays out of the frame)
    const S0 = 1.12 * Math.max(W / (SCREEN.w * k), (2 * Math.max(cy, H - cy)) / (SCREEN.h * k));
    const D = ctx.duration;
    const worldId = uid('ly');
    const telaId = uid('ly');
    // text size in screen px so it reads at rest (minText in frame px ÷ the device scale)
    const sz = Math.ceil((minText(ctx) * 1.02) / k);
    const cw = Math.min(SCREEN.w - 40, Math.round(sz * 9.2));
    const layers: LayerSpec[] = [];
    layers.push(L.null({ id: worldId, name: 'Câmera do recuo', x: W / 2, y: cy,
      keys: { scale: [kf(0, S0, E.out), kf(at, S0 * 1.05, bez(0.55, 0, 0.2, 1)), kf(at + length, 1), kf(D, 1.04, E.inOut)] } }));
    layers.push(L.component('phone-frame', { name: 'Aparelho', parent: worldId, x: 0, y: 0, width: 1080, height: 1920, scale: k,
      params: { still: true, frame: p.frame, shadow: 1 } } as never));
    layers.push(L.null({ id: telaId, name: 'Tela (caos)', parent: worldId, x: 0, y: 0, scale: k }));
    layers.push(L.rect({ name: 'Fundo da tela', parent: telaId, x: 0, y: 0, width: SCREEN.w, height: SCREEN.h, radius: SCREEN.radius, color: p.screen }));
    // cards: n real ones (with text; they organize into a column) plus skeleton cards (no text) that pile up around them and leave
    const real = labels.map((label, idx) => {
      const f = fitText(label, sz, cw * 0.74, sz);
      return { label, idx, f, ch: Math.round(f.text.split('\n').length * f.size * 1.2 + f.size * 1.1) };
    });
    const ch0 = Math.max(...real.map((s) => s.ch));
    const pitch = Math.min(ch0 + sz * 0.45, (SCREEN.h - sz * 3) / n);
    const tEnd = at + length;
    const slotY = (i: number, m: number, ch: number) => ((i + 0.5) / m - 0.5) * (SCREEN.h - ch) * 0.96;
    const addCard = (o: { i: number; real?: (typeof real)[number]; ch: number }) => {
      const r = (j: number) => rand(p.seed, o.i * 11 + j);
      const span = SCREEN.w - cw;
      const isReal = !!o.real;
      const amp = isReal ? Math.max(8, (SCREEN.h / n - o.ch) * 0.3) : o.ch * 1.2;
      const rotMax = isReal ? 4 + r(4) * 5 : 6 + r(4) * 12;
      const pos = (j: number) => ({
        x: (r(j) - 0.5) * span * 0.9,
        y: (isReal ? slotY(o.real!.idx, n, o.ch) : slotY(o.i, 9, o.ch)) + (r(j + 2) - 0.5) * amp,
        rot: (r(j + 3) > 0.5 ? 1 : -1) * rotMax * (0.6 + 0.4 * r(j + 4)),
      });
      const a = pos(0);
      const b = pos(5);
      const id = uid('ly');
      const seq = layers.filter((l) => l.name.startsWith('Cartão')).length;
      const t0 = Math.min(at - 0.2, seq * 0.05);
      const tidyY = isReal ? (o.real!.idx - (n - 1) / 2) * pitch : b.y;
      const t1 = tEnd + (isReal ? o.real!.idx * 0.04 : 0);
      const keys: Record<string, Keyframe[]> = p.tidy
        ? {
            x: [kf(0, a.x), kf(t0, a.x, E.inOut), kf(at, b.x), kf(t1, b.x, E.inOut), kf(t1 + 0.55, isReal ? 0 : b.x)],
            y: [kf(0, a.y), kf(t0, a.y, E.inOut), kf(at, b.y), kf(t1, b.y, E.inOut), kf(t1 + 0.55, tidyY)],
            rotation: [kf(0, a.rot), kf(t0, a.rot, E.inOut), kf(at, b.rot), kf(t1, b.rot, E.inOut), kf(t1 + 0.55, isReal ? 0 : b.rot)],
            ...(isReal ? {} : { scale: [kf(tEnd + 0.1 + o.i * 0.05, 1, E.in), kf(tEnd + 0.5 + o.i * 0.05, 0.01)], opacity: [kf(tEnd + 0.1 + o.i * 0.05, 1, E.in), kf(tEnd + 0.45 + o.i * 0.05, 0)] }),
          }
        : {
            x: [kf(0, a.x), kf(t0, a.x, E.inOut), kf(at, b.x), kf(D, a.x * 0.6 + b.x * 0.4, E.inOut)],
            y: [kf(0, a.y), kf(t0, a.y, E.inOut), kf(at, b.y), kf(D, a.y * 0.6 + b.y * 0.4, E.inOut)],
            rotation: [kf(0, a.rot), kf(t0, a.rot, E.inOut), kf(at, b.rot), kf(D, b.rot * 0.5, E.inOut)],
          };
      layers.push(L.rect({ id, name: isReal ? `Cartão ${o.real!.idx + 1}` : `Cartão vazio ${o.i + 1}`, parent: telaId, x: a.x, y: a.y, width: cw, height: o.ch, radius: Math.round(sz * 0.55), color: p.card, keys, rotation: a.rot }));
      if (isReal) {
        const s = o.real!;
        layers.push(L.rect({ name: `Barra ${s.idx + 1}`, parent: id, x: -cw / 2 + sz * 0.7, y: 0, width: Math.max(8, sz * 0.22), height: o.ch * 0.52, radius: sz * 0.11, color: p.accent }));
        layers.push(L.text(s.f.text, { name: `Texto ${s.idx + 1}`, parent: id, x: sz * 0.5, y: 0, size: s.f.size, lineHeight: 1.15, weight: 700, color: p.ink, animate: null } as never));
      } else {
        layers.push(L.rect({ name: `Barra ${o.i + 1}`, parent: id, x: -cw / 2 + sz * 0.7, y: 0, width: Math.max(8, sz * 0.22), height: o.ch * 0.52, radius: sz * 0.11, color: p.accent }));
        layers.push(L.rect({ name: `Linha ${o.i + 1}a`, parent: id, x: sz * 0.5, y: -o.ch * 0.14, width: cw * (0.42 + 0.3 * r(9)), height: Math.max(8, sz * 0.3), radius: sz * 0.15, color: p.ink, opacity: 0.18 }));
        layers.push(L.rect({ name: `Linha ${o.i + 1}b`, parent: id, x: sz * 0.5, y: o.ch * 0.16, width: cw * 0.3, height: Math.max(8, sz * 0.3), radius: sz * 0.15, color: p.ink, opacity: 0.12 }));
      }
    };
    const fillers = Math.min(8, n + 2);
    for (let i = 0; i < fillers; i++) addCard({ i, ch: Math.round(ch0 * (0.8 + 0.3 * rand(p.seed, 900 + i))) });
    real.forEach((s) => addCard({ i: 100 + s.idx, real: s, ch: s.ch }));
    return {
      layers,
      placement: 'bottom',
      notes: 'a cena inteira vira o recuo (fundo da cena em volta do aparelho); depois do recuo o aparelho fica no centro — ponha a legenda/título acima ou abaixo dele, entrando após o recuo',
    };
  },
  preview: { duration: 4.2, window: [0.6, 3.4] },
});

// ======================================================================================================================
// object-through-cuts
// ======================================================================================================================
type Pose = { x: number; y: number; s: number; rot: number };

/** the object (coin or icon) as layers, with the given keys on the root layer; identical in both scenes */
function theObject(p: { object: 'coin' | 'icon'; icon: string; color: string; ink: string; symbol: string }, d: number, name: string, o: { fromEnd?: number; start?: number; duration?: number; x: number; y: number; keys: Record<string, Keyframe[]> }): LayerSpec[] {
  if (p.object === 'icon') {
    return [I.layer(p.icon as never, { name, size: d, color: p.color, style: 'solid', stroke: 2.4, ...o })];
  }
  // the coin is ONE html layer (disc, rim and symbol drawn together): no loose text for the lint to read while it flies
  const rim = Math.round(d * 0.07);
  const sym = p.symbol.slice(0, 3).replace(/[<>&"]/g, '');
  const fs = Math.round(d * (sym.length > 2 ? 0.3 : 0.42));
  const css = `.c{position:absolute;inset:0;box-sizing:border-box;border-radius:50%;background:${p.color};border:${rim}px solid ${p.ink};display:flex;align-items:center;justify-content:center;font:800 ${fs}px Inter,sans-serif;color:${p.ink};letter-spacing:-.02em}`
    + `.c:after{content:"";position:absolute;inset:${Math.round(d * 0.12)}px;border-radius:50%;border:${Math.max(2, Math.round(d * 0.02))}px solid ${p.ink};opacity:.28}`;
  return [L.html(`<div class="c">${sym}</div>`, { name, width: d, height: d, css, ...o } as never)];
}

const objectThroughCuts = recipe({
  id: 'object-through-cuts', name: 'Objeto que atravessa o corte', category: 'transicao', tags: ['transição', 'corte', 'continuidade', 'moeda', 'objeto', 'ícone', 'match cut', 'caminho', 'duas partes', 'momento premiado', 'anúncio mobile'], energy: 'média',
  description: 'Uma moeda (ou um ícone) segue um caminho contínuo através do corte: no fim da cena ela acelera até a pose do corte e, na cena seguinte, sai EXATAMENTE da mesma posição, tamanho e ângulo — a cena muda, o objeto continua. Para atravessar um 2º/3º corte, aplique de novo na cena seguinte com from = o "to" anterior, intro = false e hold = duração da cena − lead − lead (o objeto da cena seguinte termina quando o próximo trecho começa). Posições são frações do quadro; o objeto passa por cima de tudo, mantenha o caminho fora de títulos.',
  target: 'scene',
  params: z.object({
    object: z.enum(['coin', 'icon']).default('coin').describe('moeda desenhada ou ícone'),
    icon: z.enum(ICON_NAMES as [string, ...string[]]).default('star').describe('ícone (quando object = icon)'),
    symbol: text('R$', 'símbolo da moeda (até 3 caracteres)'),
    color: color(PALETTE.gold, 'cor do objeto (face da moeda / ícone)'),
    ink: color(PALETTE.ink, 'cor do aro e do símbolo da moeda'),
    size: num(0.17, 0.06, 0.4, 'tamanho no corte (fração do lado menor)'),
    fromX: num(0.18, -0.2, 1.2, 'início na cena do corte: x (fração)'), fromY: num(0.2, -0.2, 1.2, 'início: y'),
    cutX: num(0.5, 0, 1, 'pose no corte: x'), cutY: num(0.52, 0, 1, 'pose no corte: y'),
    toX: num(0.8, -0.2, 1.2, 'destino na cena seguinte: x'), toY: num(0.78, -0.2, 1.2, 'destino: y'),
    zoom: num(1.25, 0.5, 2.5, 'escala no corte (o objeto passa mais perto da câmera)'),
    spin: num(360, -1080, 1080, 'giro total do trecho todo (graus)'),
    lead: num(0.9, 0.4, 2, 'duração de cada trecho (s)'),
    hold: num(0.9, 0, 30, 'quanto o objeto fica parado no destino na cena seguinte (s)'),
    exit: z.enum(['pop', 'handoff']).default('pop').describe('pop = encolhe e some no destino; handoff = some seco (um próximo trecho assume)'),
    intro: z.boolean().default(true).describe('a primeira aparição nasce com um fade curto (desligue ao encadear)'),
  }),
  apply: (p, ctx) => {
    const d = Math.round(minSide(ctx) * p.size);
    const lead = Math.min(p.lead, Math.max(0.4, ctx.duration - 0.2));
    const px = (f: number) => f * ctx.width;
    const py = (f: number) => f * ctx.height;
    const sFrom = 0.8;
    const sTo = 0.85;
    const cut: Pose = { x: px(p.cutX), y: py(p.cutY), s: p.zoom, rot: p.spin / 2 };
    const a: Pose = { x: px(p.fromX), y: py(p.fromY), s: sFrom, rot: 0 };
    const b: Pose = { x: px(p.toX), y: py(p.toY), s: sTo, rot: p.spin };
    const keysA: Record<string, Keyframe[]> = {
      x: [kf(0, a.x, INTO), kf(lead, cut.x)], y: [kf(0, a.y, SWOOP), kf(lead, cut.y)],
      scale: [kf(0, a.s, INTO), kf(lead, cut.s)], rotation: [kf(0, a.rot, ease.linear), kf(lead, cut.rot)],
      ...(p.intro ? { opacity: [kf(0, 0, E.out), kf(0.18, 1)] } : {}),
    };
    const stay = lead + p.hold;
    const keysB: Record<string, Keyframe[]> = {
      x: [kf(0, cut.x, OUTOF), kf(lead, b.x)], y: [kf(0, cut.y, SWOOP), kf(lead, b.y)],
      scale: [kf(0, cut.s, OUTOF), kf(lead, b.s), ...(p.exit === 'pop' ? [kf(stay, b.s, E.in), kf(stay + 0.28, 0.01)] : [])],
      rotation: [kf(0, cut.rot, ease.linear), kf(lead, b.rot)],
    };
    const dur = (p.exit === 'pop' ? stay + 0.3 : stay);
    return {
      layers: theObject(p, d, 'Objeto (saída)', { fromEnd: lead, x: a.x, y: a.y, keys: keysA }),
      nextLayers: theObject(p, d, 'Objeto (entrada)', { start: 0, duration: dur, x: cut.x, y: cut.y, keys: keysB }),
      notes: 'na cena seguinte o objeto parte da pose do corte; mantenha o caminho fora dos títulos e comece as entradas da cena seguinte sem esperar o objeto',
    };
  },
  preview: { duration: 2.6, next: true, nextBg: PALETTE.accent2 },
});

// ======================================================================================================================
// icon-match-cut
// ======================================================================================================================
const iconMatchCut = recipe({
  id: 'icon-match-cut', name: 'Match cut por um ícone', category: 'transicao', tags: ['transição', 'match cut', 'ícone', 'selo', 'botão', 'continuidade', 'duas partes', 'momento premiado', 'anúncio mobile'], energy: 'média',
  description: 'Um ícone cresce e se alinha no fim da cena e, no corte, coincide em posição e tamanho com o elemento da cena seguinte (x/y/size = onde está o selo ou botão dela); lá um disco desabrocha atrás dele e o ícone assenta dentro — a estrela vira o selo, o ícone vira o botão. Variante do match-cut (que só faz forma lisa): este leva um ícone de verdade e a transformação em selo.',
  target: 'scene',
  params: z.object({
    icon: z.enum(ICON_NAMES as [string, ...string[]]).default('star').describe('ícone'),
    color: color(PALETTE.gold, 'cor do ícone'),
    badge: color(PALETTE.accent, 'cor do selo (disco que desabrocha atrás do ícone na cena seguinte)'),
    x: num(0.5, 0, 1, 'posição do elemento da cena seguinte: x (fração)'), y: num(0.45, 0, 1, 'posição: y'),
    size: num(0.2, 0.06, 0.5, 'tamanho do ícone no corte (fração do lado menor)'),
    fromX: num(0.22, -0.2, 1.2, 'onde o ícone aparece: x'), fromY: num(0.78, -0.2, 1.2, 'onde aparece: y'),
    fromSize: num(0.35, 0.1, 1, 'tamanho inicial (fração do tamanho no corte)'),
    lead: num(0.9, 0.4, 2, 'duração da chegada na cena do corte (s)'),
    exit: z.enum(['stay', 'pop']).default('stay').describe('stay = o selo fica até o fim da cena seguinte (é o elemento dela); pop = encolhe e some depois de `hold`'),
    hold: num(0.8, 0, 30, 'com exit = pop: quanto o selo fica antes de sair (s)'),
  }),
  apply: (p, ctx) => {
    const d = Math.round(minSide(ctx) * p.size);
    const lead = Math.min(p.lead, Math.max(0.4, ctx.duration - 0.2));
    const cx = p.x * ctx.width;
    const cy = p.y * ctx.height;
    const mk = (name: string, o: { fromEnd?: number; start?: number; duration?: number; x: number; y: number; keys: Record<string, Keyframe[]> }) =>
      I.layer(p.icon as never, { name, size: d, color: p.color, style: 'solid', stroke: 2.4, ...o });
    const disc = d * 1.7;
    const pop = p.exit === 'pop';
    const stay = 0.55 + p.hold;
    return {
      layers: [
        // a soft ring marks where the icon will land (the eye reads the alignment)
        L.vector([v.circle(disc, { name: 'anel' }), v.stroke(p.color, Math.max(4, d * 0.04), { name: 'traço' })], { name: 'Alvo (anel)', x: cx, y: cy, fromEnd: lead,
          keys: { opacity: [kf(0, 0, E.out), kf(lead * 0.6, 0.7, E.in), kf(lead, 1)], scale: [kf(0, 0.6, E.out), kf(lead, 1)] } }),
        mk('Ícone (saída)', { fromEnd: lead, x: p.fromX * ctx.width, y: p.fromY * ctx.height, keys: {
          x: [kf(0, p.fromX * ctx.width, SWOOP), kf(lead, cx)], y: [kf(0, p.fromY * ctx.height, SWOOP), kf(lead, cy)],
          scale: [kf(0, p.fromSize, INTO), kf(lead, 1)], rotation: [kf(0, -35, INTO), kf(lead, 0)], opacity: [kf(0, 0, E.out), kf(0.18, 1)] } }),
      ],
      nextLayers: [
        L.rect({ name: 'Selo', x: cx, y: cy, width: disc, height: disc, radius: disc / 2, color: p.badge, start: 0, ...(pop ? { duration: stay + 0.3 } : {}),
          keys: { scale: [kf(0, 0.01, E.soft), kf(0.5, 1), ...(pop ? [kf(stay, 1, E.in), kf(stay + 0.28, 0.01)] : [])] } }),
        mk('Ícone (entrada)', { start: 0, ...(pop ? { duration: stay + 0.3 } : {}), x: cx, y: cy, keys: {
          scale: [kf(0, 1, E.soft), kf(0.55, 0.78), ...(pop ? [kf(stay, 0.78, E.in), kf(stay + 0.28, 0.01)] : [])] } }),
      ],
      notes: 'x/y/size = onde está o selo ou o botão da cena seguinte (o disco do selo cresce dali); mantenha a cena seguinte sem nada nesse lugar nos primeiros 0,5 s',
    };
  },
  preview: { duration: 2.6, next: true, nextBg: PALETTE.accent2 },
});

export const MOMENT_RECIPES = [revealPullback, objectThroughCuts, iconMatchCut];
