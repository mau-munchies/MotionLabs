// Pauta — lançamento de app de agenda com IA (9:16, 15 s)
import { project, scene, comp, layer, kf, ease, expr, v, fx, textAnim, transitions, mergeKeys } from 'motionlabs/sdk';
import { writeProject } from 'motionlabs/node';

const W = 1080, H = 1920;
const DIR = 'projects/cmp-saas.motion';

// paleta
const INK = '#16132B', NIGHT = '#14112B', CREAM = '#F4EEE3', LILAC = '#F4F1FF', VIOLET = '#6B4EFF';
const SOFT = '#B9B3E6', GRAY = '#6B6580', RED = '#E5484D';
const EVT = ['#7C5CFF', '#16A34A', '#D97706', '#3B82F6', '#DB2777'];

// câmera 2D (SDK.md não lista builder de câmera → camada em JSON cru)
const camera = (id: string, keys: Record<string, unknown>) => ({ id, name: 'câmera', type: 'camera', visible: true, locked: false, start: 0,
  x: W / 2, y: H / 2, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
  props: { centerX: W / 2, centerY: H / 2 }, keyframes: keys }) as any;

const bg = (color: string) => layer.rect({ name: 'fundo', x: W / 2, y: H / 2, width: W, height: H, color });

// ---------------------------------------------------------------- 1. Problema
const chaos = [
  { t: 'Reunião 10h', c: '#7C5CFF', x: 400, y: 960, r: -10, w: 430 },
  { t: 'Dentista 10h', c: '#EC4899', x: 680, y: 1060, r: 8, w: 420 },
  { t: 'Call urgente!', c: RED, x: 450, y: 1170, r: 5, w: 450 },
  { t: 'Entrega 10h', c: '#D97706', x: 690, y: 1275, r: -13, w: 400 },
  { t: 'Academia??', c: '#16A34A', x: 400, y: 1380, r: 11, w: 380 },
  { t: '1:1 com chefe', c: '#3B82F6', x: 660, y: 1480, r: -6, w: 440 },
];
const s1Layers = [
  bg(CREAM),
  layer.text('SEGUNDA', { name: 'fantasma', x: 540, y: 1220, size: 300, weight: 800, color: '#EAE1D1', rotation: -8,
    keys: { x: [kf(0, 620, ease.inOut), kf(2.8, 460)] } }),
  layer.text('Sua agenda\nvirou um caos?', { name: 'titulo', x: 540, y: 430, size: 112, weight: 800, color: INK, lineHeight: 1.02,
    animate: { ...textAnim.rise({ delay: 0.1, stagger: 0.025 }),
      selector: { start: 76, end: 100, shape: 'square', amount: 1, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, blur: 0, spread: 0, color: RED } } as any }),
  ...chaos.flatMap((p, i) => {
    const id = `ev${i}`;
    const at = 0.35 + i * 0.09;
    return [
      layer.rect({ id, name: p.t, x: p.x, y: p.y, width: p.w + 40, height: 120, radius: 32, color: p.c, rotation: p.r,
        effects: [fx.dropShadow({ distance: 10, softness: 24, opacity: 0.18 })],
        keys: { scale: [kf(at, 0, ease.spring(200, 14)), kf(at + 0.6, 1)] },
        expressions: { rotation: expr.wiggle(2.5, 4, i + 1), x: expr.wiggle(1.8, 10, i + 11), y: expr.wiggle(1.6, 8, i + 21) } }),
      layer.text(p.t, { name: `rot-${i}`, parent: id, x: 0, y: 0, size: 52, weight: 800, color: '#FFFFFF' }),
    ];
  }),
  // badges de notificação
  ...[[590, 905], [880, 1010], [860, 1230], [870, 1430]].map(([x, y], i) => {
    const id = `bd${i}`;
    const at = 0.95 + i * 0.12;
    return [
      layer.ellipse({ id, name: 'badge', x, y, width: 72, height: 72, color: RED, stroke: CREAM, strokeWidth: 6,
        keys: { scale: [kf(at, 0, ease.spring(220, 12)), kf(at + 0.5, 1)] }, expressions: { rotation: expr.wiggle(3, 8, i + 40) } }),
      layer.text(String([3, 9, 12, '!'][i]), { parent: id, x: 0, y: 0, size: 40, weight: 800, color: '#FFFFFF' }),
    ];
  }).flat(),
  camera('cam1', { scale: [{ id: 'c1a', time: 0, value: 1, easing: ease.inOut }, { id: 'c1b', time: 2.8, value: 1.07, easing: ease.linear }],
    y: [{ id: 'c1c', time: 0, value: 960, easing: ease.inOut }, { id: 'c1d', time: 2.8, value: 1010, easing: ease.linear }] }),
  transitions.circle({ color: NIGHT, width: W, height: H, cx: 540, cy: 1220 }),
];

