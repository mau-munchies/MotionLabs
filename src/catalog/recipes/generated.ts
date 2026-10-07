/** Recipes built on the procedural library: particles, fields, textures, generated charts and maps. */
import { z } from 'zod';
import { layer as L, type LayerSpec } from '../../sdk';
import { E, PALETTE, color, localBox, move, num } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const seed = () => z.number().int().min(0).max(9999).default(1).describe('semente (variação do desenho)');
const point = (def: number, what: string) => num(def, 0, 1, what);

/** A procedural layer filling the frame (backgrounds), fading in. */
function fullFrame(ctx: RecipeContext, fn: string, name: string, params: Record<string, unknown>, s: number, o: { fade?: number; opacity?: number } = {}): LayerSpec {
  return L.procedural(fn, {
    name, x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, params, seed: s, clip: true, opacity: o.opacity ?? 1,
    keys: o.fade === 0 ? undefined : { opacity: move(0, o.fade ?? 0.8, 0, o.opacity ?? 1, E.out) },
  });
}

// ---------- backgrounds ----------
const flowField = recipe({
  id: 'flow-field-bg', name: 'Campo de fluxo', category: 'fundo', tags: ['fundo', 'partículas', 'fluxo', 'orgânico', 'tech', 'procedural'], energy: 'calma',
  description: 'Centenas de traços seguem um campo de ruído como correntes de vento — fundo vivo, orgânico e tech.',
  target: 'scene',
  params: z.object({ a: color('#7BDCB5', 'cor 1'), b: color(PALETTE.accent2, 'cor 2'), c: color(PALETTE.gold, 'cor 3'), count: num(360, 60, 1200, 'quantidade'),
    speed: num(90, 20, 400, 'velocidade (px/s)'), opacity: num(0.6, 0.15, 1, 'opacidade'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'flow.field', 'Campo de fluxo', { colors: [p.a, p.b, p.c], count: p.count, speed: p.speed, opacity: 0.85 }, p.seed, { opacity: p.opacity })],
  }),
  preview: { duration: 3 },
});

const starfield = recipe({
  id: 'starfield-bg', name: 'Campo de estrelas', category: 'fundo', tags: ['fundo', 'estrelas', 'espaço', 'profundidade', 'procedural'], energy: 'calma',
  description: 'Estrelas vindo do ponto de fuga em direção à câmera — fundo de espaço com profundidade constante.',
  target: 'scene',
  params: z.object({ color: color('#FFFFFF', 'cor'), count: num(360, 60, 1500, 'quantidade'), speed: num(0.25, 0.05, 1, 'velocidade'),
    x: point(0.5, 'ponto de fuga x'), y: point(0.5, 'ponto de fuga y'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'space.starfield', 'Estrelas', { color: p.color, count: p.count, speed: p.speed, centerX: p.x, centerY: p.y, streak: 0.4 }, p.seed)],
  }),
  preview: { duration: 3 },
});

const bokeh = recipe({
  id: 'bokeh-bg', name: 'Bokeh flutuante', category: 'fundo', tags: ['fundo', 'bokeh', 'partículas', 'suave', 'luz', 'procedural'], energy: 'calma',
  description: 'Círculos de luz desfocados sobem devagar balançando — fundo suave, quente e premium.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.gold, 'cor'), count: num(40, 8, 160, 'quantidade'), speed: num(40, 5, 160, 'velocidade (px/s)'), opacity: num(0.35, 0.1, 0.8, 'opacidade'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'particles.field', 'Bokeh', { color: p.color, count: p.count, speed: p.speed, opacity: 1, minSize: ctx.width * 0.02, maxSize: ctx.width * 0.08 }, p.seed, { opacity: p.opacity })],
  }),
  preview: { duration: 3 },
});

