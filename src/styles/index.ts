/**
 * The six ready-made styles (docs/AGENT_GUIDE.md → "Estilos prontos"). Data only, browser-safe. Built from the blind
 * evaluations: a display font with personality, a signature color used boldly (a whole scene in it), 2–3 recurring
 * brand details, a chart with a reference and a CTA that confirms without erasing the call.
 */
import { STYLE_IDS, type Style, type StyleId } from './types';

export * from './types';

const tech: Style = {
  id: 'tech-ousado', name: 'Tech ousado', use: 'SaaS, apps, IA, dev tools, fintech jovem — confiante, rápido, novo.',
  fonts: {
    display: { family: 'Unbounded', weight: 900, caps: false, tracking: -0.02 },
    support: { family: 'Inter', weight: 500, caps: false, tracking: 0 },
    label: { family: 'JetBrains Mono', weight: 700, caps: true, tracking: 0.08 },
  },
  palette: { background: '#0B0F1A', ink: '#F4F6FB', signature: '#B6FF3B', onSignature: '#0B0F1A', accent: '#7C5CFF', neutral: '#2A3142' },
  fullScene: ['hook', 'cta'],
  timing: { enter: 0.4, exit: 0.25, stagger: 0.03, land: 'expoOut', unit: 'letter', scene: [1.5, 2.5] },
  transitions: ['circle-cover', 'iris', 'zoom-through'],
  finish: [{ fn: 'texture.grain', blend: 'overlay', opacity: 1, params: { amount: 0.25 } }],
  details: [
    'micro-rótulos em mono, caixa alta ("V2.0 · BETA", "RESULTADO MÉDIO")',
    'faixa marquee com o nome do produto (ticker-band) cruzando 1–2 cenas',
    'grade de pontos sutil ao fundo (grid.dots, opacidade 0,15)',
    'cards escuros com borda de 1 px no neutro e raio 28',
  ],
  cta: { color: '#B6FF3B', text: '#0B0F1A', doneColor: '#7C5CFF', label: 'Teste grátis →' },
  chart: { color: '#2A3142', highlightColor: '#B6FF3B', trend: true, trendColor: '#7C5CFF', endColor: '#B6FF3B', endTextColor: '#0B0F1A', baselineColor: '#F4F6FB', textColor: '#F4F6FB', font: 'Unbounded' },
  never: {
    text: 'Inter ou Space Grotesk sozinhas como título (o "SaaS genérico"); mais de 2 golpes de glitch.',
    rules: [{ kind: 'display-font', fonts: ['Inter', 'Space Grotesk'], minSize: 120 }],
  },
};

const premium: Style = {
  id: 'premium-suave', name: 'Premium suave', use: 'Beleza, skincare, joias, hotelaria, gastronomia autoral, bem-estar — calmo, caro, respirado.',
  fonts: {
    display: { family: 'DM Serif Display', weight: 400, caps: false, tracking: -0.01 },
    support: { family: 'Inter', weight: 400, caps: false, tracking: 0, lineHeight: 1.4 },
    label: { family: 'Inter', weight: 500, caps: true, tracking: 0.12 },
  },
  palette: { background: '#F7F2EA', ink: '#2B2622', signature: '#24443A', onSignature: '#F7F2EA', accent: '#B08A5A', neutral: '#E9DDCB' },
  fullScene: ['closing'],
  timing: { enter: 0.8, exit: 0.4, stagger: 0.08, land: 'soft', unit: 'word', scene: [2.5, 3.5] },
  transitions: ['flood-contract', 'push', 'shape-morph'],
  finish: [
    { fn: 'texture.paper', blend: 'multiply', opacity: 0.35 },
    { fn: 'light.leaks', blend: 'screen', opacity: 0.18 },
    { fn: 'texture.grain', blend: 'soft-light', opacity: 1, params: { amount: 0.15 } },
  ],
  details: [
    'muito espaço vazio: o herói ocupa ⅓ do quadro',
    'filetes finos (1–2 px) em bronze emoldurando',
    'números e preços em serifa',
    'produto flutuando com sombra suave (product-hero)',
  ],
  cta: { color: '#24443A', text: '#F7F2EA', doneColor: '#B08A5A', label: 'Descubra a coleção' },
  chart: { color: '#E9DDCB', highlightColor: '#24443A', textColor: '#2B2622', baselineColor: '#B08A5A', endColor: '#24443A', endTextColor: '#F7F2EA', font: 'DM Serif Display' },
  never: {
    text: 'Caixa alta gritada, formas escuras pesadas, cara de promoção de varejo, glitch ou confete.',
    rules: [{ kind: 'procedural', fns: ['fx.glitch', 'particles.confetti', 'particles.burst'] }, { kind: 'effect', types: ['glitch'] }],
  },
};