// ---------------------------------------------------------------- 2. Produto (celular com UI que se reorganiza)
const PW = 600, PH = 1220;
const slots = ['Reunião de time|09:00', 'Foco: proposta|10:30', 'Almoço|12:30', 'Call com cliente|14:00', 'Academia|18:30'];
const jumble = [
  { x: 240, y: 520, r: -14 }, { x: 360, y: 650, r: 11 }, { x: 250, y: 790, r: -6 }, { x: 350, y: 560, r: 18 }, { x: 320, y: 900, r: -21 },
];
const REORG = 1.15; // tempo (comp) em que a IA reorganiza
const phoneLayers = [
  layer.rect({ name: 'aparelho', x: PW / 2, y: PH / 2, width: 560, height: 1180, radius: 86, color: '#0B0A14', stroke: '#3A3456', strokeWidth: 4 }),
  layer.rect({ name: 'tela', x: PW / 2, y: PH / 2, width: 524, height: 1144, radius: 66, color: '#F7F5FF' }),
  layer.rect({ name: 'ilha', x: PW / 2, y: 68, width: 150, height: 42, radius: 21, color: '#0B0A14' }),
  layer.text('9:41', { x: 112, y: 70, size: 24, weight: 700, color: INK }),
  layer.text('TERÇA, 14 DE OUTUBRO', { x: PW / 2, y: 160, size: 22, weight: 700, letterSpacing: 2, color: '#8A84A8' }),
  layer.text('Seu dia', { x: PW / 2, y: 212, size: 58, weight: 800, color: INK }),
  // chip IA: "organizando…" → "dia organizado"
  layer.rect({ id: 'chip', name: 'chip', x: PW / 2, y: 290, width: 300, height: 52, radius: 26, color: '#EDE8FF',
    keys: { color: [kf(REORG + 0.7, '#EDE8FF'), kf(REORG + 0.95, '#DDF5EA')] } }),
  layer.vector([v.star(4, 16, 5), v.fill(VIOLET)], { name: 'brilho', parent: 'chip', x: -112, y: 0, keys: { rotation: [kf(0, 0, ease.inOut), kf(2.4, 180)] } }),
  layer.text('IA organizando…', { parent: 'chip', x: 14, y: 0, size: 24, weight: 700, color: VIOLET,
    keys: { opacity: [kf(REORG + 0.7, 1, ease.expoIn), kf(REORG + 0.85, 0)] } }),
  layer.text('Dia organizado ✓', { parent: 'chip', x: 14, y: 0, size: 24, weight: 700, color: '#1E8A57',
    keys: { opacity: [kf(REORG + 0.85, 0, ease.expoOut), kf(REORG + 1.05, 1)] } }),
  ...slots.flatMap((s, i) => {
    const [title, time] = s.split('|');
    const id = `bl${i}`;
    const j = jumble[i];
    const t0 = REORG + i * 0.07, t1 = t0 + 0.75;
    const sp = ease.spring(170, 19);
    return [
      layer.rect({ id, name: title, x: j.x, y: j.y, width: 400, height: 124, radius: 26, color: '#C9C3DA', rotation: j.r,
        keys: {
          x: [kf(t0, j.x, sp), kf(t1, PW / 2)], y: [kf(t0, j.y, sp), kf(t1, 400 + i * 150)],
          rotation: [kf(t0, j.r, sp), kf(t1, 0)], 'props.width': [kf(t0, 400, sp), kf(t1, 470)],
          color: [kf(t0 + 0.1, '#C9C3DA', ease.inOut), kf(t0 + 0.45, EVT[i])],
        } }),
      layer.text(title, { parent: id, x: -200, y: -16, size: 30, weight: 800, color: '#FFFFFF', align: 'left', anchorX: 0 }),
      layer.text(time, { parent: id, x: -200, y: 24, size: 24, weight: 600, color: '#FFFFFFCC', align: 'left', anchorX: 0 }),
    ];
  }),
  // varredura da IA
  layer.rect({ name: 'scan', x: PW / 2, y: 330, width: 500, height: 10, radius: 5, color: '#7C5CFF',
    effects: [fx.glow({ radius: 24, intensity: 1.4 })],
    keys: { y: [kf(REORG - 0.35, 330, ease.inOut), kf(REORG + 0.45, 1120)], opacity: [kf(REORG - 0.35, 0), kf(REORG - 0.2, 1), kf(REORG + 0.3, 1), kf(REORG + 0.45, 0)] } }),
];
const phone = comp('Celular Pauta', { width: PW, height: PH, duration: 3.6, id: 'cp_phone' }, phoneLayers);

