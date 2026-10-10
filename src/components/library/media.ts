import { ease, fx, kf, layer, mask, motion, v, type LayerSpec, type VectorItem } from '../../sdk';
import type { ComponentModule } from '../runtime';
import { C, assetSlot, clampN, holdAtEnd } from './util';

/** params of the placeholder app screen (shown when there is neither `screen` nor `screenComp`): colors of the piece */
const APP_PARAMS = {
  screenColor: { type: 'color', default: '#22314F', label: 'Cor da tela do app padrão (fundo; sem imagem nem composição)' },
  appAccent: { type: 'color', default: '#F5B83D', label: 'Cor de destaque do app padrão (ícones, gráfico, selo) — a da paleta da peça' },
  appTitle: { type: 'string', default: 'Saldo disponível', label: 'App padrão: rótulo do card principal' },
  appValue: { type: 'string', default: 'R$ 1.347', label: 'App padrão: número grande do card principal' },
} as const;

/** Phone mockup with a screenshot slot: rises in with a slight tilt, floats, drops out. Full 9:16 frame. */
export const phoneFrame: ComponentModule = {
  description: 'Celular (mockup) com o print da tela ou uma composição animada (UI que se transforma) na tela: sobe com leve inclinação, flutua e sai (apps, sites, demos). Tela cheia 9:16.',
  tags: ['mockup', 'celular', 'produto', 'tela'],
  width: 1080,
  height: 1920,
  duration: 4,
  protectIn: 0.8,
  protectOut: 0.5,
  params: {
    screen: { type: 'asset', default: '', label: 'Print da tela (imagem 9:19,5)' },
    screenComp: { type: 'comp', default: '', label: 'Tela animada: composição do projeto (564×1204 enche sem distorcer; seu tempo 0 é o início da instância — o da cena, com a instância no início dela); tem prioridade sobre a imagem' },
    frame: { type: 'color', default: C.night, label: 'Cor do aparelho' },
    ...APP_PARAMS,
    tilt: { type: 'number', default: -6, min: -30, max: 30, label: 'Inclinação na entrada (°)' },
    float: { type: 'number', default: 14, min: 0, max: 120, label: 'Flutuação (px)' },
    exit: { type: 'boolean', default: true, label: 'Sair no fim (desligado: fica parado no lugar)' },
    still: { type: 'boolean', default: false, label: 'Parado o tempo todo (sem entrada, flutuação nem saída)' },
    screenTime: { type: 'enum', default: 'layer', options: ['layer', 'component'], label: 'Tempo da tela animada: o da camada (sem esticar, padrão) ou o do componente (estica junto)' },
    shadow: { type: 'number', default: 1, min: 0, max: 1, label: 'Força da sombra (0 = sem sombra)' },
  },
  instanceAware: true,
  build(p, instance) {
    return phoneLayers(p, phoneMotion(p), instance);
  },
};