const mesh = recipe({
  id: 'mesh-gradient-bg', name: 'Gradiente líquido', category: 'fundo', tags: ['fundo', 'gradiente', 'mesh', 'cor', 'moderno', 'procedural'], energy: 'calma',
  description: 'Manchas de cor que se misturam e derivam devagar — o gradiente "mesh" dos sites modernos, vivo.',
  target: 'scene',
  params: z.object({ background: color('#14213D', 'fundo'), a: color('#FF7A45', 'cor 1'), b: color('#7BDCB5', 'cor 2'), c: color(PALETTE.accent2, 'cor 3'), d: color(PALETTE.gold, 'cor 4'),
    speed: num(0.12, 0.02, 0.6, 'velocidade'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'gradient.mesh', 'Gradiente líquido', { background: p.background, colors: [p.a, p.b, p.c, p.d], speed: p.speed }, p.seed, { fade: 0 })],
  }),
  preview: { duration: 3 },
});

const waves = recipe({
  id: 'waves-bg', name: 'Linhas de onda', category: 'fundo', tags: ['fundo', 'ondas', 'linhas', 'som', 'fluido', 'procedural'], energy: 'calma',
  description: 'Feixe de linhas onduladas que respiram em gradiente — fundo para áudio, tecnologia e bem-estar.',
  target: 'scene',
  params: z.object({ top: color('#7BDCB5', 'cor de cima'), bottom: color(PALETTE.accent2, 'cor de baixo'), lines: num(14, 3, 60, 'linhas'),
    amplitude: num(0.06, 0.01, 0.25, 'amplitude (fração da altura)'), y: point(0.7, 'posição vertical'), height: num(0.35, 0.1, 1, 'altura do feixe (fração)'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [L.procedural('waves.lines', {
      name: 'Ondas', x: ctx.width / 2, y: ctx.height * p.y, width: ctx.width, height: ctx.height * p.height, seed: p.seed,
      params: { colors: [p.top, p.bottom], lines: p.lines, amplitude: ctx.height * p.amplitude, speed: 0.25, opacity: 0.85 },
      keys: { opacity: move(0, 0.8, 0, 1, E.out) },
    })],
  }),
  preview: { duration: 3 },
});

const halftone = recipe({
  id: 'halftone-bg', name: 'Retícula animada', category: 'fundo', tags: ['fundo', 'retícula', 'halftone', 'gráfico', 'retrô', 'procedural'], energy: 'média',
  description: 'Grade de pontos de retícula que crescem e encolhem em ondas — textura gráfica com cara de impressão.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent, 'cor dos pontos'), cell: num(36, 10, 120, 'tamanho da célula (px)'), mode: z.enum(['radial', 'linear', 'noise']).default('radial').describe('campo'),
    opacity: num(0.35, 0.1, 1, 'opacidade'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'texture.halftone', 'Retícula', { color: p.color, cell: p.cell, mode: p.mode }, p.seed, { opacity: p.opacity })],
  }),
  preview: { duration: 3 },
});

const ascii = recipe({
  id: 'ascii-bg', name: 'Fundo ASCII', category: 'fundo', tags: ['fundo', 'ascii', 'código', 'hacker', 'tech', 'procedural'], energy: 'média',
  description: 'Caracteres que mudam conforme um ruído animado — textura hacker/terminal para produtos de tecnologia.',
  target: 'scene',
  params: z.object({ color: color('#7BDCB5', 'cor'), bright: color('#FFFFFF', 'cor dos mais claros'), cell: num(34, 14, 90, 'tamanho do caractere (px)'), opacity: num(0.3, 0.1, 1, 'opacidade'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'texture.ascii', 'ASCII', { color: p.color, color2: p.bright, cell: p.cell }, p.seed, { opacity: p.opacity })],
  }),
  preview: { duration: 3 },
});

