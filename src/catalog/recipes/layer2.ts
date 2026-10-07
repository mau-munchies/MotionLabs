/** More recipes that animate an EXISTING layer: entrances, exits, emphasis loops, camera moves and logo accents. */
import { z } from 'zod';
import type { Keyframe } from '../../model/schema';
import { ease, expr, fx, kf, layer as L } from '../../sdk';
import { E, PALETTE, at, color, localBox, move, num, onScreen } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const t0Of = (ctx: RecipeContext, def = 0) => ctx.at ?? def;
const exitStart = (ctx: RecipeContext, d: number) => ctx.at ?? Math.max(0, onScreen(ctx.layer!, ctx.duration) - d - 0.04);
const exitAt = () => z.number().min(0).max(30).optional().describe('início (s da camada); padrão: termina no fim da camada');
const dur = (def: number, min: number, max: number) => num(def, min, max, 'duração (s)');

// ---------- entrances ----------
const flipIn = recipe({
  id: 'flip-in', name: 'Vira de lado', category: 'entrada', tags: ['virar', 'flip', 'card', 'escala'], energy: 'média',
  description: 'A camada abre como um card virando (largura de zero ao normal) — bom para cards, preços e respostas.',
  target: 'layer',
  params: z.object({ at: at(0), duration: dur(0.55, 0.35, 0.9) }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    return { keys: { scaleX: move(t, p.duration, 0, ctx.rest('scaleX', t + p.duration), E.out), opacity: move(t, 0.15, 0, ctx.rest('opacity', t + 0.15)) } };
  },
  preview: { sample: 'card' },
});