const s2Layers = [
  bg(NIGHT),
  layer.procedural('gradient.mesh', { name: 'malha', x: W / 2, y: H / 2, width: W, height: H, seed: 4,
    params: { background: NIGHT, colors: ['#6B4EFF', '#2B1E7A', '#3B82F6', '#14112B'], opacity: 0.55, speed: 0.15, size: 0.6 } }),
  layer.vector([v.circle(520), v.fill(v.radialGradient([[0, '#7C5CFF66'], [1, '#7C5CFF00']], { r: 520 }))], { name: 'halo', x: 540, y: 1240,
    keys: { scale: [kf(0.2, 0.6, ease.expoOut), kf(1.2, 1)] } }),
  layer.text('Conheça a Pauta', { name: 'headline', x: 540, y: 230, size: 96, weight: 800, color: '#FFFFFF',
    animate: { ...textAnim.rise({ delay: 0.1, stagger: 0.025 }),
      selector: { start: 66, end: 100, shape: 'square', amount: 1, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, blur: 0, spread: 0, color: '#A897FF' } } as any }),
  layer.text('A agenda que se organiza sozinha.', { name: 'sub', x: 540, y: 345, size: 50, weight: 500, color: SOFT,
    animate: textAnim.words({ delay: 0.45, stagger: 0.07 }) }),
  layer.comp(phone, { name: 'celular', x: 540, y: 1215, width: 620, height: 1261, loop: false, start: 0.15,
    keys: { y: [kf(0, 2500, ease.spring(150, 16)), kf(0.9, 1215)], rotation: [kf(0, 12, ease.spring(150, 16)), kf(0.9, 0)] },
    effects: [fx.dropShadow({ distance: 30, softness: 60, opacity: 0.45, color: '#000000' })],
    expressions: { y: expr.oscillate(0.4, 10) } }),
  layer.procedural('particles.sparkle', { name: 'brilhos', x: 540, y: 1150, width: 860, height: 1100, start: 0.15 + REORG + 0.6, duration: 1.5, seed: 3,
    params: { count: 14, colors: ['#FFFFFF', '#A897FF', '#3DDC97'], size: 34, rate: 1.2 } }),
  transitions.bar({ color: LILAC, width: W, height: H, from: 'bottom' }),
];

