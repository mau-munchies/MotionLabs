import { ease, fx, kf, layer, motion, v, type LayerSpec } from '../../sdk';
import type { ComponentModule } from '../runtime';
import { C, clampN, colorOr, exitKeys, holdAtEnd, readableOn } from './util';

/** Call-to-action button: pops in, pulses, a cursor glides in and clicks; a ✓ badge confirms while the call stays
 * readable (blind reviews penalized swapping the call for a confirmation). `confirm` swaps the label instead. */
export const ctaButton: ComponentModule = {
  description: 'Botão de chamada (CTA): entra com pop, pulsa, um cursor chega e clica, e um selo ✓ confirma sem apagar a chamada (ou, com `confirm`, o texto vira uma confirmação).',
  tags: ['interface', 'cta', 'clique', 'conversão'],
  width: 1080,
  height: 440,
  duration: 3.6,
  protectIn: 0.7,
  protectOut: 0.5,
  params: {
    label: { type: 'string', default: 'Comprar agora →', label: 'Texto do botão' },
    confirm: { type: 'string', default: '', label: 'Texto depois do clique (vazio = a chamada fica e um selo ✓ confirma; trocar a chamada costuma enfraquecer o fim)' },
    color: { type: 'color', default: C.orange, label: 'Cor do botão' },
    doneColor: { type: 'color', default: C.mint, label: 'Cor depois do clique' },
    text: { type: 'string', default: '', label: 'Cor do texto, #hex (vazio = a que contrasta com a cor do botão: branco no laranja padrão dava 2,6:1)' },
    doneText: { type: 'string', default: '', label: 'Cor do texto da confirmação, #hex (vazio = a que contrasta com a cor depois do clique)' },
    cursor: { type: 'boolean', default: true, label: 'Mostrar cursor clicando' },
    exit: { type: 'boolean', default: true, label: 'Sair no fim (desligado: o botão fica no último quadro)' },
    pointer: { type: 'enum', default: 'auto', options: ['auto', 'arrow', 'touch'], label: 'Ponteiro: seta de mouse ou toque de dedo (auto = seta; as receitas usam toque no 9:16/4:5)' },
  },
  build(p) {
    const cx = 540;
    const cy = 200;
    const click = 1.75;
    const out = 3.1;
    const end = 3.6;
    const swap = Boolean(p.confirm);
    const press = { scaleX: [kf(click - 0.05, 1, ease.out), kf(click + 0.05, 0.94, ease.soft), kf(click + 0.45, 1)], scaleY: [kf(click - 0.05, 1, ease.out), kf(click + 0.05, 0.9, ease.soft), kf(click + 0.45, 1)] };
    const layers: LayerSpec[] = [
      layer.rect({
        name: 'botão', x: cx, y: cy, width: 680, height: 150, radius: 75, color: p.color,
        effects: [fx.dropShadow({ distance: 14, softness: 30, opacity: 0.35 })],
        keys: {
          scale: [kf(0, 0, ease.backOut), kf(0.55, 1), kf(out, 1, ease.expoIn), kf(end, 0.85)],
          ...(swap ? { color: [kf(click + 0.15, p.color, ease.inOut), kf(click + 0.45, p.doneColor)] } : {}),
          scaleX: press.scaleX,
          scaleY: press.scaleY,
          opacity: [kf(out, 1, ease.expoIn), kf(end, 0)],
        },
      }),
      layer.text(p.label, {
        name: 'texto', x: cx, y: cy, size: 56, weight: 800, color: colorOr(p.text, readableOn(String(p.color))),
        keys: {
          scale: [kf(0.1, 0.6, ease.backOut), kf(0.6, 1)],
          opacity: [kf(0.1, 0, ease.out), kf(0.4, 1), ...(swap ? [kf(click + 0.1, 1, ease.out), kf(click + 0.3, 0)] : [kf(out, 1, ease.expoIn), kf(end, 0)])],
        },
      }),
    ];
    if (swap)
      layers.push(
        layer.text(p.confirm, {
          // readable on the button's final color (a fixed ink vanished on dark doneColors)
          name: 'confirmação', x: cx, y: cy, size: 56, weight: 800, color: colorOr(p.doneText, readableOn(String(p.doneColor))),
          keys: { opacity: [kf(click + 0.3, 0, ease.out), kf(click + 0.55, 1), kf(out, 1, ease.expoIn), kf(end, 0)], scale: [kf(click + 0.3, 0.7, ease.backOut), kf(click + 0.7, 1)] },
        }),
      );
    else
      layers.push(
        // the call stays; a check badge pops on the button's corner after the click
        layer.ellipse({
          name: 'selo ✓', x: cx + 320, y: cy - 62, width: 92, height: 92, color: p.doneColor,
          keys: { scale: [kf(click + 0.12, 0, ease.backOut), kf(click + 0.45, 1)], opacity: [kf(click + 0.1, 0, ease.out), kf(click + 0.2, 1), kf(out, 1, ease.expoIn), kf(end, 0)] },
        }),
        layer.text('✓', {
          name: 'selo ✓ marca', x: cx + 320, y: cy - 60, size: 54, weight: 800, color: readableOn(String(p.doneColor)),
          keys: { scale: [kf(click + 0.18, 0, ease.backOut), kf(click + 0.5, 1)], opacity: [kf(click + 0.15, 0, ease.out), kf(click + 0.25, 1), kf(out, 1, ease.expoIn), kf(end, 0)] },
        }),
      );
    // idle pulse ring behind the button while it waits for the click
    layers.unshift(
      layer.rect({
        name: 'pulso', x: cx, y: cy, width: 680, height: 150, radius: 75, color: p.color,
        // hidden until the button has popped in (it used to sit there at 45% before 0.6 s, a ghost pill)
        keys: { scale: [kf(0.6, 1, ease.out), kf(1.4, 1.18)], opacity: [kf(0, 0, ease.hold), kf(0.6, 0.45, ease.out), kf(1.4, 0)] },
      }),
    );
    if (p.cursor)
      layers.push(
        layer.cursor({
          // a tap near the middle of the button (blind revalidation: a tap on its edge reads as a miss — lint
          // tap-off-center); the fingertip may cover part of the label, as a real tap does
          name: 'cursor', start: 0.7, duration: out - 0.7 + 0.2, size: p.pointer === 'touch' ? 96 : 74, color: C.white, rippleColor: C.white,
          ...(p.pointer === 'touch' ? { style: 'touch' as const } : {}),
          points: [{ time: 0, x: 960, y: 430 }, { time: 0.9, x: p.pointer === 'touch' ? cx + 70 : cx + 120, y: p.pointer === 'touch' ? cy + 18 : cy + 30 }],
          clicks: [click - 0.7],
          keys: { opacity: [kf(0, 0, ease.out), kf(0.25, 1), kf(out - 0.7 - 0.1, 1, ease.expoIn), kf(out - 0.7 + 0.2, 0)] },
        }),
      );
    return p.exit === false ? holdAtEnd(layers, out) : layers;
  },
};

