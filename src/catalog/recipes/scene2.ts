/** More scene recipes: the real 2D camera, transitions (blinds, clock, shape morph, doors) and whole scenes. */
import { z } from 'zod';
import type { Keyframe } from '../../model/schema';
import { ease, fx, kf, layer as L, textAnim, v, type LayerSpec } from '../../sdk';
import { E, PALETTE, color, fitSize, fitText, minText, move, num, push, pushGroup, text } from '../helpers';
import { recipe, type RecipeContext } from '../types';

const point = (def: number, what: string) => num(def, 0, 1, what);
const minSide = (ctx: RecipeContext) => Math.min(ctx.width, ctx.height);

/** A 2D camera layer (centered on the frame: changes nothing until animated). */
function camera(ctx: RecipeContext, keys: Record<string, Keyframe[]>, name = 'Câmera', motionBlur = false): LayerSpec {
  const spec = L.null({ name, x: ctx.width / 2, y: ctx.height / 2, keys }) as unknown as Record<string, unknown>;
  return { ...spec, type: 'camera', props: { centerX: ctx.width / 2, centerY: ctx.height / 2, ...(motionBlur ? { motionBlur: true } : {}) } } as unknown as LayerSpec;
}
const withParallax = (spec: LayerSpec, parallax: number): LayerSpec => ({ ...(spec as object), parallax } as unknown as LayerSpec);

// ---------- camera (real 2D camera: moves the whole scene) ----------
const cameraPush = recipe({
  id: 'camera-push-in', name: 'Câmera: aproximação da cena', category: 'camera', tags: ['câmera', 'zoom', 'cena', 'aproximar', 'global'], energy: 'calma',
  description: 'Uma câmera 2D aproxima a cena inteira devagar até um ponto de interesse — sem animar camada por camada.',
  target: 'scene',
  params: z.object({ amount: num(0.15, 0.03, 0.8, 'quanto aproxima'), x: point(0.5, 'ponto de interesse x'), y: point(0.5, 'ponto de interesse y'),
    duration: z.number().min(0.5).max(60).optional().describe('duração (s); padrão: a cena inteira') }),
  apply: (p, ctx) => {
    const d = p.duration ?? ctx.duration;
    const cx = ctx.width / 2;
    const cy = ctx.height / 2;
    return {
      layers: [camera(ctx, {
        scale: move(0, d, 1, 1 + p.amount, E.inOut), x: move(0, d, cx, cx + (p.x - 0.5) * ctx.width * 0.5, E.inOut),
        y: move(0, d, cy, cy + (p.y - 0.5) * ctx.height * 0.5, E.inOut),
      }, 'Câmera · aproximação')],
      notes: 'camadas fixas na tela (legenda, logo no canto) devem ter parallax: 0',
    };
  },
  preview: { duration: 3, next: true },
});

const cameraWhip = recipe({
  id: 'camera-whip-pan', name: 'Câmera: chicote para o lado', category: 'camera', tags: ['câmera', 'chicote', 'whip', 'transição', 'global'], energy: 'intensa',
  description: 'A câmera dispara para o lado no fim da cena, levando tudo junto num chicote — corte de energia entre cenas.',
  target: 'scene',
  params: z.object({ toward: z.enum(['left', 'right']).default('left').describe('para onde a câmera vira'), length: num(0.35, 0.2, 0.6, 'duração (s)') }),
  apply: (p, ctx) => {
    const cx = ctx.width / 2;
    const s = p.toward === 'left' ? -1 : 1;
    const t = Math.max(0, ctx.duration - p.length);
    const end = ctx.duration - 1 / ctx.fps;
    return {
      layers: [camera(ctx, {
        x: [kf(0, cx, E.in), kf(t, cx, E.in), kf(end, cx + s * ctx.width * 1.2)],
        // a slow push while waiting keeps the shot alive before the whip
        scale: [kf(0, 1, E.inOut), kf(t, 1.04, E.in), kf(end, 1.1)],
      }, 'Câmera · chicote', true)],
      notes: 'a câmera tem motion blur: textos e logos fixos na tela (parallax 0) ficam nítidos; para chicotes muito rápidos use settings.motionBlurSamples 12–16',
    };
  },
  preview: { duration: 2, next: true },
});

