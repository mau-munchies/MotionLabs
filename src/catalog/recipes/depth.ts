/**
 * 3D-plane recipes (v1.1): a tilted interface panel, a card that flips and a stack of cards in depth. Built on the 3D
 * props (rotationX/rotationY/z on a `null` with the pieces as children: they turn as one object) and the light
 * effects (edgeGlow), so the agent gets depth and neon without inventing them.
 */
import { z } from 'zod';
import { uid } from '../../model/project';
import type { Keyframe } from '../../model/schema';
import { ease, fx, kf, layer as L, type LayerSpec } from '../../sdk';
import { E, color, fitSize, fitText, minText, move, num, text } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const bg = (ctx: RecipeContext, c: string) => L.rect({ name: 'Fundo', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, color: c });
/** opacity is not inherited from a parent: every piece fades in with the group */
const fadeIn = (t: number, d = 0.3) => move(t, d, 0, 1, E.out);

// ---------- ui-panel-3d ----------
const uiPanel = recipe({
  id: 'ui-panel-3d', name: 'Painel 3D inclinado (neon)', category: 'ui', tags: ['3d', 'painel', 'interface', 'neon', 'perspectiva', 'produto', 'tela'], energy: 'média',
  description: 'Um painel de interface vem do fundo (z alto) e assenta inclinado em perspectiva, com borda neon (edgeGlow) e título/apoio dentro; depois segue girando devagar.',
  target: 'scene',
  params: z.object({
    title: text('Seu painel', 'título dentro do painel'), subtitle: z.string().max(80).default('tudo num só lugar').describe('apoio (pode ficar vazio)'),
    tilt: num(-16, -40, 40, 'giro em Y (graus; − = borda esquerda se afasta)'), tiltX: num(8, -30, 30, 'inclinação em X (graus; + = topo se afasta)'),
    background: color('#07080C', 'fundo'), panel: color('#11131A', 'painel'), color: color('#F4F6FB', 'texto'),
    glow: color('#3EC5FF', 'luz da borda'), glow2: color('#8E6CFF', 'segunda cor da borda (degradê)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const tall = H > W;
    const min = minText(ctx);
    const pw = tall ? W * 0.8 : Math.min(W * 0.56, H * 1.05);
    const ph = pw * (tall ? 0.78 : 0.6);
    const id = uid('ly');
    const titleFit = fitText(p.title, Math.max(min, Math.round(pw * 0.11)), pw * 0.78, min);
    const sub = p.subtitle.trim() ? Math.max(min, Math.min(Math.round(titleFit.size * 0.52), fitSize(p.subtitle, Math.round(titleFit.size * 0.52), pw * 0.78))) : 0;
    const titleLines = titleFit.text.split('\n').length;
    const blockH = titleFit.size * 1.15 * titleLines + (sub ? sub * 1.6 : 0);
    const ty = -ph * 0.08 - blockH / 2 + (titleFit.size * 1.15 * titleLines) / 2;
    const land = 0.9;
    const kids: LayerSpec[] = [
      L.rect({ name: 'Painel', parent: id, x: 0, y: 0, width: pw, height: ph, radius: pw * 0.06, color: p.panel,
        effects: [fx.edgeGlow({ name: 'neon', color: p.glow, color2: p.glow2, angle: 0, width: Math.round(pw * 0.035), intensity: 0, inner: 0.25 })],
        keys: { opacity: fadeIn(0), 'effects.neon.intensity': move(0.35, 0.6, 0, 1.15, E.out) } }),
      // interface hints: a top bar and two content rows (decorative, faint)
      L.rect({ name: 'Barra', parent: id, x: 0, y: -ph / 2 + ph * 0.11, width: pw * 0.84, height: Math.max(6, ph * 0.035), radius: ph * 0.02, color: p.color, opacity: 0.12, keys: { opacity: move(0.2, 0.4, 0, 0.12) } }),
      L.text(titleFit.text, { name: 'Título', parent: id, x: 0, y: ty, size: titleFit.size, weight: 800, color: p.color, lineHeight: 1.1, keys: { opacity: fadeIn(0.25, 0.35) } }),
      ...(sub ? [L.text(p.subtitle, { name: 'Apoio', parent: id, x: 0, y: ty + (titleFit.size * 1.15 * titleLines) / 2 + sub * 0.95, size: sub, weight: 500, color: p.color, opacity: 0.75,
        keys: { opacity: move(0.4, 0.35, 0, 0.75, E.out) } })] : []),
      L.rect({ name: 'Linha 1', parent: id, x: -pw * 0.12, y: ph * 0.3, width: pw * 0.6, height: Math.max(6, ph * 0.04), radius: ph * 0.02, color: p.glow, opacity: 0.35, keys: { opacity: move(0.5, 0.4, 0, 0.35) } }),
      L.rect({ name: 'Linha 2', parent: id, x: -pw * 0.2, y: ph * 0.38, width: pw * 0.44, height: Math.max(6, ph * 0.04), radius: ph * 0.02, color: p.color, opacity: 0.15, keys: { opacity: move(0.55, 0.4, 0, 0.15) } }),
    ];
    return {
      placement: 'bottom',
      layers: [
        bg(ctx, p.background),
        // the group: comes from deep z, lands tilted, then keeps turning slowly (passes the landing without stopping)
        L.null({ id, name: 'Painel 3D', x: W / 2, y: H / 2, keys: {
          z: [kf(0, 1600, E.out), kf(land, 0)],
          rotationY: [kf(0, p.tilt - 24, E.out), kf(land, p.tilt, ease.linear, { continuous: true }), kf(D - 0.05, p.tilt + 7)],
          rotationX: [kf(0, p.tiltX + 14, E.out), kf(land, p.tiltX, ease.linear, { continuous: true }), kf(D - 0.05, p.tiltX - 3)],
        } }),
        ...kids,
      ],
    };
  },
  preview: { duration: 3.4 },
});

// ---------- card-flip-3d ----------
const cardFlip = recipe({
  id: 'card-flip-3d', name: 'Card que vira (3D)', category: 'ui', tags: ['3d', 'card', 'virar', 'frente', 'verso', 'revelar', 'antes', 'depois'], energy: 'média',
  description: 'Um card chega do fundo e vira em Y (0 → 180°) trocando a frente pelo verso — pergunta/resposta, antes/depois, preço revelado.',
  target: 'scene',
  params: z.object({
    front: text('Antes', 'texto da frente'), back: text('Depois', 'texto do verso'), at: num(1.4, 0.4, 20, 'quando vira (s; deixe ~0,7 s para ler a frente)'),
    background: color('#0E1016', 'fundo'), frontColor: color('#1D2129', 'cor da frente'), backColor: color('#E0482A', 'cor do verso'),
    color: color('#F5F1E8', 'texto'), glow: color('#FFB199', 'luz da borda do verso'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const min = minText(ctx);
    const cw = Math.min(W * 0.62, H * 0.5);
    const ch = cw * 1.3;
    const id = uid('ly');
    const flip = Math.min(p.at, Math.max(0.6, D - 1.2));
    const turn = 0.9;
    // a symmetric ease reaches 90° exactly halfway: the faces swap there, edge-on
    const mid = flip + turn / 2;
    const size = (t: string) => Math.max(min, Math.min(Math.round(cw * 0.2), fitSize(t, Math.round(cw * 0.2), cw * 0.78)));
    const face = (name: string, c: string, label: string, show: 'before' | 'after', extra: Record<string, unknown> = {}) => {
      // the front fades in a beat after the card starts moving, its text a beat later (no three starts on one frame)
      const op = (d: number) => (show === 'before' ? [kf(0.05 + d, 0, E.out), kf(0.35 + d, 1, E.hold), kf(mid, 0)] : [kf(0, 0, E.hold), kf(mid, 1)]);
      const fid = uid('ly');
      return [
        L.null({ id: fid, name: `${name} (lado)`, parent: id, x: 0, y: 0, ...extra }),
        L.rect({ name, parent: fid, x: 0, y: 0, width: cw, height: ch, radius: cw * 0.08, color: c, keys: { opacity: op(0) },
          ...(show === 'after' ? { effects: [fx.edgeGlow({ color: p.glow, width: Math.round(cw * 0.04), intensity: 0.9, inner: 0.2 })] } : {}) }),
        L.text(label, { name: `${name} · texto`, parent: fid, x: 0, y: 0, size: size(label), weight: 800, color: p.color, keys: { opacity: op(0.06) } }),
      ];
    };
    return {
      placement: 'bottom',
      layers: [
        bg(ctx, p.background),
        L.null({ id, name: 'Card 3D', x: W / 2, y: H / 2, keys: {
          z: [kf(0, 1300, E.out), kf(0.7, 0, ease.linear, { continuous: true }), kf(D - 0.05, -60)],
          rotationX: [kf(0, 18, E.out), kf(0.7, 0)],
          rotationY: [kf(flip, 0, E.inOut), kf(flip + turn, 180, ease.linear), kf(D - 0.05, 186)],
        } }),
        ...face('Frente', p.frontColor, p.front, 'before'),
        // the back is turned 180° on its own: when the card reaches 180° it reads the right way
        ...face('Verso', p.backColor, p.back, 'after', { rotationY: 180 }),
      ],
    };
  },
  preview: { duration: 3.4 },
});

// ---------- depth-stack ----------
const depthStack = recipe({
  id: 'depth-stack', name: 'Pilha de cards em profundidade', category: 'ui', tags: ['3d', 'cards', 'pilha', 'profundidade', 'lista', 'benefícios', 'passos'], energy: 'média',
  description: 'Cards empilhados em z (o da frente maior, os de trás recuados); um a um o da frente avança e sai, e a pilha anda um passo — benefícios, passos, features.',
  target: 'scene',
  params: z.object({
    items: z.string().min(1).max(200).default('Rápido|Leve|Seguro|Seu').describe('textos dos cards separados por | (2–6)'),
    background: color('#0E1016', 'fundo'), card: color('#1D2129', 'cor dos cards'), color: color('#F5F1E8', 'texto'),
    glow: color('#3EC5FF', 'luz da borda do card da frente'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const min = minText(ctx);
    const items = p.items.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 6);
    while (items.length < 2) items.push(items[0] ?? 'Card');
    const n = items.length;
    const cw = Math.min(W * 0.7, H * 0.62);
    const ch = cw * 0.56;
    const Z = 320; // depth between slots
    const DY = -ch * 0.18; // the cards behind peek out above
    const first = 1.0;
    const step = Math.max(0.55, Math.min(1.1, (D - first - 0.8) / Math.max(1, n - 1)));
    const size = Math.max(min, Math.min(Math.round(ch * 0.3), ...items.map((t) => fitSize(t, Math.round(ch * 0.3), cw * 0.8))));
    const groups: LayerSpec[][] = [];
    const baseY = H / 2 + ch * 0.15;
    for (let k = 0; k < n; k++) {
      const id = uid('ly');
      const t0 = k * 0.08;
      const enter = 0.6 + t0;
      // slot over time: k at the start, one less at every advance; the front one (slot 0) flies to the camera and fades
      const zs: Keyframe[] = [kf(t0, 1800 + k * Z, E.out), kf(enter, k * Z)];
      const ys: Keyframe[] = [kf(enter, baseY + k * DY)];
      const op = (d: number): Keyframe[] => [kf(t0 + d, 0, E.out), kf(t0 + d + 0.25, 1)];
      const fly: Keyframe[] = [];
      for (let j = 0; j <= Math.min(k, n - 2); j++) {
        const t = first + j * step;
        if (j === k) {
          zs.push(kf(t, 0, E.in), kf(t + 0.45, -900));
          fly.push(kf(t + 0.2, 1, E.in), kf(t + 0.45, 0));
        } else {
          zs.push(kf(t, (k - j) * Z, E.out), kf(t + 0.5, (k - j - 1) * Z));
          ys.push(kf(t, baseY + (k - j) * DY, E.out), kf(t + 0.5, baseY + (k - j - 1) * DY));
        }
      }
      const front = k === n - 1;
      // the last one, alone at the front, keeps a slow drift towards the camera
      if (front && D - 0.05 > zs[zs.length - 1].time + 0.2) {
        zs[zs.length - 1] = { ...zs[zs.length - 1], easing: ease.linear };
        zs.push(kf(D - 0.05, -80));
      }
      groups.push([
        L.null({ id, name: `Card ${k + 1}`, x: W / 2, y: baseY, rotationX: 10, keys: { z: zs, y: ys } }),
        L.rect({ name: `Card ${k + 1} · fundo`, parent: id, x: 0, y: 0, width: cw, height: ch, radius: ch * 0.14, color: p.card, keys: { opacity: [...op(0.03), ...fly] },
          ...(front ? { effects: [fx.edgeGlow({ color: p.glow, width: Math.round(ch * 0.05), intensity: 0.9, inner: 0.2 })] } : {}) }),
        L.text(items[k], { name: `Card ${k + 1} · texto`, parent: id, x: 0, y: 0, size, weight: 800, color: p.color, keys: { opacity: [...op(0.06), ...fly] } }),
      ]);
    }
    // the farthest card first: the cards never overtake each other (the front one leaves towards the camera), so this
    // timeline order is also the far → near drawing order at every moment
    return { placement: 'bottom', layers: [bg(ctx, p.background), ...groups.reverse().flat()] };
  },
  preview: { duration: 4.4 },
});

export const DEPTH_RECIPES = [uiPanel, cardFlip, depthStack];