const dotGrid = recipe({
  id: 'dot-grid-bg', name: 'Grade de pontos viva', category: 'fundo', tags: ['fundo', 'pontos', 'grade', 'onda', 'tech', 'procedural'], energy: 'calma',
  description: 'Uma grade de pontos onde ondas passam mudando tamanho e cor — fundo tech com ritmo.',
  target: 'scene',
  params: z.object({ peak: color(PALETTE.gold, 'cor no pico'), valley: color(PALETTE.accent2, 'cor no vale'), cols: num(11, 4, 40, 'colunas'), mode: z.enum(['ripple', 'wave', 'noise']).default('ripple').describe('movimento'),
    opacity: num(0.5, 0.1, 1, 'opacidade'), seed: seed() }),
  apply: (p, ctx) => ({
    placement: 'bottom',
    layers: [fullFrame(ctx, 'grid.dots', 'Grade viva', { color: p.peak, color2: p.valley, cols: Math.round(p.cols), mode: p.mode }, p.seed, { opacity: p.opacity })],
  }),
  preview: { duration: 3 },
});

const blob = recipe({
  id: 'blob-bg', name: 'Bolha orgânica', category: 'fundo', tags: ['fundo', 'blob', 'orgânico', 'forma', 'produto', 'procedural'], energy: 'calma',
  description: 'Uma bolha de contorno vivo pulsando atrás do objeto principal — palco orgânico para produto ou rosto.',
  target: 'scene',
  params: z.object({ edge: color(PALETTE.accent, 'cor da borda'), center: color(PALETTE.gold, 'cor do centro'), size: num(0.75, 0.3, 1, 'tamanho (fração da largura)'),
    x: point(0.5, 'x'), y: point(0.5, 'y'), seed: seed() }),
  apply: (p, ctx) => {
    const s = ctx.width * p.size;
    return {
      placement: 'bottom',
      layers: [L.procedural('shape.blob', {
        name: 'Bolha', x: ctx.width * p.x, y: ctx.height * p.y, width: s, height: s, seed: p.seed, params: { color: p.edge, color2: p.center, radius: 0.46 },
        keys: { scale: move(0, 0.8, 0.6, 1, E.out), opacity: move(0, 0.4, 0, 1, E.out) },
      })],
    };
  },
  preview: { duration: 3 },
});

// ---------- emphasis ----------
const confettiRain = recipe({
  id: 'confetti-rain', name: 'Chuva de confete', category: 'enfase', tags: ['confete', 'celebração', 'festa', 'conquista', 'procedural'], energy: 'intensa',
  description: 'Confete caindo do topo e girando em 3D — celebração, meta batida, aniversário.',
  target: 'scene',
  params: z.object({ a: color(PALETTE.gold, 'cor 1'), b: color(PALETTE.accent, 'cor 2'), c: color('#7BDCB5', 'cor 3'), d: color(PALETTE.accent2, 'cor 4'),
    count: num(120, 30, 400, 'quantidade'), speed: num(260, 80, 800, 'velocidade de queda (px/s)'), seed: seed() }),
  apply: (p, ctx) => ({
    layers: [L.procedural('particles.confetti', {
      name: 'Confete', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, seed: p.seed,
      params: { mode: 'rain', colors: [p.a, p.b, p.c, p.d], count: p.count, speed: p.speed, size: Math.round(ctx.width * 0.016) },
    })],
  }),
  preview: { duration: 3 },
});

const confettiCannons = recipe({
  id: 'confetti-cannons', name: 'Canhões de confete', category: 'enfase', tags: ['confete', 'celebração', 'explosão', 'batida', 'procedural'], energy: 'intensa',
  description: 'Dois canhões disparam confete dos cantos de baixo no momento escolhido — cai bem na batida da música.',
  target: 'scene',
  params: z.object({ at: num(0.3, 0, 30, 'momento do disparo (s)'), power: num(1, 0.3, 2.5, 'força'), count: num(160, 40, 500, 'quantidade'),
    a: color(PALETTE.gold, 'cor 1'), b: color(PALETTE.accent, 'cor 2'), c: color('#7BDCB5', 'cor 3'), seed: seed() }),
  apply: (p, ctx) => ({
    layers: [L.procedural('particles.confetti', {
      name: 'Canhões de confete', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, seed: p.seed, start: p.at,
      params: { mode: 'cannons', colors: [p.a, p.b, p.c, '#ffffff'], count: p.count, power: p.power, size: Math.round(ctx.width * 0.016) },
    })],
    notes: 'para casar com a música, use at = tempo da batida',
  }),
  preview: { duration: 3 },
});

