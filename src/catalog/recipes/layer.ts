/** Recipes that animate an EXISTING layer: entrances, exits, camera moves and logo reveals. */
import { z } from 'zod';
import type { Keyframe, VectorItem } from '../../model/schema';
import { fx, kf, layer as L, mask, v } from '../../sdk';
import { E, PALETTE, at, color, localBox, move, num, onScreen } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const DIRS = ['left', 'right', 'up', 'down'] as const;
/** unit vector pointing to where the layer COMES FROM */
const fromDir = (d: (typeof DIRS)[number]): [number, number] => (d === 'left' ? [-1, 0] : d === 'right' ? [1, 0] : d === 'up' ? [0, -1] : [0, 1]);

const t0Of = (ctx: RecipeContext, def = 0) => ctx.at ?? def;
/** exits end a hair before the layer leaves the screen */
const exitStart = (ctx: RecipeContext, d: number) => ctx.at ?? Math.max(0, onScreen(ctx.layer!, ctx.duration) - d - 0.04);

// ---------- entrances ----------
const riseMask = recipe({
  id: 'rise-mask', name: 'Sobe da máscara', category: 'entrada', tags: ['revelar', 'máscara', 'subir', 'texto', 'clássico'], energy: 'média',
  description: 'A camada sobe de dentro de uma janela invisível do próprio tamanho — o reveal clássico de títulos.',
  target: 'layer',
  params: z.object({ at: at(0), duration: num(0.6, 0.4, 0.9, 'duração (s)'), distance: num(1.05, 0.5, 2, 'distância em alturas da camada') }),
  apply: (p, ctx) => {
    const l = ctx.layer!;
    const t = t0Of(ctx);
    const b = localBox(l);
    const dist = b.h * p.distance;
    const y = ctx.rest('y', t + p.duration);
    return {
      keys: { y: move(t, p.duration, y + dist, y), 'masks.rise.y': move(t, p.duration, b.cy - dist, b.cy) },
      patch: { masks: [mask.rect({ name: 'rise', x: b.cx, y: b.cy, width: b.w + 8, height: b.h + 6 })] },
    };
  },
  preview: { sample: 'text' },
});

