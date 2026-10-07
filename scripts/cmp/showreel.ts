// Showreel 12 s · 9:16 · 1080x1920 · 30 fps — build script (raw JSON layers + SDK vector helpers)
import { writeProject } from 'motionlabs/node';
import { v, layer as L } from 'motionlabs/sdk';

const W = 1080, H = 1920, CX = 540, CY = 960;
const INK = '#0D0D0F', BONE = '#EFE9DD', ACC = '#FF4A1C';

// ---------- helpers ----------
let n = 0;
const uid = (p = 'k') => `${p}${++n}`;
const E = {
  out: { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 },
  in: { type: 'cubicBezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 },
  inOut: { type: 'easeInOut' },
  back: { type: 'cubicBezier', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 },
  lin: { type: 'linear' },
  hold: { type: 'hold' },
  spring: (s = 200, d = 14) => ({ type: 'spring', stiffness: s, damping: d, mass: 1 }),
};
type K = [number, any, any?];
const keys = (list: K[]) => list.map(([time, value, easing]) => ({ id: uid('k'), time, value, easing: easing ?? E.lin }));

function base(type: string, o: any) {
  const { keyframes = {}, props = {}, ...rest } = o;
  const kf: any = {};
  for (const [p, list] of Object.entries(keyframes)) kf[p] = keys(list as K[]);
  return {
    id: uid('ly'), name: o.name ?? type, visible: true, locked: false,
    start: 0, duration: o.duration ?? 2, anchorX: 0.5, anchorY: 0.5, x: CX, y: CY,
    scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
    ...rest, type, keyframes: kf, props,
  };
}
const rect = (o: any) => base('shape', { ...o, props: { shape: 'rect', width: W, height: H, color: INK, cornerRadius: 0, strokeColor: '#ffffff', strokeWidth: 0, ...o.props } });
const ellipse = (o: any) => base('shape', { ...o, props: { shape: 'ellipse', width: 200, height: 200, color: ACC, cornerRadius: 0, strokeColor: '#ffffff', strokeWidth: 0, ...o.props } });
const text = (content: string, o: any) => base('text', { name: content, ...o, props: { content, fontFamily: 'Inter', fontSize: 200, fontWeight: 800, lineHeight: 1, letterSpacing: -4, align: 'center', color: BONE, ...o.props } });
const bg = (color: string, dur: number) => rect({ name: 'fundo', duration: dur, props: { color } });
const burst = (o: any) => base('procedural', {
  name: 'partículas', ...o,
  props: { fn: 'particles.burst', width: 1080, height: 1080, seed: o.seed ?? 3, clip: false, time: 0, speed: 1,
    params: { count: 130, colors: [ACC, BONE], speed: 1500, drag: 3.2, gravity: 300, size: 14, life: 0.9, shape: 'mix', ...o.params } },
});
const vec = (items: any[], o: any) => ({ ...L.vector(items, {} as any), id: uid('ly'), name: o.name ?? 'vetor', start: o.start ?? 0, duration: o.duration ?? 2, x: o.x ?? CX, y: o.y ?? CY,
  ...(o.rest ?? {}), keyframes: { ...(L.vector(items, {} as any).keyframes), ...Object.fromEntries(Object.entries(o.keyframes ?? {}).map(([p, l]) => [p, keys(l as K[])])) } });
const label = (txt: string, dur: number, color = BONE) => text(txt, {
  name: 'rótulo', x: CX, y: 210, start: 0.05, duration: dur - 0.05,
  props: { fontSize: 58, fontWeight: 700, letterSpacing: 10, color,
    animator: { unit: 'letter', order: 'forward', seed: 1, clip: true,
      in: { delay: 0, duration: 0.4, stagger: 0.018, easing: E.out, x: 0, y: 1.1, scale: 1, rotation: 0, opacity: 1 }, out: null } },
});

// ---------- S1 · HOOK — tipografia cinética (0–2.4 s) ----------
const S1 = 2.4;
const slam = (word: string, y: number, at: number, color: string, size = 205) => text(word, {
  y, start: at, duration: S1 - at, motionBlur: true,
  props: { fontSize: size, color, letterSpacing: -6 },
  keyframes: {
    scale: [[0, 2.6, E.out], [0.32, 1, E.inOut], [S1 - at, 1.05]],
    rotation: [[0, word === 'QUE SE' ? 6 : -6, E.out], [0.32, 0]],
  },
});
const s1 = {
  id: 'sc1', name: '01 Tipo', start: 0, duration: S1, layers: [
    bg(INK, S1),
    // palavra-fantasma gigante deslizando
    text('MOVE MOVE MOVE', { name: 'fantasma', y: 960, duration: S1, opacity: 0.08, props: { fontSize: 520, color: BONE },
      keyframes: { x: [[0, 900, E.lin], [S1, 200]] }, rotation: -8 }),
    burst({ start: 0.0, duration: 1.2, seed: 11, y: 700 }),
    slam('DESIGN', 700, 0.0, BONE),
    burst({ start: 0.33, duration: 1.2, seed: 12, y: 960, params: { colors: [BONE] } }),
    slam('QUE SE', 960, 0.33, BONE),
    burst({ start: 0.66, duration: 1.2, seed: 13, y: 1220, params: { count: 140 } }),
    slam('MEXE.', 1220, 0.66, ACC, 240),
    rect({ name: 'sublinhado', x: 140, y: 1385, anchorX: 0, start: 0.95, duration: S1 - 0.95, props: { width: 800, height: 22, color: ACC },
      keyframes: { scaleX: [[0, 0, E.out], [0.45, 1]] } }),
    label('01 — TIPO', S1),
    // transição: círculo de acento nasce do "MEXE."
    ellipse({ name: 'cobertura círculo', x: CX, y: 1220, start: S1 - 0.45, duration: 0.45, props: { width: 4800, height: 4800, color: ACC },
      keyframes: { scale: [[0, 0, E.in], [0.42, 1]] } }),
  ],
};

// ---------- S2 · FORMA — forma que vira forma (2.4–4.6 s) ----------
const S2 = 2.2;
const sh = v.shape;
const morph = v.morph([
  { time: 0.0, shape: sh.circle(250) },
  { time: 0.3, shape: sh.circle(250), easing: E.out },
  { time: 0.6, shape: sh.rect(470, 470), easing: E.hold },
  { time: 0.75, shape: sh.rect(470, 470), easing: E.out },
  { time: 1.05, shape: sh.star(5, 320, 135), easing: E.hold },
  { time: 1.2, shape: sh.star(5, 320, 135), easing: E.out },
  { time: 1.5, shape: sh.polygon(3, 300), easing: E.hold },
  { time: 1.55, shape: sh.polygon(3, 300), easing: E.out },
  { time: 1.8, shape: sh.circle(250) },
] as any);
const s2 = {
  id: 'sc2', name: '02 Forma', start: 0, duration: S2, layers: [
    bg(ACC, S2),
    text('FORMA FORMA FORMA', { name: 'fantasma', y: 860, duration: S2, opacity: 0.12, props: { fontSize: 480, color: INK },
      keyframes: { x: [[0, 200, E.lin], [S2, 900]] }, rotation: -8 }),
    text('FORMA', { y: 1500, start: 0.1, duration: S2 - 0.1, props: { fontSize: 210, color: INK,
      animator: { unit: 'letter', order: 'forward', seed: 2, clip: true,
        in: { delay: 0, duration: 0.5, stagger: 0.04, easing: E.out, x: 0, y: 1.1, scale: 1, rotation: 0, opacity: 1 },
        out: { delay: 0.45, duration: 0.3, stagger: 0.02, easing: E.in, x: 0, y: -1.1, scale: 1, rotation: 0, opacity: 1 } } } }),
    burst({ start: 0.6, duration: 1, seed: 21, y: 860, params: { colors: [INK, BONE], count: 70 } }),
    burst({ start: 1.05, duration: 1, seed: 22, y: 860, params: { colors: [INK, BONE], count: 70 } }),
    burst({ start: 1.5, duration: 0.7, seed: 23, y: 860, params: { colors: [INK, BONE], count: 70 } }),
    label('02 — FORMA', S2 - 0.4, INK),
    // a forma: morph + giro em cada batida; no fim cresce e vira a cobertura (fundo da próxima cena)
    vec([morph, v.fill(INK)], { name: 'forma', y: 860, duration: S2,
      keyframes: {
        rotation: [[0.3, 0, E.out], [0.6, 90, E.hold], [0.75, 90, E.out], [1.05, 180, E.hold], [1.2, 180, E.out], [1.5, 270, E.hold], [1.55, 270, E.out], [1.8, 360]],
        scale: [[0, 0, E.spring(200, 16)], [0.3, 1, E.hold], [1.72, 1, E.in], [S2 - 0.08, 5.6]],
        y: [[1.72, 860, E.in], [S2 - 0.08, 960]],
      } }),
  ],
};

// ---------- S3 · MÁSCARA (4.6–6.8 s) ----------
const S3 = 2.2;
const half = (top: boolean) => text('MÁSCARA', {
  name: top ? 'máscara topo' : 'máscara base', y: 960, start: 0, duration: S3, props: { fontSize: 190, color: BONE },
  masks: [{ name: 'metade', shape: 'rect', x: 0, y: top ? -300 : 300, width: 1400, height: 600, roundness: 0, feather: 0, opacity: 1, mode: 'add', inverted: false }],
  keyframes: { x: [[0, top ? -700 : 1780, E.out], [0.55, CX]], scale: [[0.55, 1, E.inOut], [S3, 1.07]] },
});
const barKeys: K[] = [[0, -700, E.inOut], [0.9, 1780]];
const s3 = {
  id: 'sc3', name: '03 Máscara', start: 0, duration: S3, layers: [
    bg(INK, S3),
    half(true),
    half(false),
    rect({ id: 'barra', name: 'barra', y: 960, start: 0.75, duration: 1.0, props: { width: 560, height: 300, color: BONE }, keyframes: { x: barKeys } }),
    // cópia invertida do texto, visível só dentro da barra (matte)
    text('MÁSCARA', { name: 'texto invertido', y: 960, start: 0.75, duration: 1.0, props: { fontSize: 190, color: INK }, matte: { layer: 'barra', mode: 'alpha' } }),
    burst({ start: 0.55, duration: 1, seed: 31, y: 960, params: { count: 120, speed: 1700, gravity: 0, shape: 'streak' } }),
    text('revela · esconde', { name: 'apoio', y: 1180, start: 0.45, duration: S3 - 0.45, props: { fontSize: 60, fontWeight: 600, letterSpacing: 0, color: ACC,
      animator: { unit: 'word', order: 'forward', seed: 1, clip: true, in: { delay: 0, duration: 0.45, stagger: 0.08, easing: E.out, x: 0, y: 1.1, scale: 1, rotation: 0, opacity: 1 }, out: null } } }),
    label('03 — MÁSCARA', S3 - 0.4),
    // transição: painel sobe de baixo (cor da próxima cena)
    rect({ name: 'cobertura painel', y: 960, start: S3 - 0.45, duration: 0.45, props: { width: 1400, height: 2300, color: BONE, cornerRadius: 160 },
      keyframes: { y: [[0, 1920 + 1200, E.in], [0.38, 960]] } }),
  ],
};

// ---------- S4 · ZOOM (6.8–9.0 s) ----------
const S4 = 2.2;
const tunnel = (color: string, phase: number, name: string) => vec([
  v.ellipse(160, 160), v.stroke(color, 7) as any, v.repeater(9, { scale: 1.42, startOpacity: 1, endOpacity: 0.15 } as any),
], { name, duration: S4, y: 900, rest: { opacity: 0.5 }, keyframes: { scale: [[0, 0.5 + phase, E.lin], [S4, 1.42 + phase]], rotation: [[0, 0, E.lin], [S4, phase * 40]] } });
const s4 = {
  id: 'sc4', name: '04 Zoom', start: 0, duration: S4, layers: [
    bg(BONE, S4),
    tunnel(INK, 0, 'túnel'),
    burst({ start: 0.32, duration: 1.2, seed: 41, y: 900, params: { colors: [ACC, INK], count: 120, gravity: 0 } }),
    text('ZOOM', { y: 900, duration: S4, motionBlur: true, props: { fontSize: 250, color: INK, letterSpacing: -8,
      animator: { unit: 'letter', order: 'center', seed: 1, clip: false, in: null, out: null,
        selector: { start: 25, end: 75, shape: 'square', amount: 1, color: ACC } } },
      keyframes: { scale: [[0.0, 0.12, E.out], [0.32, 1, E.inOut], [1.6, 1.1, E.in], [S4 - 0.05, 9]],
        opacity: [[0, 0, E.hold], [0.03, 1]] } }),
    label('04 — ZOOM', S4 - 0.5, INK),
    // portal: anel de acento + disco de tinta crescendo do centro
    ellipse({ name: 'portal anel', y: 900, start: S4 - 0.5, duration: 0.5, props: { width: 4400, height: 4400, color: ACC },
      keyframes: { scale: [[0, 0, E.in], [0.42, 1]] } }),
    ellipse({ name: 'portal disco', y: 900, start: S4 - 0.45, duration: 0.45, props: { width: 4400, height: 4400, color: INK },
      keyframes: { scale: [[0, 0, E.in], [0.42, 1]] } }),
  ],
};

// ---------- S5 · MOTION se montando (9.0–12 s) ----------
const S5 = 3.0;
const s5 = {
  id: 'sc5', name: '05 Motion', start: 0, duration: S5, layers: [
    bg(INK, S5),
    vec([v.ellipse(300, 300), v.stroke(ACC, 10) as any], { name: 'onda de choque', y: 900, start: 0.95, duration: 0.8,
      keyframes: { scale: [[0, 0.3, E.out], [0.7, 4.5]], opacity: [[0, 1, E.in], [0.7, 0]] } }),
    burst({ start: 0.95, duration: 1.3, seed: 51, y: 900, params: { count: 220, speed: 1900, life: 1.3, size: 12 } }),
    text('MOTION', { y: 900, duration: S5, props: { fontSize: 215, color: BONE, letterSpacing: -6,
      animator: { unit: 'letter', order: 'random', seed: 4, clip: false,
        in: { delay: 0, duration: 0.5, stagger: 0.08, easing: E.out, x: 0, y: -0.2, scale: 3.4, rotation: -28, opacity: 0, blur: 0.4, spread: 0.6 },
        out: null,
        selector: { start: 16.6, end: 33.4, shape: 'square', amount: 1, color: ACC } } },
      keyframes: { scale: [[0.95, 1, E.out], [1.4, 1.06]] } }),
    rect({ name: 'traço', x: 160, y: 1080, anchorX: 0, start: 1.05, duration: S5 - 1.05, props: { width: 760, height: 20, color: ACC },
      keyframes: { scaleX: [[0, 0, E.back], [0.5, 1]] } }),
    text('SHOWREEL 2026', { y: 1190, start: 1.2, duration: S5 - 1.2, props: { fontSize: 64, fontWeight: 700, letterSpacing: 14, color: BONE,
      animator: { unit: 'letter', order: 'forward', seed: 1, clip: true, in: { delay: 0, duration: 0.45, stagger: 0.025, easing: E.out, x: 0, y: 1.1, scale: 1, rotation: 0, opacity: 1 }, out: null } } }),
  ],
};

const project = {
  version: 1, name: 'Showreel MOTION',
  settings: { durationSec: 12, aspect: '9:16', width: W, height: H, fps: 30, background: INK, shutterAngle: 180, motionBlurSamples: 8 },
  scenes: [s1, s2, s3, s4, s5],
  assets: [], comps: [], procedurals: [], components: [],
};
await writeProject('projects/cmp-showreel.motion', project as any);
console.log('ok', project.scenes.map((s) => `${s.name} ${s.duration}s ${s.layers.length} camadas`).join(' | '));
