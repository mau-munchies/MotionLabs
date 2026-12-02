/**
 * Automatic critic (`motionlabs review` / MCP project_review): estimates the 9 criteria a blind motion-design reviewer
 * scores (comparative test, waves 1–4) from what can be read in the project and the lint — no rendering — and points to
 * the concrete fix of the weakest ones. Then it asks the agent 9 yes/no questions to answer while looking at the sheet.
 * Rubric and weights: docs/_rascunho-critico.md. Base 8 per criterion; strong signal −1.5, weak −0.5; floor 5; +0.5 per
 * verifiable "nível 9" bonus (at most +1 per criterion, cap 9).
 * Calibration against the blind reviews (v1/v1.1/v1.1b, 6 videos, 2 reviewers each, 6.75–8.35): the critic cannot see
 * the frames, so it does not try to fit the number; it gates it. With any strong signal left the estimate stops at 8.4,
 * and it never goes past 8.0 (LINT_CEILING): in the second v1.1 round it said 8.7/8.6 for videos the reviewers gave
 * 8.0/7.0 (defects only the eye catches). `ready` = no warning and no strong signal → go check the frames.
 */
import type { Layer, Project } from '../model/schema';
import type { LintIssue } from './lint';

export type CriterionId = 'hook' | 'hero' | 'features' | 'metric' | 'transitions' | 'cta' | 'identity' | 'polish' | 'brief';

export const CRITERIA: { id: CriterionId; label: string; question: string }[] = [
  { id: 'hook', label: 'Gancho (0–2 s)', question: 'No quadro 0 já existe algo que não é fundo? Em 0,8 s dá para ler a frase principal sem esforço?' },
  { id: 'hero', label: 'Cena do produto/herói', question: 'O produto está inteiro e respirando, ou cortado na borda? Texto e produto dividem o quadro?' },
  { id: 'features', label: 'Benefícios/features', question: 'Tapando o texto, os quadros de benefício parecem da mesma família ou slides diferentes?' },
  { id: 'metric', label: 'Métrica/gráfico', question: 'Um espectador entende "antes → depois" sem ler a legenda?' },
  { id: 'transitions', label: 'Transições', question: 'Cada transição nasce de algo da cena anterior? Alguma deixa um quadro de cor lisa?' },
  { id: 'cta', label: 'CTA', question: 'No ÚLTIMO quadro, a chamada e a marca estão legíveis? O clique tem peso?' },
  { id: 'identity', label: 'Identidade visual', question: 'Cortando um quadro qualquer, dá para reconhecer a marca (fonte, cor, detalhe)?' },
  { id: 'polish', label: 'Acabamento', question: 'Algo parece "padrão de ferramenta" (sombra genérica, movimento linear, cor fora da paleta)?' },
  { id: 'brief', label: 'Aderência ao briefing', question: 'Cada exigência do briefing aparece, na ordem e no tom pedido?' },
];

export interface CriticSignal {
  criterion: CriterionId;
  strong: boolean;
  /** what was seen */
  message: string;
  /** the concrete fix (recipe / param / lint rule) */
  fix: string;
}

export interface Critique {
  /** score null = the video does not have that part (no chart, no feature list): left out of the mean (QA P3-70) */
  criteria: { id: CriterionId; label: string; score: number | null; signals: CriticSignal[]; bonus: string[]; question: string }[];
  /** mean of the 9 (like the reviewer), at most LINT_CEILING: above it only a look at the frames can tell */
  estimate: number;
  /** what the lint can check is clean (no warning, no strong signal): the visual check is what is left */
  ready: boolean;
  /** the 3 weakest criteria (score asc), with their first fix */
  weakest: { id: CriterionId; label: string; score: number; fix: string }[];
  /** the same findings as a to-do list: P0 blocks, P1 improves, P2 polish (the score above does not change) */
  priorities: PriorityItem[];
}

export type Priority = 'P0' | 'P1' | 'P2';
export interface PriorityItem {
  level: Priority;
  /** the lint rule, or the criterion id when the finding is an aggregate signal */
  source: string;
  time?: number;
  message: string;
  fix: string;
}