const burst = recipe({
  id: 'burst-celebrate', name: 'Explosão de partículas', category: 'enfase', tags: ['explosão', 'partículas', 'faíscas', 'clique', 'impacto', 'procedural'], energy: 'intensa',
  description: 'Faíscas explodem de um ponto, desaceleram e caem — clique, conquista, revelação de número.',
  target: 'scene',
  params: z.object({ x: point(0.5, 'x'), y: point(0.45, 'y'), at: num(0.2, 0, 30, 'momento (s)'), count: num(80, 20, 300, 'quantidade'), speed: num(900, 300, 2000, 'força (px/s)'),
    a: color(PALETTE.gold, 'cor 1'), b: color(PALETTE.accent, 'cor 2'), c: color('#FFFFFF', 'cor 3'), seed: seed() }),
  apply: (p, ctx) => {
    const s = Math.min(ctx.width, ctx.height) * 1.1;
    return {
      layers: [L.procedural('particles.burst', {
        name: 'Explosão', x: ctx.width * p.x, y: ctx.height * p.y, width: s, height: s, seed: p.seed, start: p.at, duration: 1.8,
        params: { count: p.count, speed: p.speed, colors: [p.a, p.b, p.c], size: ctx.width * 0.01 },
      })],
    };
  },
  preview: { duration: 2.8 },
});

const sparkleHighlight = recipe({
  id: 'sparkle-highlight', name: 'Brilhinhos em volta', category: 'enfase', tags: ['brilho', 'destaque', 'novidade', 'mágica', 'procedural'], energy: 'média',
  description: 'Brilhos de quatro pontas piscam em volta da camada — novidade, "mágico", destaque de produto.',
  target: 'layer',
  params: z.object({ a: color('#FFFFFF', 'cor 1'), b: color(PALETTE.gold, 'cor 2'), count: num(14, 4, 60, 'quantidade'), size: num(40, 12, 120, 'tamanho (px)'),
    margin: num(0.35, 0.1, 1, 'espaço em volta (fração da camada)'), seed: seed() }),
  apply: (p, ctx) => {
    const l = ctx.layer!;
    const b = localBox(l);
    const s = ctx.rest('scale', 0);
    const w = b.w * s * (1 + p.margin * 2);
    const h = b.h * s * (1 + p.margin * 2);
    return {
      layers: [L.procedural('particles.sparkle', {
        name: `Brilhos · ${l.name}`, x: ctx.rest('x', 0) + b.cx * s, y: ctx.rest('y', 0) + b.cy * s, width: w, height: h, seed: p.seed, start: l.start, duration: l.duration,
        params: { colors: [p.a, p.b], count: p.count, size: p.size, margin: 0.04 },
      })],
    };
  },
  preview: { sample: 'logo', duration: 3 },
});

// ---------- transition ----------
const warp = recipe({
  id: 'starfield-warp', name: 'Salto no hiperespaço', category: 'transicao', tags: ['transição', 'estrelas', 'velocidade', 'espaço', 'warp', 'procedural'], energy: 'intensa',
  description: 'Estrelas aceleram até virar riscos e um clarão cobre o quadro — salto para a próxima cena.',
  target: 'scene',
  params: z.object({ color: color('#FFFFFF', 'cor do clarão (= fundo da próxima cena)'), stars: color('#FFFFFF', 'cor das estrelas'), length: num(0.8, 0.5, 1.6, 'duração (s)'), seed: seed() }),
  apply: (p, ctx) => ({
    layers: [
      L.procedural('space.starfield', {
        name: 'Hiperespaço', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, seed: p.seed, fromEnd: p.length, clip: true,
        params: { color: p.stars, count: 500, speed: 0.3, streak: 1, size: 3 },
        keys: { 'props.params.speed': move(0, p.length, 0.3, 3.5, E.in), opacity: move(0, 0.2, 0, 1) },
      }),
      L.rect({ name: 'Clarão', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width + 4, height: ctx.height + 4, color: p.color, fromEnd: 0.18,
        keys: { opacity: move(0, 0.18 - 1 / ctx.fps, 0, 1, E.in) } }),
    ],
    notes: `comece a próxima cena com fundo ${p.color}`,
  }),
  preview: { duration: 2.2, next: true },
});

