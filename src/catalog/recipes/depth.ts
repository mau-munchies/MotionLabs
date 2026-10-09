/**
 * 3D-plane recipes (v1.1): a tilted interface panel, a card that flips and a stack of cards in depth. Built on the 3D
 * props (rotationX/rotationY/z on a `null` with the pieces as children: they turn as one object) and the light
 * effects (edgeGlow), so the agent gets depth and neon without inventing them.
 */
import { z } from 'zod';
import { uid } from '../../model/project';
import type { Keyframe } from '../../model/schema';
import { ease, fx, kf, layer as L, mask, type LayerSpec } from '../../sdk';
import { E, blockWidth, color, fitHeadline, fitSize, minText, move, num, push, text, titleMin } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const bg = (ctx: RecipeContext, c: string) => L.rect({ name: 'Fundo', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, color: c });
/** opacity is not inherited from a parent: every piece fades in with the group */
const fadeIn = (t: number, d = 0.3) => move(t, d, 0, 1, E.out);

// ---------- ui-panel-3d ----------
const uiPanel = recipe({
  id: 'ui-panel-3d', name: 'Painel 3D inclinado (neon)', category: 'ui', tags: ['3d', 'painel', 'interface', 'neon', 'perspectiva', 'produto', 'tela'], energy: 'média',
  description: 'Um painel de interface vem do fundo (z alto) e assenta inclinado em perspectiva, com borda neon (edgeGlow) e título/apoio dentro — ou a sua tela em HTML+CSS (html/css) — e depois segue girando devagar.',
  target: 'scene',
  params: z.object({
    title: text('Seu painel', 'título dentro do painel'), subtitle: z.string().max(80).default('tudo num só lugar').describe('apoio (pode ficar vazio)'),
    tilt: num(-16, -40, 40, 'giro em Y (graus; − = borda esquerda se afasta)'), tiltX: num(8, -30, 30, 'inclinação em X (graus; + = topo se afasta)'),
    background: color('#07080C', 'fundo'), panel: color('#11131A', 'painel'), color: color('#F4F6FB', 'texto'),
    glow: color('#3EC5FF', 'luz da borda'), glow2: color('#8E6CFF', 'segunda cor da borda (degradê)'),
    html: z.string().max(20000).default('').describe('conteúdo do painel em HTML (uma tela de app, dashboard…; vazio = título e apoio). Ocupa o painel inteiro, recortado nos cantos; o tamanho em px vem nas notas'),
    css: z.string().max(20000).default('').describe('CSS do html (sem scripts; animações CSS ficam desligadas — anime a camada depois com vars/keyframes)'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const tall = H > W;
    const min = minText(ctx);
    // sized by the frame (84% of a tall frame, 65% of a wide one), never taller than 62% of it
    const aspect = tall ? 0.95 : W / H < 1.2 ? 0.75 : 0.56;
    const pw = Math.min(blockWidth(ctx), (H * 0.62) / aspect);
    const ph = pw * aspect;
    const id = uid('ly');
    const titleFit = fitHeadline(p.title, Math.max(titleMin(ctx), Math.round(pw * 0.11)), pw * 0.8, undefined, titleMin(ctx));
    const sub = p.subtitle.trim() ? Math.max(min, Math.min(Math.round(titleFit.size * 0.45), fitSize(p.subtitle, Math.round(titleFit.size * 0.45), pw * 0.8))) : 0;
    const titleLines = titleFit.text.split('\n').length;
    const blockH = titleFit.size * 1.15 * titleLines + (sub ? sub * 1.6 : 0);
    const ty = -ph * 0.08 - blockH / 2 + (titleFit.size * 1.15 * titleLines) / 2;
    const land = 0.9;
    const html = p.html.trim();
    const panel = L.rect({ name: 'Painel', parent: id, x: 0, y: 0, width: pw, height: ph, radius: pw * 0.06, color: p.panel,
      effects: [fx.edgeGlow({ name: 'neon', color: p.glow, color2: p.glow2, angle: 0, width: Math.round(pw * 0.035), intensity: 0, inner: 0.25 })],
      // visible from frame 0 (small, deep in z, already moving): the scene never opens on an empty frame
      keys: { 'effects.neon.intensity': move(0.35, 0.6, 0, 1.15, E.out) } });
    // your own screen: the markup fills the panel (cut to its corners) and fades in with the group, like the title does
    const screen: LayerSpec[] = html
      ? [L.html(html, { name: 'Tela (HTML)', parent: id, x: 0, y: 0, width: Math.round(pw), height: Math.round(ph), css: p.css,
        masks: [mask.rect({ name: 'cantos', width: Math.round(pw), height: Math.round(ph), roundness: Math.round(pw * 0.06) })], keys: { opacity: fadeIn(0.2, 0.35) } })]
      : [];
    const kids: LayerSpec[] = html ? [] : [
      // interface hints: a top bar and two content rows (decorative, faint)
      L.rect({ name: 'Barra', parent: id, x: 0, y: -ph / 2 + ph * 0.11, width: pw * 0.84, height: Math.max(6, ph * 0.035), radius: ph * 0.02, color: p.color, opacity: 0.12, keys: { opacity: move(0.2, 0.4, 0, 0.12) } }),
      L.text(titleFit.text, { name: 'Título', parent: id, x: 0, y: ty, size: titleFit.size, weight: 800, color: p.color, lineHeight: 1.1, keys: { opacity: fadeIn(0.25, 0.35) } }),
      ...(sub ? [L.text(p.subtitle, { name: 'Apoio', parent: id, x: 0, y: ty + (titleFit.size * 1.15 * titleLines) / 2 + sub * 0.95, size: sub, weight: 500, color: p.color, opacity: 0.75,
        keys: { opacity: move(0.4, 0.35, 0, 0.75, E.out) } })] : []),
      L.rect({ name: 'Linha 1', parent: id, x: -pw * 0.12, y: ph * 0.3, width: pw * 0.6, height: Math.max(6, ph * 0.04), radius: ph * 0.02, color: p.glow, opacity: 0.35, keys: { opacity: move(0.5, 0.4, 0, 0.35) } }),
      L.rect({ name: 'Linha 2', parent: id, x: -pw * 0.2, y: ph * 0.38, width: pw * 0.44, height: Math.max(6, ph * 0.04), radius: ph * 0.02, color: p.color, opacity: 0.15, keys: { opacity: move(0.55, 0.4, 0, 0.15) } }),
    ];
    return {
      ...(html ? { notes: `ui-panel-3d: o html ocupa ${Math.round(pw)}×${Math.round(ph)} px (desenhe a tela nesse tamanho; cantos recortados com raio ${Math.round(pw * 0.06)} px)` } : {}),
      placement: 'bottom',
      layers: [
        bg(ctx, p.background),
        // the group: comes from deep z, lands tilted, then keeps turning and approaching (passes the landing without
        // stopping) — the rest is a slow, visible move, not a held frame
        L.null({ id, name: 'Painel 3D', x: W / 2, y: H / 2, keys: {
          z: [kf(0, 1600, E.out), kf(land, 0, ease.linear, { continuous: true }), kf(D - 0.05, -Math.round(W * 0.16))],
          rotationY: [kf(0, p.tilt - 24, E.out), kf(land, p.tilt, ease.linear, { continuous: true }), kf(D - 0.05, p.tilt + 14)],
          rotationX: [kf(0, p.tiltX + 14, E.out), kf(land, p.tiltX, ease.linear, { continuous: true }), kf(D - 0.05, p.tiltX - 5)],
          scale: push(land, D - 0.05, 0.06),
        } }),
        panel,
        ...screen,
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
    // a portrait card: most of a tall frame's width, ~2/3 of a wide frame's height
    const cw = Math.min(blockWidth(ctx) * 0.93, H * 0.52);
    const ch = cw * 1.3;
    const id = uid('ly');
    const flip = Math.min(p.at, Math.max(0.6, D - 1.2));
    const turn = 0.9;
    // a symmetric ease reaches 90° exactly halfway: the faces swap there, edge-on
    const mid = flip + turn / 2;
    const size = (t: string) => Math.max(min, Math.min(Math.round(cw * 0.2), fitSize(t, Math.round(cw * 0.2), cw * 0.78)));
    const face = (name: string, c: string, label: string, show: 'before' | 'after', extra: Record<string, unknown> = {}) => {
      // the front is there from frame 0 (deep in z, flying in); its text fades in a beat later
      const op = (d: number) => (show === 'before'
        ? d ? [kf(d, 0, E.out), kf(d + 0.25, 1, E.hold), kf(mid, 0)] : [kf(0, 1, E.hold), kf(mid, 0)]
        : [kf(0, 0, E.hold), kf(mid + d, 1)]);
      const fid = uid('ly');
      return [
        L.null({ id: fid, name: `${name} (lado)`, parent: id, x: 0, y: 0, ...extra }),
        L.rect({ name, parent: fid, x: 0, y: 0, width: cw, height: ch, radius: cw * 0.08, color: c, keys: { opacity: op(0) },
          ...(show === 'after' ? { effects: [fx.edgeGlow({ color: p.glow, width: Math.round(cw * 0.04), intensity: 0.9, inner: 0.2 })] } : {}) }),
        L.text(label, { name: `${name} · texto`, parent: fid, x: 0, y: 0, size: size(label), weight: 800, color: p.color, keys: { opacity: op(show === 'before' ? 0.12 : 0.04) } }),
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
/** the front card's exit: an ease-in that already moves on its first frames */
const LEAVE = { type: 'cubicBezier', x1: 0.45, y1: 0, x2: 0.8, y2: 0.4 } as const;
const depthStack = recipe({
  id: 'depth-stack', name: 'Pilha de cards em profundidade', category: 'ui', tags: ['3d', 'cards', 'pilha', 'profundidade', 'lista', 'benefícios', 'passos'], energy: 'média',
  description: 'Cards empilhados em z (o da frente maior, os de trás recuados); um a um o da frente avança e sai, e a pilha anda um passo — benefícios, passos, features.',
  target: 'scene',
  params: z.object({
    items: z.string().min(1).max(200).default('Rápido|Leve|Seguro|Grátis').describe('textos dos cards separados por | (2–6)'),
    background: color('#0E1016', 'fundo'), card: color('#1D2129', 'cor dos cards'), color: color('#F5F1E8', 'texto'),
    glow: color('#3EC5FF', 'luz da borda do card da frente'),
  }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const min = minText(ctx);
    const all = p.items.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 6);
    while (all.length < 2) all.push(all[0] ?? 'Card');
    // as many cards as the scene holds: every advance ≥ 0.55 s and the last one settled ~0.65 s before the end (a
    // 3 s scene with 4 cards ended mid-move)
    const fits = Math.max(2, 2 + Math.floor((D - 0.65 - 0.5 - 1.0) / 0.55));
    const items = all.slice(0, fits);
    const n = items.length;
    const cw = Math.min(blockWidth(ctx), H * 0.9);
    const ch = cw * 0.56;
    const Z = 320; // depth between slots
    const DY = -ch * 0.18; // the cards behind peek out above
    const first = 1.0;
    const step = Math.max(0.55, Math.min(1.1, (D - first - 0.8) / Math.max(1, n - 1)));
    const size = Math.max(min, Math.min(Math.round(ch * 0.33), ...items.map((t) => fitSize(t, Math.round(ch * 0.33), cw * 0.8))));
    const groups: LayerSpec[][] = [];
    const baseY = H / 2 + ch * 0.15;
    for (let k = 0; k < n; k++) {
      const id = uid('ly');
      const t0 = k * 0.08;
      const enter = 0.6 + t0;
      // slot over time: k at the start, one less at every advance. Every card is on screen from frame 0, deep in z and
      // flying in. The front one (slot 0) leaves DOWN and a little towards the camera, fading fast — flying straight at
      // the camera blew it up over the next card (blurred, overlapping)
      const zs: Keyframe[] = [kf(t0, 1800 + k * Z, E.out), kf(enter, k * Z)];
      const ys: Keyframe[] = [kf(enter, baseY + k * DY)];
      const fly: Keyframe[] = [];
      for (let j = 0; j <= Math.min(k, n - 2); j++) {
        const t = first + j * step;
        if (j === k) {
          // opaque while it still covers the next card (a see-through card showed both texts at once), moving from
          // the first frame (a mild ease-in, not expoIn), faded only once it is clear
          zs.push(kf(t, 0, LEAVE), kf(t + 0.36, -260));
          ys.push(kf(t, baseY, LEAVE), kf(t + 0.36, baseY + ch * 1.6));
          fly.push(kf(t + 0.18, 1, E.in), kf(t + 0.34, 0));
        } else {
          zs.push(kf(t, (k - j) * Z, E.out), kf(t + 0.5, (k - j - 1) * Z));
          ys.push(kf(t, baseY + (k - j) * DY, E.out), kf(t + 0.5, baseY + (k - j - 1) * DY));
        }
      }
      // the text of a card behind stays hidden until the card is the front one: the front card slides down over a
      // card of the same color, and a sliver of the next word peeking above it read as a stray dot
      const becomesFront = k ? first + (k - 1) * step : 0;
      const textOp: Keyframe[] = k ? [kf(0, 0, E.hold), kf(becomesFront + 0.2, 0, E.out), kf(becomesFront + 0.38, 1, fly.length ? E.hold : ease.linear), ...fly] : fly;
      const front = k === n - 1;
      // the last one, alone at the front, keeps a slow drift towards the camera. Under a second left, a z drift reads
      // as a main move (no rest before the end, final-hold): then a gentle scale drift instead
      const settle = zs[zs.length - 1].time;
      const span = D - 0.05 - settle;
      let drift: Keyframe[] | null = null;
      if (front && span > 1) {
        zs[zs.length - 1] = { ...zs[zs.length - 1], easing: ease.linear };
        zs.push(kf(D - 0.05, -80));
      } else if (front && span > 0.2) drift = [kf(settle, 1, ease.linear), kf(D - 0.05, 1 + 0.1 * span)];
      groups.push([
        L.null({ id, name: `Card ${k + 1}`, x: W / 2, y: baseY, rotationX: 10, keys: { z: zs, y: ys, ...(drift ? { scale: drift } : {}) } }),
        L.rect({ name: `Card ${k + 1} · fundo`, parent: id, x: 0, y: 0, width: cw, height: ch, radius: ch * 0.14, color: p.card, ...(fly.length ? { keys: { opacity: fly } } : {}),
          ...(front ? { effects: [fx.edgeGlow({ color: p.glow, width: Math.round(ch * 0.05), intensity: 0.9, inner: 0.2 })] } : {}) }),
        L.text(items[k], { name: `Card ${k + 1} · texto`, parent: id, x: 0, y: 0, size, weight: 800, color: p.color, ...(textOp.length ? { keys: { opacity: textOp } } : {}) }),
      ]);
    }
    // the farthest card first: the cards never overtake each other (the front one leaves towards the camera), so this
    // timeline order is also the far → near drawing order at every moment
    const notes = items.length < all.length ? `depth-stack: em ${D.toFixed(1)} s cabem ${items.length} cards (${all.slice(items.length).join(', ')} ficou de fora): aumente a cena ou use menos itens` : undefined;
    return { placement: 'bottom', layers: [bg(ctx, p.background), ...groups.reverse().flat()], notes };
  },
  preview: { duration: 4.4 },
});

export const DEPTH_RECIPES = [uiPanel, cardFlip, depthStack];