const varejo: Style = {
  id: 'varejo-energetico', name: 'Varejo energético', use: 'Ofertas, delivery, Black Friday, lojas, promoções relâmpago — urgente, alegre, alto.',
  fonts: {
    display: { family: 'Anton', weight: 400, caps: true, tracking: 0.02 },
    support: { family: 'Inter', weight: 700, caps: false, tracking: 0 },
    label: { family: 'Inter', weight: 800, caps: true, tracking: 0.04 },
  },
  palette: { background: '#FFE14D', ink: '#111111', signature: '#FF3B30', onSignature: '#FFFFFF', accent: '#1E5BFF', neutral: '#FFFFFF' },
  fullScene: ['hook', 'cta'],
  timing: { enter: 0.25, exit: 0.15, stagger: 0.02, land: 'bouncy', unit: 'letter', scene: [1, 1.5] },
  transitions: ['stripes-cover', 'whip', 'bar-cover'],
  finish: [{ fn: 'texture.halftone-overlay', blend: 'multiply', opacity: 0.12 }],
  details: [
    'selo estourado com o preço (sticker-badge-spin), girado −8°',
    'faixa marquee "OFERTA · SÓ HOJE" (ticker-band)',
    'listras diagonais',
    'preço antigo riscado ao lado do novo (price-tag-drop)',
  ],
  cta: { color: '#FF3B30', text: '#FFFFFF', doneColor: '#1E5BFF', label: 'PEÇA JÁ' },
  chart: { color: '#111111', highlightColor: '#FF3B30', textColor: '#111111', baselineColor: '#111111', endColor: '#FF3B30', endTextColor: '#FFFFFF', font: 'Anton' },
  never: {
    text: 'Para marca premium ou suave; mais de 3 cores fortes; alternar a cor de fundo a cada cena.',
    rules: [{ kind: 'max-colors', count: 3 }],
  },
};

const editorial: Style = {
  id: 'editorial-elegante', name: 'Editorial elegante', use: 'Mídia, jornalismo, livros, moda, cultura, relatórios — inteligente, contrastado.',
  fonts: {
    display: { family: 'Playfair Display', weight: 900, caps: false, tracking: -0.02 },
    support: { family: 'DM Serif Display', weight: 400, caps: false, tracking: 0 },
    label: { family: 'Inter', weight: 600, caps: true, tracking: 0.14 },
  },
  palette: { background: '#111111', ink: '#F2EFE9', signature: '#C8102E', onSignature: '#F2EFE9', accent: '#D9CBB3', neutral: '#3A3A3A' },
  fullScene: ['hook', 'quote'],
  timing: { enter: 0.55, exit: 0.3, stagger: 0.12, land: 'expoOut', unit: 'line', scene: [2, 3] },
  transitions: ['blinds', 'bar-cover', 'match-cut'],
  finish: [{ fn: 'texture.grain', blend: 'overlay', opacity: 1, params: { amount: 0.2 } }],
  details: [
    'filetes horizontais finos e seções numeradas ("01 — O problema")',
    'aspas gigantes em serifa',
    'fotos em retângulos com faixas (letterbox) e legenda pequena',
  ],
  cta: { color: '#F2EFE9', text: '#111111', doneColor: '#C8102E', label: 'Leia a reportagem →' },
  chart: { color: '#3A3A3A', highlightColor: '#C8102E', textColor: '#F2EFE9', baselineColor: '#D9CBB3', endColor: '#C8102E', endTextColor: '#F2EFE9', font: 'Playfair Display' },
  never: {
    text: 'Cantos arredondados fofos, cores pastel, animação saltitante, confete.',
    rules: [{ kind: 'procedural', fns: ['particles.confetti'] }],
  },
};