const cameraParallax = recipe({
  id: 'camera-parallax-pan', name: 'Câmera: pan com profundidade', category: 'camera', tags: ['câmera', 'parallax', 'profundidade', 'pan', 'global'], energy: 'calma',
  description: 'Três planos de formas com parallax diferente e uma câmera que passeia de lado — profundidade real com uma câmera só.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent2, 'cor dos planos'), accent: color(PALETTE.gold, 'cor do plano da frente'), travel: num(0.25, 0.05, 0.8, 'deslocamento da câmera (fração da largura)'),
    seed: z.number().int().min(0).max(9999).default(3).describe('semente') }),
  apply: (p, ctx) => {
    const s = minSide(ctx);
    const rnd = (salt: number, i: number) => {
      const x = Math.sin((p.seed + salt) * 12.9898 + i * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    const plane = (name: string, n: number, size: number, opacity: number, c: string, salt: number, parallax: number, blur = 0) =>
      withParallax(L.vector(Array.from({ length: n }, (_, i) => v.group(`f${i}`, [v.circle((size * (0.6 + rnd(salt, i) * 0.8)) / 2), v.fill(c)], {
        x: (((i + 0.5) / n) - 0.5) * ctx.width * 1.8 + (rnd(salt + 1, i) - 0.5) * size, y: (rnd(salt + 2, i) - 0.5) * ctx.height * 0.9 })),
      { name, x: ctx.width / 2, y: ctx.height / 2, opacity, ...(blur ? { effects: [fx.blur(blur, { name: 'profundidade' })] } : {}) }), parallax);
    const cx = ctx.width / 2;
    return {
      placement: 'bottom',
      layers: [
        plane('Plano fundo', 6, s * 0.4, 0.14, p.color, 1, 0.3),
        plane('Plano meio', 8, s * 0.16, 0.25, p.color, 2, 1),
        plane('Plano frente', 7, s * 0.06, 0.55, p.accent, 3, 1.6, 3),
        camera(ctx, { x: move(0, ctx.duration, cx - (ctx.width * p.travel) / 2, cx + (ctx.width * p.travel) / 2, ease.linear) }, 'Câmera · pan'),
      ],
      notes: 'a câmera vale para a cena toda: dê parallax 0 a textos e logos que não devem se mover com ela',
    };
  },
  preview: { duration: 3 },
});

// ---------- transitions ----------
const blinds = recipe({
  id: 'blinds', name: 'Persiana', category: 'transicao', tags: ['transição', 'persiana', 'faixas', 'gráfico', 'ritmo'], energy: 'média',
  description: 'Faixas horizontais fecham uma a uma como uma persiana, na cor da próxima cena.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent, 'cor (= fundo da próxima cena)'), count: z.number().int().min(3).max(20).default(8).describe('faixas'),
    length: num(0.5, 0.3, 0.9, 'duração (s)'), vertical: z.boolean().default(false).describe('faixas verticais') }),
  apply: (p, ctx) => {
    const n = p.count;
    const each = p.length * 0.55;
    const gap = (p.length - each - 1 / ctx.fps) / Math.max(1, n - 1);
    return {
      layers: Array.from({ length: n }, (_, i) => {
        const along = p.vertical ? ctx.width : ctx.height;
        const size = along / n + 2;
        const pos = (i + 0.5) * (along / n);
        return L.rect({
          name: `Persiana ${i + 1}`, x: p.vertical ? pos : ctx.width / 2, y: p.vertical ? ctx.height / 2 : pos,
          width: p.vertical ? size : ctx.width + 4, height: p.vertical ? ctx.height + 4 : size, color: p.color, fromEnd: p.length - i * gap,
          keys: { [p.vertical ? 'scaleX' : 'scaleY']: move(0, each, 0, 1, E.inOut) },
        });
      }),
      notes: `comece a próxima cena com fundo ${p.color}`,
    };
  },
  preview: { duration: 2, next: true },
});