// ---------------------------------------------------------------- 3. Features
const feats = [
  { t: 'Agenda automática', s: 'A IA encaixa cada tarefa', c: '#7C5CFF', icon: 'spark' },
  { t: 'Foco protegido', s: 'Blocos sem interrupção', c: '#2BB673', icon: 'clock' },
  { t: 'Lembretes certeiros', s: 'Na hora certa, sem spam', c: '#F5A524', icon: 'check' },
];
const s3Layers = [
  bg(LILAC),
  layer.text('Tudo no piloto\nautomático', { name: 'titulo', x: 540, y: 420, size: 96, weight: 800, color: INK, lineHeight: 1.02,
    animate: textAnim.rise({ delay: 0.1, stagger: 0.022 }) }),
  ...feats.flatMap((f, i) => {
    const id = `card${i}`;
    const y = 850 + i * 340;
    const at = 0.45 + i * 0.13;
    const iconAt = at + 0.45;
    const icon =
      f.icon === 'spark'
        ? layer.vector([v.star(4, 50, 14), v.fill('#FFFFFF'), v.star(4, 18, 5, { x: 34, y: -34 }), v.fill('#FFFFFF')], { parent: id, x: -330, y: 0,
            keys: { scale: [kf(iconAt, 0, ease.spring(200, 13)), kf(iconAt + 0.6, 1)], rotation: [kf(iconAt, -90, ease.expoOut), kf(iconAt + 0.8, 0)] } })
        : f.icon === 'clock'
          ? layer.vector([v.ring(44, { width: 9, color: '#FFFFFF', draw: { at: iconAt, duration: 0.7 } }),
              v.lineDraw([[0, 0], [0, -26]], { color: '#FFFFFF', width: 9, at: iconAt + 0.3, duration: 0.4 }),
              v.lineDraw([[0, 0], [20, 12]], { color: '#FFFFFF', width: 9, at: iconAt + 0.4, duration: 0.4 })], { parent: id, x: -330, y: 0 })
          : layer.vector([v.check(70, { width: 12, color: '#FFFFFF', draw: { at: iconAt, duration: 0.6 } })], { parent: id, x: -330, y: 0 });
    return [
      layer.null({ id, x: 540, y, keys: { x: [kf(at, 1700, ease.expoOut), kf(at + 0.7, 540)] }, expressions: { y: expr.oscillate(0.35, 7, i * 0.3) } }),
      layer.rect({ parent: id, name: 'card', x: 0, y: 0, width: 960, height: 280, radius: 48, color: '#FFFFFF',
        effects: [fx.dropShadow({ distance: 18, softness: 40, opacity: 0.14, color: '#2A1F66' })] }),
      layer.rect({ parent: id, name: 'tile', x: -330, y: 0, width: 170, height: 170, radius: 46, color: f.c }),
      icon,
      layer.text(f.t, { parent: id, x: -205, y: -32, size: 58, weight: 800, color: INK, align: 'left', anchorX: 0 }),
      layer.text(f.s, { parent: id, x: -205, y: 40, size: 42, weight: 500, color: GRAY, align: 'left', anchorX: 0 }),
    ];
  }),
  transitions.circle({ color: VIOLET, width: W, height: H, cx: 210, cy: 1530 }),
];