const ludico: Style = {
  id: 'ludico-jovem', name: 'Lúdico jovem', use: 'Gen Z, jogos, educação divertida, bebidas, snacks, apps sociais — brincalhão, quente.',
  fonts: {
    display: { family: 'Unbounded', weight: 800, caps: false, tracking: -0.01 },
    support: { family: 'Inter', weight: 600, caps: false, tracking: 0 },
    label: { family: 'Inter', weight: 800, caps: false, tracking: 0.02 },
  },
  palette: { background: '#FFF4E0', ink: '#1D1B4C', signature: '#FF6FB5', onSignature: '#1D1B4C', accent: '#4CD3A5', accent2: '#FFC83D', neutral: '#FFFFFF' },
  fullScene: ['hook', 'cta'],
  timing: { enter: 0.5, exit: 0.25, stagger: 0.04, land: 'bouncy', unit: 'letter', scene: [1.5, 2] },
  transitions: ['circle-cover', 'shape-morph', 'iris'],
  finish: [{ fn: 'texture.grain', blend: 'soft-light', opacity: 1, params: { amount: 0.1 } }],
  details: [
    'stickers girados com contorno grosso',
    'rabiscos desenhando (v.path suave + lineDraw)',
    'formas shape.blob respirando atrás',
    'sombra deslocada sólida nos cards (8 px, na tinta)',
  ],
  cta: { color: '#FF6FB5', text: '#1D1B4C', doneColor: '#4CD3A5', label: 'bora jogar' },
  chart: { color: '#4CD3A5', highlightColor: '#FF6FB5', textColor: '#1D1B4C', baselineColor: '#1D1B4C', radius: 28, endColor: '#FFC83D', endTextColor: '#1D1B4C', font: 'Unbounded' },
  never: {
    text: 'CAIXA ALTA numa fonte arredondada (Unbounded) ou cinza corporativo; glitch.',
    rules: [{ kind: 'caps-font', fonts: ['Unbounded'] }, { kind: 'procedural', fns: ['fx.glitch'] }, { kind: 'effect', types: ['glitch'] }],
  },
};

const minimal: Style = {
  id: 'minimal-corporativo', name: 'Minimal corporativo', use: 'B2B, consultorias, bancos, saúde, RH, relatórios, institucional — claro, confiável, sóbrio.',
  fonts: {
    display: { family: 'Inter', weight: 800, caps: false, tracking: -0.02 },
    support: { family: 'Inter', weight: 400, caps: false, tracking: 0 },
    label: { family: 'JetBrains Mono', weight: 500, caps: true, tracking: 0.06 },
  },
  palette: { background: '#FFFFFF', ink: '#0F172A', signature: '#2563EB', onSignature: '#FFFFFF', accent: '#10B981', neutral: '#E2E8F0' },
  fullScene: ['cta'],
  timing: { enter: 0.4, exit: 0.3, stagger: 0.05, land: 'expoOut', unit: 'word', scene: [2, 2.5] },
  transitions: ['push', 'bar-cover', 'zoom-through'],
  finish: [],
  details: [
    'grade de linhas finas ao fundo (opacidade 0,08)',
    'passos numerados com barra de progresso',
    'ícones de linha no mesmo peso; cards brancos com sombra curta',
    'legenda mono "FONTE: RELATÓRIO 2026"',
  ],
  cta: { color: '#2563EB', text: '#FFFFFF', doneColor: '#10B981', label: 'Fale com um especialista' },
  chart: { color: '#E2E8F0', highlightColor: '#2563EB', textColor: '#0F172A', trend: true, trendColor: '#10B981', baselineColor: '#0F172A', endColor: '#10B981', endTextColor: '#FFFFFF', font: 'Inter' },
  never: {
    text: 'Mais de uma cor forte além da assinatura; efeitos de festa (glitch, light leaks, confete).',
    rules: [{ kind: 'procedural', fns: ['fx.glitch', 'light.leaks', 'particles.confetti'] }, { kind: 'effect', types: ['glitch'] }],
  },
};

export const STYLES: Record<StyleId, Style> = {
  'tech-ousado': tech,
  'premium-suave': premium,
  'varejo-energetico': varejo,
  'editorial-elegante': editorial,
  'ludico-jovem': ludico,
  'minimal-corporativo': minimal,
};

/** the style with this id, or undefined (ids: STYLE_IDS) */
export function getStyle(id: string | null | undefined): Style | undefined {
  return id && (STYLE_IDS as readonly string[]).includes(id) ? STYLES[id as StyleId] : undefined;
}