/** On/off switch: the knob slides, the track changes color, the label stays beside it. */
export const toggleSwitch: ComponentModule = {
  description: 'Interruptor liga/desliga: o botão desliza, o trilho muda de cor e o rótulo acompanha (configurações, recursos ativados).',
  tags: ['interface', 'estado', 'micro-interação'],
  width: 760,
  height: 240,
  duration: 2.4,
  protectIn: 0.5,
  protectOut: 0.4,
  params: {
    label: { type: 'string', default: 'Notificações', label: 'Rótulo' },
    on: { type: 'color', default: C.mint, label: 'Cor ligado' },
    off: { type: 'color', default: '#3B4256', label: 'Cor desligado' },
    knob: { type: 'color', default: C.white, label: 'Cor do botão' },
    text: { type: 'color', default: C.white, label: 'Cor do texto' },
    turnOff: { type: 'boolean', default: false, label: 'Desligar (em vez de ligar)' },
  },
  build(p) {
    const at = 1.0;
    const out = 2.0;
    const end = 2.4;
    const [from, to] = p.turnOff ? [p.on, p.off] : [p.off, p.on];
    const [x0, x1] = p.turnOff ? [230, 130] : [130, 230];
    const exit = exitKeys(out, end);
    const enter = { opacity: [kf(0, 0, ease.out), kf(0.4, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    return [
      layer.rect({ name: 'trilho', x: 180, y: 120, width: 220, height: 120, radius: 60, color: from, keys: { ...exit, ...enter, color: [kf(at, from, ease.inOut), kf(at + 0.35, to)] } }),
      layer.ellipse({
        name: 'botão', x: x0, y: 120, width: 96, height: 96, color: p.knob,
        effects: [fx.dropShadow({ distance: 4, softness: 10, opacity: 0.3 })],
        keys: { ...enter, x: [kf(at, x0, ease.backOut), kf(at + 0.4, x1)], scaleX: [kf(at, 1, ease.out), kf(at + 0.15, 1.18, ease.out), kf(at + 0.4, 1)] },
      }),
      layer.text(p.label, { name: 'rótulo', x: 330, y: 120, size: 56, weight: 700, color: p.text, align: 'left', anchorX: 0, keys: { ...motion.slideIn(330, 120, -30, 0, 0.1, 0.5), ...enter } }),
    ];
  },
};

/** Loader: ring spinner, bouncing dots or an indeterminate bar, with a label. */
export const loader: ComponentModule = {
  description: 'Carregando: anel girando, três pontos pulando ou barra indeterminada, com legenda (espera, processamento, “gerando…”).',
  tags: ['interface', 'espera', 'loop'],
  width: 600,
  height: 600,
  duration: 3,
  protectIn: 0.3,
  protectOut: 0.3,
  params: {
    style: { type: 'enum', default: 'ring', options: ['ring', 'dots', 'bar'], label: 'Estilo' },
    label: { type: 'string', default: 'Carregando…', label: 'Legenda' },
    color: { type: 'color', default: C.yellow, label: 'Cor' },
    track: { type: 'color', default: '#ffffff22', label: 'Cor do trilho' },
    text: { type: 'color', default: C.white, label: 'Cor do texto' },
    speed: { type: 'number', default: 1, min: 0.2, max: 4, label: 'Velocidade' },
  },
  build(p) {
    const end = 3;
    const fade = { opacity: [kf(0, 0, ease.out), kf(0.3, 1), kf(end - 0.3, 1, ease.in), kf(end, 0)] };
    const cycle = 1.1 / clampN(p.speed, 0.2, 4, 1);
    const n = Math.ceil(end / cycle) + 1;
    const out: LayerSpec[] = [];
    if (p.style === 'dots') {
      for (let i = 0; i < 3; i++) {
        const ys: ReturnType<typeof kf>[] = [];
        for (let k = 0; k < n; k++) {
          const t0 = k * cycle + i * cycle * 0.15;
          ys.push(kf(t0, 260, ease.out), kf(t0 + cycle * 0.25, 210, ease.in), kf(t0 + cycle * 0.5, 260));
        }
        out.push(layer.ellipse({ name: `ponto${i + 1}`, x: 200 + i * 100, y: 260, width: 56, height: 56, color: p.color, keys: { y: ys, ...fade } }));
      }
    } else if (p.style === 'bar') {
      out.push(layer.rect({ name: 'trilho', x: 300, y: 280, width: 440, height: 22, radius: 11, color: p.track, keys: fade }));
      const xs: ReturnType<typeof kf>[] = [];
      // back and forth inside the track
      for (let k = 0; k < n; k++) xs.push(kf(k * cycle * 2, 150, ease.inOut), kf(k * cycle * 2 + cycle, 450, ease.inOut));
      out.push(layer.rect({ name: 'barra', x: 150, y: 280, width: 140, height: 22, radius: 11, color: p.color, keys: { x: xs, ...fade } }));
    } else {
      // the arc breathes (10% ↔ 70%) while the whole ring keeps turning
      const ends: ReturnType<typeof kf>[] = [];
      for (let k = 0; k < n; k++) ends.push(kf(k * cycle, 10, ease.inOut), kf(k * cycle + cycle * 0.5, 70, ease.inOut));
      out.push(
        layer.vector([v.circle(110, { name: 'anel' }), v.stroke(p.track, 22, { name: 'trilho' })], { name: 'trilho', x: 300, y: 250, keys: fade }),
        layer.vector([v.circle(110, { name: 'anel' }), v.trim({ name: 'arco', start: 0, end: 5 }), v.stroke(p.color, 22, { name: 'traço' })], {
          name: 'arco', x: 300, y: 250,
          keys: { 'props.items.arco.end': ends, rotation: [kf(0, 0), kf(end, 360 * (end / cycle) * 0.6)], ...fade },
        }),
      );
    }
    out.push(layer.text(p.label, { name: 'legenda', x: 300, y: 480, size: 44, weight: 600, color: p.text, keys: fade }));
    return out;
  },
};

/** Progress bar that fills to a percentage with a counting number and a label. */
export const progressBar: ComponentModule = {
  description: 'Barra de progresso que enche até a porcentagem, com número contando e rótulo (metas, etapas, campanhas).',
  tags: ['dados', 'interface', 'número', 'entrada'],
  width: 960,
  height: 240,
  duration: 3,
  protectIn: 0.3,
  protectOut: 0.4,
  params: {
    label: { type: 'string', default: 'Meta da campanha', label: 'Rótulo' },
    percent: { type: 'number', default: 72, min: 0, max: 100, label: 'Porcentagem' },
    color: { type: 'color', default: C.mint, label: 'Cor da barra' },
    color2: { type: 'color', default: C.yellow, label: 'Cor final (gradiente)' },
    track: { type: 'color', default: '#ffffff1f', label: 'Cor do trilho' },
    text: { type: 'color', default: C.white, label: 'Cor do texto' },
    textScale: { type: 'number', default: 1, min: 1, max: 2, step: 0.05, label: 'Tamanho do texto (1 = original; as receitas aumentam no 9:16, para Reels)' },
  },
  size(p) {
    const t = clampN(p.textScale, 1, 2, 1);
    return t === 1 ? { width: 960, height: 240 } : { width: 960, height: Math.ceil(progressRows(t).bottom) };
  },
  build(p) {
    const pct = clampN(p.percent, 0, 100, 0);
    const end = 3;
    const out = 2.6;
    const fade = { opacity: [kf(0, 0, ease.out), kf(0.3, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    const W = 900;
    const t = clampN(p.textScale, 1, 2, 1);
    if (t !== 1) {
      // bigger text (Reels): label and percentage on a taller row, the bar under them
      const g = progressRows(t);
      return [
        layer.text(p.label, { name: 'rótulo', x: 30, y: g.rowY, size: g.label, weight: 700, color: p.text, align: 'left', anchorX: 0, keys: { ...fade, ...motion.slideIn(30, g.rowY, 0, 20, 0, 0.5) } }),
        layer.rect({ name: 'trilho', x: 30 + W / 2, y: g.barY, width: W, height: g.bar, radius: g.bar / 2, color: p.track, keys: fade }),
        layer.vector([v.rect(W, g.bar, { name: 'barra', x: W / 2, roundness: g.bar / 2 }), v.fill(v.linearGradient([p.color, p.color2], { x1: 0, x2: W }), { name: 'cor' })], {
          name: 'barra', x: 30, y: g.barY,
          keys: { scaleX: [kf(0.3, 0.0001, ease.expoOut), kf(2.1, Math.max(0.0001, pct / 100))], ...fade },
        }),
        layer.procedural('chart.counter', {
          name: 'porcentagem', x: 930 - 150 * t, y: g.rowY, width: 300 * t, height: 90 * t,
          params: { from: 0, to: pct, duration: 1.8, delay: 0.3, suffix: '%', size: g.pct, weight: 800, color: p.text, pop: false },
          keys: fade,
        }),
      ];
    }
    return [
      layer.text(p.label, { name: 'rótulo', x: 30, y: 70, size: 44, weight: 700, color: p.text, align: 'left', anchorX: 0, keys: { ...fade, ...motion.slideIn(30, 70, 0, 20, 0, 0.5) } }),
      layer.rect({ name: 'trilho', x: 30 + W / 2, y: 170, width: W, height: 36, radius: 18, color: p.track, keys: fade }),
      layer.vector([v.rect(W, 36, { name: 'barra', x: W / 2, roundness: 18 }), v.fill(v.linearGradient([p.color, p.color2], { x1: 0, x2: W }), { name: 'cor' })], {
        name: 'barra', x: 30, y: 170,
        keys: { scaleX: [kf(0.3, 0.0001, ease.expoOut), kf(2.1, Math.max(0.0001, pct / 100))], ...fade },
      }),
      layer.procedural('chart.counter', {
        name: 'porcentagem', x: 760, y: 70, width: 300, height: 90,
        params: { from: 0, to: pct, duration: 1.8, delay: 0.3, suffix: '%', size: 56, weight: 800, color: p.text, pop: false },
        keys: fade,
      }),
    ];
  },
};

/** progress-bar rows with bigger text (textScale > 1) */
function progressRows(t: number) {
  const label = Math.round(44 * t);
  const pct = Math.round(56 * t);
  const rowY = 26 + pct * 0.6;
  // a thick bar for Reels: three times the original 36 px
  const bar = 108;
  const barY = rowY + pct * 0.6 + 40 * t + bar / 2;
  return { label, pct, rowY, barY, bar, bottom: barY + bar / 2 + 30 };
}

/** A demo cursor that travels between points and clicks at each stop — for product walkthroughs over a screen. */
export const demoCursor: ComponentModule = {
  description: 'Cursor de demonstração que passeia entre pontos e clica em cada parada (tour de produto sobre uma tela). Tela cheia 9:16.',
  tags: ['interface', 'tutorial', 'clique'],
  width: 1080,
  height: 1920,
  duration: 4,
  protectIn: 0.3,
  protectOut: 0.3,
  params: {
    points: { type: 'numbers', default: [0.3, 0.32, 0.72, 0.46, 0.5, 0.78], label: 'Paradas (x,y em fração da tela, em pares)' },
    click: { type: 'boolean', default: true, label: 'Clicar em cada parada' },
    style: { type: 'enum', default: 'auto', options: ['auto', 'arrow', 'dot', 'touch'], label: 'Estilo (auto = seta; as receitas usam toque no 9:16/4:5)' },
    size: { type: 'number', default: 84, min: 16, max: 300, label: 'Tamanho' },
    color: { type: 'color', default: C.white, label: 'Cor' },
    ripple: { type: 'color', default: C.yellow, label: 'Cor do clique' },
  },
  build(p) {
    const flat: number[] = (p.points as number[]).length >= 2 ? p.points : [0.5, 0.5];
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < flat.length && pts.length < 20; i += 2) pts.push({ x: clampN(flat[i], 0, 1, 0.5) * 1080, y: clampN(flat[i + 1], 0, 1, 0.5) * 1920 });
    const end = 4;
    const t0 = 0.3;
    const span = end - 0.3 - t0;
    const step = pts.length > 1 ? span / pts.length : span;
    const points = pts.map((q, i) => ({ time: t0 + i * step + (i ? step * 0.2 : 0), ...q }));
    const clicks = p.click ? points.slice(1).map((q) => q.time + 0.12) : [];
    return [
      layer.cursor({
        name: 'cursor', points, clicks, style: p.style === 'auto' ? 'arrow' : p.style, size: clampN(p.size, 16, 300, 84), color: p.color, rippleColor: p.ripple,
        keys: { opacity: [kf(0, 0, ease.out), kf(0.3, 1), kf(end - 0.3, 1, ease.in), kf(end, 0)] },
      }),
    ];
  },
};
