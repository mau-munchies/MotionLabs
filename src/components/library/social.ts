import { ease, fx, kf, layer, mask, motion, v, type LayerSpec } from '../../sdk';
import type { ComponentModule } from '../runtime';
import { C, assetSlot, clampN, wrap } from './util';

/** Review card with bigger text (textScale > 1): the same pieces, stacked again so the quote can take more lines. */
function reviewLayout(p: Record<string, any>, t: number) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const top = 20;
  const R = 32 * t;
  const starY = top + 40 + R;
  const Q = Math.round(44 * t);
  const quote = wrap(`“${p.quote}”`, Math.max(12, Math.round(34 / t)), 6);
  const lines = quote.split('\n').length;
  const quoteTop = starY + R + 34 * t;
  const quoteH = lines * Q * 1.25;
  const A = 84 * t;
  const avY = quoteTop + quoteH + 34 * t + A / 2;
  const bottom = avY + A / 2 + 36 * t;
  return { top, R, starY, Q, quote, quoteTop, quoteH, A, avY, bottom };
}

function reviewReflow(p: Record<string, any>, t: number, rating: number, end: number, out: number): LayerSpec[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  const g = reviewLayout(p, t);
  const cardH = g.bottom - g.top;
  const card = { scale: [kf(0, 0.85, ease.backOut), kf(0.5, 1), kf(out, 1, ease.expoIn), kf(end, 0.9)], opacity: [kf(0, 0, ease.out), kf(0.3, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
  const fadeOut = [kf(out, 1, ease.expoIn), kf(end, 0)];
  const layers: LayerSpec[] = [
    layer.rect({ name: 'card', x: 460, y: g.top + cardH / 2, width: 880, height: cardH, radius: 44, color: p.card, effects: [fx.dropShadow({ distance: 18, softness: 50, opacity: 0.3 })], keys: card }),
  ];
  for (let i = 0; i < 5; i++) {
    const fill = clampN(rating - i, 0, 1, 0);
    const x = 64 + g.R + i * 76 * t;
    const pop = { scale: [kf(0.35 + i * 0.12, 0, ease.backOut), kf(0.7 + i * 0.12, 1)], opacity: [kf(0.35 + i * 0.12, 1), ...fadeOut] };
    layers.push(layer.vector([v.star(5, g.R, g.R * 0.44, { name: 'forma', innerRoundness: 20 }), v.fill('#D9DCE3', { name: 'cor' })], { name: `estrela${i + 1}`, x, y: g.starY, keys: pop }));
    if (fill > 0)
      layers.push(
        layer.vector([v.star(5, g.R, g.R * 0.44, { name: 'forma', innerRoundness: 20 }), v.fill(p.star, { name: 'cor' })], {
          name: `estrela${i + 1} cheia`, x, y: g.starY, keys: pop,
          ...(fill < 1 ? { masks: [mask.rect({ name: 'parte', x: -g.R + g.R * fill, width: 2 * g.R * fill, height: 2.5 * g.R })] } : {}),
        }),
      );
  }
  const qy = g.quoteTop + g.quoteH / 2;
  const ax = 64 + g.A / 2;
  const tx = 64 + g.A + 24 * t;
  const pop = { scale: [kf(1.0, 0, ease.backOut), kf(1.35, 1)], opacity: [kf(1.0, 1), ...fadeOut] };
  layers.push(
    layer.text(g.quote, { name: 'depoimento', x: 64, y: qy, size: g.Q, weight: 600, color: p.text, align: 'left', anchorX: 0, lineHeight: 1.25, keys: { ...motion.slideIn(64, qy, 0, 30, 0.9, 0.6), opacity: [kf(0.9, 0, ease.out), kf(1.3, 1), ...fadeOut] } }),
    ...assetSlot(p.avatar, { name: 'foto', x: ax, y: g.avY, width: g.A, height: g.A, circle: true, tint: p.star, keys: pop }),
  );
  if (!p.avatar)
    layers.push(layer.text(String(p.author).trim().slice(0, 1).toUpperCase() || '★', { name: 'inicial', x: ax, y: g.avY, size: Math.round(40 * t), weight: 800, color: C.ink, keys: pop }));
  layers.push(
    layer.text(p.author, { name: 'autor', x: tx, y: g.avY - 18 * t, size: Math.round(38 * t), weight: 800, color: p.text, align: 'left', anchorX: 0, keys: { opacity: [kf(1.1, 0, ease.out), kf(1.4, 1), ...fadeOut] } }),
    layer.text(p.handle, { name: 'usuário', x: tx, y: g.avY + 26 * t, size: Math.round(30 * t), weight: 500, color: C.grey, align: 'left', anchorX: 0, keys: { opacity: [kf(1.15, 0, ease.out), kf(1.45, 1), ...fadeOut] } }),
  );
  return layers;
}

/** Review card: stars fill one by one up to the rating, the quote and the author slide in. */
export const reviewCard: ComponentModule = {
  description: 'Card de avaliação: estrelas preenchem uma a uma até a nota, depoimento e autor entram (prova social, reviews de app/produto).',
  tags: ['prova social', 'depoimento', 'card', 'entrada'],
  width: 920,
  height: 560,
  duration: 4,
  protectIn: 1.3,
  protectOut: 0.4,
  params: {
    rating: { type: 'number', default: 5, min: 0, max: 5, step: 0.5, label: 'Nota (0–5)' },
    quote: { type: 'string', default: 'Escreva aqui o depoimento do cliente, curto e direto.', label: 'Depoimento' },
    author: { type: 'string', default: 'Nome do Cliente', label: 'Autor' },
    handle: { type: 'string', default: '@usuario', label: 'Usuário / cargo' },
    avatar: { type: 'asset', default: '', label: 'Foto do autor (opcional)' },
    card: { type: 'color', default: C.white, label: 'Cor do card' },
    text: { type: 'color', default: C.ink, label: 'Cor do texto' },
    star: { type: 'color', default: C.yellow, label: 'Cor das estrelas' },
    textScale: { type: 'number', default: 1, min: 1, max: 2, step: 0.05, label: 'Tamanho do texto (1 = original; as receitas aumentam no 9:16, para Reels)' },
  },
  size(p) {
    const t = clampN(p.textScale, 1, 2, 1);
    return t === 1 ? { width: 920, height: 560 } : { width: 920, height: Math.ceil(reviewLayout(p, t).bottom + 20) };
  },
  build(p) {
    const end = 4;
    const out = 3.6;
    const rating = clampN(p.rating, 0, 5, 5);
    const t = clampN(p.textScale, 1, 2, 1);
    if (t !== 1) return reviewReflow(p, t, rating, end, out);
    const card = { scale: [kf(0, 0.85, ease.backOut), kf(0.5, 1), kf(out, 1, ease.expoIn), kf(end, 0.9)], opacity: [kf(0, 0, ease.out), kf(0.3, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    const fadeOut = [kf(out, 1, ease.expoIn), kf(end, 0)];
    const layers: LayerSpec[] = [
      layer.rect({ name: 'card', x: 460, y: 280, width: 880, height: 520, radius: 44, color: p.card, effects: [fx.dropShadow({ distance: 18, softness: 50, opacity: 0.3 })], keys: card }),
    ];
    // stars: grey base + colored copy cut to the filled fraction
    for (let i = 0; i < 5; i++) {
      const fill = clampN(rating - i, 0, 1, 0);
      const x = 96 + i * 76;
      const pop = { scale: [kf(0.35 + i * 0.12, 0, ease.backOut), kf(0.7 + i * 0.12, 1)], opacity: [kf(0.35 + i * 0.12, 1), ...fadeOut] };
      layers.push(layer.vector([v.star(5, 32, 14, { name: 'forma', innerRoundness: 20 }), v.fill('#D9DCE3', { name: 'cor' })], { name: `estrela${i + 1}`, x, y: 92, keys: pop }));
      if (fill > 0)
        layers.push(
          layer.vector([v.star(5, 32, 14, { name: 'forma', innerRoundness: 20 }), v.fill(p.star, { name: 'cor' })], {
            name: `estrela${i + 1} cheia`, x, y: 92, keys: pop,
            ...(fill < 1 ? { masks: [mask.rect({ name: 'parte', x: -32 + 32 * fill, width: 64 * fill, height: 80 })] } : {}),
          }),
        );
    }
    layers.push(
      layer.text(wrap(`“${p.quote}”`, 34, 4), { name: 'depoimento', x: 64, y: 250, size: 44, weight: 600, color: p.text, align: 'left', anchorX: 0, lineHeight: 1.25, keys: { ...motion.slideIn(64, 250, 0, 30, 0.9, 0.6), opacity: [kf(0.9, 0, ease.out), kf(1.3, 1), ...fadeOut] } }),
      ...assetSlot(p.avatar, { name: 'foto', x: 112, y: 440, width: 84, height: 84, circle: true, tint: p.star, keys: { scale: [kf(1.0, 0, ease.backOut), kf(1.35, 1)], opacity: [kf(1.0, 1), ...fadeOut] } }),
    );
    if (!p.avatar)
      layers.push(layer.text(String(p.author).trim().slice(0, 1).toUpperCase() || '★', { name: 'inicial', x: 112, y: 440, size: 40, weight: 800, color: C.ink, keys: { scale: [kf(1.0, 0, ease.backOut), kf(1.35, 1)], opacity: [kf(1.0, 1), ...fadeOut] } }));
    layers.push(
      layer.text(p.author, { name: 'autor', x: 172, y: 424, size: 38, weight: 800, color: p.text, align: 'left', anchorX: 0, keys: { opacity: [kf(1.1, 0, ease.out), kf(1.4, 1), ...fadeOut] } }),
      layer.text(p.handle, { name: 'usuário', x: 172, y: 466, size: 30, weight: 500, color: C.grey, align: 'left', anchorX: 0, keys: { opacity: [kf(1.15, 0, ease.out), kf(1.45, 1), ...fadeOut] } }),
    );
    return layers;
  },
};