/** mix two #rgb / #rrggbb colors (t = share of b); anything else is returned as is */
function mixHex(a: string, b: string, t: number): string {
  const rgb = (h: string) => {
    const m = /^#([0-9a-f]{6}|[0-9a-f]{3})/i.exec(String(h).trim());
    if (!m) return null;
    const x = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
  };
  const A = rgb(a);
  const B = rgb(b);
  if (!A || !B) return a;
  return '#' + A.map((c, i) => Math.round(c + (B[i] - c) * t).toString(16).padStart(2, '0')).join('');
}
const luma = (h: string) => {
  const m = /^#([0-9a-f]{6})/i.exec(mixHex(h, h, 0));
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/**
 * The default screen (no screenshot, no screenComp): a plausible app that fills the whole screen — status bar, header,
 * a big balance card with a sparkline, an activity list — in the screen/accent colors. Coordinates are relative to the
 * screen center (564 × 1204); one vector layer for the shapes, text layers on top, all with the phone's keys.
 */
function appScreen(p: Record<string, any>, motionKeys: ReturnType<typeof phoneMotion>): LayerSpec[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { cx, cy } = PHONE;
  const bg = String(p.screenColor);
  const dark = luma(bg) < 0.55;
  const ink = dark ? '#FFFFFF' : '#14213D';
  const card = mixHex(bg, dark ? '#FFFFFF' : '#000000', dark ? 0.1 : 0.05);
  const accent = String(p.appAccent);
  const onAccent = luma(accent) > 0.55 ? '#14213D' : '#FFFFFF';
  const box = (name: string, w: number, h: number, x: number, y: number, r: number, color: string, opacity = 1) =>
    v.group(name, [v.rect(w, h, { name: 'forma', x, y, roundness: r }), v.fill(color, { opacity })]);
  const rows = [['Café da padaria', 'hoje, 08:12', '+ R$ 2,60'], ['Mercado', 'ontem', '+ R$ 0,85'], ['Farmácia', 'ontem', '+ R$ 1,40'], ['Ônibus', 'segunda', '+ R$ 0,30']];
  const rowY = (i: number) => 100 + i * 126;
  const shapes: VectorItem[] = [
    box('fundo', 564, 1204, 0, 0, 80, bg),
    box('avatar', 64, 64, -210, -486, 32, accent),
    box('sino', 64, 64, 210, -486, 32, card),
    box('card', 500, 380, 0, -236, 44, card),
    box('selo', 260, 52, -104, -186, 26, accent),
    v.group('gráfico', [v.path([[-230, -72], [-170, -92], [-110, -80], [-40, -112], [30, -98], [100, -134], [170, -122], [230, -150]], { name: 'linha', smooth: 0.8 }), v.stroke(accent, 8, { cap: 'round' })]),
    ...rows.flatMap((_, i) => [box(`linha ${i + 1}`, 500, 108, 0, rowY(i), 30, card), box(`ícone ${i + 1}`, 60, 60, -196, rowY(i), 30, accent, 1 - i * 0.18)]),
    box('barra de status · bateria', 46, 22, 210, -566, 8, ink, 0.85),
    box('indicador', 170, 9, 0, 560, 4.5, ink, 0.4),
  ];
  const T = (text: string, x: number, y: number, size: number, weight: number, o: { color?: string; opacity?: number; align?: 'left' | 'right' } = {}) =>
    layer.text(text, { name: `app · ${text}`, x: cx + x, y: cy + y, size, weight, color: o.color ?? ink, ...(o.opacity ? { opacity: o.opacity } : {}), ...(o.align ? { align: o.align, anchorX: o.align === 'left' ? 0 : 1 } : {}), keys: motionKeys(y) });
  return [
    layer.vector([v.group('app', shapes)], { name: 'tela (app padrão)', x: cx, y: cy, keys: motionKeys() }),
    T('9:41', -210, -566, 28, 700, { align: 'left' }),
    T('Olá, Bia', -165, -486, 34, 700, { align: 'left' }),
    T(String(p.appTitle), -214, -378, 30, 600, { align: 'left', opacity: 0.7 }),
    T(String(p.appValue), -214, -296, 104, 800, { align: 'left' }),
    T('+ 12,4% no mês', -104, -186, 28, 800, { color: onAccent }),
    T('Atividade', -250, 22, 32, 700, { align: 'left' }),
    ...rows.flatMap(([a, b, c], i) => [
      T(a, -150, rowY(i) - 16, 30, 700, { align: 'left' }),
      T(b, -150, rowY(i) + 22, 26, 500, { align: 'left', opacity: 0.6 }),
      T(c, 226, rowY(i), 30, 800, { align: 'right' }),
    ]),
  ];
}

/** phone-frame geometry: the device centered in the 1080×1920 frame */
const PHONE = { cx: 540, cy: 960, W: 600, H: 1240, end: 4, out: 3.5 };

/**
 * rise with a tilt, float, drop out — keys for a layer whose position is the phone center + dy. `offscreen`: enter
 * from below the frame and leave below it with no fade (several overlapping layers fading one by one would ghost)
 */
function phoneMotion(p: Record<string, any>, offscreen = false) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { cy, end, out } = PHONE;
  const fl = clampN(p.float, 0, 120, 14);
  const [from, to] = offscreen ? [1700, 1700] : [420, 480];
  // still: at rest the whole time (the zoom-through-screen dive draws the device with it); exit off: stays at the end
  if (p.still === true) return (dy = 0) => ({ y: [kf(0, cy + dy)] });
  const leave = p.exit !== false;
  return (dy = 0) => ({
    y: [kf(0, cy + dy + from, ease.expoOut), kf(0.8, cy + dy, ease.inOut), kf(2.15, cy + dy - fl, ease.inOut), kf(out, cy + dy, ease.expoIn), ...(leave ? [kf(end, cy + dy + to)] : [])],
    rotation: [kf(0, clampN(p.tilt, -30, 30, -6), ease.expoOut), kf(0.8, 0)],
    ...(offscreen ? {} : { opacity: [kf(0, 0, ease.out), kf(0.35, 1), ...(leave ? [kf(out + 0.2, 1, ease.in), kf(end, 0)] : [])] }),
  });
}