// ---------------------------------------------------------------- 4. Métrica
const s4Layers = [
  bg(VIOLET),
  layer.text('Quem usa a Pauta ganha', { name: 'kicker', x: 540, y: 380, size: 58, weight: 600, color: '#E4DEFF',
    animate: textAnim.words({ delay: 0.05, stagger: 0.07 }) }),
  layer.procedural('chart.counter', { name: 'contador', x: 540, y: 600, width: 900, height: 340, start: 0.15,
    params: { from: 0, to: 6, prefix: '+', suffix: 'h', size: 300, color: '#FFFFFF', duration: 1.1, delay: 0.05 } }),
  layer.text('livres por semana', { name: 'unidade', x: 540, y: 815, size: 66, weight: 800, color: '#FFFFFF',
    animate: textAnim.rise({ delay: 0.35, stagger: 0.02 }) }),
  layer.procedural('chart.bars', { name: 'barras', x: 540, y: 1310, width: 840, height: 600, start: 0.3,
    params: { values: [2.1, 3.2, 4.1, 5.0, 6.0], color: '#A897FF', highlight: 4, highlightColor: '#3DDC97', radius: 18, stagger: 0.09, grow: 0.7 } }),
  layer.rect({ name: 'base', x: 540, y: 1614, width: 880, height: 6, radius: 3, color: '#FFFFFF66', anchorX: 0.5,
    keys: { scaleX: [kf(0.35, 0, ease.expoOut), kf(0.9, 1)] } }),
  layer.text('nas 5 primeiras semanas', { name: 'legenda', x: 540, y: 1700, size: 46, weight: 500, color: '#E4DEFF',
    animate: textAnim.words({ delay: 0.6, stagger: 0.06 }) }),
  transitions.bar({ color: NIGHT, width: W, height: H, from: 'bottom' }),
];

// ---------------------------------------------------------------- 5. CTA
const s5Layers = [
  bg(NIGHT),
  layer.procedural('gradient.mesh', { name: 'malha', x: W / 2, y: H / 2, width: W, height: H, seed: 7,
    params: { background: NIGHT, colors: ['#6B4EFF', '#2B1E7A', '#3B82F6', '#14112B'], opacity: 0.5, speed: 0.15, size: 0.6 } }),
  layer.vector([
    v.rect(210, 210, { roundness: 58 }), v.fill(v.linearGradient(['#8B6CFF', '#5B3DF0'], { x1: -105, y1: -105, x2: 105, y2: 105 })),
    v.check(110, { width: 20, color: '#FFFFFF', draw: { at: 0.45, duration: 0.55 } }),
  ], { name: 'logo', x: 540, y: 640, keys: mergeKeys({ scale: [kf(0.05, 0, ease.spring(200, 13)), kf(0.7, 1)] }, { rotation: [kf(0.05, -20, ease.expoOut), kf(0.8, 0)] }) }),
  layer.text('Pauta', { name: 'marca', x: 540, y: 880, size: 170, weight: 800, color: '#FFFFFF', letterSpacing: -4,
    animate: textAnim.rise({ delay: 0.3, stagger: 0.04 }) }),
  layer.text('Seu dia, no lugar certo.', { name: 'tagline', x: 540, y: 1010, size: 58, weight: 500, color: SOFT,
    animate: textAnim.words({ delay: 0.45, stagger: 0.07 }) }),
  layer.rect({ id: 'cta', name: 'cta', x: 540, y: 1300, width: 680, height: 160, radius: 80, color: '#FFFFFF',
    keys: { scaleX: [kf(0.55, 0, ease.backOut), kf(1.0, 1)], scaleY: [kf(0.55, 0.4, ease.backOut), kf(1.0, 1)] },
    effects: [fx.glow({ radius: 30, intensity: 0.6, color: '#7C5CFF' })] }),
  layer.text('Baixe grátis  →', { parent: 'cta', x: 0, y: 0, size: 60, weight: 800, color: INK,
    animate: textAnim.rise({ delay: 0.75, stagger: 0.02 }) }),
  layer.text('iOS e Android', { name: 'lojas', x: 540, y: 1470, size: 44, weight: 600, color: '#8A84A8',
    animate: textAnim.words({ delay: 0.85, stagger: 0.08 }) }),
];

const p = project({
  name: 'Pauta — lançamento', aspect: '9:16', fps: 30, background: NIGHT, comps: [phone],
  scenes: [
    scene('Problema', 2.8, s1Layers),
    scene('Produto', 3.6, s2Layers),
    scene('Features', 3.4, s3Layers),
    scene('Métrica', 2.6, s4Layers),
    scene('CTA', 2.6, s5Layers),
  ],
});
await writeProject(DIR, p);
console.log('ok', p.settings.durationSec, 's');
