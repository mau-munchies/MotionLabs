/**
 * Motionlabs motion library (closed — do not publish). Search recipes and apply them to a project.
 *
 *   searchCatalog({ query: 'logo' })                      → summaries
 *   applyRecipe(project, 'rise-mask', { duration: 0.5 }, { scene: 0, layer: 'ly_x' })
 */
import { z } from 'zod';
import { clone, uid } from '../model/project';
import { didYouMean } from '../model/closest';
import { valueAt } from '../model/interpolate';
import { textWidthEm } from '../render/textMetrics';
import { layerPose } from '../render/geometry';
import type { Expression, Keyframe, Layer, Project, Scene } from '../model/schema';
import { coversOnTop, isCover, mergeKeys, type LayerSpec } from '../sdk';
import { LAYER_RECIPES } from './recipes/layer';
import { LAYER2_RECIPES } from './recipes/layer2';
import { TEXT2_RECIPES } from './recipes/text2';
import { GENERATED_RECIPES } from './recipes/generated';
import { COMPONENT_RECIPES } from './recipes/components';
import { SCENE2_RECIPES } from './recipes/scene2';
import { TEXTPATH_RECIPES } from './recipes/textpath';
import { EDIT_RECIPES } from './recipes/edit';
import { SCREEN_RECIPES } from './recipes/screenDive';
import { TESTIMONIAL_RECIPES } from './recipes/testimonial';
import { SCENE_RECIPES } from './recipes/scene';
import { MOMENT_RECIPES } from './recipes/moments';
import { DEPTH_RECIPES } from './recipes/depth';
import { LIVE_RECIPES } from './recipes/live';
import { MODEL_RECIPES } from './recipes/model';
import { MOMENTS2_RECIPES } from './recipes/moments2';
import { DATA_RECIPES, TEXT_RECIPES } from './recipes/text';
import { STYLE_IDS, getStyle } from '../styles';
import { styleParamDefaults, styleTextPass } from '../styles/apply';
import { brandLogo, projectBrand, projectStyle } from '../styles/brand';
import { contrast } from '../styles/color';
import { aboveBackdrops } from './placement';
import { CATEGORIES, CATEGORY_LABELS, RecipeRefusal, type Category, type Energy, type Recipe, type RecipeContext, type RecipeResult } from './types';

export { CATEGORIES, CATEGORY_LABELS };
export type { Category, Energy, Recipe, RecipeContext, RecipeResult };

export const CATALOG: Recipe[] = [...LAYER_RECIPES, ...LAYER2_RECIPES, ...TEXT_RECIPES, ...TEXT2_RECIPES, ...GENERATED_RECIPES, ...COMPONENT_RECIPES, ...SCENE2_RECIPES, ...TEXTPATH_RECIPES, ...EDIT_RECIPES, ...SCREEN_RECIPES, ...TESTIMONIAL_RECIPES, ...DATA_RECIPES, ...SCENE_RECIPES, ...DEPTH_RECIPES, ...LIVE_RECIPES, ...MODEL_RECIPES, ...MOMENT_RECIPES, ...MOMENTS2_RECIPES].sort(
  (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category),
);

export function getRecipe(id: string): Recipe | undefined {
  return CATALOG.find((r) => r.id === id);
}

// ---------- search ----------
export interface ParamInfo {
  name: string;
  type: string;
  default?: unknown;
  min?: number;
  max?: number;
  options?: string[];
  description?: string;
}

export interface RecipeSummary {
  id: string;
  name: string;
  category: Category;
  energy: Energy;
  target: 'scene' | 'layer';
  accepts?: string[];
  /** layer types the target layer must have ("layer" recipes that only work on some types, e.g. ['vector']) */
  requires?: string[];
  description: string;
  tags: string[];
  params: ParamInfo[];
  /** animated preview (WebP, ~2 s, 270 px) when it has been generated — filled in node-side by withPreviews */
  preview?: string;
}

