import { ease, fx, kf, layer, v, type LayerSpec, type VectorItem } from '../../sdk';
import type { ComponentModule } from '../runtime';
import { C, assetSlot, clampN, wrap } from './util';

/** iOS banner with bigger text (textScale > 1): taller card, title and message wrap. */
function notificationLayout(p: Record<string, any>, t: number) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const top = 30;
  const icon = 84 * t;
  const headY = top + 34 * t + icon / 2;
  const T = Math.round(40 * t);
  const M = Math.round(36 * t);
  const title = wrap(String(p.title), Math.max(10, Math.round(42 / t)), 2);
  const message = wrap(String(p.message), Math.max(10, Math.round(47 / t)), 3);
  const titleTop = headY + icon / 2 + 22 * t;
  const titleH = title.split('\n').length * T * 1.15;
  const msgTop = titleTop + titleH + 8 * t;
  const msgH = message.split('\n').length * M * 1.2;
  const bottom = msgTop + msgH + 34 * t;
  return { top, icon, headY, T, M, title, message, titleTop, titleH, msgTop, msgH, bottom };
}

function notificationReflow(p: Record<string, any>, t: number, out: number, end: number): LayerSpec[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  const g = notificationLayout(p, t);
  // opaque: what is behind a banner must not read through it (QA blind round 2: the app's balance showed under it)
  const panel = p.dark ? '#1C1C1E' : '#F2F2F7';
  const ink = p.dark ? '#ffffff' : '#111111';
  const sub = p.dark ? '#ffffffA0' : '#3C3C4399';
  const lift = g.bottom + 40;
  const drop = (y: number) => ({ y: [kf(0, y - lift, ease.spring(190, 20)), kf(0.7, y), kf(out, y, ease.expoIn), kf(end, y - lift)] });
  const appName = String(p.app);
  const cardH = g.bottom - g.top;
  const ix = 20 + 50 + g.icon / 2;
  const layers: LayerSpec[] = [
    layer.rect({ name: 'cartão', x: 500, y: g.top + cardH / 2, width: 960, height: cardH, radius: 52, color: panel, effects: [fx.dropShadow({ distance: 16, softness: 40, opacity: 0.25 })], keys: drop(g.top + cardH / 2) }),
    ...assetSlot(p.icon, { name: 'ícone', x: ix, y: g.headY, width: g.icon, height: g.icon, radius: 20 * t, tint: p.iconColor, keys: drop(g.headY) }),
  ];
  if (!p.icon)
    layers.push(layer.text(appName.slice(0, 1).toUpperCase() || '•', { name: 'inicial', x: ix, y: g.headY, size: Math.round(48 * t), weight: 800, color: '#ffffff', keys: drop(g.headY) }));
  const ty = g.titleTop + g.titleH / 2;
  const my = g.msgTop + g.msgH / 2;
  layers.push(
    layer.text(appName.toUpperCase(), { name: 'app', x: ix + g.icon / 2 + 22 * t, y: g.headY, size: Math.round(30 * t), weight: 600, color: sub, align: 'left', anchorX: 0, letterSpacing: 1, keys: drop(g.headY) }),
    layer.text(p.time, { name: 'horário', x: 930, y: g.headY, size: Math.round(30 * t), weight: 500, color: sub, align: 'right', anchorX: 1, keys: drop(g.headY) }),
    layer.text(g.title, { name: 'título', x: 72, y: ty, size: g.T, weight: 700, color: ink, align: 'left', anchorX: 0, lineHeight: 1.15, keys: drop(ty) }),
    layer.text(g.message, { name: 'mensagem', x: 72, y: my, size: g.M, weight: 400, color: ink, opacity: 0.85, align: 'left', anchorX: 0, lineHeight: 1.2, keys: drop(my) }),
  );
  return layers;
}

/** Icon glyph as vector items centered on (0,0), drawn with a stroke. */
function glyph(kind: string, size: number, color: string): VectorItem[] {
  const s = size;
  const st = v.stroke(color, s * 0.13, { name: 'traço', cap: 'round', join: 'round' });
  switch (kind) {
    case 'info':
      return [v.path([[0, -s * 0.05], [0, s * 0.3]], { name: 'haste' }), v.path([[0, -s * 0.3], [0, -s * 0.29]], { name: 'ponto' }), st];
    case 'alert':
      return [v.path([[0, -s * 0.32], [0, s * 0.08]], { name: 'haste' }), v.path([[0, s * 0.28], [0, s * 0.29]], { name: 'ponto' }), st];
    case 'heart':
      return [
        v.path(v.shape.points([[0, s * 0.3], [-s * 0.34, -s * 0.02], [-s * 0.2, -s * 0.28], [0, -s * 0.14], [s * 0.2, -s * 0.28], [s * 0.34, -s * 0.02]], { closed: true, smooth: 0.7 }), { name: 'coração' }),
        v.fill(color, { name: 'cor' }),
      ];
    default:
      return [v.path([[-s * 0.26, 0], [-s * 0.07, s * 0.2], [s * 0.28, -s * 0.2]], { name: 'check' }), st];
  }
}