/** info-level rules that are polish (P2); any other info does not enter the list */
const POLISH_RULES = new Set(['dead-zone', 'tween-pace', 'stagger-irregular', 'offscreen-most', 'text-scale', 'crossfade-only', 'off-style']);
/** warnings that block like an error: a spec number missed, a frame that is the same as the last */
const BLOCKING_WARN = new Set(['motion-spec', 'uniform-frame']);
const LEVEL_ORDER: Record<Priority, number> = { P0: 0, P1: 1, P2: 2 };

/** P0/P1/P2 from the lint issues and the critic's signals: no repeat by level + fix, P0 → P2 and by time inside a level */
function prioritize(issues: LintIssue[], signals: CriticSignal[]): PriorityItem[] {
  const items: PriorityItem[] = [];
  for (const i of issues) {
    const level: Priority | null = i.severity === 'error' || (i.severity === 'warn' && BLOCKING_WARN.has(i.rule)) ? 'P0'
      : i.severity === 'warn' ? 'P1' : POLISH_RULES.has(i.rule) ? 'P2' : null;
    if (level) items.push({ level, source: i.rule, time: i.time, message: i.message, fix: i.fix });
  }
  for (const s of signals) {
    const level: Priority = s.strong ? 'P0' : 'P1';
    const same = items.find((x) => x.fix === s.fix && x.level !== 'P2');
    // a signal born from an issue only raises that issue's level; the aggregate ones (no issue behind) enter on their own
    if (same) { if (LEVEL_ORDER[level] < LEVEL_ORDER[same.level]) same.level = level; continue; }
    items.push({ level, source: s.criterion, message: s.message, fix: s.fix });
  }
  // sorted first, so the copy kept for a repeated level + fix is the earliest in time
  const seen = new Set<string>();
  return items
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (a.time ?? Infinity) - (b.time ?? Infinity))
    .filter((x) => { const k = `${x.level}|${x.fix}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const GENERIC_DISPLAY = new Set(['inter', 'space grotesk', 'arial', 'helvetica', 'roboto', 'sans-serif', 'system-ui']);
const CTA_WORDS = /\b(baixe|baixar|comece|come[cç]ar|pe[cç]a|compre|comprar|teste|testar|assine|garanta|experimente|cadastre|inscreva|reserve|acesse|saiba|instale|entre|entrar|participe|quero|confira|descubra|ganhe|agende|fale|chame|download|get|start|try|buy|join|sign up)\b/i;
const BRAND_PROCEDURALS = /^(grid\.|texture\.|pattern\.|light\.|particles\.)/;
const COVER_RE = /transi|cobertura|wipe|cortina|circle|iris|flood|stripes|swipe/i;

/**
 * Lint rules that map to a criterion the blind reviewers cut points for (v1.1): text cut or truncated inside an html
 * layer, an ending that stands still for seconds, text caught mid-scramble, a product too small in its scene, a persona
 * renamed between scenes. (The near-empty frame after a cut is transition-gap, mapped above.)
 */
const DEFECT_RULES: Record<string, [CriterionId, boolean]> = {
  'html-overflow': ['hero', true],
  'static-ending': ['cta', true],
  'text-effect-long': ['polish', true],
  'small-product': ['hero', true],
  'name-mismatch': ['brief', true],
  'tap-off-center': ['polish', true],
  // blind round v1.1b: hook still after 0.5 s, a "+0"/"0" counter on screen, a countdown frozen at the end, text behind a
  // see-through banner
  'hook-static': ['hook', true],
  'counter-zero': ['metric', true],
  'frozen-countdown': ['cta', true],
  'overlay-translucent': ['polish', true],
  // a transition cover born on top of text/cards that stay on screen reads as a hole (v1.1b)
  'cover-origin': ['transitions', true],
  // blind round v1.1c: button bursting the frame on overshoot, labels on labels, text-over-text crossfades, bars vs counter
  'overshoot-frame': ['cta', true],
  'text-collision': ['polish', true],
  'text-crossfade': ['transitions', true],
  // v1.3: a poor frame after a dive/cover is the same cost as the gap; glued labels may be a tight design on purpose
  'thin-after-cover': ['transitions', true],
  'text-touching': ['polish', false],
  'chart-sync': ['metric', true],
  // a ticker bleeding off the edge or a hand coming from below is on purpose: the reviewers never cut for it
  'out-of-frame': ['hero', false],
  'text-in-corner': ['polish', false],
};
/** info-level rules that still cost (the persona rename was cited by both reviewers, but lint cannot be sure) */
const INFO_DEFECTS = new Set(['name-mismatch']);
/** info-level rules that cost a little: a title revealed letter by letter (words caught half-written in a frame) */
const WEAK_INFO = new Set(['text-effect-long']);

/** the most the critic claims without seeing the frames (blind round v1.1b: 8.7/8.6 here were 8.0/7.0 for reviewers) */
export const LINT_CEILING = 8;

const lower = (s: unknown) => String(s ?? '').replace(/["']/g, '').trim().toLowerCase();
const hexRgb = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** every layer of the project (scenes and comps), with its scene start and container */
function allLayers(project: Project): { layer: Layer; start: number; sceneIndex: number }[] {
  const out: { layer: Layer; start: number; sceneIndex: number }[] = [];
  project.scenes.forEach((sc, si) => sc.layers.forEach((l) => out.push({ layer: l, start: sc.start + l.start, sceneIndex: si })));
  for (const c of project.comps ?? []) for (const l of c.layers) out.push({ layer: l, start: NaN, sceneIndex: -1 });
  return out;
}

const props = (l: Layer) => (l as unknown as { props: Record<string, unknown> }).props ?? {};

/** layer time when its opacity first reaches 0.5 (0 when it starts visible) */
function visibleFrom(l: Layer): number {
  const ks = (l.keyframes?.opacity ?? []) as { time: number; value: unknown }[];
  if (!ks.length) return num(l.opacity, 1) >= 0.5 ? 0 : Infinity;
  if (Number(ks[0].value) >= 0.5) return 0;
  const k = ks.find((x) => Number(x.value) >= 0.5);
  return k ? k.time : Infinity;
}
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** a colour that counts for the palette: saturated enough (greys, creams and near-blacks are neutrals) */
function chroma([r, g, b]: [number, number, number]): number {
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}
function hue([r, g, b]: [number, number, number]): number {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}

export function critique(project: Project, issues: LintIssue[]): Critique {
  const { width: W, height: H, durationSec: D } = project.settings;
  const signals: CriticSignal[] = [];
  const add = (criterion: CriterionId, strong: boolean, message: string, fix: string) => signals.push({ criterion, strong, message, fix });
  const has = (rule: string) => issues.filter((i) => i.rule === rule && (i.severity !== 'info' || INFO_DEFECTS.has(rule)));
  const layers = allLayers(project);
  const texts = layers.filter((x) => x.layer.type === 'text');

  // ---------- lint-derived ----------
  for (const i of has('empty-frame')) add((i.time ?? 9) < 2 ? 'hook' : 'transitions', true, `quadro quase vazio em ${i.time?.toFixed(2)} s`, i.fix);
  for (const i of has('transition-gap')) add('transitions', true, `lacuna depois da transição em ${i.time?.toFixed(2)} s`, i.fix);
  for (const i of [...has('pacing'), ...has('long-hold')]) add('polish', true, i.message, i.fix);
  for (const i of has('final-hold')) add('cta', false, i.message, i.fix);
  // v1.1: what cost points in the blind revalidation
  for (const i of has('final-frame-fade')) add('cta', true, i.message, i.fix);
  for (const i of has('hook-missing')) add('brief', true, i.message, i.fix);
  for (const i of has('number-mismatch')) add('metric', true, i.message, i.fix);
  for (const i of has('cursor-on-phone')) add('polish', true, i.message, i.fix);
  if (has('simultaneous-start').length) add('features', false, `${has('simultaneous-start').length}× várias camadas começando juntas (sem hierarquia de entrada)`, 'stagger 0,06–0,15 s entre peças; veja "Troca de estado" em Receitas');
  if (has('crossfade-only').length) add('transitions', true, 'só dissolves entre cenas', 'use uma família de transição (catálogo: circle/iris/zoom-through-screen/wipe)');
  const slow = [...has('contrast'), ...has('reading-time')];
  if (slow.length) add('polish', false, `${slow.length} textos sem contraste ou sem tempo de leitura`, 'corrija contrast / reading-time: mensagem que não dá para ler não conta como entregue');
  const tiny = has('tiny-text');
  if (tiny.length >= 4) add('polish', false, `${tiny.length} textos pequenos (muitos podem ser UI de mockup)`, 'mensagem importante ≥ 58 px na tela; UI de mockup pode ficar pequena, mas repita a mensagem fora, grande');
  if (has('linear-motion').length + has('overshoot').length >= 2) add('polish', false, 'movimentos lineares ou molas exageradas', 'expoOut nas entradas, expoIn nas saídas; damping maior nas molas');
  for (const i of has('text-out-of-frame')) add('hero', false, i.message, i.fix);
  // rules the reviewers saw as visible defects (blind v1/v1.1): rule → criterion, strong
  for (const [rule, [criterion, strong]] of Object.entries(DEFECT_RULES)) for (const i of has(rule)) add(criterion, strong, i.message, i.fix);
  for (const i of issues) if (i.severity === 'info' && WEAK_INFO.has(i.rule)) add('polish', false, i.message, i.fix);

  // ---------- hook: first big text readable by 0.8 s ----------
  const bigFirst = texts
    .filter((x) => x.sceneIndex === 0 && Number(props(x.layer).fontSize ?? 0) >= 0.04 * H)
    .map((x) => x.start + visibleFrom(x.layer));
  if (texts.some((x) => x.sceneIndex === 0) && (!bigFirst.length || Math.min(...bigFirst) > 0.8))
    add('hook', true, bigFirst.length ? `o título do gancho só entra em ${Math.min(...bigFirst).toFixed(2)} s` : 'o gancho não tem título grande (≥ 4% da altura)', 'herói/título já entrando no frame 0 e legível até ~0,6–0,8 s, ocupando 60–80% da largura');

  // ---------- identity: fonts, palette, brand details ----------
  const sized = texts.map((x) => ({ fam: lower(props(x.layer).fontFamily || 'Inter'), size: Number(props(x.layer).fontSize ?? 0) }));
  const families = new Set(sized.map((s) => s.fam));
  const display = sized.sort((a, b) => b.size - a.size)[0]?.fam;
  if (display && GENERIC_DISPLAY.has(display))
    add('identity', true, `fonte display genérica (${display})`, 'título em fonte com personalidade (Unbounded, Archivo Black, Anton, DM Serif…); Inter só no apoio');
  if (families.size > 3) add('identity', false, `${families.size} famílias de fonte`, 'no máximo 2 (display + apoio) e 1 mono para micro-rótulos');
  const colors: [number, number, number][] = [];
  for (const { layer } of layers) {
    const c = props(layer).color;
    const rgb = typeof c === 'string' ? hexRgb(c) : null;
    if (!rgb || chroma(rgb) < 0.18) continue;
    if (!colors.some((k) => Math.min(Math.abs(hue(k) - hue(rgb)), 360 - Math.abs(hue(k) - hue(rgb))) < 22)) colors.push(rgb);
  }
  if (colors.length > 4) add('identity', false, `paleta com ${colors.length} famílias de cor (fora neutros)`, '2 cores + 1 de destaque (+ neutros); a assinatura em cenas inteiras no gancho ou no CTA');
  const brandDetail = layers.some(({ layer }) =>
    (layer.type === 'text' && /mono/.test(lower(props(layer).fontFamily))) ||
    (layer.type === 'procedural' && BRAND_PROCEDURALS.test(String(props(layer).fn ?? ''))) ||
    (layer.type === 'component' && /ticker|marquee/.test(String(props(layer).ref ?? ''))));
  if (!brandDetail) add('identity', false, 'nenhum detalhe de marca recorrente', 'micro-rótulos em mono, faixa ticker com o nome, grade/textura de fundo, um formato de card repetido');

  // ---------- features: background per scene ("slide deck") ----------
  const bgOf = (si: number) => {
    const full = project.scenes[si].layers.find((l) => l.type === 'shape' && Number(props(l).width) >= W * 0.95 && Number(props(l).height) >= H * 0.95);
    return lower(full ? props(full).color : project.settings.background);
  };
  const middle = project.scenes.slice(1, -1).map((_, i) => bgOf(i + 1));
  if (middle.length >= 3 && new Set(middle).size >= 3)
    add('features', true, `${new Set(middle).size} cores de fundo diferentes nas cenas do meio (cara de slides)`, 'um mundo só: mesmo fundo, o acento muda; um elemento recorrente atravessa as cenas');

  // ---------- metric ----------
  const procs = layers.filter((x) => x.layer.type === 'procedural');
  for (const { layer } of procs) {
    const fn = String(props(layer).fn ?? '');
    const p = (props(layer).params ?? {}) as Record<string, unknown>;
    if (fn === 'chart.bars') {
      if (!Number(p.baseline) && !p.trend) add('metric', true, `gráfico "${layer.name}" sem referência (antes)`, 'chart.bars: baseline + baselineLabel ("antes"), highlight na barra final, endLabel ("+6h livres"), trend');
      else if (!p.endLabel) add('metric', false, `gráfico "${layer.name}" sem fecho`, 'chart.bars: endLabel com o resultado ("+38%")');
    }
    if (fn === 'chart.counter' && Number(p.duration ?? 1.2) <= 1) add('metric', false, `contador "${layer.name}" conta em ≤ 1 s`, 'duration 1,2–2 s com desaceleração no fim');
  }

  // ---------- CTA ----------
  const lastIdx = project.scenes.length - 1;
  const last = project.scenes[lastIdx];
  const lastTexts = texts.filter((x) => x.sceneIndex === lastIdx);
  const calls = lastTexts.filter((x) => CTA_WORDS.test(String(props(x.layer).content ?? '')));
  const ctaComp = layers.filter((x) => x.layer.type === 'component' && /cta/.test(String(props(x.layer).ref ?? '')));
  for (const { layer } of ctaComp) {
    const confirm = ((props(layer).params ?? {}) as Record<string, unknown>).confirm;
    if (confirm) add('cta', true, `o botão "${layer.name}" troca a chamada por "${confirm}"`, 'cta-button com confirm vazio: a chamada fica e um selo ✓ confirma');
  }
  if (!calls.length && !ctaComp.length) add('cta', true, 'a última cena não tem chamada para ação', 'botão com a chamada ("Baixe grátis", "Peça já") e onde baixar, legível até o último quadro');
  for (const { layer, start } of calls) {
    const op = layer.keyframes?.opacity;
    const lastOp = op?.length ? Number(op[op.length - 1].value) : 1;
    if (lastOp <= 0.05) {
      add('cta', true, `a chamada "${String(props(layer).content).slice(0, 30)}" some (opacidade → 0) antes do fim`, 'mantenha a chamada legível até o último quadro; o clique confirma ao lado (✓), não troca o texto');
      continue;
    }
    const end = start + layer.duration;
    if (end < last.start + last.duration - 0.05) add('cta', true, `a chamada "${String(props(layer).content).slice(0, 30)}" some em ${end.toFixed(2)} s, antes do fim`, 'mantenha a chamada legível até o último quadro; o clique confirma ao lado (✓), não troca o texto');
  }

  // ---------- transitions: cuts with nothing bridging them ----------
  const cuts = project.scenes.slice(1).map((sc) => sc.start);
  const bridged = cuts.filter((c) =>
    layers.some(({ layer, start }) => Number.isFinite(start) && (COVER_RE.test(layer.name) || layer.type === 'comp' || layer.type === 'component') && start <= c && start + layer.duration >= c - 0.05 && start + layer.duration <= c + 0.05),
  );
  if (cuts.length >= 3 && bridged.length === 0) add('transitions', false, `${cuts.length} cortes secos sem transição desenhada`, 'transições da mesma família nascendo de um elemento da cena (catálogo: circle-cover, iris, zoom-through-screen)');

  // ---------- polish: finishing ----------
  const finishing = procs.some(({ layer }) => /^(texture\.|light\.|fx\.)/.test(String(props(layer).fn ?? ''))) || layers.some(({ layer }) => (layer.effects ?? []).some((e) => e.type === 'glitch' || e.type === 'lut')) || !!project.settings.grade;
  if (!finishing) add('polish', false, 'sem acabamento (grão, light leak, gradação)', 'texture.grain overlay 0,2–0,3 por cima de tudo; settings.grade leve para "colar" as cenas');
  if (D > 0 && !project.audio?.length) add('polish', false, 'vídeo sem trilha', 'trilha sintetizada, sem download: `motionlabs audio music <pasta> --style tech|lofi|corporate|trap|cinematic` (SDK: musicAsset; já grava settings.beat) e cortes na batida (onBeats)');

  // ---------- "nível 9" bonuses (what the blind reviewers praised) ----------
  const bonus = new Map<CriterionId, string[]>();
  const give = (c: CriterionId, why: string) => bonus.set(c, [...(bonus.get(c) ?? []), why]);
  if (procs.some(({ layer }) => {
    const p = (props(layer).params ?? {}) as Record<string, unknown>;
    return props(layer).fn === 'chart.bars' && Number(p.baseline) > 0 && (!!p.endLabel || !!p.trend);
  })) give('metric', 'gráfico com referência e fecho');
  if (display && !GENERIC_DISPLAY.has(display) && brandDetail && colors.length <= 4) give('identity', 'fonte com personalidade + detalhe de marca + paleta curta');
  // v1.1: one verifiable bonus (or two) per criterion, so 8.5+ is reachable — but only by a video that does what the blind
  // reviewers praised AND keeps no strong signal (the 8.4 gate below). Before this the ceiling was ~8.1 by construction.
  const warns = issues.filter((i) => i.severity !== 'info');
  if (bigFirst.length && Math.min(...bigFirst) <= 0.05) give('hook', 'título grande já no quadro 0');
  if (project.settings.hook && !has('hook-missing').length && !has('empty-first-frame').length) give('hook', 'settings.hook declarado e cumprido');
  const products = layers.filter(({ layer }) => layer.type === 'model' ||
    (layer.type === 'component' && /phone|device|laptop|ui-panel|screen/.test(String(props(layer).ref ?? ''))) ||
    (layer.type === 'html' && Number(props(layer).width) >= 0.45 * W));
  if (products.length && !has('small-product').length) {
    give('hero', 'produto grande na tela');
    const scenesWithProduct = new Set(products.map((x) => x.sceneIndex));
    if (texts.some((x) => scenesWithProduct.has(x.sceneIndex) && Number(props(x.layer).fontSize ?? 0) >= 0.04 * H)) give('hero', 'produto com headline grande ao lado');
  }
  if (middle.length >= 2 && new Set(middle).size === 1) give('features', 'um mundo só nas cenas do meio');
  if (cuts.length && bridged.length === cuts.length && !has('transition-gap').length && !has('crossfade-only').length) {
    give('transitions', 'toda troca de cena tem transição desenhada, sem lacuna');
  }
  if ((calls.length || ctaComp.length) && !has('static-ending').length && !has('final-hold').length && !has('final-frame-fade').length) {
    give('cta', 'chamada legível e viva até o último quadro');
  }
  const roles = new Set((project.audio ?? []).map((a) => a.role ?? 'music'));
  if (finishing && roles.has('music')) give('polish', 'acabamento + trilha');
  if (roles.has('sfx') && !warns.length) give('polish', 'efeitos sonoros e lint sem avisos');
  if (project.settings.hook && !has('hook-missing').length && !has('name-mismatch').length && !has('number-mismatch').length) {
    give('brief', 'gancho declarado; números e nomes coerentes entre cenas');
  }

  // ---------- which criteria apply to this video ----------
  const hasMetric = procs.some(({ layer }) => /^chart\./.test(String(props(layer).fn ?? ''))) ||
    layers.some(({ layer }) => layer.type === 'component' && /counter|chart|stat|progress/.test(String(props(layer).ref ?? '')));
  const applies: Record<CriterionId, boolean> = {
    hook: true, hero: true, transitions: project.scenes.length > 1, cta: true, identity: true, polish: true, brief: true,
    metric: hasMetric || signals.some((x) => x.criterion === 'metric'),
    // a feature/benefit list needs room: ≥ 4 scenes (hook, ≥ 2 middle, end)
    features: project.scenes.length >= 4 || signals.some((x) => x.criterion === 'features'),
  };

  // ---------- scores ----------
  const criteria = CRITERIA.map((c) => {
    const own = signals.filter((s) => s.criterion === c.id);
    // the same problem repeated (3 holds, 4 counters) counts once: keyed by its fix
    const kinds = new Map<string, boolean>();
    for (const x of own) kinds.set(x.fix, (kinds.get(x.fix) ?? false) || x.strong);
    const penalty = [...kinds.values()].reduce((sum, strong) => sum + (strong ? 1.5 : 0.5), 0);
    // +0.5 per bonus, at most +1 (two different things the reviewers praised)
    const plus = Math.min(1, 0.5 * (bonus.get(c.id)?.length ?? 0));
    const score = applies[c.id] ? Math.min(9, Math.max(5, Math.round((8 + plus - penalty) * 10) / 10)) : null;
    return { id: c.id, label: c.label, score, signals: own, bonus: bonus.get(c.id) ?? [], question: c.question };
  });
  const scored = criteria.filter((c): c is typeof c & { score: number } => c.score !== null);
  const mean = scored.reduce((s, c) => s + c.score, 0) / Math.max(1, scored.length);
  const strong = signals.some((x) => x.strong);
  const estimate = Math.round(Math.min(LINT_CEILING, strong ? Math.min(8.4, mean) : mean) * 10) / 10;
  const ready = !strong && !warns.length;
  const weakest = [...scored]
    .filter((c) => c.signals.length)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((c) => ({ id: c.id, label: c.label, score: c.score, fix: c.signals.find((s) => s.strong)?.fix ?? c.signals[0].fix }));
  return { criteria, estimate, ready, weakest, priorities: prioritize(issues, signals) };
}

const n1 = (v: number) => v.toFixed(1).replace('.', ',');

/** The text block `review` prints after the lint. */
export function formatCritique(c: Critique): string {
  const lines = [`\nCrítico (sem olhar os quadros; teto ${n1(LINT_CEILING)}): ${n1(c.estimate)}/10 — ${c.ready
    ? 'o lint está limpo: agora a CONFERÊNCIA VISUAL decide (responda as perguntas abaixo olhando a folha e a tabela "O que derrubou a nota" do guia)'
    : 'corrija os avisos e sinais fortes antes da conferência visual'}`];
  for (const k of c.criteria) lines.push(`  ${(k.score === null ? 'n/a' : n1(k.score)).padStart(4)}  ${k.label}${k.signals.length ? ` — ${k.signals.map((s) => s.message).slice(0, 2).join('; ')}` : ''}`);
  if (c.weakest.length) {
    lines.push('Mais fracos — corrija primeiro (e faça mais 1 rodada de review nos 2 piores):');
    for (const w of c.weakest) lines.push(`  • ${w.label} (${n1(w.score)}): ${w.fix}`);
  }
  lines.push('Responda olhando a folha (sim/não + 1 frase); cada "não" é um ponto a corrigir:');
  // only the criteria this video has (n/a ones have no question to answer)
  c.criteria.filter((k) => k.score !== null).forEach((k, i) => lines.push(`  ${i + 1}. ${k.label}: ${k.question}`));
  const count = (l: Priority) => c.priorities.filter((x) => x.level === l).length;
  lines.push(`Prioridades: P0 bloqueia ${count('P0')} · P1 melhora ${count('P1')} · P2 polimento ${count('P2')}`);
  for (const [level, max] of [['P0', 6], ['P1', 6], ['P2', 4]] as [Priority, number][]) {
    const own = c.priorities.filter((x) => x.level === level);
    for (const x of own.slice(0, max)) lines.push(`  ${level}${x.time === undefined ? '' : ` ${x.time.toFixed(2)}s`} ${x.source}: ${x.message} → ${x.fix}`);
    if (own.length > max) lines.push(`  (+${own.length - max})`);
  }
  return lines.join('\n');
}