// ---------- UI ----------
const clickRipple = recipe({
  id: 'click-ripple', name: 'Ondas do toque', category: 'ui', tags: ['ui', 'toque', 'clique', 'ondas', 'atenção', 'procedural'], energy: 'calma',
  description: 'Anéis se espalham de um ponto, como um toque ou um sinal — "toque aqui", localização, alerta suave.',
  target: 'scene',
  params: z.object({ x: point(0.5, 'x'), y: point(0.6, 'y'), color: color('#7BDCB5', 'cor'), size: num(0.5, 0.15, 1, 'tamanho (fração da largura)'), interval: num(0.7, 0.3, 2, 'intervalo entre anéis (s)'), seed: seed() }),
  apply: (p, ctx) => {
    const s = ctx.width * p.size;
    return {
      layers: [L.procedural('shape.ripple', { name: 'Ondas', x: ctx.width * p.x, y: ctx.height * p.y, width: s, height: s, seed: p.seed,
        params: { color: p.color, interval: p.interval, width: Math.max(3, s * 0.012) }, keys: { opacity: move(0, 0.3, 0, 1, E.out) } })],
    };
  },
  preview: { duration: 3 },
});

const codeTyping = recipe({
  id: 'code-typing', name: 'Código sendo digitado', category: 'ui', tags: ['ui', 'código', 'dev', 'terminal', 'saas', 'procedural'], energy: 'calma',
  description: 'Um editor de código digita linha a linha com realce de sintaxe — produtos para desenvolvedores e APIs.',
  target: 'scene',
  params: z.object({ code: z.string().min(1).max(2000).default("import { motion } from 'motionlabs';\n\nconst cena = motion.scene({ fps: 30 });\ncena.add(logo, { ease: 'expoOut' });\nawait cena.render();").describe('código'),
    cps: num(32, 8, 120, 'caracteres por segundo'), panel: color('#0D1117', 'fundo do editor'), y: point(0.5, 'y') }),
  apply: (p, ctx) => {
    const w = ctx.width * 0.9;
    const lines = p.code.split('\n').length;
    // monospace ≈ 0.62 em per character: the longest line must fit the editor (a code font is not body text)
    const longest = Math.max(...p.code.split('\n').map((l) => l.length), 10);
    const fs = Math.max(18, Math.min(60, Math.floor((w * 0.9) / (longest * 0.62 + 2))));
    const h = Math.max(ctx.height * 0.2, (lines + 1.5) * fs * 1.55);
    const cy = ctx.height * p.y;
    const id = `code_${Math.round(w)}_${lines}`;
    return {
      layers: [
        L.rect({ id, name: 'Editor', x: ctx.width / 2, y: cy, width: w, height: h, radius: 28, color: p.panel,
          keys: { scale: move(0, 0.5, 0.94, 1, E.out), opacity: move(0, 0.3, 0, 1, E.out) } }),
        L.procedural('code.typing', { name: 'Código', parent: id, x: 0, y: 0, width: w - fs * 2, height: h - fs * 1.4,
          params: { code: p.code, cps: p.cps, delay: 0.45, fontSize: fs } }),
      ],
    };
  },
  preview: { duration: 4 },
});