/** Parameters as plain data (from the zod schema's JSON Schema). */
export function paramInfo(r: Recipe): ParamInfo[] {
  const js = z.toJSONSchema(r.params, { io: 'input' }) as { properties?: Record<string, Record<string, unknown>> };
  return Object.entries(js.properties ?? {}).map(([name, s]) => {
    const anyOf = (s.anyOf as Record<string, unknown>[] | undefined)?.[0];
    const t = (s.type ?? anyOf?.type ?? (s.enum ? 'enum' : 'string')) as string;
    return {
      name,
      type: s.enum ? 'enum' : t,
      ...(s.default !== undefined ? { default: s.default } : {}),
      ...(typeof s.minimum === 'number' ? { min: s.minimum } : {}),
      ...(typeof s.maximum === 'number' ? { max: s.maximum } : {}),
      ...(s.enum ? { options: s.enum as string[] } : {}),
      ...(s.description ? { description: s.description as string } : {}),
    };
  });
}

export function summarize(r: Recipe): RecipeSummary {
  return {
    id: r.id, name: r.name, category: r.category, energy: r.energy, target: r.target, ...(r.accepts ? { accepts: r.accepts, requires: r.accepts } : {}),
    description: r.description, tags: r.tags, params: paramInfo(r),
  };
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Recipes matching every word of `query` (accents ignored), best first: a word found in the id, name, tags or category
 * counts 3, in the description 1. Optionally filtered by category/energy.
 */
export function searchCatalog(o: { query?: string; category?: Category; energy?: Energy } = {}): RecipeSummary[] {
  const words = fold(o.query ?? '').split(/\s+/).filter(Boolean);
  const scored: { r: Recipe; score: number; i: number }[] = [];
  CATALOG.forEach((r, i) => {
    if (o.category && r.category !== o.category) return;
    if (o.energy && r.energy !== o.energy) return;
    const strong = fold([r.id, r.name, CATEGORY_LABELS[r.category], r.category, ...r.tags].join(' '));
    const weak = fold(r.description);
    let score = 0;
    for (const w of words) {
      if (strong.includes(w)) score += 3;
      else if (weak.includes(w)) score += 1;
      else return;
    }
    scored.push({ r, score, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((x) => summarize(x.r));
}

/** One line per recipe (for CLIs and agents). */
export function formatSummaries(list: RecipeSummary[], withParams = false): string {
  if (!list.length) return 'Nenhuma receita encontrada.';
  return list
    .map((r) => {
      const head = `${r.id}  ·  ${r.name}  [${CATEGORY_LABELS[r.category]} · ${r.energy} · ${r.target === 'layer' ? `anima camada${r.accepts ? ` (requer camada ${r.accepts.join('/')})` : ''}` : 'adiciona camadas'}]\n  ${r.description}`;
      const full = !r.preview ? head : r.preview.startsWith('GET ') ? `${head}\n  prévia: ${r.preview}` : `${head}\n  prévia: ${r.preview} (HTTP: /catalog/${r.id}.webp)`;
      if (!withParams) return full;
      const params = r.params
        .map((p) => {
          const range = p.options ? p.options.join('|') : p.min !== undefined || p.max !== undefined ? `${p.min ?? ''}–${p.max ?? ''}` : p.type;
          return `    ${p.name} (${range})${p.default !== undefined ? ` = ${JSON.stringify(p.default)}` : ''}${p.description ? ` — ${p.description}` : ''}`;
        })
        .join('\n');
      return `${full}\n${params}`;
    })
    .join('\n');
}

// ---------- apply ----------
export interface ApplyOptions {
  /** scene index (default: the scene of `layer`, else 0) */
  scene?: number;
  /** target layer id (required by "layer" recipes) */
  layer?: string;
  /** start time: scene seconds for new layers, layer seconds for animations */
  at?: number;
  /**
   * a ready-made style (src/styles) for the params not given — default: the project's brand (project.brand), else
   * its settings.style. Giving one here overrides the brand's look (its logo/product still fill their params).
   */
  style?: string;
}

export interface ApplyResult {
  recipe: Recipe;
  scene: number;
  /** layers added to the scene (and to the next scene, for two-part transitions) */
  added: Layer[];
  addedNext: Layer[];
  target?: Layer;
  notes: string[];
}

export class RecipeError extends Error {}

function zodMessage(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.join('.') || '(params)'}: ${i.message}`).join('; ');
}

/** Resolves start/duration/fromEnd of new layers inside a scene. */
function place(specs: LayerSpec[], scene: Scene, shift: number): Layer[] {
  return specs.map((spec) => {
    const { fromEnd, ...l } = spec;
    let start = l.start + shift;
    let dur = l.duration;
    if (fromEnd !== undefined) {
      dur = dur ?? fromEnd;
      start = Math.max(0, scene.duration - fromEnd);
    }
    start = Math.min(start, Math.max(0, scene.duration - 1e-3));
    return { ...l, start, duration: Math.max(1e-3, Math.min(dur ?? scene.duration - start, scene.duration - start)) } as Layer;
  });
}

/** Merges keyframes: new keys replace existing keys of the same path inside their time span. */
function mergeInto(target: Record<string, Keyframe[]>, keys: Record<string, Keyframe[]>) {
  for (const [path, list] of Object.entries(keys)) {
    if (!list.length) continue;
    const lo = Math.min(...list.map((k) => k.time)) - 1e-6;
    const hi = Math.max(...list.map((k) => k.time)) + 1e-6;
    const kept = (target[path] ?? []).filter((k) => k.time < lo || k.time > hi);
    target[path] = [...kept, ...list.map((k) => ({ ...k, id: uid('kf') }))].sort((a, b) => a.time - b.time);
  }
}

/** Appends named effects/masks, renaming on collision and rewriting the recipe's key paths to match. */
function mergeNamed<T extends { name: string }>(existing: T[] | undefined, added: T[] | undefined, group: string, ...maps: Record<string, unknown>[]): T[] | undefined {
  if (!added?.length) return existing;
  const taken = new Set((existing ?? []).map((x) => x.name));
  const out = [...(existing ?? [])];
  for (const item of added) {
    let name = item.name;
    for (let k = 2; taken.has(name); k++) name = `${item.name}${k}`;
    taken.add(name);
    if (name !== item.name)
      for (const map of maps)
        for (const path of Object.keys(map))
          if (path.startsWith(`${group}.${item.name}.`)) {
            map[`${group}.${name}.${path.slice(group.length + item.name.length + 2)}`] = map[path];
            delete map[path];
          }
    out.push({ ...item, name });
  }
  return out;
}

const layerCandidates = (layers: Layer[]) => layers.flatMap((l) => [l.id, l.name]).filter(Boolean);

/**
 * Applies a recipe to a project in place. Throws RecipeError with a readable message for unknown ids,
 * bad params or a missing/unsupported target layer. Validate/save with writeProject afterwards.
 */
export function applyRecipe(project: Project, id: string, rawParams: unknown = {}, o: ApplyOptions = {}): ApplyResult {
  const r = getRecipe(id);
  if (!r) throw new RecipeError(`receita inexistente: ${id}${didYouMean(id, CATALOG.map((x) => x.id))} (use motion_catalog_search)`);
  // a brand / style fills the color/font params the caller did not give (explicit > brand > style > recipe default)
  if (o.style && !getStyle(o.style)) throw new RecipeError(`estilo inexistente: ${o.style}${didYouMean(o.style, [...STYLE_IDS])} (existem: ${STYLE_IDS.join(', ')})`);
  const style = projectStyle(project, o.style);
  const given = (rawParams ?? {}) as Record<string, unknown>;
  const keys = Object.keys((r.params as z.ZodObject).shape);
  const styled = style ? { ...styleParamDefaults(style, r, keys, given), ...given } : { ...given };
  // the brand's files: its logo (the version that reads on the background) and its product, when the recipe takes them
  const assets = projectBrand(project)?.assets;
  const has = (a: string | undefined) => !!a && project.assets.some((x) => x.id === a);
  if (assets && keys.includes('logo') && given.logo === undefined) {
    // what the logo sits on: the recipe's background, the disc/card color of a logo recipe, else the project's
    const disc = r.category === 'logo' && typeof styled.color === 'string' && typeof styled.background !== 'string';
    // a dark disc and no light version of the logo (or the reverse): the disc takes a palette color the logo reads on
    if (disc && style && given.color === undefined) {
      const dark = (c: string) => contrast('#FFFFFF', c) > contrast('#000000', c);
      const variant = dark(styled.color as string) ? assets.logoOnDark : assets.logo;
      if (!has(variant)) {
        const wantDark = !dark(styled.color as string);
        const bgc = project.settings.background;
        // clearly light (or dark): ≥ 9:1 against black (white) — a mid tone fits neither version of a logo
        const pal = Object.values(style.palette).filter((c): c is string => typeof c === 'string');
        const clear = pal.filter((c) => contrast(c, wantDark ? '#FFFFFF' : '#000000') >= 9);
        const pick = (clear.length ? clear : pal.filter((c) => dark(c) === wantDark)).sort((a, b) => contrast(b, bgc) - contrast(a, bgc))[0];
        if (pick && has(wantDark ? assets.logoOnDark : assets.logo)) {
          styled.color = pick;
          // the name/tagline sit on the disc too
          if (keys.includes('text') && given.text === undefined)
            styled.text = Object.values(style.palette).filter((c): c is string => typeof c === 'string').sort((x, y) => contrast(y, pick) - contrast(x, pick))[0];
        }
      }
    }
    const on = typeof styled.background === 'string' ? styled.background : disc ? (styled.color as string) : undefined;
    const logo = brandLogo(assets, on ?? project.settings.background);
    if (has(logo)) styled.logo = logo;
  }
  if (assets && r.id === 'product-hero' && given.assetId === undefined && has(assets.product?.[0])) styled.assetId = assets.product![0];
  const parsed = r.params.safeParse(styled);
  if (!parsed.success) throw new RecipeError(`parâmetros inválidos para ${id}: ${zodMessage(parsed.error)}`);

  let si = o.scene;
  let target: Layer | undefined;
  if (o.layer) {
    const found = project.scenes.findIndex((s) => s.layers.some((l) => l.id === o.layer));
    if (found < 0) {
      const all = project.scenes.flatMap((s) => s.layers);
      throw new RecipeError(`camada inexistente: ${o.layer}${didYouMean(o.layer, layerCandidates(all))}`);
    }
    if (si !== undefined && si !== found) throw new RecipeError(`a camada ${o.layer} está na cena ${found}, não na ${si}`);
    si = found;
    target = project.scenes[found].layers.find((l) => l.id === o.layer);
  }
  si ??= 0;
  const scene = project.scenes[si];
  if (!scene) throw new RecipeError(`cena inexistente: ${si} (o projeto tem ${project.scenes.length}; índices começam em 0)`);
  if (r.target === 'layer') {
    if (!target) throw new RecipeError(`a receita ${id} anima uma camada existente: informe layer (id)`);
    if (r.accepts && !r.accepts.includes(target.type))
      throw new RecipeError(`a receita ${id} só funciona em camadas ${r.accepts.join('/')} (a camada ${target.id} é ${target.type})`);
  }

  if (r.edit && target) {
    const res = r.edit(parsed.data, { project, scene, sceneIndex: si, target });
    // edit recipes place themselves by the layers they edit (a transition at the clip's end, a dive at the scene end)
    const atNote = o.at !== undefined ? [`at (${o.at}s) foi ignorado: esta receita se posiciona pelas camadas que edita (no fim do clipe / da cena)`] : [];
    return { recipe: r, scene: si, added: res.added ?? [], addedNext: [], target, notes: [...atNote, ...(res.notes ?? [])] };
  }

  const { width, height, fps } = project.settings;
  const ctx: RecipeContext = {
    width, height, fps, duration: scene.duration, at: o.at, layer: target ? clone(target) : undefined,
    rest: (path, t = 0) => {
      if (!target) return 0;
      const val = valueAt(target, path, t, { scene });
      return typeof val === 'number' ? val : Number(val) || 0;
    },
    hasAsset: (assetId) => project.assets.some((a) => a.id === assetId),
    assetType: (assetId) => project.assets.find((a) => a.id === assetId)?.type,
    titleFont: style ? { ...style.fonts.display } : undefined,
    opensWithCover: scene.layers.some((l) => l.start < 1e-6 && isCover(l, scene)) || !!project.scenes[si - 1]?.layers.some((l) => l.start > 1e-6 && isCover(l, project.scenes[si - 1])),
  };
  let res: RecipeResult;
  try {
    res = r.apply(parsed.data, ctx);
  } catch (e) {
    if (e instanceof RecipeRefusal) throw new RecipeError(`${id}: ${e.message}`);
    throw e;
  }
  const notes = res.notes ? [res.notes] : [];
  // a cover transition at the end of the last scene has nothing to reveal: it just paints the end of the video
  // (and the recipe's own advice about the next scene would contradict that: it goes)
  if (r.category === 'transicao' && r.target === 'scene' && !res.nextLayers?.length && !project.scenes[si + 1]) {
    notes.length = 0;
    notes.push('não há próxima cena: a cobertura pinta o fim do vídeo — aplique a transição numa cena que tenha uma seguinte');
  }

  if (target) {
    const keys = { ...(res.keys ?? {}) };
    const exprs: Record<string, Expression[]> = { ...(res.expressionsPatch ?? {}) };
    if (res.patch) {
      target.effects = mergeNamed(target.effects, res.patch.effects, 'effects', keys, exprs);
      target.masks = mergeNamed(target.masks, res.patch.masks, 'masks', keys, exprs);
      if (res.patch.motionBlur !== undefined) target.motionBlur = res.patch.motionBlur;
      if (res.patch.items && target.type === 'vector') target.props.items = res.patch.items;
    }
    mergeInto(target.keyframes, mergeKeys(keys));
    // expressions add to what the path already has (a loop next to an existing wiggle, …)
    for (const [path, list] of Object.entries(exprs)) {
      const cur = target.expressions?.[path];
      target.expressions = { ...(target.expressions ?? {}), [path]: [...(cur ? (Array.isArray(cur) ? cur : [cur]) : []), ...list] };
    }
  }

  // new layers: scene recipes are shifted by `at`; layer recipes already use scene time
  const shift = r.target === 'scene' ? (o.at ?? 0) : 0;
  // transitions and exits anchor to the scene end (fromEnd): `at` cannot move them — say so instead of ignoring it silently
  const anchored = (res.layers ?? []).filter((l) => l.fromEnd !== undefined).length;
  if (shift && anchored)
    notes.push(anchored === (res.layers ?? []).length
      ? `esta receita se posiciona no fim da cena: at (${shift}s) foi ignorado — para outro instante, ajuste a duração da cena ou mova as camadas depois`
      : `at (${shift}s) foi ignorado nas ${anchored} camada(s) presas ao fim da cena`);
  const added = place(res.layers ?? [], scene, shift);
  // the style's fonts on the texts the recipe wrote (unless the recipe has its own font param or one was given)
  if (style && !('font' in (r.params as z.ZodObject).shape)) styleTextPass(style, added, project.settings);
  // "at the back" = right above the backgrounds already there (never under them: they would cover it)
  if (res.placement === 'bottom') scene.layers.splice(aboveBackdrops(scene, project.settings.width, project.settings.height), 0, ...added);
  else scene.layers.push(...added);
  // the scene's transition covers stay on top of what a recipe adds after them (agents reordered layers by hand)
  coversOnTop(scene);

  let addedNext: Layer[] = [];
  if (res.nextLayers?.length) {
    const next = project.scenes[si + 1];
    if (next) {
      addedNext = place(res.nextLayers, next, 0);
      next.layers.push(...addedNext);
      coversOnTop(next);
    } else notes.push('não há próxima cena: a segunda parte da transição não foi adicionada');
  }
  if (res.comps?.length) project.comps = [...(project.comps ?? []), ...res.comps];
  // a camera push-in over a title that already (nearly) fills the width carries it off the frame by the end: measured
  // at the scene's last frame with the camera just added (its own push, its group's and the zoom — as the render does)
  if (id === 'camera-push-in') {
    const W = project.settings.width;
    const lastT = scene.duration - 1 / project.settings.fps;
    const wide = scene.layers.find((l) => {
      if (l.type !== 'text' || !l.visible || lastT < l.start || lastT >= l.start + l.duration) return false;
      const em = Math.max(0, ...l.props.content.split('\n').map((line) => textWidthEm(line, l.props.fontFamily, l.props.fontWeight) ?? 0.58 * line.length));
      const m = layerPose(l, lastT - l.start, { scene }).matrix;
      return em * l.props.fontSize * Math.hypot(m[0], m[1]) >= 0.95 * W;
    });
    if (wide)
      notes.push(`o zoom vai levar o título "${wide.name}" para fora do quadro no fim da cena: use amount 0.05 (scale 1,05) ou diminua o título`);
  }
  return { recipe: r, scene: si, added, addedNext, target, notes };
}