/** a drop shadow scaled by the `shadow` param (none at 0: a dive with motion blur would band its soft gradient) */
function shadowFx(p: Record<string, any>, o: { distance: number; softness: number; opacity: number }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const k = clampN(p.shadow, 0, 1, 1);
  return k > 0 ? { effects: [fx.dropShadow({ ...o, opacity: o.opacity * k })] } : {};
}

/**
 * The screen comp in the LAYER's time (screenTime 'layer'): the component's time is stretched in the middle when the
 * instance is longer/shorter than 4 s; mapping component time back to instance time keeps the UI at its own speed
 * (a 3.3 s screen in a 3.3 s instance plays once, it does not loop back early).
 */
function screenRemap(p: Record<string, any>, instance?: { duration: number }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (p.screenTime === 'component' || !instance) return undefined;
  const D = PHONE.end;
  const a = 0.8;
  const b = 0.5;
  const L = instance.duration;
  if (L < a + b) return [kf(0, 0), kf(D, L)];
  return [kf(0, 0), kf(a, a), kf(D - b, L - b), kf(D, L)];
}

function phoneLayers(p: Record<string, any>, motionKeys: ReturnType<typeof phoneMotion>, instance?: { duration: number }): LayerSpec[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { cx, cy, W, H } = PHONE;
  const remap = screenRemap(p, instance);
  return [
    layer.rect({ name: 'aparelho', x: cx, y: cy, width: W, height: H, radius: 96, color: p.frame, ...shadowFx(p, { distance: 40, softness: 80, opacity: 0.45 }), keys: motionKeys() }),
    ...(p.screenComp
      ? // an animated UI: the precomp plays inside the screen, cut to its rounded corners
        [layer.comp(String(p.screenComp), { name: 'tela', x: cx, y: cy, width: W - 36, height: H - 36, masks: [mask.rect({ name: 'recorte', width: W - 36, height: H - 36, roundness: 80 })], keys: motionKeys(), ...(remap ? { timeRemap: remap } : {}) })]
      : !p.screen
        ? appScreen(p, motionKeys)
        : assetSlot(p.screen, { name: 'tela', x: cx, y: cy, width: W - 36, height: H - 36, radius: 80, tint: p.screenColor, hint: p.screen || p.still ? undefined : 'sua tela aqui', keys: motionKeys() })),
    layer.rect({ name: 'câmera', x: cx, y: cy - H / 2 + 52, width: 170, height: 46, radius: 23, color: p.frame, keys: motionKeys(-H / 2 + 52) }),
  ];
}

/**
 * Phone held by a hand (right by default). Coordinates are relative to the phone center (the device spans ±300 × ±620):
 * the fingertips peek on the far edge (x < -300), the thumb pad and thumb wrap the near edge (x ≈ 300) in front of the
 * screen, the wrist leaves the frame at the bottom right. Both hand layers sit on the phone center with the phone's
 * keys, so they tilt, float and leave with it.
 */
/** optional colour params: anything that is not a hex colour falls back to the automatic shade */
const isHex = (v: unknown) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);

