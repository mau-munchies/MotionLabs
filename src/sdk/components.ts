/**
 * Components: parametrized animated elements (lower thirds, stat cards…). An instance is a layer of type
 * 'component' that expands into a small composition built from its params.
 *
 *   layer.component('lower-third', { x: 540, y: 1500, params: { name: 'Ana Souza', role: 'Designer' } })
 *
 *   const tag = defineComponent('meu.selo', {
 *     width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4,
 *     params: { text: { type: 'string', default: 'NOVO' }, color: { type: 'color', default: '#FBC751' } },
 *     layers: [
 *       layer.rect({ x: 200, y: 70, width: 380, height: 120, radius: 60, color: '{{params.color}}' }),
 *       layer.text('{{params.text}}', { x: 200, y: 70, size: 64, color: '#14213D' }),
 *     ],
 *   });
 *   project({ …, components: [tag] })  ·  layer.component(tag, { x: 540, y: 300, params: { text: 'OFERTA' } })
 *
 * Placeholders: a string that is exactly "{{params.x}}" takes the value with its type (number, color, boolean);
 * inside longer text it is interpolated. Every placeholder must be a declared param.
 */
import type { ComponentDef, ParamSpec } from '../model/schema';
import { expandComponent, fillTemplate, resolveComponent, templateParams } from '../components/runtime';
import { BUILTIN_COMPONENTS } from '../components/library';
import { hashString } from '../model/ml';
import { checkOptions, COMPONENT_KEYS } from './options';
import { layer, type LayerOptions, type LayerSpec } from './index';

export interface ComponentLayerOptions extends LayerOptions {
  /** parameter values (missing ones take the defaults); animate numbers/colors with "props.params.<name>" */
  params?: Record<string, unknown>;
  /** drawn size (default: the component's own size) */
  width?: number;
  height?: number;
}

/** An instance of a built-in component (by name) or of a definition from `defineComponent`. */
export function component(ref: string | ComponentDef, o: ComponentLayerOptions = {}): LayerSpec {
  checkOptions('layer.component', o, COMPONENT_KEYS);
  const name = typeof ref === 'string' ? ref : ref.name;
  const known = typeof ref === 'string' ? resolveComponent(undefined, ref) : ref;
  const width = o.width ?? known?.width;
  const height = o.height ?? known?.height;
  if (!width || !height) {
    const hint = closestName(name, Object.keys(BUILTIN_COMPONENTS));
    throw new Error(
      `layer.component("${name}"): não é um componente da biblioteca${hint ? ` — você quis dizer "${hint}"?` : ''} ` +
        '(para um componente do projeto, passe a definição de defineComponent, ou width e height)',
    );
  }
  const { params, width: _w, height: _h, ...rest } = o;
  const base = layer.null({ ...rest, name: rest.name ?? name });
  return { ...base, type: 'component', props: { ref: name, params: params ?? {}, width, height } } as LayerSpec;
}

export interface ComponentDefinition {
  description?: string;
  params?: Record<string, ParamSpec>;
  /** design size (px) and duration (s) */
  width: number;
  height: number;
  duration: number;
  /** seconds at the start/end that keep their timing when an instance is stretched (entrances/exits) */
  protectIn?: number;
  protectOut?: number;
  /** layers in component coordinates ((0,0) = top-left) and time; strings may hold "{{params.x}}" */
  layers: (LayerSpec | Record<string, unknown>)[];
}

/**
 * Defines a project component (goes into `project({ components })`). Checks right away that every placeholder
 * is a declared param and that the component expands into valid layers with the default params.
 */
export function defineComponent(name: string, def: ComponentDefinition): ComponentDef {
  if (!/^[a-zA-Z][\w.-]*$/.test(name)) throw new Error(`defineComponent: nome inválido "${name}" (letras, números, ".", "-" e "_", começando por letra)`);
  if (!(def.width > 0) || !(def.height > 0) || !(def.duration > 0)) throw new Error(`defineComponent("${name}"): width, height e duration precisam ser positivos`);
  const pin = def.protectIn ?? 0;
  const pout = def.protectOut ?? 0;
  if (pin < 0 || pout < 0 || pin + pout > def.duration + 1e-9)
    throw new Error(`defineComponent("${name}"): protectIn + protectOut (${pin} + ${pout}) precisa caber na duração (${def.duration} s) e não pode ser negativo`);
  const params = def.params ?? {};
  // SDK layer specs → plain templates; fromEnd is resolved against the component duration
  const layers = def.layers.map((l) => {
    const { fromEnd, ...rest } = l as Record<string, unknown> & { fromEnd?: number; duration?: number };
    if (typeof fromEnd === 'number') {
      rest.duration = (rest.duration as number | undefined) ?? fromEnd;
      rest.start = Math.max(0, def.duration - fromEnd);
    }
    return JSON.parse(JSON.stringify(rest)) as Record<string, unknown>;
  });
  if (layers.some((l) => l.type === 'component' && (l.props as { ref?: unknown } | undefined)?.ref === name))
    throw new Error(`defineComponent("${name}"): o componente contém a si mesmo (${name} → ${name})`);
  const missing = [...templateParams(layers)].filter((p) => !(p in params));
  if (missing.length) throw new Error(`defineComponent("${name}"): placeholders sem param declarado: ${missing.map((m) => `{{params.${m}}}`).join(', ')}`);
  const out: ComponentDef = {
    name,
    ...(def.description ? { description: def.description } : {}),
    params,
    width: Math.round(def.width),
    height: Math.round(def.height),
    duration: def.duration,
    protectIn: def.protectIn ?? 0,
    protectOut: def.protectOut ?? 0,
    layers,
  };
  // expand once with the defaults so a broken template fails here, not at render time
  expandComponent(
    { ...out, build: (p) => fillTemplate(out.layers, p) as unknown[], version: `define:${hashString(JSON.stringify(out))}` },
    name,
    {},
  );
  return out;
}

/** Closest candidate by a normalized compare ("lowerThird" ~ "lower-third") or small edit distance; '' if none. */
export function closestName(name: string, candidates: string[]): string {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const n = norm(name);
  const same = candidates.find((c) => norm(c) === n);
  if (same) return same;
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  let best = '';
  let bestD = Infinity;
  for (const c of candidates) {
    const k = dist(n, norm(c));
    if (k < bestD) {
      bestD = k;
      best = c;
    }
  }
  return bestD <= Math.max(2, Math.floor(n.length / 4)) ? best : '';
}

/** First cycle among project components (A → B → A), following their 'component' layers; null if none. */
export function componentCycle(defs: ComponentDef[]): string[] | null {
  const refs = new Map(defs.map((d) => [d.name, d.layers.filter((l) => l.type === 'component').map((l) => String((l.props as { ref?: unknown } | undefined)?.ref ?? ''))]));
  const state = new Map<string, 'open' | 'done'>();
  const visit = (n: string, stack: string[]): string[] | null => {
    state.set(n, 'open');
    for (const m of refs.get(n) ?? []) {
      if (!refs.has(m)) continue; // built-ins cannot point back to project components
      if (state.get(m) === 'open') return [...stack.slice(stack.indexOf(m)), m];
      if (!state.has(m)) {
        const c = visit(m, [...stack, m]);
        if (c) return c;
      }
    }
    state.set(n, 'done');
    return null;
  };
  for (const d of defs) if (!state.has(d.name)) {
    const c = visit(d.name, [d.name]);
    if (c) return c;
  }
  return null;
}