/** Toast: a pill with an icon and a message slides up, waits, slides back down. */
export const toast: ComponentModule = {
  description: 'Toast (aviso rápido): pílula com ícone e mensagem sobe, espera e desce (confirmações, “salvo”, “copiado”).',
  tags: ['interface', 'aviso', 'feedback'],
  width: 960,
  height: 260,
  duration: 3,
  protectIn: 0.6,
  protectOut: 0.5,
  params: {
    message: { type: 'string', default: 'Pedido confirmado!', label: 'Mensagem' },
    icon: { type: 'enum', default: 'check', options: ['check', 'info', 'alert', 'heart'], label: 'Ícone' },
    accent: { type: 'color', default: C.mint, label: 'Cor do ícone' },
    panel: { type: 'color', default: C.ink, label: 'Fundo' },
    text: { type: 'color', default: C.white, label: 'Cor do texto' },
  },
  build(p) {
    const out = 2.5;
    const end = 3;
    const y = 130;
    const move = { y: [kf(0, y + 220, ease.expoOut), kf(0.55, y), kf(out, y, ease.expoIn), kf(end, y + 220)], opacity: [kf(0, 0, ease.out), kf(0.3, 1), kf(out + 0.2, 1, ease.in), kf(end, 0)] };
    return [
      layer.rect({ name: 'pílula', x: 480, y, width: 900, height: 150, radius: 75, color: p.panel, effects: [fx.dropShadow({ distance: 10, softness: 30, opacity: 0.35 })], keys: move }),
      layer.vector([v.circle(44, { name: 'fundo' }), v.fill(p.accent, { name: 'cor' })], {
        name: 'ícone', x: 110, y, keys: { ...move, scale: [kf(0.3, 0, ease.backOut), kf(0.7, 1)] },
      }),
      layer.vector(glyph(p.icon, 60, p.panel), { name: 'símbolo', x: 110, y, keys: { ...move, scale: [kf(0.35, 0, ease.backOut), kf(0.75, 1)] } }),
      layer.text(p.message, { name: 'mensagem', x: 180, y, size: 50, weight: 700, color: p.text, align: 'left', anchorX: 0, keys: move }),
    ];
  },
};

/** iOS-style notification banner dropping from the top with app icon, name, time, title and message. */
export const iosNotification: ComponentModule = {
  description: 'Notificação estilo iPhone: o banner desce do topo com ícone do app, nome, horário, título e mensagem; depois sobe.',
  tags: ['interface', 'celular', 'aviso', 'social'],
  width: 1000,
  height: 320,
  duration: 3.5,
  protectIn: 0.7,
  protectOut: 0.5,
  params: {
    app: { type: 'string', default: 'SEU APP', label: 'Nome do app' },
    time: { type: 'string', default: 'agora', label: 'Horário' },
    title: { type: 'string', default: 'Título da notificação', label: 'Título' },
    message: { type: 'string', default: 'Texto da notificação aqui.', label: 'Mensagem' },
    icon: { type: 'asset', default: '', label: 'Ícone do app (imagem, opcional)' },
    iconColor: { type: 'color', default: C.orange, label: 'Cor do ícone (sem imagem)' },
    dark: { type: 'boolean', default: false, label: 'Tema escuro' },
    textScale: { type: 'number', default: 1, min: 1, max: 2, step: 0.05, label: 'Tamanho do texto (1 = original; as receitas aumentam no 9:16, para Reels)' },
  },
  size(p) {
    const t = clampN(p.textScale, 1, 2, 1);
    return t === 1 ? { width: 1000, height: 320 } : { width: 1000, height: Math.ceil(notificationLayout(p, t).bottom + 40) };
  },
  build(p) {
    const out = 3.0;
    const end = 3.5;
    const t = clampN(p.textScale, 1, 2, 1);
    if (t !== 1) return notificationReflow(p, t, out, end);
    const cy = 160;
    // opaque: what is behind a banner must not read through it (QA blind round 2: the app's balance showed under it)
    const panel = p.dark ? '#1C1C1E' : '#F2F2F7';
    const ink = p.dark ? '#ffffff' : '#111111';
    const sub = p.dark ? '#ffffffA0' : '#3C3C4399';
    const drop = (y: number) => ({ y: [kf(0, y - 340, ease.spring(190, 20)), kf(0.7, y), kf(out, y, ease.expoIn), kf(end, y - 340)] });
    const appName = String(p.app);
    const layers: LayerSpec[] = [
      layer.rect({ name: 'cartão', x: 500, y: cy, width: 960, height: 250, radius: 52, color: panel, effects: [fx.dropShadow({ distance: 16, softness: 40, opacity: 0.25 })], keys: drop(cy) }),
      ...assetSlot(p.icon, { name: 'ícone', x: 112, y: cy - 52, width: 84, height: 84, radius: 20, tint: p.iconColor, keys: drop(cy - 52) }),
    ];
    if (!p.icon)
      layers.push(layer.text(appName.slice(0, 1).toUpperCase() || '•', { name: 'inicial', x: 112, y: cy - 52, size: 48, weight: 800, color: '#ffffff', keys: drop(cy - 52) }));
    layers.push(
      layer.text(appName.toUpperCase(), { name: 'app', x: 176, y: cy - 52, size: 30, weight: 600, color: sub, align: 'left', anchorX: 0, letterSpacing: 1, keys: drop(cy - 52) }),
      layer.text(p.time, { name: 'horário', x: 930, y: cy - 52, size: 30, weight: 500, color: sub, align: 'right', anchorX: 1, keys: drop(cy - 52) }),
      layer.text(p.title, { name: 'título', x: 72, y: cy + 22, size: 40, weight: 700, color: ink, align: 'left', anchorX: 0, keys: drop(cy + 22) }),
      layer.text(p.message, { name: 'mensagem', x: 72, y: cy + 74, size: 36, weight: 400, color: ink, opacity: 0.85, align: 'left', anchorX: 0, keys: drop(cy + 74) }),
    );
    return layers;
  },
};