export const phoneHand: ComponentModule = {
  description: 'Celular na mão: o mesmo mockup do phone-frame (print ou composição animada na tela) segurado por uma mão desenhada — pontas dos dedos atrás, polegar na frente da borda, punho e manga saindo do quadro. Direita ou esquerda; cores chapadas da mão, da sombra, da manga e do punho por parâmetro. Sem print nem composição, mostra um app padrão com a tela inteira preenchida (appAccent, appTitle, appValue). Tela cheia 9:16.',
  tags: ['mockup', 'celular', 'mão', 'produto', 'tela', 'app'],
  width: 1080,
  height: 1920,
  duration: 4,
  protectIn: 0.8,
  protectOut: 0.5,
  params: {
    screen: { type: 'asset', default: '', label: 'Print da tela (imagem 9:19,5)' },
    screenComp: { type: 'comp', default: '', label: 'Tela animada: composição do projeto (564×1204 enche sem distorcer; seu tempo 0 é o início da instância — o da cena, com a instância no início dela); tem prioridade sobre a imagem' },
    side: { type: 'enum', default: 'right', options: ['right', 'left'], label: 'Mão (direita: polegar à direita; esquerda: espelhada — a tela não espelha)' },
    skin: { type: 'color', default: '#E3A583', label: 'Cor da mão (chapada; combine com a paleta da peça — pode ser qualquer cor, não só tom de pele)' },
    skinShade: { type: 'string', default: '', label: 'Cor da sombra da mão em hex (vazio = automática, a cor da mão escurecida)' },
    sleeve: { type: 'color', default: C.blue, label: 'Cor da manga' },
    cuff: { type: 'string', default: '', label: 'Cor do punho em hex (vazio = a da manga escurecida)' },
    frame: { type: 'color', default: C.night, label: 'Cor do aparelho' },
    ...APP_PARAMS,
    tilt: { type: 'number', default: -6, min: -30, max: 30, label: 'Inclinação na entrada (°)' },
    float: { type: 'number', default: 14, min: 0, max: 120, label: 'Flutuação (px)' },
    exit: { type: 'boolean', default: true, label: 'Sair no fim (desligado: fica parado no lugar)' },
    still: { type: 'boolean', default: false, label: 'Parado o tempo todo (sem entrada, flutuação nem saída)' },
    screenTime: { type: 'enum', default: 'layer', options: ['layer', 'component'], label: 'Tempo da tela animada: o da camada (sem esticar, padrão) ou o do componente (estica junto)' },
    shadow: { type: 'number', default: 1, min: 0, max: 1, label: 'Força da sombra (0 = sem sombra)' },
    thumb: { type: 'number', default: 0.4, min: 0, max: 1, label: 'Polegar: 0,4 (padrão) apoiado na borda, sem cobrir a tela (uma coluna de valores alinhada à direita fica livre); 1 = deitado sobre a tela; 0 = recolhido na lateral — anime para tirar o dedo da tela' },
  },
  instanceAware: true,
  build(p, instance) {
    const keys = phoneMotion(p, true);
    const { cx, cy } = PHONE;
    const mirror = p.side === 'left' ? -1 : 1;
    const skin = String(p.skin);
    // flat shades, all solid (no translucent overlays: they read as a ghost shape where two parts overlap)
    const shade = isHex(p.skinShade) ? String(p.skinShade) : mixHex(skin, '#5A2E22', 0.2);
    const nail = mixHex(skin, '#FFFFFF', 0.42);
    const cuff = isHex(p.cuff) ? String(p.cuff) : mixHex(String(p.sleeve), '#000000', 0.22);
    // a soft closed outline through the points (bezier smoothing)
    const blob = (name: string, pts: [number, number][], color: string) => v.group(name, [v.path(pts, { name: 'forma', closed: true, smooth: 0.6 }), v.fill(color)]);
    // a finger lying left: an elongated capsule thinning slightly toward a rounded tip (the base hides behind the phone).
    // A flat strip of shade just below each one separates it from the next (no outline around them)
    const finger = (i: number, y: number, h: number, len: number, rot: number) => {
      const cap = (dy: number, k: number) => v.rect(len + 130, h * k, { name: 'forma', x: (130 - len) / 2, y: dy, roundness: (h * k) / 2 });
      return v.group(`dedo ${i + 1}`, [
        v.group('sombra', [cap(8, 1), v.fill(shade)]),
        v.group('forma', [cap(0, 1), v.fill(skin)]),
      ], { x: -240, y, rotation: rot });
    };
    // index → pinky: the index and the little finger are the narrow ones, tips on the edge of the device
    const fingers = ([[-8, 100, 150, -2], [100, 118, 156, -1], [214, 112, 150, 1], [318, 90, 134, 3]] as const).map(([y, h, len, rot], i) => finger(i, y, h, len, rot));
    const back = layer.vector([v.group('mão · atrás', [
      // forearm leaving the frame (bottom right), sleeve and cuff over it
      blob('antebraço', [[180, 560], [395, 470], [520, 760], [600, 1010], [330, 1010], [262, 820]], skin),
      blob('manga', [[248, 812], [488, 716], [640, 1040], [352, 1040]], String(p.sleeve)),
      // the cuff: a band of the sleeve's darker shade (inset from its ends so it never shades the background)
      blob('punho', [[284, 822], [458, 752], [474, 790], [300, 860]], cuff),
      // heel of the hand behind the phone's lower right corner
      blob('palma', [[150, 330], [330, 280], [420, 420], [400, 600], [250, 660], [120, 560]], skin),
      ...fingers,
    ], { scaleX: mirror })], { name: 'mão (atrás)', x: cx, y: cy, keys: keys() });
    // thumb: outline in its own frame (pointing up), then rotated over the near edge. Its root ends inside the pad
    // (same flat color, drawn over it), so hand and thumb are one silhouette; the shade is a crescent on the far side
    // the root runs straight down under the pad (narrower than it): the palm's edge takes over from the thumb's, no flare that would stick out
    const tpts = (k: number): [number, number][] => [[-62 * k, 220], [-60 * k, 110], [-56 * k, 40], [-50 * k, -40], [-44 * k, -112], [-30 * k, -158], [0, -186], [30 * k, -158], [44 * k, -112], [52 * k, -40], [60 * k, 40], [62 * k, 110], [64 * k, 220]];
    // shade: a crescent along the far side that tapers to nothing at both ends (no step where the thumb meets the hand)
    const edge = ([[0, -186], [30, -158], [44, -112], [50, -40], [56, 40]] as [number, number][]).map(([x, y]) => [x * 0.85, y] as [number, number]);
    const crescent = [...edge, ...[...edge].reverse().slice(0, -1).map(([x, y]) => [x - 10, y] as [number, number])];
    const thumb = v.group('polegar', [
      v.group('sombra', [v.path(crescent, { name: 'p', closed: true, smooth: 0.55 }), v.fill(shade)], { x: 0 }),
      v.group('forma', [v.path(tpts(0.8), { name: 'p', closed: true, smooth: 0.55 }), v.fill(skin)], { x: -4 }),
      v.group('unha', [v.rect(44, 62, { name: 'r', y: -116, roundness: 22 }), v.fill(nail)], { x: -4 }),
      v.group('articulação', [v.path([[-28, 14], [-4, 22], [24, 14]], { name: 'p', smooth: 1 }), v.stroke(shade, 5, { cap: 'round' })], { x: -4 }),
    ], (() => {
      // thumb 1: lying over the screen; 0: lifted to the side of the device, clear of the screen (for a dive into it).
      // The default 0.4 rests it on the near edge: only its tip crosses the screen's outer ~40 px, so right-aligned
      // values stay clear (QA blind round 2: the thumb at 1 covered "+R$ 120" for the whole hook)
      const on = clampN(p.thumb, 0, 1, 0.4);
      return { x: 248 + 126 * (1 - on), y: 262 + 40 * (1 - on), rotation: -32 * on };
    })());
    // the thumb pad (thenar) wraps the near edge and runs down into the forearm, over the thumb's root
    const pad = layer.vector([v.group('mão · base', [
      v.group('base do polegar', [v.ellipse(136, 310, { name: 'e' }), v.fill(skin)], { x: 352, y: 540, rotation: -14 }),
    ], { scaleX: mirror })], { name: 'mão (base do polegar)', x: cx, y: cy, keys: keys() });
    // the thumb rests on the screen, with a soft shadow on it
    const front = layer.vector([v.group('mão · frente', [thumb], { scaleX: mirror })], {
      name: 'mão (polegar)', x: cx, y: cy, ...shadowFx(p, { distance: 10, softness: 22, opacity: 0.3 }), keys: keys(),
    });
    // the pad over the thumb's root: the thumb grows out of it instead of ending in a cut
    return [back, ...phoneLayers(p, keys, instance), front, pad];
  },
};