const clockWipe = recipe({
  id: 'clock-wipe', name: 'Relógio', category: 'transicao', tags: ['transição', 'relógio', 'radial', 'giro', 'tempo'], energy: 'média',
  description: 'A próxima cor varre o quadro em círculo, como o ponteiro de um relógio — passagem de tempo, "enquanto isso".',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent2, 'cor (= fundo da próxima cena)'), length: num(0.6, 0.35, 1.2, 'duração (s)'), x: point(0.5, 'centro x'), y: point(0.5, 'centro y') }),
  apply: (p, ctx) => {
    const cx = p.x * ctx.width;
    const cy = p.y * ctx.height;
    const r = Math.max(Math.hypot(cx, cy), Math.hypot(ctx.width - cx, cy), Math.hypot(cx, ctx.height - cy), Math.hypot(ctx.width - cx, ctx.height - cy)) + 10;
    // a ring whose stroke is as wide as its radius paints a full disc; trimming it sweeps like a clock hand
    const sweep = v.group('relogio', [v.circle(r / 2, { name: 'c' }), v.trim({ name: 'trim', end: 0 }), v.stroke(p.color, r + 4, { name: 'stroke', cap: 'butt' })]);
    return {
      layers: [L.vector([sweep], { name: 'Relógio', x: cx, y: cy, fromEnd: p.length,
        keys: { 'props.items.relogio.items.trim.end': move(0, p.length - 1 / ctx.fps, 0, 100, E.inOut) } })],
      notes: `comece a próxima cena com fundo ${p.color}`,
    };
  },
  preview: { duration: 2, next: true },
});

const shapeMorph = recipe({
  id: 'shape-morph', name: 'Forma que se transforma', category: 'transicao', tags: ['transição', 'morph', 'forma', 'objeto', 'fluido'], energy: 'média',
  description: 'Um círculo nasce, vira um quadrado arredondado e cresce até cobrir o quadro — transição fluida a partir de uma forma.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.gold, 'cor (= fundo da próxima cena)'), length: num(0.8, 0.5, 1.4, 'duração (s)'), x: point(0.5, 'centro x'), y: point(0.5, 'centro y') }),
  apply: (p, ctx) => {
    const s = minSide(ctx) * 0.3;
    const cover = (2 * Math.hypot(ctx.width, ctx.height)) / s + 0.5;
    const t1 = p.length * 0.45;
    const morph = v.morph([
      { time: 0, shape: v.shape.circle(s / 2), easing: E.inOut },
      { time: t1, shape: v.shape.rect(s, s, s * 0.22), easing: E.inOut },
      { time: p.length, shape: v.shape.rect(s, s, s * 0.22) },
    ], { name: 'forma' });
    return {
      layers: [L.vector([morph, v.fill(p.color, { name: 'fill' })], { name: 'Forma', x: p.x * ctx.width, y: p.y * ctx.height, fromEnd: p.length,
        keys: { scale: [kf(0, 0, E.out), kf(t1 * 0.8, 1, E.in), kf(p.length - 1 / ctx.fps, cover)], rotation: move(0, p.length, 0, 90, E.inOut) } })],
      notes: `comece a próxima cena com fundo ${p.color}`,
    };
  },
  preview: { duration: 2.2, next: true },
});