const popSpring = recipe({
  id: 'pop-spring', name: 'Pop com mola', category: 'entrada', tags: ['pop', 'mola', 'bouncy', 'selo', 'ícone'], energy: 'intensa',
  description: 'Nasce do zero com uma mola viva e um leve giro — para selos, ícones e stickers (bouncy de propósito).',
  target: 'layer',
  params: z.object({ at: at(0), duration: num(0.7, 0.45, 1.2, 'duração (s)'), spin: num(-12, -45, 45, 'giro inicial (graus)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const s = ctx.rest('scale', t + p.duration);
    const r = ctx.rest('rotation', t + p.duration);
    return {
      keys: {
        scale: move(t, p.duration, 0, s, E.bouncy),
        rotation: move(t, p.duration, r + p.spin, r, E.bouncy),
        opacity: move(t, 0.12, 0, ctx.rest('opacity', t + 0.12)),
      },
    };
  },
  preview: { sample: 'card' },
});

const slideBlur = recipe({
  id: 'slide-blur', name: 'Desliza com desfoque', category: 'entrada', tags: ['deslizar', 'desfoque', 'velocidade', 'entrada'], energy: 'média',
  description: 'Entra deslizando com um desfoque que some ao pousar, dando sensação de velocidade sem motion blur.',
  target: 'layer',
  params: z.object({
    at: at(0), duration: num(0.55, 0.4, 0.8, 'duração (s)'), from: z.enum(DIRS).default('left').describe('de onde vem'),
    distance: num(0.22, 0.05, 0.6, 'distância (fração do quadro)'), blur: num(18, 4, 30, 'desfoque inicial (px)'),
  }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const [dx, dy] = fromDir(p.from);
    const x = ctx.rest('x', t + p.duration);
    const y = ctx.rest('y', t + p.duration);
    const keys: Record<string, Keyframe[]> = {
      opacity: move(t, 0.25, 0, ctx.rest('opacity', t + 0.25)),
      'effects.slide.radius': move(t, p.duration * 0.8, p.blur, 0),
    };
    if (dx) keys.x = move(t, p.duration, x + dx * p.distance * ctx.width, x);
    if (dy) keys.y = move(t, p.duration, y + dy * p.distance * ctx.height, y);
    return { keys, patch: { effects: [fx.blur(0, { name: 'slide' })] } };
  },
  preview: { sample: 'card' },
});

const scaleInSoft = recipe({
  id: 'scale-in-soft', name: 'Aproxima suave', category: 'entrada', tags: ['escala', 'suave', 'elegante', 'fade'], energy: 'calma',
  description: 'Cresce de 86% com fade e pousa sem bounce — entrada elegante para cards, fotos e blocos de texto.',
  target: 'layer',
  params: z.object({ at: at(0), duration: num(0.6, 0.4, 0.9, 'duração (s)'), from: num(0.86, 0.6, 0.98, 'escala inicial (fração)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const s = ctx.rest('scale', t + p.duration);
    return { keys: { scale: move(t, p.duration, s * p.from, s), opacity: move(t, p.duration * 0.6, 0, ctx.rest('opacity', t + p.duration)) } };
  },
  preview: { sample: 'card' },
});

/** mask that grows from one edge of the box (or shrinks into the opposite edge when `out`) */
function wipeKeys(ctx: RecipeContext, name: string, dir: (typeof DIRS)[number], t: number, d: number, out: boolean) {
  const b = localBox(ctx.layer!);
  const pad = 10;
  const w = b.w + pad * 2;
  const h = b.h + pad * 2;
  const horizontal = dir === 'left' || dir === 'right';
  // reveal starts at the edge the wipe comes from
  const sign = dir === 'left' || dir === 'up' ? -1 : 1;
  const e = out ? E.in : E.out;
  const full = horizontal ? w : h;
  const center = horizontal ? b.cx : b.cy;
  const edge = center + (sign * full) / 2;
  // `out` collapses towards the opposite edge, so it keeps travelling the same way
  const collapseAt = out ? center - (sign * full) / 2 : edge;
  const sizes = out ? [full, 0] : [0, full];
  const centers = out ? [center, collapseAt] : [edge, center];
  const sizeKey = horizontal ? 'width' : 'height';
  const posKey = horizontal ? 'x' : 'y';
  return {
    keys: {
      [`masks.${name}.${sizeKey}`]: move(t, d, sizes[0], sizes[1], e),
      [`masks.${name}.${posKey}`]: move(t, d, centers[0], centers[1], e),
    },
    mask: mask.rect({ name, x: b.cx, y: b.cy, width: w, height: h }),
  };
}

const wipeReveal = recipe({
  id: 'wipe-reveal', name: 'Revelação em cortina', category: 'entrada', tags: ['máscara', 'wipe', 'revelar', 'cortina'], energy: 'média',
  description: 'Uma máscara abre a camada de uma borda à outra, como uma cortina — limpa para títulos, fotos e gráficos.',
  target: 'layer',
  params: z.object({ at: at(0), duration: num(0.7, 0.4, 1.2, 'duração (s)'), from: z.enum(DIRS).default('left').describe('borda de onde a revelação começa') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const w = wipeKeys(ctx, 'wipe', p.from, t, p.duration, false);
    const x = ctx.rest('x', t + p.duration);
    const [dx] = fromDir(p.from);
    // a small drift in the same direction keeps it alive
    const keys: Record<string, Keyframe[]> = { ...w.keys };
    if (dx) keys.x = move(t, p.duration + 0.2, x + dx * 24, x);
    return { keys, patch: { masks: [w.mask] } };
  },
  preview: { sample: 'card' },
});

/** geometry of vector items without their paints, flattened from untransformed groups */
function outlineGeometry(items: VectorItem[]): VectorItem[] {
  const out: VectorItem[] = [];
  const walk = (list: VectorItem[]) => {
    for (const it of list) {
      if (it.hidden) continue;
      if (it.type === 'group') {
        const identity = !it.x && !it.y && it.scale === 1 && it.scaleX === 1 && it.scaleY === 1 && !it.rotation;
        if (identity) walk(it.items);
        else out.push({ ...it, items: it.items.filter((c) => c.type !== 'fill' && c.type !== 'stroke') } as VectorItem);
      } else if (it.type === 'rect' || it.type === 'ellipse' || it.type === 'polystar' || it.type === 'path') out.push(structuredClone(it));
    }
  };
  walk(items);
  return out.map((it, i) => ({ ...it, name: `g${i + 1}` }));
}

/** paths ("props.items.<…>.opacity") of every fill/stroke in the artwork, with their opacity */
function paintPaths(items: VectorItem[], prefix = 'props.items.'): { path: string; opacity: number }[] {
  const out: { path: string; opacity: number }[] = [];
  for (const it of items) {
    if (it.hidden) continue;
    if (it.type === 'group') out.push(...paintPaths(it.items, `${prefix}${it.name}.items.`));
    else if (it.type === 'fill' || it.type === 'stroke') out.push({ path: `${prefix}${it.name}.opacity`, opacity: it.opacity });
  }
  return out;
}

const lineDraw = recipe({
  id: 'line-draw', name: 'Traço que se desenha', category: 'entrada', tags: ['vetor', 'traço', 'desenhar', 'line art', 'ícone'], energy: 'calma',
  description: 'Os contornos da arte vetorial se desenham em sequência e ficam como line art (a arte original fica guardada, oculta).',
  target: 'layer', accepts: ['vector'],
  params: z.object({
    at: at(0), duration: num(1.4, 0.6, 3, 'duração do desenho (s)'), width: num(8, 2, 24, 'espessura do traço (px)'),
    color: color(PALETTE.paper, 'cor do traço'),
  }),
  apply: (p, ctx) => {
    const l = ctx.layer!;
    if (l.type !== 'vector') return { notes: 'line-draw só funciona em camadas vector' };
    const t = t0Of(ctx);
    const outline = v.group('outline', [...outlineGeometry(l.props.items), v.trim({ name: 'trim', end: 0, mode: 'individual' }),
      v.stroke(p.color, p.width, { name: 'stroke' })]);
    const original = l.props.items.map((it) => ({ ...it, hidden: true }) as VectorItem);
    return { patch: { items: [outline, ...original] }, keys: { 'props.items.outline.items.trim.end': move(t, p.duration, 0, 100, E.inOut) } };
  },
  preview: { sample: 'logo', duration: 2.6 },
});

// ---------- exits ----------
const exitUp = recipe({
  id: 'exit-up', name: 'Sai para cima', category: 'saida', tags: ['saída', 'subir', 'máscara', 'texto'], energy: 'média',
  description: 'Sai para cima por dentro de uma janela invisível, rápido (expoIn) — par natural do "Sobe da máscara".',
  target: 'layer',
  params: z.object({ at: z.number().min(0).max(30).optional().describe('início (s da camada); padrão: termina no fim da camada'),
    duration: num(0.35, 0.25, 0.5, 'duração (s)'), distance: num(1.05, 0.5, 2, 'distância em alturas da camada') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const b = localBox(ctx.layer!);
    const dist = b.h * p.distance;
    const y = ctx.rest('y', t);
    return {
      keys: { y: move(t, p.duration, y, y - dist, E.in), 'masks.exit.y': move(t, p.duration, b.cy, b.cy + dist, E.in) },
      patch: { masks: [mask.rect({ name: 'exit', x: b.cx, y: b.cy, width: b.w + 8, height: b.h + 6 })] },
    };
  },
  preview: { sample: 'text', duration: 2.4, next: true },
});

const fadeShrink = recipe({
  id: 'fade-shrink', name: 'Some encolhendo', category: 'saida', tags: ['saída', 'fade', 'escala', 'discreto'], energy: 'calma',
  description: 'Encolhe um pouco enquanto some — saída discreta que não rouba a atenção da próxima entrada.',
  target: 'layer',
  params: z.object({ at: z.number().min(0).max(30).optional().describe('início (s da camada); padrão: termina no fim da camada'),
    duration: num(0.3, 0.25, 0.45, 'duração (s)'), to: num(0.85, 0.5, 0.97, 'escala final (fração)') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const s = ctx.rest('scale', t);
    return { keys: { scale: move(t, p.duration, s, s * p.to, E.in), opacity: move(t, p.duration, ctx.rest('opacity', t), 0, E.in) } };
  },
  preview: { sample: 'card', duration: 2.4, next: true },
});

const wipeOut = recipe({
  id: 'wipe-out', name: 'Cortina que fecha', category: 'saida', tags: ['saída', 'máscara', 'wipe', 'cortina'], energy: 'média',
  description: 'Uma máscara recolhe a camada na direção escolhida — a saída espelhada da "Revelação em cortina".',
  target: 'layer',
  params: z.object({ at: z.number().min(0).max(30).optional().describe('início (s da camada); padrão: termina no fim da camada'),
    duration: num(0.4, 0.25, 0.6, 'duração (s)'), toward: z.enum(DIRS).default('right').describe('para onde a cortina recolhe') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    // collapsing toward the right = the left edge travels right: same geometry as a reveal "from left", reversed
    const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' } as const;
    const w = wipeKeys(ctx, 'wipeOut', opposite[p.toward], t, p.duration, true);
    return { keys: w.keys, patch: { masks: [w.mask] } };
  },
  preview: { sample: 'card', duration: 2.4, next: true },
});

// ---------- camera ----------
const pushIn = recipe({
  id: 'push-in', name: 'Push-in de câmera', category: 'camera', tags: ['câmera', 'zoom', 'lento', 'foto', 'fundo'], energy: 'calma',
  description: 'Aproximação lenta e contínua (com easing nas pontas) para que fotos e fundos nunca fiquem parados.',
  target: 'layer',
  params: z.object({ at: at(0), duration: z.number().min(1).max(30).optional().describe('duração (s); padrão: o tempo da camada na tela'),
    amount: num(0.08, 0.02, 0.25, 'quanto aproxima (0.08 = +8%)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const d = p.duration ?? Math.max(1, onScreen(ctx.layer!, ctx.duration) - t);
    const s = ctx.rest('scale', t);
    return { keys: { scale: move(t, d, s, s * (1 + p.amount), E.inOut) } };
  },
  preview: { sample: 'card', duration: 3 },
});

const kenBurns = recipe({
  id: 'ken-burns', name: 'Ken Burns', category: 'camera', tags: ['câmera', 'foto', 'zoom', 'deriva', 'documentário'], energy: 'calma',
  description: 'Zoom lento com deriva diagonal suave — dá vida a fotos sem chamar atenção para o movimento.',
  target: 'layer',
  params: z.object({ at: at(0), duration: z.number().min(1).max(30).optional().describe('duração (s); padrão: o tempo da camada na tela'),
    zoom: num(0.12, 0.04, 0.3, 'aproximação total'), driftX: num(40, -200, 200, 'deriva horizontal (px)'), driftY: num(-30, -200, 200, 'deriva vertical (px)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const d = p.duration ?? Math.max(1, onScreen(ctx.layer!, ctx.duration) - t);
    const s = ctx.rest('scale', t);
    const x = ctx.rest('x', t);
    const y = ctx.rest('y', t);
    const keys: Record<string, Keyframe[]> = { scale: move(t, d, s, s * (1 + p.zoom), E.inOut) };
    if (p.driftX) keys.x = move(t, d, x, x + p.driftX, E.inOut);
    if (p.driftY) keys.y = move(t, d, y, y + p.driftY, E.inOut);
    return { keys };
  },
  preview: { sample: 'card', duration: 3 },
});

const whipPan = recipe({
  id: 'whip-pan', name: 'Chicote de câmera', category: 'camera', tags: ['câmera', 'chicote', 'whip', 'motion blur', 'rápido'], energy: 'intensa',
  description: 'A camada dispara para fora do quadro com motion blur, como um chicote de câmera para cortar de cena.',
  target: 'layer',
  params: z.object({ at: z.number().min(0).max(30).optional().describe('início (s da camada); padrão: termina no fim da camada'),
    duration: num(0.3, 0.2, 0.45, 'duração (s)'), toward: z.enum(['left', 'right']).default('left').describe('para onde sai') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const x = ctx.rest('x', t);
    const dx = (p.toward === 'left' ? -1 : 1) * ctx.width * 1.2;
    return { keys: { x: move(t, p.duration, x, x + dx, E.in) }, patch: { motionBlur: true } };
  },
  preview: { sample: 'card', duration: 2.2, next: true },
});

// ---------- logo ----------
const logoDrawFill = recipe({
  id: 'logo-draw-fill', name: 'Logo: traço e preenchimento', category: 'logo', tags: ['logo', 'vetor', 'desenhar', 'assinatura', 'marca'], energy: 'calma',
  description: 'O contorno do logo se desenha, as cores entram por baixo e o traço se dissolve — assinatura de marca.',
  target: 'layer', accepts: ['vector'],
  params: z.object({
    at: at(0), duration: num(1.2, 0.6, 2.5, 'duração do traço (s)'), width: num(7, 2, 20, 'espessura do traço (px)'),
    color: color(PALETTE.paper, 'cor do traço'),
  }),
  apply: (p, ctx) => {
    const l = ctx.layer!;
    if (l.type !== 'vector') return { notes: 'logo-draw-fill só funciona em camadas vector' };
    const t = t0Of(ctx);
    const fillAt = t + p.duration * 0.75;
    const keys: Record<string, Keyframe[]> = {
      'props.items.outline.items.trim.end': move(t, p.duration, 0, 100, E.inOut),
      'props.items.outline.items.stroke.opacity': move(fillAt + 0.15, 0.4, 1, 0, E.inOut),
      scale: move(fillAt, 0.6, ctx.rest('scale', t) * 0.97, ctx.rest('scale', t), E.soft),
    };
    for (const pp of paintPaths(l.props.items)) keys[pp.path] = move(fillAt, 0.45, 0, pp.opacity, E.out);
    const outline = v.group('outline', [...outlineGeometry(l.props.items), v.trim({ name: 'trim', end: 0, mode: 'individual' }),
      v.stroke(p.color, p.width, { name: 'stroke' })]);
    // the outline is drawn on top of the artwork
    return { patch: { items: [...l.props.items, outline] }, keys };
  },
  preview: { sample: 'logo', duration: 2.8 },
});

const burstReveal = recipe({
  id: 'burst-reveal', name: 'Logo com explosão', category: 'logo', tags: ['logo', 'explosão', 'raios', 'pop', 'celebração'], energy: 'intensa',
  description: 'Raios disparam de trás da camada enquanto ela nasce com uma mola contida — logo, selo ou número de destaque.',
  target: 'layer',
  params: z.object({
    at: at(0), rays: num(12, 6, 24, 'quantidade de raios'), radius: num(0, 0, 800, 'raio interno dos raios (px; 0 = automático)'),
    color: color(PALETTE.gold, 'cor dos raios'),
  }),
  apply: (p, ctx) => {
    const l = ctx.layer!;
    const t = t0Of(ctx);
    const b = localBox(l);
    const s = ctx.rest('scale', t + 0.6);
    const r = p.radius || Math.max(b.w, b.h) * 0.55 * s;
    const rays = L.vector([v.burst({ name: 'burst', rays: p.rays, radius: r, length: r * 0.45, width: Math.max(4, r * 0.04), color: p.color,
      draw: { at: 0.1, duration: 0.8 } })], {
      name: `Raios · ${l.name}`, x: ctx.rest('x', t), y: ctx.rest('y', t), start: (l.start ?? 0) + t, duration: 1.1,
    });
    return {
      layers: [rays],
      keys: { scale: move(t, 0.6, s * 0.4, s, E.soft), opacity: move(t, 0.15, 0, ctx.rest('opacity', t + 0.15)) },
      notes: 'os raios entram como camada nova acima da cena; mova-a para trás da camada se quiser',
    };
  },
  preview: { sample: 'card', duration: 2 },
});

const maskReveal = recipe({
  id: 'mask-reveal', name: 'Logo: íris que abre', category: 'logo', tags: ['logo', 'máscara', 'círculo', 'íris', 'revelar'], energy: 'média',
  description: 'Um círculo de máscara se abre do centro revelando a camada enquanto ela assenta de 110% para 100%.',
  target: 'layer',
  params: z.object({ at: at(0), duration: num(0.8, 0.5, 1.4, 'duração (s)'), feather: num(20, 0, 80, 'borda suave (px)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const b = localBox(ctx.layer!);
    const d = Math.hypot(b.w, b.h) + p.feather * 2 + 8;
    const s = ctx.rest('scale', t + p.duration);
    return {
      keys: {
        'masks.iris.width': move(t, p.duration, 0, d, E.out),
        'masks.iris.height': move(t, p.duration, 0, d, E.out),
        scale: move(t, p.duration + 0.2, s * 1.1, s, E.out),
      },
      patch: { masks: [mask.ellipse({ name: 'iris', x: b.cx, y: b.cy, width: d, height: d, feather: p.feather })] },
    };
  },
  preview: { sample: 'logo', duration: 2 },
});

export const LAYER_RECIPES = [
  riseMask, popSpring, slideBlur, scaleInSoft, wipeReveal, lineDraw,
  exitUp, fadeShrink, wipeOut,
  pushIn, kenBurns, whipPan,
  logoDrawFill, burstReveal, maskReveal,
];
