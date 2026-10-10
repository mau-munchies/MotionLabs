/**
 * Recipes that place a built-in COMPONENT: the component brings the animation; the recipe exposes its params
 * (derived from the component's own spec, so ranges and defaults always match) plus placement on the frame.
 */
import { z } from 'zod';
import { BUILTIN_COMPONENTS } from '../../components/library';
import type { ParamSpec } from '../../model/schema';
import { resolveParams } from '../../procedural/runtime';
import { layer as L } from '../../sdk';
import { E, move, num, push } from '../helpers';
import { RecipeRefusal, recipe, type Category, type Energy, type RecipeContext } from '../types';

/** zod field for a component param spec (same default and range). */
function fieldOf(s: ParamSpec): z.ZodType {
  const d = s.label ?? '';
  switch (s.type) {
    case 'number': {
      let f = z.number();
      if (s.min !== undefined) f = f.min(s.min);
      if (s.max !== undefined) f = f.max(s.max);
      return f.default(s.default).describe(d);
    }
    case 'color':
      return z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'cor hex (#RRGGBB)').default(s.default).describe(d);
    case 'string':
      return z.string().max(400).default(s.default).describe(d);
    case 'boolean':
      return z.boolean().default(s.default).describe(d);
    case 'enum':
      return z.enum(s.options as [string, ...string[]]).default(s.default).describe(d);
    case 'numbers':
      return z.array(z.number()).max(400).default(s.default).describe(d);
    case 'colors':
      return z.array(z.string().regex(/^#[0-9a-fA-F]{3,8}$/)).max(24).default(s.default).describe(d);
    case 'asset':
      return z.string().default(s.default).describe(`${d} (id de asset; "" = nenhum)`);
    case 'comp':
      return z.string().default(s.default).describe(`${d} (id de composição do projeto; "" = nenhuma)`);
  }
}

function componentRecipe(o: {
  id: string; ref: string; name: string; category: Category; tags: string[]; energy: Energy; description: string;
  /** default vertical position (fraction of the height) and size (fraction of the frame the component may use) */
  y?: number; size?: number;
  /** components that point at something (cursor tours): draw a simple interface mock-up under them by default */
  mockup?: boolean;
  /**
   * a component param that holds the end state (the countdown's `hold`): without `length` the instance spans the whole
   * scene with it switched on, so the piece keeps its own pace and its last state stays until the layer ends
   */
  hold?: string;
  /**
   * "Reels scale" (tall frames only): the component's own text sizes (px at scale 1) and widths, so a 9:16 instance
   * grows until the main text reads ≥ 58 px and the secondary ≥ 44 px on screen (and a hero piece takes ≥ 60% of the
   * width) without leaving the frame; what scaling cannot give, `textScale` does (components that reflow their text)
   */
  reels?: { main?: number; secondary?: number; hero?: number; heroShare?: number; span?: number; textScale?: boolean };
  /** default size in tall frames (instead of `size`) */
  tallSize?: number;
  /** a pointer param ('auto' | 'arrow' | 'touch' …): 'auto' becomes a touch in tall frames (9:16, 4:5), an arrow otherwise */
  pointer?: string;
  /** params that depend on the frame (an 'auto' value resolved for it), changed in place before the build */
  adapt?: (params: Record<string, unknown>, ctx: RecipeContext) => void;
  /** the shortest instance (s) that still reads, for these params: a shorter `length` grows to it (with a note) */
  minLength?: (params: Record<string, unknown>) => number;
  /** the component draws its piece on its first frame (no short fade on the instance) */
  fromFirstFrame?: boolean;
}) {
  const mod = BUILTIN_COMPONENTS[o.ref];
  if (!mod) throw new Error(`catálogo: componente embutido inexistente ${o.ref}`);
  const shape: Record<string, z.ZodType> = {};
  for (const [k, s] of Object.entries(mod.params)) shape[k] = fieldOf(s);
  for (const own of ['posX', 'posY', 'fit', 'length']) if (own in mod.params) throw new Error(`catálogo: parâmetro ${own} de ${o.ref} colide com o posicionamento da receita`);
  shape.posX = num(0.5, 0, 1, 'posição horizontal (fração da largura)');
  shape.posY = num(o.y ?? 0.5, 0, 1, 'posição vertical (fração da altura)');
  const fitDefault = o.size ?? 0.95;
  shape.fit = num(fitDefault, 0.2, 1, `tamanho máximo (fração do quadro)${o.tallSize ? `; no 9:16 o padrão é ${o.tallSize}` : ''}`);
  shape.length = z.number().min(0.5).max(60).optional().describe(`duração (s; padrão ${mod.duration} s — esticar só alonga o meio${o.minLength ? '; abaixo do mínimo de leitura (~0,6 s por número + 0,5 s da palavra final) sobe para ele' : ''})`);
  if (o.mockup) shape.mockup = z.boolean().default(true).describe('desenhar uma tela de exemplo embaixo (desligue quando houver um print/vídeo da interface)');
  const keys = Object.keys(mod.params);
  return recipe({
    id: o.id, name: o.name, category: o.category, tags: [...o.tags, 'componente'], energy: o.energy, description: o.description,
    target: 'scene',
    params: z.object(shape),
    apply: (p, ctx) => {
      const v = p as Record<string, unknown> & { posX: number; posY: number; fit: number; length?: number; mockup?: boolean };
      const tall = ctx.height > ctx.width;
      const fit = tall && o.tallSize && v.fit === fitDefault ? o.tallSize : v.fit;
      // a `fit` you give may enlarge the component past its native size; the default never does
      let k = Math.min(v.fit !== fitDefault ? Infinity : 1, (ctx.width * fit) / mod.width, (ctx.height * fit) / mod.height);
      const params = Object.fromEntries(keys.map((key) => [key, v[key]]));
      // the component's own checks (values a type alone cannot judge), refused before anything is built
      const bad = mod.check?.(params) ?? [];
      if (bad.length) throw new RecipeRefusal(bad.map((b) => `${b.name}: ${b.message}`).join('; '));
      // Reels scale: in a tall frame, grow until the text reads and the hero fills; the rest goes to textScale
      if (tall && o.reels && v.fit === fitDefault) {
        const r = o.reels;
        const need = Math.max(k, r.main ? 58 / r.main : 0, r.secondary ? 44 / r.secondary : 0, r.hero ? ((r.heroShare ?? 0.6) * ctx.width) / r.hero : 0);
        const room = Math.min((0.92 * ctx.width) / (r.span ?? mod.width), (0.95 * ctx.height) / mod.height);
        const kk = Math.max(k, Math.min(need, room));
        if (r.textScale && params.textScale === 1 && need > kk + 1e-6) params.textScale = Math.round((need / kk) * 100) / 100;
        k = kk;
      }
      // mobile frames get a fingertip, not a desktop mouse arrow (unless one is asked for)
      if (o.pointer && params[o.pointer] === 'auto') params[o.pointer] = ctx.height >= ctx.width * 1.2 ? 'touch' : 'arrow';
      o.adapt?.(params, ctx);
      // a `length` too short to read (QA round 3: a 3-2-1 in 2.2 s, the "3" barely showed) grows to the minimum
      const least = o.minLength?.(params);
      const notes: string[] = [];
      if (least !== undefined && v.length !== undefined && v.length < least - 1e-6) {
        notes.push(`length ${v.length} s é curto demais para ler ${o.name.toLowerCase()} com estes parâmetros: usei ${least.toFixed(1)} s (~0,6 s por número + 0,5 s da palavra final); para menos, reduza "from"`);
        v.length = least;
      }
      // the canvas may grow with the params (text reflowing taller): keep it inside the frame
      const size = mod.size?.(resolveParams(mod.params, params)) ?? mod;
      k = Math.min(k, (0.95 * ctx.height) / size.height);
      const cx = ctx.width * v.posX;
      const cy = ctx.height * v.posY;
      const bw = size.width * k;
      const bh = size.height * k;
      // a light app screen: window, top bar, sidebar, cards — something for the cursor to visit
      const mock = v.mockup
        ? [
          L.rect({ name: 'Tela · janela', x: cx, y: cy, width: bw * 0.96, height: bh * 0.96, radius: Math.round(bw * 0.03), color: '#F4F5F8' }),
          L.rect({ name: 'Tela · barra', x: cx, y: cy - bh * 0.42, width: bw * 0.96, height: bh * 0.08, color: '#E3E6EE' }),
          L.rect({ name: 'Tela · menu', x: cx - bw * 0.36, y: cy + bh * 0.04, width: bw * 0.2, height: bh * 0.8, color: '#E9EBF1' }),
          ...[0, 1, 2].map((i) => L.rect({ name: `Tela · card ${i + 1}`, x: cx + bw * 0.12, y: cy - bh * 0.22 + i * bh * 0.24, width: bw * 0.6, height: bh * 0.18, radius: Math.round(bw * 0.015), color: i === 1 ? '#C9D6F5' : '#FFFFFF' })),
        ]
        : [];
      // instance length: `length`, else the whole scene for a piece that holds its end (a countdown), else the component's
      if (o.hold && v.length === undefined) params[o.hold] = true;
      const dur = v.length ?? (o.hold ? ctx.duration : Math.min(mod.duration, ctx.duration));
      return {
        layers: [...mock, L.component(o.ref, {
          name: o.name, x: cx, y: cy, width: bw, height: bh, params,
          duration: dur,
          // a short fade covers the frame where the component has not drawn anything yet; a whole-scene card keeps
          // a slow push once its entrance is over (pacing: a settled card is a hold — wave 4)
          keys: { ...(o.fromFirstFrame ? {} : { opacity: move(0, 0.12, 0, 1, E.out) }), ...(o.category === 'cena' ? { scale: push(mod.protectIn, dur - 0.05, 0.04) } : {}) },
        })],
        ...(notes.length ? { notes: notes.join('; ') } : {}),
      };
    },
    preview: { duration: Math.min(mod.duration + 0.8, 7) },
  });
}

export const COMPONENT_RECIPES = [
  componentRecipe({ id: 'cta-button-click', ref: 'cta-button', name: 'Botão de compra clicado', category: 'ui', tags: ['cta', 'botão', 'clique', 'compra', 'cursor'], energy: 'média',
    description: 'Botão de ação entra, o cursor clica e um selo ✓ confirma com a chamada ainda legível — o fechamento de um anúncio.', y: 0.62, reels: { main: 56, span: 760 }, pointer: 'pointer' }),
  componentRecipe({ id: 'lower-third-credit', ref: 'lower-third', name: 'Crédito (lower third)', category: 'texto', tags: ['crédito', 'nome', 'entrevista', 'lower third'], energy: 'calma',
    description: 'Nome e cargo entram com barra de destaque e máscara, e saem para o lado — entrevistas, depoimentos, apresentadores.', y: 0.78 }),
  componentRecipe({ id: 'stat-ring-counter', ref: 'stat-counter', name: 'Número com anel', category: 'dados', tags: ['número', 'anel', 'porcentagem', 'métrica', 'prova social'], energy: 'média',
    description: 'Um número conta até o valor dentro de um anel que preenche até a porcentagem, com legenda — métrica de destaque.', size: 0.8, reels: { main: 120, secondary: 40, hero: 474, span: 600 } }),
  componentRecipe({ id: 'ios-notification-card', ref: 'ios-notification', name: 'Notificação de celular', category: 'ui', tags: ['notificação', 'celular', 'app', 'push', 'mensagem', 'anúncio mobile'], energy: 'calma',
    description: 'Uma notificação estilo celular desce do topo com ícone, título e mensagem — "seu pedido chegou", lembretes.', y: 0.15, reels: { main: 40, secondary: 30, span: 1000, textScale: true } }),
  componentRecipe({ id: 'sticker-badge-spin', ref: 'sticker-badge', name: 'Selo recortado girando', category: 'enfase', tags: ['selo', 'sticker', 'novo', 'promoção', 'girar'], energy: 'intensa',
    description: 'Selo de borda recortada nasce com mola e gira devagar — "NOVO", "-30%", "edição limitada".', y: 0.3, size: 0.5 }),
  componentRecipe({ id: 'price-tag-drop', ref: 'price-tag', name: 'Preço com desconto', category: 'ui', tags: ['preço', 'desconto', 'oferta', 'promoção', 'varejo'], energy: 'média',
    description: 'O preço antigo é riscado, o novo cai no lugar e a etiqueta de desconto estala — ofertas e varejo.', y: 0.55, size: 0.85 }),
  componentRecipe({ id: 'phone-in-hand', ref: 'phone-hand', name: 'Celular na mão', category: 'ui', tags: ['celular', 'mão', 'mockup', 'app', 'tela', 'ugc', 'anúncio mobile'], energy: 'calma',
    description: 'O celular com a tela do app segurado por uma mão (direita ou esquerda; cor da pele e da manga) — demo de app com cara de gente usando.', size: 1 }),
  componentRecipe({ id: 'phone-mockup', ref: 'phone-frame', name: 'Celular com a tela do app', category: 'ui', tags: ['celular', 'mockup', 'app', 'tela', 'produto', 'anúncio mobile'], energy: 'calma',
    description: 'Um celular entra inclinado e flutua mostrando a tela do app (passe o print em "screen") — apresentação de app.', size: 0.8, tallSize: 1 }),
  componentRecipe({ id: 'before-after-slider', ref: 'before-after', name: 'Antes e depois', category: 'ui', tags: ['antes e depois', 'comparação', 'divisor', 'resultado'], energy: 'média',
    description: 'Um divisor desliza revelando o "depois" sobre o "antes" (passe as duas imagens) — resultados, reformas, edição.', size: 0.85, reels: { main: 44, span: 1000, textScale: true } }),
  componentRecipe({ id: 'logo-sting-end', ref: 'logo-sting', name: 'Assinatura de logo com faíscas', category: 'logo', tags: ['logo', 'assinatura', 'final', 'faíscas', 'marca'], energy: 'média',
    description: 'O logo (ou o nome) nasce num disco com faíscas e a frase entra embaixo — assinatura de fim de vídeo.', size: 0.85 }),
  componentRecipe({ id: 'review-card-proof', ref: 'review-card', name: 'Card de depoimento', category: 'cena', tags: ['depoimento', 'avaliação', 'estrelas', 'prova social', 'cliente'], energy: 'calma',
    description: 'Card com estrelas que acendem uma a uma, o depoimento e o autor — prova social em um quadro.', size: 0.9, reels: { main: 44, secondary: 30, span: 920, textScale: true } }),
  componentRecipe({ id: 'captions-styled', ref: 'captions', name: 'Legendas estilizadas', category: 'texto', tags: ['legenda', 'fala', 'karaokê', 'reels', 'acessibilidade'], energy: 'média',
    description: 'Legendas por página com estilos (karaokê, pop, caixa, máquina de escrever) — reels falados e tutoriais.', y: 0.75 }),
  componentRecipe({ id: 'ticker-band', ref: 'ticker', name: 'Faixa rolante', category: 'enfase', tags: ['faixa', 'marquee', 'promoção', 'ticker', 'loop'], energy: 'média',
    description: 'Uma faixa inclinada com texto e separadores rolando sem parar — frete grátis, promoção, chamada repetida.', y: 0.82 }),
  componentRecipe({ id: 'countdown-launch', ref: 'countdown', name: 'Contagem regressiva', category: 'dados', tags: ['contagem', 'lançamento', 'tempo', 'evento', 'urgência', 'anúncio mobile'], energy: 'intensa',
    description: 'Contagem regressiva: para um LANÇAMENTO, o relógio (dias, horas, min, seg) com "FALTAM 3 DIAS" (+ a data, se vier) embaixo (mode: "clock" — o padrão quando há data ou o rótulo fala em lançamento; sem `date` a linha diz só "FALTAM N DIAS", passe date: "24/10" quando o briefing tiver a data); para algo que começa agora (ao vivo, evento), números descem num anel que se esvazia até a palavra final, um por segundo. Relógio, anel e palavra final respiram em loop até o último quadro; no 9:16 ocupa ~90% da largura.', size: 0.7,
    hold: 'hold',
    reels: { hero: 800, heroShare: 0.9, span: 800 },
    // the first number is on the layer's first frame (QA round 3: the ring was empty ~0.3 s after the cut)
    fromFirstFrame: true,
    // 9:16: the label above the ring (inside it, it sat on the ring's stroke — QA round 3)
    adapt: (q, ctx) => {
      // a launch is a date, not a 3-2-1 (QA round 3: "genérica, sem data"): the clock when there is a date or the label
      // speaks of a launch; numbers otherwise
      if (q.mode === 'auto') q.mode = String(q.date ?? '').trim() || /lan[cç]|estreia|chega|dispon[ií]v|abre|em breve/i.test(String(q.label ?? '')) ? 'clock' : 'numbers';
      if (q.labelPos === 'auto') q.labelPos = ctx.height > ctx.width ? 'above' : 'inside';
    },
    // ~0.6 s per number (or clock tick) to read it, and half a second for the final word
    minLength: (q) => Math.round(10 * (0.6 * Math.round(Number(q.from) || 5) + (String(q.go ?? '').trim() ? 0.5 : 0))) / 10 }),
  componentRecipe({ id: 'comparison-columns', ref: 'comparison', name: 'Comparação em colunas', category: 'cena', tags: ['comparação', 'versus', 'antes', 'vantagens', 'lista'], energy: 'média',
    description: 'Duas colunas ("do jeito antigo" × "com o produto") com itens que entram em cascata — vantagens lado a lado.', size: 0.9, reels: { main: 46, secondary: 38, span: 1000, textScale: true } }),
  componentRecipe({ id: 'timeline-steps', ref: 'timeline', name: 'Linha do tempo', category: 'dados', tags: ['etapas', 'processo', 'pedido', 'roadmap', 'linha do tempo'], energy: 'calma',
    description: 'Etapas ligadas por uma linha que se desenha até a atual — rastreio de pedido, processo, roadmap.', size: 0.9, reels: { main: 54, secondary: 36, span: 780 } }),
  componentRecipe({ id: 'progress-goal', ref: 'progress-bar', name: 'Barra de meta', category: 'dados', tags: ['progresso', 'meta', 'campanha', 'porcentagem', 'barra'], energy: 'calma',
    description: 'Uma barra com gradiente enche até a porcentagem com o rótulo e o número — metas, campanhas, carregamento.', y: 0.55, reels: { main: 44, span: 960, textScale: true } }),
  componentRecipe({ id: 'loader-spinner', ref: 'loader', name: 'Carregando', category: 'ui', tags: ['carregando', 'loading', 'espera', 'anel', 'app'], energy: 'calma',
    description: 'Indicador de carregamento (anel, pontos ou barra) com legenda — estados de espera em demos de app.', size: 0.55, reels: { main: 44, hero: 242, heroShare: 0.45, span: 460 } }),
  componentRecipe({ id: 'demo-cursor-tour', ref: 'demo-cursor', name: 'Tour do cursor', category: 'ui', tags: ['cursor', 'demo', 'tour', 'clique', 'saas'], energy: 'média',
    description: 'Um cursor passeia pelas paradas que você define, clicando em cada uma — tour de interface (traz uma tela de exemplo; desligue mockup e ponha o print/vídeo embaixo).', size: 1, mockup: true, pointer: 'style' }),
];
