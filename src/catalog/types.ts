/**
 * Motion library (closed, commercial): recipes that expand into SDK layers/keyframes.
 * A recipe never draws anything itself — it only builds project.json data with the SDK.
 */
import type { z } from 'zod';
import type { Comp, Effect, Expression, Layer, LayerType, Mask, Project, Scene, VectorItem } from '../model/schema';
import type { KeyMap, LayerSpec } from '../sdk';

export const CATEGORIES = ['entrada', 'saida', 'enfase', 'texto', 'transicao', 'camera', 'ui', 'dados', 'logo', 'fundo', 'cena'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Record<Category, string> = {
  entrada: 'Entradas', saida: 'Saídas', enfase: 'Ênfase e loops', texto: 'Texto', transicao: 'Transições', camera: 'Câmera', ui: 'UI / produto',
  dados: 'Dados', logo: 'Logo', fundo: 'Fundos', cena: 'Cenas',
};
export type Energy = 'calma' | 'média' | 'intensa';

export interface RecipeContext {
  width: number;
  height: number;
  fps: number;
  /** duration of the scene the recipe goes into (s) */
  duration: number;
  /** start time asked by the user (s, scene time for new layers / layer time for keyframes); recipes pick a default when absent */
  at?: number;
  /** the existing layer, for recipes with target "layer" */
  layer?: Layer;
  /** value of a property of the target layer at a layer time (its current animation included) */
  rest(path: string, t?: number): number;
  /**
   * the style's headline font (when a style applies): recipes that size a title measure it in this font and set it,
   * so a wider display font (Unbounded, Anton) keeps the title's size instead of being shrunk afterwards
   */
  titleFont?: { family: string; weight: number; caps: boolean; tracking: number };
  /** whether the project has an asset with this id (recipes that take an asset id say which param is wrong) */
  hasAsset?(id: string): boolean;
  /** the type of a project asset (undefined when there is none): recipes that need a model/image say when it is another kind */
  assetType?(id: string): string | undefined;
  /**
   * the scene opens on a transition (a cover at its start, or the previous scene ends with one): what is built from
   * nothing right after the cut reads as an empty frame there, so scene recipes start assembled (QA blind round 2)
   */
  opensWithCover?: boolean;
}

/** Thrown by a recipe's apply for params that cannot work (a phrase too long for the scene…): a readable refusal. */
export class RecipeRefusal extends Error {}

/** Changes merged into the target layer (target "layer" recipes). Names of effects/masks are made unique on merge. */
export interface LayerPatch {
  effects?: Effect[];
  masks?: Mask[];
  motionBlur?: boolean;
  /** replaces props.items of a vector layer */
  items?: VectorItem[];
}

export interface RecipeResult {
  /** new layers for the scene (timing relative to the scene; `fromEnd` places them at its end) */
  layers?: LayerSpec[];
  /** where new layers go: on top (default) or at the back (backgrounds) */
  placement?: 'top' | 'bottom';
  /** layers for the start of the NEXT scene (two-part transitions), on top */
  nextLayers?: LayerSpec[];
  /** keyframes for the target layer (layer time) — replace existing keys of the same path inside their time span */
  keys?: KeyMap;
  /** expressions added to the target layer, by path (appended to the ones it already has) */
  expressionsPatch?: Record<string, Expression[]>;
  patch?: LayerPatch;
  /** compositions the new layers draw */
  comps?: Comp[];
  notes?: string;
}

/** What an "edit" recipe works on: it changes the project directly (two clips at once, cuts), with the edit operations. */
export interface EditContext {
  project: Project;
  scene: Scene;
  sceneIndex: number;
  /** the target layer (the clip the edit starts from), live — not a copy */
  target: Layer;
}

export interface Recipe<S extends z.ZodObject = z.ZodObject> {
  /** kebab-case, stable */
  id: string;
  name: string;
  category: Category;
  tags: string[];
  energy: Energy;
  /** one sentence, PT */
  description: string;
  /** "scene": adds layers; "layer": animates an existing layer (needs `layer`) */
  target: 'scene' | 'layer';
  /** layer types a "layer" recipe accepts (default: any drawable layer) */
  accepts?: LayerType[];
  params: S;
  apply(params: z.output<S>, ctx: RecipeContext): RecipeResult;
  /**
   * Edit recipes (target "layer"): instead of returning layers/keys, change the project with the edit operations
   * (src/sdk/edit.ts) — e.g. a transition from the target clip into the next one. `apply` is not called.
   */
  edit?(params: z.output<S>, ctx: EditContext): { notes?: string[]; added?: Layer[] };
  /** how the quality sheet previews it */
  preview?: { duration?: number; next?: boolean; sample?: 'text' | 'card' | 'logo'; /** background of the next scene in the sheet (default: the recipe's color) */ nextBg?: string; /** the next scene of the sheet has no title of its own (the recipe writes its text there) */ nextBare?: boolean; /** scene seconds the sheet/preview focus on (default: where things move) */ window?: [number, number];
    /** edit recipes that need a specific target (a phone instance…): builds the test project and names the target layer */
    build?: () => { project: Project; layer: string } };
}

/** Keeps the param type flowing from `params` into `apply`. */
export function recipe<S extends z.ZodObject>(r: Recipe<S>): Recipe {
  return r as unknown as Recipe;
}
