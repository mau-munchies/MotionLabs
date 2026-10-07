import { ease, fx, kf, layer, v } from '../../sdk';
import type { ComponentModule } from '../runtime';
import { C, clampN } from './util';

/** Scalloped seal sticker: pops in spinning, keeps turning slowly, text stays upright. */
export const stickerBadge: ComponentModule = {
  description: 'Selo/adesivo recortado: entra girando com pop, continua girando devagar e o texto fica de pé (NOVO, -30%, lançamento).',
  tags: ['selo', 'ênfase', 'promoção', 'loop'],
  width: 520,
  height: 520,
  duration: 3,
  protectIn: 0.7,
  protectOut: 0.4,
  params: {
    text: { type: 'string', default: 'NOVO', label: 'Texto' },
    subtext: { type: 'string', default: 'coleção 26', label: 'Texto menor (vazio = sem)' },
    color: { type: 'color', default: C.orange, label: 'Cor do selo' },
    text2: { type: 'color', default: C.white, label: 'Cor do texto' },
    points: { type: 'number', default: 18, min: 6, max: 60, step: 1, label: 'Recortes' },
    spin: { type: 'number', default: 30, min: -360, max: 360, label: 'Giro contínuo (°/s)' },
  },
  build(p) {
    const end = 3;
    const out = 2.6;
    const pts = Math.round(clampN(p.points, 6, 60, 18));
    const pop = { scale: [kf(0, 0, ease.backOut), kf(0.65, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    const sub = Boolean(p.subtext);
    return [
      layer.vector(
        [
          v.star(pts, 230, 205, { name: 'recorte', innerRoundness: 40, outerRoundness: 40 }),
          v.fill(p.color, { name: 'cor' }),
          v.circle(172, { name: 'anel' }),
          v.stroke(p.text2, 5, { name: 'pontilhado', dash: [2, 14], opacity: 0.7 }),
        ],
        {
          name: 'selo', x: 260, y: 260, effects: [fx.dropShadow({ distance: 10, softness: 24, opacity: 0.3 })],
          keys: { ...pop, rotation: [kf(0, -160, ease.expoOut), kf(0.7, 0, ease.linear), kf(end, (end - 0.7) * clampN(p.spin, -360, 360, 30))] },
        },
      ),
      layer.text(p.text, { name: 'texto', x: 260, y: sub ? 240 : 260, size: 104, weight: 900, color: p.text2, keys: { ...pop, rotation: [kf(0, -25, ease.backOut), kf(0.7, -8)] } }),
      ...(sub ? [layer.text(p.subtext, { name: 'subtexto', x: 260, y: 322, size: 34, weight: 600, color: p.text2, keys: { ...pop, rotation: [kf(0, -25, ease.backOut), kf(0.7, -8)] } })] : []),
    ];
  },
};

/** Price drop: the old price is struck through, the new one pops in, an optional discount tag follows. */
export const priceTag: ComponentModule = {
  description: 'Preço com desconto: o preço antigo é riscado, o novo entra com pop e uma etiqueta de desconto aparece (ofertas, Black Friday).',
  tags: ['promoção', 'preço', 'varejo', 'entrada'],
  width: 860,
  height: 520,
  duration: 3,
  protectIn: 1.5,
  protectOut: 0.4,
  params: {
    currency: { type: 'string', default: 'R$', label: 'Moeda' },
    old: { type: 'string', default: '199,90', label: 'Preço antigo' },
    price: { type: 'string', default: '129,90', label: 'Preço novo' },
    badge: { type: 'string', default: '-35%', label: 'Etiqueta (vazio = sem)' },
    color: { type: 'color', default: C.yellow, label: 'Cor do preço novo' },
    badgeColor: { type: 'color', default: C.orange, label: 'Cor da etiqueta' },
    text: { type: 'color', default: C.white, label: 'Cor do preço antigo' },
  },
  build(p) {
    const end = 3;
    const out = 2.6;
    const fadeOut = (o = 1) => [kf(out, o, ease.expoIn), kf(end, 0)];
    const oldText = `${p.currency} ${p.old}`.trim();
    const w = Math.max(60, Math.min(800, oldText.length * 58 * 0.56));
    return [
      layer.text(oldText, { name: 'antigo', x: 430, y: 120, size: 58, weight: 600, color: p.text, opacity: 0.7, keys: { opacity: [kf(0, 0, ease.out), kf(0.3, 0.7), ...fadeOut(0.7)] } }),
      layer.vector([v.path([[-w / 2 - 10, 8], [w / 2 + 10, -8]], { name: 'risco' }), v.trim({ name: 'desenho', end: 0 }), v.stroke(p.badgeColor, 9, { name: 'traço' })], {
        name: 'risco', x: 430, y: 122, keys: { 'props.items.desenho.end': [kf(0.45, 0, ease.expoOut), kf(0.85, 100)], opacity: fadeOut() },
      }),
      layer.text(`${p.currency} ${p.price}`.trim(), {
        name: 'novo', x: 430, y: 280, size: 150, weight: 900, color: p.color,
        keys: { scale: [kf(0.85, 0, ease.backOut), kf(1.35, 1), kf(out, 1, ease.expoIn), kf(end, 0.9)], opacity: [kf(0.85, 0, ease.out), kf(1.05, 1), ...fadeOut()] },
      }),
      ...(p.badge
        ? [
            layer.rect({
              name: 'etiqueta', x: 700, y: 420, width: Math.max(140, String(p.badge).length * 34 + 70), height: 96, radius: 48, color: p.badgeColor, rotation: -6,
              keys: { scale: [kf(1.2, 0, ease.backOut), kf(1.55, 1), kf(out, 1, ease.expoIn), kf(end, 0)] },
            }),
            layer.text(p.badge, { name: 'desconto', x: 700, y: 420, size: 56, weight: 900, color: '#14213D', rotation: -6, keys: { scale: [kf(1.25, 0, ease.backOut), kf(1.6, 1), kf(out, 1, ease.expoIn), kf(end, 0)] } }),
          ]
        : []),
    ];
  },
};
