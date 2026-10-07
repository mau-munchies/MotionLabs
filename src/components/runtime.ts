/**
 * Components: parametrized animated elements. An instance (layer type 'component') expands into a composition
 * built from its params — by code for built-ins (./library), by filling "{{params.x}}" placeholders for the
 * project's own components. Expansion is pure and cached; ids inside are deterministic.
 */
import { z } from 'zod';
import { LayerSchema, type Comp, type Layer, type ParamSpec, type Project } from '../model/schema';
import { hashString } from '../model/ml';
import { resolveParams } from '../procedural/runtime';
import { BUILTIN_COMPONENTS } from './library';

export interface ComponentModule {
  description?: string;
  tags?: string[];
  params: Record<string, ParamSpec>;
  /** design size and duration of the component */
  width: number;
  height: number;
  duration: number;
  /** seconds at the start/end that keep their timing when an instance is stretched */
  protectIn: number;
  protectOut: number;
  /** layers of the component for resolved params (any start/duration within 0..duration) */
  build(params: Record<string, any>, instance?: { duration: number }): unknown[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** build() also gets the instance's duration (e.g. a screen that plays in the layer's own time, not stretched) */
  instanceAware?: boolean;
  /** canvas size for these params when it depends on them (bigger text reflowing taller); default width/height */
  size?(params: Record<string, any>): { width: number; height: number }; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** extra checks of an instance's params beyond their types (a text format…): readable problems, [] = fine */
  check?(params: Record<string, unknown>): { name: string; message: string }[];
  /** identifies the definition in the expansion cache (project components change while editing) */
  version?: string;
}

// ---------- templates ----------

const FULL = /^\{\{\s*params\.(\w+)\s*\}\}$/;
const PART = /\{\{\s*params\.(\w+)\s*\}\}/g;

/** Fills "{{params.x}}" placeholders: whole-string placeholders keep the value's type, others interpolate. */
export function fillTemplate(value: unknown, params: Record<string, unknown>): unknown {
  if (typeof value === 'string') {
    const m = FULL.exec(value);
    if (m) return params[m[1]];
    return value.replace(PART, (_, k: string) => (params[k] === undefined ? '' : String(params[k])));
  }
  if (Array.isArray(value)) return value.map((v) => fillTemplate(v, params));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = fillTemplate(v, params);
    return out;
  }
  return value;
}

/** First string still containing "{{" after filling (a malformed or unknown placeholder), if any. */
function leftoverPlaceholder(value: unknown): string | null {
  if (typeof value === 'string') return value.includes('{{') ? value : null;
  if (Array.isArray(value)) {
    for (const v of value) {
      const r = leftoverPlaceholder(v);
      if (r) return r;
    }
    return null;
  }
  if (value && typeof value === 'object') return leftoverPlaceholder(Object.values(value));
  return null;
}

/** Placeholder names a template uses (for validation: every one must be a declared param). */
export function templateParams(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') for (const m of value.matchAll(PART)) out.add(m[1]);
  else if (Array.isArray(value)) for (const v of value) templateParams(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) templateParams(v, out);
  return out;
}

/** Finds a component: the project's own first, then the built-in library. */
export function resolveComponent(project: Pick<Project, 'components'> | undefined, ref: string): ComponentModule | null {
  const def = project?.components?.find((c) => c.name === ref);
  if (def) {
    return {
      description: def.description,
      params: def.params,
      width: def.width,
      height: def.height,
      duration: def.duration,
      protectIn: def.protectIn,
      protectOut: def.protectOut,
      build: (params) => fillTemplate(def.layers, params) as unknown[],
      version: String(hashString(JSON.stringify(def))),
    };
  }
  return BUILTIN_COMPONENTS[ref] ?? null;
}

// ---------- expansion ----------

const LayersSchema = z.array(LayerSchema);