/** Before/after: two images in the same frame, a slider reveals the "after" side; labels on each side. */
export const beforeAfter: ComponentModule = {
  description: 'Antes e depois: duas imagens no mesmo quadro e um divisor que desliza revelando o “depois”, com rótulos (reformas, edição, resultados).',
  tags: ['comparação', 'imagem', 'resultado'],
  width: 1000,
  height: 1250,
  duration: 4,
  protectIn: 0.5,
  protectOut: 0.4,
  params: {
    before: { type: 'asset', default: '', label: 'Imagem “antes”' },
    after: { type: 'asset', default: '', label: 'Imagem “depois”' },
    beforeLabel: { type: 'string', default: 'ANTES', label: 'Rótulo antes' },
    afterLabel: { type: 'string', default: 'DEPOIS', label: 'Rótulo depois' },
    accent: { type: 'color', default: C.white, label: 'Cor do divisor' },
    radius: { type: 'number', default: 40, min: 0, max: 300, label: 'Arredondamento' },
    textScale: { type: 'number', default: 1, min: 1, max: 2, step: 0.05, label: 'Tamanho do texto (1 = original; as receitas aumentam no 9:16, para Reels)' },
  },
  build(p) {
    const W = 1000;
    const H = 1250;
    const end = 4;
    const out = 3.6;
    const r = clampN(p.radius, 0, 300, 40);
    // labels grow with textScale (Reels): a bit lower so they keep their margin from the top
    const ts = clampN(p.textScale, 1, 2, 1);
    const labelSize = ts === 1 ? 44 : Math.round(44 * ts);
    const labelY = ts === 1 ? 70 : 48 + labelSize / 2;
    // divider position over time (x from the left edge)
    const xs = [[0.5, 0.85], [1.4, 0.18], [2.4, 0.62], [3.2, 0.5]] as const;
    const sx = (f: number) => f * W;
    const fade = { opacity: [kf(0, 0, ease.out), kf(0.45, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    const slide = xs.map(([t, f], i) => kf(t, sx(f), i === xs.length - 1 ? ease.linear : ease.inOut));
    // the "after" layer is masked by a rect from the divider to the right edge (mask in the layer's own space)
    const maskX = xs.map(([t, f], i) => kf(t, (sx(f) + W) / 2 - W / 2, i === xs.length - 1 ? ease.linear : ease.inOut));
    const maskW = xs.map(([t, f], i) => kf(t, Math.max(1, W - sx(f)), i === xs.length - 1 ? ease.linear : ease.inOut));
    const after: LayerSpec[] = p.after
      ? [layer.image(p.after, { name: 'depois', x: W / 2, y: H / 2, width: W, height: H })]
      : [layer.vector([v.rect(W, H, { name: 'forma', roundness: r }), v.fill(v.linearGradient([C.mint, C.blue], { x1: -W / 2, y1: -H / 2, x2: W / 2, y2: H / 2 }), { name: 'cor' })], { name: 'depois', x: W / 2, y: H / 2 })];
    for (const l of after) {
      l.masks = [mask.rect({ name: 'revela', x: sx(0.85) / 2, width: W - sx(0.85), height: H }), mask.rect({ name: 'cantos', width: W, height: H, roundness: r, mode: 'intersect' })];
      l.keyframes = { ...l.keyframes, 'masks.revela.x': maskX, 'masks.revela.width': maskW, ...fade };
    }
    const before: LayerSpec[] = p.before
      ? [layer.image(p.before, { name: 'antes', x: W / 2, y: H / 2, width: W, height: H, masks: [mask.rect({ name: 'cantos', width: W, height: H, roundness: r })], keys: fade })]
      : [layer.vector([v.rect(W, H, { name: 'forma', roundness: r }), v.fill(v.linearGradient(['#4B5563', '#1F2937'], { x1: -W / 2, y1: -H / 2, x2: W / 2, y2: H / 2 }), { name: 'cor' })], { name: 'antes', x: W / 2, y: H / 2, keys: fade })];
    return [
      ...before,
      ...after,
      layer.rect({ name: 'divisor', x: sx(0.85), y: H / 2, width: 8, height: H, color: p.accent, keys: { x: slide, ...fade } }),
      layer.vector(
        [v.circle(48, { name: 'pega' }), v.fill(p.accent, { name: 'cor' }), v.path([[-22, 0], [-10, -12]], { name: 'seta1' }), v.path([[-22, 0], [-10, 12]], { name: 'seta2' }), v.path([[22, 0], [10, -12]], { name: 'seta3' }), v.path([[22, 0], [10, 12]], { name: 'seta4' }), v.stroke(C.ink, 6, { name: 'traço' })],
        { name: 'pega', x: sx(0.85), y: H / 2, effects: [fx.dropShadow({ distance: 6, softness: 16, opacity: 0.35 })], keys: { x: slide, ...fade, scale: [kf(0.3, 0, ease.backOut), kf(0.7, 1)] } },
      ),
      layer.text(p.beforeLabel, { name: 'rótulo antes', x: 48, y: labelY, size: labelSize, weight: 800, color: C.white, align: 'left', anchorX: 0, keys: { ...fade, ...motion.slideIn(48, labelY, -40, 0, 0.3, 0.5) } }),
      layer.text(p.afterLabel, { name: 'rótulo depois', x: W - 48, y: labelY, size: labelSize, weight: 800, color: C.white, align: 'right', anchorX: 1, keys: { ...fade, ...motion.slideIn(W - 48, labelY, 40, 0, 0.3, 0.5) } }),
    ];
  },
};

/** Logo sting: a color disc wipes in, sparks burst, the logo (or name) pops and settles, a tagline follows. */
export const logoSting: ComponentModule = {
  description: 'Assinatura de marca (logo sting): um disco de cor cresce, faíscas explodem, o logo (ou nome) entra com pop e a frase aparece.',
  tags: ['marca', 'logo', 'abertura', 'encerramento'],
  width: 1080,
  height: 1080,
  duration: 3,
  protectIn: 1.6,
  protectOut: 0.4,
  params: {
    logo: { type: 'asset', default: '', label: 'Logo (imagem; vazio = usa o nome)' },
    logoWidth: { type: 'number', default: 440, min: 20, max: 1000, label: 'Largura do logo' },
    logoHeight: { type: 'number', default: 440, min: 20, max: 1000, label: 'Altura do logo' },
    name: { type: 'string', default: 'Sua Marca', label: 'Nome (quando não há logo)' },
    tagline: { type: 'string', default: 'sua frase aqui', label: 'Frase (vazio = sem)' },
    color: { type: 'color', default: C.ink, label: 'Cor do disco' },
    text: { type: 'color', default: C.cream, label: 'Cor do texto' },
    sparks: { type: 'colors', default: [C.yellow, C.orange, C.mint], label: 'Cores das faíscas' },
    exit: { type: 'boolean', default: true, label: 'Sair no fim (desligado: o logo fica inteiro no último quadro — fim de vídeo)' },
  },
  build(p) {
    const end = 3;
    const out = 2.6;
    const exit = { scale: [kf(out, 1, ease.expoIn), kf(end, 0.8)], opacity: [kf(out, 1, ease.expoIn), kf(end, 0)] };
    const pop = { scale: [kf(0.55, 0, ease.backOut), kf(1.15, 1), kf(out, 1, ease.expoIn), kf(end, 0.8)], opacity: [kf(0.55, 0, ease.out), kf(0.75, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    const lw = clampN(p.logoWidth, 20, 1000, 440);
    const lh = clampN(p.logoHeight, 20, 1000, 440);
    const colors: string[] = (p.sparks as string[]).length ? p.sparks : [C.yellow];
    const layers = [
      layer.ellipse({ name: 'disco', x: 540, y: 540, width: 1000, height: 1000, color: p.color, keys: { scale: [kf(0, 0, ease.expoOut), kf(0.7, 1), kf(out, 1, ease.expoIn), kf(end, 0)] } }),
      layer.procedural('particles.burst', { name: 'faíscas', x: 540, y: 500, width: 1080, height: 1080, start: 0.6, duration: 1.6, params: { count: 70, colors, speed: 1100, gravity: 300, life: 1.1 } }),
      p.logo
        ? layer.image(p.logo, { name: 'logo', x: 540, y: p.tagline ? 500 : 540, width: lw, height: lh, keys: pop })
        : layer.text(p.name, { name: 'nome', x: 540, y: p.tagline ? 500 : 540, size: 130, weight: 900, color: p.text, keys: pop }),
      ...(p.tagline ? [layer.text(p.tagline, { name: 'frase', x: 540, y: p.logo ? 500 + lh / 2 + 70 : 640, size: 48, weight: 600, color: p.text, opacity: 0.85, keys: { ...motion.slideIn(540, p.logo ? 500 + lh / 2 + 70 : 640, 0, 30, 1.0, 0.5), opacity: [kf(1.0, 0, ease.out), kf(1.4, 0.85), kf(out, 0.85, ease.expoIn), kf(end, 0)] } })] : []),
    ].map((l) => (l.name === 'disco' || l.name === 'faíscas' ? l : { ...l, keyframes: { ...exit, ...l.keyframes } }));
    // exit off (the video's last frame): disc, logo and tagline hold from `out` on
    return p.exit === false ? holdAtEnd(layers, out) : layers;
  },
};