// ---------- data ----------
const route = recipe({
  id: 'route-map', name: 'Rota no mapa', category: 'dados', tags: ['mapa', 'rota', 'entrega', 'viagem', 'logística', 'procedural'], energy: 'calma',
  description: 'Uma rota tracejada se desenha entre pinos que aparecem em cada parada — entrega, viagem, jornada.',
  target: 'scene',
  params: z.object({ points: z.array(z.number().min(0).max(1)).min(4).max(24).default([0.18, 0.78, 0.4, 0.55, 0.62, 0.62, 0.82, 0.25]).describe('paradas (x,y em fração, em pares)'),
    color: color(PALETTE.accent, 'cor da rota'), pin: color('#FFFFFF', 'cor dos pinos'), duration: num(2, 0.8, 6, 'tempo do trajeto (s)') }),
  apply: (p, ctx) => {
    const pts = p.points.length % 2 ? p.points.slice(0, -1) : p.points;
    const s = ctx.width * 0.92;
    return {
      layers: [L.procedural('map.route', { name: 'Rota', x: ctx.width / 2, y: ctx.height * 0.5, width: s, height: s,
        params: { points: pts, color: p.color, pinColor: p.pin, duration: p.duration, width: Math.max(4, ctx.width * 0.009) } })],
    };
  },
  preview: { duration: 3.2 },
});

const pie = recipe({
  id: 'pie-chart', name: 'Gráfico de rosca', category: 'dados', tags: ['gráfico', 'pizza', 'rosca', 'proporção', 'dados', 'procedural'], energy: 'calma',
  description: 'As fatias de uma rosca crescem uma a uma a partir do topo — proporções, divisão de mercado, orçamento.',
  target: 'scene',
  params: z.object({ values: z.array(z.number().min(0)).min(2).max(10).default([38, 26, 20, 16]).describe('valores'),
    a: color(PALETTE.gold, 'cor 1'), b: color(PALETTE.accent, 'cor 2'), c: color('#7BDCB5', 'cor 3'), d: color(PALETTE.accent2, 'cor 4'),
    donut: z.boolean().default(true).describe('rosca (anel)'), size: num(0.7, 0.3, 0.95, 'tamanho (fração da largura)'), y: point(0.5, 'y') }),
  apply: (p, ctx) => {
    const s = ctx.width * p.size;
    return {
      layers: [L.procedural('chart.pie', { name: 'Rosca', x: ctx.width / 2, y: ctx.height * p.y, width: s, height: s,
        params: { values: p.values, colors: [p.a, p.b, p.c, p.d], donut: p.donut } })],
    };
  },
  preview: { duration: 2.6 },
});

const waveform = recipe({
  id: 'audio-waveform', name: 'Onda de áudio', category: 'dados', tags: ['áudio', 'podcast', 'voz', 'música', 'onda', 'procedural'], energy: 'média',
  description: 'Barras de áudio espelhadas que respiram como uma voz falando — podcast, áudio, chamada.',
  target: 'scene',
  params: z.object({ a: color('#7BDCB5', 'cor'), b: color(PALETTE.accent2, 'cor final'), bars: num(48, 8, 160, 'barras'), style: z.enum(['mirror', 'bars', 'line']).default('mirror').describe('estilo'),
    y: point(0.5, 'y'), height: num(0.18, 0.05, 0.5, 'altura (fração da altura)'), seed: seed() }),
  apply: (p, ctx) => ({
    layers: [L.procedural('audio.waveform', { name: 'Áudio', x: ctx.width / 2, y: ctx.height * p.y, width: ctx.width * 0.86, height: ctx.height * p.height, seed: p.seed,
      params: { color: p.a, color2: p.b, bars: Math.round(p.bars), style: p.style }, keys: { scaleY: move(0, 0.5, 0, 1, E.out) } })],
  }),
  preview: { duration: 3 },
});

export const GENERATED_RECIPES = [
  flowField, starfield, bokeh, mesh, waves, halftone, ascii, dotGrid, blob,
  confettiRain, confettiCannons, burst, sparkleHighlight,
  warp, clickRipple, codeTyping, route, pie, waveform,
];