const dropBounce = recipe({
  id: 'drop-bounce', name: 'Cai e quica', category: 'entrada', tags: ['queda', 'quicar', 'mola', 'bouncy', 'divertido'], energy: 'intensa',
  description: 'Cai de cima e quica ao pousar, com amassado no impacto — produto, selo ou personagem (bouncy de propósito).',
  target: 'layer',
  params: z.object({ at: at(0), duration: dur(0.8, 0.5, 1.4), height: num(0.45, 0.15, 0.8, 'altura da queda (fração do quadro)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const y = ctx.rest('y', t + p.duration);
    const land = t + p.duration * 0.42;
    return {
      keys: {
        y: move(t, p.duration, y - ctx.height * p.height, y, E.bouncy),
        scaleY: [kf(t, 1.12, E.out), kf(land, 1.12, E.out), kf(land + 0.08, 0.86, E.soft), kf(land + 0.45, 1)],
        scaleX: [kf(t, 0.92, E.out), kf(land, 0.92, E.out), kf(land + 0.08, 1.1, E.soft), kf(land + 0.45, 1)],
        opacity: move(t, 0.1, 0, ctx.rest('opacity', t + 0.1)),
      },
    };
  },
  preview: { sample: 'card', duration: 2.4 },
});

const blurIn = recipe({
  id: 'blur-in', name: 'Surge do desfoque', category: 'entrada', tags: ['desfoque', 'foco', 'suave', 'premium'], energy: 'calma',
  description: 'Entra fora de foco e leve maior, e ganha nitidez ao assentar — elegante para títulos e produtos premium.',
  target: 'layer',
  params: z.object({ at: at(0), duration: dur(0.7, 0.4, 1.2), blur: num(24, 6, 36, 'desfoque inicial (px)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const s = ctx.rest('scale', t + p.duration);
    return {
      keys: {
        'effects.blurIn.radius': move(t, p.duration, p.blur, 0, E.out),
        opacity: move(t, p.duration * 0.6, 0, ctx.rest('opacity', t + p.duration), E.out),
        scale: move(t, p.duration, s * 1.06, s, E.out),
      },
      patch: { effects: [fx.blur(0, { name: 'blurIn' })] },
    };
  },
  preview: { sample: 'text' },
});

const stretchIn = recipe({
  id: 'stretch-in', name: 'Estica e assenta', category: 'entrada', tags: ['squash', 'stretch', 'elástico', 'cartoon'], energy: 'intensa',
  description: 'Sobe esticada, amassa ao chegar e volta ao normal — squash & stretch clássico de animação.',
  target: 'layer',
  params: z.object({ at: at(0), duration: dur(0.55, 0.4, 0.9), distance: num(0.25, 0.05, 0.5, 'distância (fração da altura)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const y = ctx.rest('y', t + p.duration);
    const land = t + p.duration * 0.55;
    return {
      keys: {
        y: move(t, p.duration * 0.55, y + ctx.height * p.distance, y, E.out),
        scaleY: [kf(t, 1.35, E.inOut), kf(land, 0.85, E.soft), kf(land + 0.4, 1)],
        scaleX: [kf(t, 0.75, E.inOut), kf(land, 1.12, E.soft), kf(land + 0.4, 1)],
        opacity: move(t, 0.12, 0, ctx.rest('opacity', t + 0.12)),
      },
    };
  },
  preview: { sample: 'card', duration: 2.2 },
});

const spinIn = recipe({
  id: 'spin-in', name: 'Gira para dentro', category: 'entrada', tags: ['girar', 'rotação', 'ícone', 'selo'], energy: 'intensa',
  description: 'Chega girando meia volta enquanto cresce e para no lugar sem passar do ponto — ícones, selos e logos.',
  target: 'layer',
  params: z.object({ at: at(0), duration: dur(0.7, 0.45, 1.2), turns: num(-0.5, -2, 2, 'voltas (negativo = anti-horário)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const r = ctx.rest('rotation', t + p.duration);
    const s = ctx.rest('scale', t + p.duration);
    return {
      keys: {
        rotation: move(t, p.duration, r + p.turns * 360, r, E.out),
        scale: move(t, p.duration, s * 0.3, s, E.out),
        opacity: move(t, 0.15, 0, ctx.rest('opacity', t + 0.15)),
      },
    };
  },
  preview: { sample: 'logo' },
});

// ---------- exits ----------
const exitDown = recipe({
  id: 'exit-down', name: 'Sai para baixo', category: 'saida', tags: ['saída', 'descer', 'cair'], energy: 'média',
  description: 'Desce e some acelerando (expoIn) — saída natural para elementos que "caem" do quadro.',
  target: 'layer',
  params: z.object({ at: exitAt(), duration: dur(0.35, 0.25, 0.5), distance: num(0.2, 0.05, 0.6, 'distância (fração da altura)') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const y = ctx.rest('y', t);
    return { keys: { y: move(t, p.duration, y, y + ctx.height * p.distance, E.in), opacity: move(t + p.duration * 0.4, p.duration * 0.6, ctx.rest('opacity', t), 0, E.in) } };
  },
  preview: { sample: 'card', duration: 2.4, next: true },
});

const exitBlur = recipe({
  id: 'exit-blur', name: 'Some no desfoque', category: 'saida', tags: ['saída', 'desfoque', 'fade', 'suave'], energy: 'calma',
  description: 'Perde o foco, cresce um pouco e some — a saída espelhada do "Surge do desfoque".',
  target: 'layer',
  params: z.object({ at: exitAt(), duration: dur(0.4, 0.25, 0.6), blur: num(24, 6, 36, 'desfoque final (px)') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const s = ctx.rest('scale', t);
    return {
      keys: {
        'effects.blurOut.radius': move(t, p.duration, 0, p.blur, E.in),
        opacity: move(t, p.duration, ctx.rest('opacity', t), 0, E.in),
        scale: move(t, p.duration, s, s * 1.06, E.in),
      },
      patch: { effects: [fx.blur(0, { name: 'blurOut' })] },
    };
  },
  preview: { sample: 'text', duration: 2.4, next: true },
});

const punchOut = recipe({
  id: 'punch-out', name: 'Explode para fora', category: 'saida', tags: ['saída', 'zoom', 'impacto', 'rápido'], energy: 'intensa',
  description: 'Cresce rápido em direção à câmera enquanto some — saída de impacto antes de um corte.',
  target: 'layer',
  params: z.object({ at: exitAt(), duration: dur(0.3, 0.2, 0.45), scale: num(1.4, 1.1, 2.5, 'escala final (fator)') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const s = ctx.rest('scale', t);
    return { keys: { scale: move(t, p.duration, s, s * p.scale, E.in), opacity: move(t, p.duration, ctx.rest('opacity', t), 0, E.in) } };
  },
  preview: { sample: 'card', duration: 2.4, next: true },
});

const slideOut = recipe({
  id: 'slide-out', name: 'Desliza para fora', category: 'saida', tags: ['saída', 'deslizar', 'lateral'], energy: 'média',
  description: 'Sai pela lateral acelerando, sem fade — limpo para listas, cards e créditos.',
  target: 'layer',
  params: z.object({ at: exitAt(), duration: dur(0.35, 0.25, 0.5), toward: z.enum(['left', 'right', 'up', 'down']).default('left').describe('para onde sai') }),
  apply: (p, ctx) => {
    const t = exitStart(ctx, p.duration);
    const horizontal = p.toward === 'left' || p.toward === 'right';
    const s = p.toward === 'left' || p.toward === 'up' ? -1 : 1;
    const path = horizontal ? 'x' : 'y';
    const v = ctx.rest(path, t);
    const b = localBox(ctx.layer!);
    const far = (horizontal ? ctx.width : ctx.height) * 0.6 + (horizontal ? b.w : b.h) * ctx.rest('scale', t);
    return { keys: { [path]: move(t, p.duration, v, v + s * far, E.in) } };
  },
  preview: { sample: 'card', duration: 2.4, next: true },
});

// ---------- emphasis & loops ----------
const pulse = recipe({
  id: 'pulse-loop', name: 'Pulsar', category: 'enfase', tags: ['pulso', 'loop', 'cta', 'atenção', 'botão'], energy: 'calma',
  description: 'Pulsa de leve, sem parar — chama atenção para um botão ou selo enquanto o resto se lê.',
  target: 'layer',
  params: z.object({ amount: num(0.04, 0.01, 0.12, 'intensidade (fração da escala)'), speed: num(1.2, 0.3, 3, 'pulsos por segundo') }),
  apply: (p) => ({ expressionsPatch: { scale: [expr.oscillate(p.speed, p.amount, 0.75)] } }),
  preview: { sample: 'card', duration: 2.4 },
});

const floatLoop = recipe({
  id: 'float-loop', name: 'Flutuar', category: 'enfase', tags: ['flutuar', 'loop', 'produto', 'leve'], energy: 'calma',
  description: 'Sobe e desce devagar com um leve balanço — produto, ícone ou card que não pode ficar parado.',
  target: 'layer',
  params: z.object({ amplitude: num(16, 4, 60, 'altura (px)'), speed: num(0.4, 0.1, 1.5, 'ciclos por segundo'), tilt: num(2, 0, 10, 'balanço (graus)') }),
  apply: (p) => ({ expressionsPatch: { y: [expr.oscillate(p.speed, p.amplitude, 0.25)], ...(p.tilt ? { rotation: [expr.oscillate(p.speed * 0.5, p.tilt)] } : {}) } }),
  preview: { sample: 'card', duration: 3 },
});

const shake = recipe({
  id: 'shake', name: 'Tremida de alerta', category: 'enfase', tags: ['tremer', 'erro', 'alerta', 'não', 'atenção'], energy: 'intensa',
  description: 'Treme para os lados e para, como um "não" — erro de senha, alerta, ênfase rápida.',
  target: 'layer',
  params: z.object({ at: at(0.5), amount: num(24, 6, 80, 'amplitude (px)'), duration: dur(0.5, 0.3, 1) }),
  apply: (p, ctx) => {
    const t = t0Of(ctx, 0.5);
    const x = ctx.rest('x', t);
    const steps = [1, -0.8, 0.6, -0.4, 0.2, 0];
    const dt = p.duration / steps.length;
    return { keys: { x: [kf(t, x, E.inOut), ...steps.map((s, i) => kf(t + (i + 1) * dt, x + s * p.amount, E.inOut))] } };
  },
  preview: { sample: 'card', duration: 2 },
});

const glowPulse = recipe({
  id: 'glow-pulse', name: 'Brilho pulsante', category: 'enfase', tags: ['brilho', 'glow', 'neon', 'loop'], energy: 'média',
  description: 'Um brilho que respira em volta da camada, sem parar — neon, destaque de preço, ícone ativo.',
  target: 'layer',
  params: z.object({ color: color(PALETTE.gold, 'cor do brilho'), radius: num(26, 8, 40, 'raio (px)'), speed: num(0.8, 0.2, 2, 'ciclos por segundo') }),
  apply: (p) => ({
    patch: { effects: [fx.glow({ name: 'pulso', radius: p.radius, intensity: 0.5, color: p.color })] },
    expressionsPatch: { 'effects.pulso.intensity': [expr.oscillate(p.speed, 0.3)] },
  }),
  preview: { sample: 'logo', duration: 2.4 },
});

const glitchHit = recipe({
  id: 'glitch-hit', name: 'Golpe de glitch', category: 'enfase', tags: ['glitch', 'digital', 'impacto', 'tech', 'erro', 'tipografia'], energy: 'intensa',
  description: 'Golpes curtos de glitch na própria camada (RGB separado + fatias deslocadas) em momentos escolhidos — palavra de impacto, erro, tech. O resto do tempo fica limpo.',
  target: 'layer',
  params: z.object({
    at: at(0.3),
    hits: num(2, 1, 8, 'quantos golpes'),
    gap: num(0.9, 0.2, 5, 'intervalo entre golpes (s)'),
    duration: dur(0.22, 0.08, 0.6),
    amount: num(0.1, 0.02, 0.3, 'deslocamento das fatias (fração da largura)'),
    rgbSplit: num(14, 2, 40, 'separação RGB (px)'),
    slices: num(7, 2, 20, 'fatias'),
  }),
  apply: (p, ctx) => {
    const t = t0Of(ctx, 0.3);
    const times = Array.from({ length: Math.round(p.hits) }, (_, i) => Math.round((t + i * p.gap) * 1000) / 1000);
    return {
      patch: { effects: [fx.glitch({ name: 'golpe', times, duration: p.duration, amount: p.amount, rgbSplit: p.rgbSplit, slices: Math.round(p.slices), seed: 7 })] },
      notes: `golpes em ${times.map((x) => `${x}s`).join(', ')} (tempo da camada)`,
    };
  },
  preview: { sample: 'card', duration: 2.4 },
});

const heartbeat = recipe({
  id: 'heartbeat', name: 'Batida de coração', category: 'enfase', tags: ['pulso', 'coração', 'curtir', 'loop', 'amor'], energy: 'média',
  description: 'Duas batidas rápidas e uma pausa, em loop — curtidas, favoritos, ícone de coração.',
  target: 'layer',
  params: z.object({ at: at(0.3), amount: num(0.14, 0.04, 0.3, 'intensidade'), period: num(1.1, 0.7, 2.5, 'ciclo (s)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx, 0.3);
    const s = ctx.rest('scale', t);
    const k = (dt: number, v: number) => kf(t + dt, s * v, E.inOut);
    return {
      keys: { scale: [k(0, 1), k(0.1, 1 + p.amount), k(0.22, 1), k(0.32, 1 + p.amount * 0.7), k(0.5, 1), kf(t + p.period, s)] },
      expressionsPatch: { scale: [expr.loop('cycle')] },
    };
  },
  preview: { sample: 'logo', duration: 3 },
});

const spinLoop = recipe({
  id: 'spin-loop', name: 'Girar sem parar', category: 'enfase', tags: ['girar', 'loop', 'selo', 'carregando'], energy: 'calma',
  description: 'Gira em velocidade constante para sempre — selos, estrelas, anéis de carregamento.',
  target: 'layer',
  params: z.object({ speed: num(30, -360, 360, 'graus por segundo') }),
  apply: (p, ctx) => {
    const r = ctx.rest('rotation', 0);
    return { keys: { rotation: [kf(0, r, ease.linear), kf(1, r + p.speed)] }, expressionsPatch: { rotation: [expr.loop('offset')] } };
  },
  preview: { sample: 'logo', duration: 2.4 },
});

const breathe = recipe({
  id: 'breathe', name: 'Respirar', category: 'enfase', tags: ['respirar', 'loop', 'sutil', 'fundo', 'calma'], energy: 'calma',
  description: 'Cresce e encolhe muito devagar, quase imperceptível — mantém vivo um fundo ou uma foto.',
  target: 'layer',
  params: z.object({ amount: num(0.03, 0.01, 0.08, 'intensidade'), period: num(4, 2, 10, 'ciclo (s)') }),
  apply: (p) => ({ expressionsPatch: { scale: [expr.oscillate(1 / p.period, p.amount, 0.75)] } }),
  preview: { sample: 'card', duration: 3 },
});

// ---------- camera ----------
const orbit = recipe({
  id: 'orbit', name: 'Órbita', category: 'camera', tags: ['câmera', 'órbita', 'produto', 'volta', 'perspectiva'], energy: 'calma',
  description: 'A câmera dá a volta no objeto: ele desliza de lado, aproxima e inclina de leve — produto girando no palco.',
  target: 'layer',
  params: z.object({ at: at(0), duration: z.number().min(1).max(30).optional().describe('duração (s); padrão: o tempo na tela'),
    width: num(0.12, 0.03, 0.3, 'deslocamento lateral (fração da largura)'), tilt: num(4, 0, 12, 'inclinação (graus)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const d = p.duration ?? Math.max(1, onScreen(ctx.layer!, ctx.duration) - t);
    const x = ctx.rest('x', t);
    const s = ctx.rest('scale', t);
    const r = ctx.rest('rotation', t);
    const dx = ctx.width * p.width;
    return {
      keys: {
        x: move(t, d, x - dx, x + dx, E.inOut),
        scale: [kf(t, s * 0.96, E.inOut), kf(t + d / 2, s * 1.04, E.inOut), kf(t + d, s * 0.96)],
        rotation: move(t, d, r - p.tilt, r + p.tilt, E.inOut),
      },
    };
  },
  preview: { sample: 'card', duration: 3, next: true },
});

const dolly = recipe({
  id: 'dolly-in', name: 'Dolly', category: 'camera', tags: ['câmera', 'dolly', 'aproximar', 'cinema'], energy: 'calma',
  description: 'A câmera avança em direção ao objeto (aproxima e sobe um pouco no quadro), com aceleração e freio suaves.',
  target: 'layer',
  params: z.object({ at: at(0), duration: z.number().min(1).max(30).optional().describe('duração (s); padrão: o tempo na tela'),
    amount: num(0.22, 0.05, 0.6, 'quanto aproxima'), rise: num(0.04, 0, 0.15, 'quanto sobe (fração da altura)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const d = p.duration ?? Math.max(1, onScreen(ctx.layer!, ctx.duration) - t);
    const s = ctx.rest('scale', t);
    const y = ctx.rest('y', t);
    return { keys: { scale: move(t, d, s, s * (1 + p.amount), E.inOut), y: move(t, d, y, y - ctx.height * p.rise, E.inOut) } };
  },
  preview: { sample: 'card', duration: 3 },
});

const handheld = recipe({
  id: 'handheld', name: 'Câmera na mão', category: 'camera', tags: ['câmera', 'mão', 'wiggle', 'orgânico', 'documental'], energy: 'calma',
  description: 'Tremor orgânico de câmera na mão (deriva suave em x, y e rotação) — tira a cara de "slide".',
  target: 'layer',
  params: z.object({ amount: num(8, 2, 30, 'intensidade (px)'), speed: num(0.8, 0.2, 3, 'agitação') }),
  apply: (p) => ({
    expressionsPatch: {
      x: [expr.wiggle(p.speed, p.amount, 11, 2)], y: [expr.wiggle(p.speed, p.amount, 23, 2)], rotation: [expr.wiggle(p.speed * 0.7, p.amount * 0.08, 31)],
    },
  }),
  preview: { sample: 'card', duration: 3 },
});

const crashZoom = recipe({
  id: 'crash-zoom', name: 'Zoom de impacto', category: 'camera', tags: ['câmera', 'zoom', 'impacto', 'motion blur', 'revelação'], energy: 'intensa',
  description: 'Um zoom rápido com motion blur que crava no objeto — revela o produto ou a palavra-chave com força.',
  target: 'layer',
  params: z.object({ at: at(0.2), duration: dur(0.3, 0.2, 0.5), from: num(0.5, 0.2, 0.9, 'escala inicial (fração)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx, 0.2);
    const s = ctx.rest('scale', t + p.duration);
    return { keys: { scale: move(t, p.duration, s * p.from, s, E.out), opacity: move(t, 0.08, 0, ctx.rest('opacity', t + 0.08)) }, patch: { motionBlur: true } };
  },
  preview: { sample: 'card', duration: 2 },
});

// ---------- logo ----------
const logoBlurScale = recipe({
  id: 'logo-blur-scale', name: 'Logo: foco e escala', category: 'logo', tags: ['logo', 'desfoque', 'escala', 'premium', 'assinatura'], energy: 'calma',
  description: 'O logo vem grande e desfocado e assenta nítido no tamanho certo — assinatura premium e discreta.',
  target: 'layer',
  params: z.object({ at: at(0), duration: dur(0.9, 0.5, 1.6), from: num(1.3, 1.05, 2, 'escala inicial (fator)') }),
  apply: (p, ctx) => {
    const t = t0Of(ctx);
    const s = ctx.rest('scale', t + p.duration);
    return {
      keys: {
        scale: move(t, p.duration, s * p.from, s, E.out), 'effects.logoFoco.radius': move(t, p.duration * 0.85, 26, 0, E.out),
        opacity: move(t, p.duration * 0.5, 0, ctx.rest('opacity', t + p.duration), E.out),
      },
      patch: { effects: [fx.blur(0, { name: 'logoFoco' })] },
    };
  },
  preview: { sample: 'logo', duration: 2.2 },
});

const lightSweep = recipe({
  id: 'logo-light-sweep', name: 'Logo: reflexo de luz', category: 'logo', tags: ['logo', 'brilho', 'reflexo', 'luz', 'premium', 'matte'], energy: 'calma',
  description: 'Uma faixa de luz atravessa o logo na diagonal, só por dentro do desenho (matte) — acabamento de marca.',
  target: 'layer',
  params: z.object({ at: at(0.6), duration: dur(0.8, 0.4, 1.6), color: color('#ffffff', 'cor da luz'), opacity: num(0.55, 0.2, 0.9, 'intensidade') }),
  apply: (p, ctx) => {
    const l = ctx.layer!;
    const t = t0Of(ctx, 0.6);
    const b = localBox(l);
    const s = ctx.rest('scale', t);
    const cx = ctx.rest('x', t) + b.cx * s;
    const cy = ctx.rest('y', t) + b.cy * s;
    const w = b.w * s;
    const sweep = L.rect({
      name: `Reflexo · ${l.name}`, x: cx - w, y: cy, width: Math.max(24, w * 0.22), height: b.h * s * 2.2, rotation: 20, color: p.color, opacity: p.opacity,
      start: l.start + t, duration: p.duration, matte: { layer: l.id, mode: 'alpha' }, effects: [fx.blur(10, { name: 'suave' })],
      keys: { x: move(0, p.duration, cx - w, cx + w, E.inOut) },
    });
    return { layers: [sweep], notes: 'o reflexo usa o logo como matte: o logo continua visível (info "matte-source-visible" do lint é esperado)' };
  },
  preview: { sample: 'logo', duration: 2 },
});

export const LAYER2_RECIPES = [
  flipIn, dropBounce, blurIn, stretchIn, spinIn,
  exitDown, exitBlur, punchOut, slideOut,
  pulse, floatLoop, shake, glowPulse, glitchHit, heartbeat, spinLoop, breathe,
  orbit, dolly, handheld, crashZoom,
  logoBlurScale, lightSweep,
];