const doors = recipe({
  id: 'doors', name: 'Portas que fecham', category: 'transicao', tags: ['transição', 'portas', 'fechar', 'cortina', 'centro'], energy: 'média',
  description: 'Dois painéis fecham das laterais e se encontram no centro, com uma linha de destaque na junção.',
  target: 'scene',
  params: z.object({ color: color(PALETTE.accent2, 'cor dos painéis (= fundo da próxima cena)'), seam: color(PALETTE.gold, 'cor da junção'), length: num(0.45, 0.3, 0.8, 'duração (s)'),
    vertical: z.boolean().default(false).describe('fechar de cima e de baixo') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const d = p.length - 1 / ctx.fps;
    const half = (side: -1 | 1, name: string) => p.vertical
      ? L.rect({ name, x: W / 2, y: H / 2 + side * (H / 4), width: W + 4, height: H / 2 + 2, color: p.color, fromEnd: p.length,
        keys: { y: move(0, d, H / 2 + side * (H * 0.75 + 4), H / 2 + side * (H / 4), E.inOut) } })
      : L.rect({ name, x: W / 2 + side * (W / 4), y: H / 2, width: W / 2 + 2, height: H + 4, color: p.color, fromEnd: p.length,
        keys: { x: move(0, d, W / 2 + side * (W * 0.75 + 4), W / 2 + side * (W / 4), E.inOut) } });
    const seam = L.rect({ name: 'Junção', x: W / 2, y: H / 2, width: p.vertical ? W + 4 : 10, height: p.vertical ? 10 : H + 4, color: p.seam, fromEnd: 0.25,
      keys: { opacity: move(0, 0.2, 1, 0, E.out) } });
    return { layers: [half(-1, 'Porta 1'), half(1, 'Porta 2'), seam], notes: `comece a próxima cena com fundo ${p.color}` };
  },
  preview: { duration: 2, next: true },
});

// ---------- whole scenes ----------
const bg = (ctx: RecipeContext, c: string) => L.rect({ name: 'Fundo', x: ctx.width / 2, y: ctx.height / 2, width: ctx.width, height: ctx.height, color: c });

const socialProof = recipe({
  id: 'social-proof', name: 'Prova social', category: 'cena', tags: ['cena', 'prova social', 'avaliação', 'clientes', 'estrelas'], energy: 'média',
  description: 'Cinco estrelas acendem em sequência, a nota grande aparece e a frase de quantos clientes confiam fecha o quadro.',
  target: 'scene',
  params: z.object({ rating: text('4,9', 'nota'), line: text('mais de 12 mil clientes satisfeitos', 'frase'), background: color(PALETTE.ink, 'fundo'),
    color: color(PALETTE.paper, 'texto'), star: color(PALETTE.gold, 'estrelas') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const s = minSide(ctx) * 0.12;
    const big = Math.min(H * 0.16, fitSize(p.rating, 400, W * 0.6));
    const min = minText(ctx);
    const line = fitText(p.line, Math.max(min, Math.round(big * 0.24)), W * 0.86, min);
    const stars = Array.from({ length: 5 }, (_, i) =>
      L.vector([v.star(5, s / 2, s / 4.6, { outerRoundness: 12 }), v.fill(p.star)], { name: `Estrela ${i + 1}`, x: W / 2 + (i - 2) * s * 1.15, y: H * 0.36,
        // the first star is already popping on frame 0 (a hook never opens on an empty card — empty-first-frame)
        keys: { scale: move(0.05 + i * 0.09, 0.5, 0, 1, E.soft), rotation: move(0.05 + i * 0.09, 0.5, -40, 0, E.soft) } }));
    return {
      placement: 'bottom',
      layers: [
        bg(ctx, p.background), ...stars,
        L.text(p.rating, { name: 'Nota', x: W / 2, y: H * 0.36 + s * 1.6 + big / 2, size: big, weight: 800, color: p.color, animate: textAnim.rise({ delay: 0.75, stagger: 0.04 }),
          keys: { scale: push(1.2, ctx.duration - 0.05, 0.06) } }),
        L.text(line.text, { name: 'Frase', x: W / 2, y: H * 0.36 + s * 1.6 + big * 1.25 + line.size, size: line.size, weight: 500, color: p.color, lineHeight: 1.15,
          animate: textAnim.words({ delay: 1.1, stagger: 0.06 }) }),
      ],
    };
  },
  preview: { duration: 4.2 },
});

const signature = recipe({
  id: 'signature-end', name: 'Assinatura de fim', category: 'cena', tags: ['cena', 'assinatura', 'fim', 'marca', 'logo', 'endereço'], energy: 'calma',
  description: 'Fecho de marca: o nome entra com foco, uma linha fina se desenha, slogan e endereço aparecem e tudo segura parado.',
  target: 'scene',
  params: z.object({ brand: text('motionlabs', 'marca'), slogan: z.string().max(80).default('motion design por agentes').describe('slogan (pode ficar vazio)'),
    url: z.string().max(60).default('motionlabs.app').describe('endereço (pode ficar vazio)'), background: color(PALETTE.ink, 'fundo'), color: color(PALETTE.paper, 'texto'), accent: color(PALETTE.accent, 'linha') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    // the brand carries the end card: bigger in square/landscape frames, where H is the short side
    const size = Math.min(H * (H > W ? 0.09 : 0.15), fitSize(p.brand, 300, W * 0.78));
    const min = minText(ctx);
    const cy = H * 0.46;
    const lineW = W * 0.3;
    const layers: LayerSpec[] = [
      bg(ctx, p.background),
      L.text(p.brand, { name: 'Marca', x: W / 2, y: cy, size, weight: 800, color: p.color, effects: [fx.blur(0, { name: 'foco' })],
        keys: { 'effects.foco.radius': move(0.1, 0.8, 24, 0, E.out), opacity: move(0.1, 0.4, 0, 1, E.out), scale: [...move(0.1, 0.9, 1.08, 1, E.out), ...push(1, ctx.duration - 0.05, 0.04).slice(1)] } }),
      L.vector([v.lineDraw([[-lineW / 2, 0], [lineW / 2, 0]], { name: 'linha', width: 4, color: p.accent, at: 0.7, duration: 0.7, easing: E.inOut })], { name: 'Linha', x: W / 2, y: cy + size * 0.75 }),
    ];
    if (p.slogan.trim()) {
      const s = fitText(p.slogan, Math.max(min, Math.round(size * 0.36)), W * 0.86, min);
      layers.push(L.text(s.text, { name: 'Slogan', x: W / 2, y: cy + size * 0.75 + s.size * 1.4, size: s.size, weight: 500, color: p.color, lineHeight: 1.15,
        animate: textAnim.words({ delay: 1.05, stagger: 0.07 }) }));
    }
    if (p.url.trim())
      layers.push(L.text(p.url, { name: 'Endereço', x: W / 2, y: H * 0.86, size: Math.max(min, fitSize(p.url, min, W * 0.8)), weight: 600, color: p.accent,
        keys: { opacity: move(1.4, 0.5, 0, 1, E.out) } }));
    // the signature rides a slow push once it is in (a long brand shrinks: its own push alone is too small)
    return { placement: 'bottom', layers: [layers[0], ...pushGroup(layers.slice(1), { x: W / 2, y: cy, from: 1.5, to: ctx.duration - 0.05, name: 'Assinatura' })] };
  },
  preview: { duration: 3.4 },
});

const testimonial = recipe({
  id: 'testimonial-quote', name: 'Depoimento em destaque', category: 'cena', tags: ['cena', 'depoimento', 'citação', 'cliente', 'prova social'], energy: 'calma',
  description: 'Aspas gigantes aparecem, a frase do cliente entra palavra a palavra e o nome assina embaixo — depoimento em tela cheia.',
  target: 'scene',
  params: z.object({ quote: text('Fiz o lançamento inteiro numa tarde', 'depoimento (curto)'), author: text('Nome do Cliente, Cargo', 'autor'),
    background: color('#1E2C66', 'fundo'), color: color(PALETTE.paper, 'texto'), accent: color(PALETTE.gold, 'aspas') }),
  apply: (p, ctx) => {
    const W = ctx.width;
    const H = ctx.height;
    const min = minText(ctx);
    const q = fitText(p.quote, Math.round(Math.min(W, H) * 0.09), W * 0.84, min);
    const lines = q.text.split('\n').length;
    const qh = lines * q.size * 1.18;
    const cy = H * 0.46;
    const marks = Math.round(Math.min(W, H) * 0.32);
    return {
      placement: 'bottom',
      layers: [
        bg(ctx, p.background),
        L.text('“', { name: 'Aspas', x: W / 2, y: cy - qh / 2 - marks * 0.25, size: marks, weight: 800, color: p.accent, opacity: 0.9,
          keys: { scale: move(0, 0.6, 0.4, 1, E.soft), opacity: move(0, 0.3, 0, 0.9, E.out) } }),
        L.text(q.text, { name: 'Depoimento', x: W / 2, y: cy + qh * 0.1, size: q.size, weight: 700, color: p.color, lineHeight: 1.18, keys: { scale: push(1.4, ctx.duration - 0.05, 0.05) },
          // the quote starts right after the cut: after a wipe the card must not sit empty (transition-gap)
          animate: textAnim.words({ delay: 0.05, stagger: 0.07 }) }),
        L.text(`— ${p.author}`, { name: 'Autor', x: W / 2, y: cy + qh * 0.6 + min * 1.6, size: Math.max(min, fitSize(`— ${p.author}`, min, W * 0.84)), weight: 500, color: p.color,
          keys: { opacity: move(1.25, 0.5, 0, 0.85, E.out), y: move(1.25, 0.5, cy + qh * 0.6 + min * 1.6 + 20, cy + qh * 0.6 + min * 1.6, E.out) } }),
      ],
    };
  },
  preview: { duration: 4 },
});

export const SCENE2_RECIPES = [cameraPush, cameraWhip, cameraParallax, blinds, clockWipe, shapeMorph, doors, socialProof, signature, testimonial];