/** Rewrites layer ids to stable ones (`<prefix>:<i>`) and remaps parents, links and mattes. */
function stableIds(layers: Layer[], prefix: string): Layer[] {
  const map = new Map(layers.map((l, i) => [l.id, `${prefix}:${i}`]));
  const re = (id: string | null | undefined) => (id && map.get(id)) ?? id;
  return layers.map((l) => {
    const c: Layer = { ...l, id: map.get(l.id)! };
    if (l.parent) c.parent = re(l.parent) ?? null;
    if (l.matte) c.matte = { ...l.matte, layer: re(l.matte.layer)! };
    if (l.expressions) {
      c.expressions = Object.fromEntries(
        Object.entries(l.expressions).map(([k, list]) => [
          k,
          Array.isArray(list) ? list.map((e) => (e.type === 'link' ? { ...e, layer: re(e.layer)! } : e)) : list.type === 'link' ? { ...list, layer: re(list.layer)! } : list,
        ]),
      );
    }
    return c;
  });
}

const LAYER_DEFAULTS = {
  visible: true, locked: false, x: 0, y: 0, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
};

/** Fills layer basics and start/duration the way the SDK does (start 0, until the end). */
function place(raw: unknown[], duration: number): unknown[] {
  return raw.map((l, i) => {
    if (!l || typeof l !== 'object') return l;
    // templates may omit the transform/visibility basics (agents write only what matters)
    const o: Record<string, unknown> = { ...LAYER_DEFAULTS, ...(l as Record<string, unknown>) };
    const start = typeof o.start === 'number' ? o.start : 0;
    o.start = start;
    if (typeof o.duration !== 'number') o.duration = Math.max(1e-3, duration - start);
    if (typeof o.id !== 'string') o.id = `__${i}`; // replaced by stableIds
    if (typeof o.name !== 'string') o.name = String(o.type ?? 'camada');
    return o;
  });
}

const cache = new Map<string, Comp | Error>();
const CACHE_MAX = 300;

/** The composition an instance shows for these params. Throws a readable error for a broken component. */
export function expandComponent(mod: ComponentModule, ref: string, values: Record<string, unknown>, instance?: { duration: number }): Comp {
  const params = resolveParams(mod.params, values);
  const inst = mod.instanceAware && instance ? { duration: instance.duration } : undefined;
  const key = `${ref}\u0000${mod.version ?? 'builtin'}\u0000${JSON.stringify(params)}${inst ? `\u0000${inst.duration}` : ''}`;
  const hit = cache.get(key);
  if (hit instanceof Error) throw hit;
  if (hit) return hit;
  try {
    const built = mod.build(params, inst);
    const left = leftoverPlaceholder(built);
    if (left) throw new Error(`placeholder não preenchido: "${left}" (use {{params.nome}} com um parâmetro declarado)`);
    const raw = place(built, mod.duration);
    const parsed = LayersSchema.safeParse(raw);
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      throw new Error(`componente ${ref}: camada inválida em [${i.path.join('.')}]: ${i.message}`);
    }
    const { width, height } = mod.size?.(params) ?? mod;
    const comp: Comp = { id: `component:${ref}`, name: ref, width, height, duration: mod.duration, layers: stableIds(parsed.data, ref) };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, comp);
    return comp;
  } catch (e) {
    const err = e instanceof Error && e.message.startsWith('componente') ? e : new Error(`componente ${ref}: ${(e as Error).message}`);
    cache.set(key, err);
    throw err;
  }
}

/**
 * Instance time → component time. Stretching (or squeezing) the instance only changes the middle; the first
 * `protectIn` and last `protectOut` seconds keep their speed. Too short for both → scaled uniformly.
 */
export function componentTime(mod: Pick<ComponentModule, 'duration' | 'protectIn' | 'protectOut'>, instanceDuration: number, t: number): number {
  const D = mod.duration;
  const L = instanceDuration;
  const a = Math.min(mod.protectIn, D);
  const b = Math.min(mod.protectOut, D - a);
  if (L <= 0) return 0;
  if (L < a + b + 1e-6 || D - a - b <= 1e-6) return Math.min(D, Math.max(0, (t * D) / L));
  if (t <= a) return Math.max(0, t);
  if (t >= L - b) return Math.min(D, D - (L - t));
  return a + ((t - a) * (D - a - b)) / (L - a - b);
}
