/**
 * Editing project component DEFINITIONS (project.components) — pure operations on a project (an immer draft in the
 * editor), so one confirmation = one undo. Renaming a param rewrites the template placeholders AND every instance
 * (params and "props.params.<name>" keyframes/expressions); deleting a definition can turn its instances into precomps.
 */
import { ComponentDefSchema, ParamNameSchema, ParamSpecSchema, type ComponentDef, type Comp, type Keyframe, type Layer, type ParamSpec, type Project } from '../model/schema';
import { paramProblems } from '../procedural/params';
import { BUILTIN_COMPONENTS } from './library';
import { componentTime, expandComponent, resolveComponent, templateParams } from './runtime';

export interface DefProblem {
  /** "name", "duration", "protect", "size", "params.<key>", "template" */
  field: string;
  message: string;
}

/** What is wrong with a definition being edited (empty = it can be saved). `original` = its name before the edit. */
export function defProblems(def: ComponentDef, project: Pick<Project, 'components'>, original?: string): DefProblem[] {
  const out: DefProblem[] = [];
  if (!/^[a-zA-Z][\w.-]*$/.test(def.name)) out.push({ field: 'name', message: 'nome: comece com letra; só letras, números, ponto, hífen e _' });
  else if (def.name !== original && BUILTIN_COMPONENTS[def.name]) out.push({ field: 'name', message: `"${def.name}" é um componente da biblioteca — escolha outro nome` });
  else if (def.name !== original && (project.components ?? []).some((c) => c.name === def.name)) out.push({ field: 'name', message: `já existe um componente "${def.name}" no projeto` });
  if (!(def.duration > 0)) out.push({ field: 'duration', message: 'duração precisa ser maior que 0' });
  if (def.protectIn < 0 || def.protectOut < 0) out.push({ field: 'protect', message: 'proteção de entrada/saída não pode ser negativa' });
  else if (def.protectIn + def.protectOut > def.duration + 1e-9)
    out.push({ field: 'protect', message: `entrada (${def.protectIn}s) + saída (${def.protectOut}s) passam da duração (${def.duration}s)` });
  if (!(Number.isInteger(def.width) && def.width > 0 && Number.isInteger(def.height) && def.height > 0))
    out.push({ field: 'size', message: 'largura e altura: números inteiros maiores que 0' });
  for (const [key, spec] of Object.entries(def.params)) {
    const at = `params.${key}`;
    if (!ParamNameSchema.safeParse(key).success) out.push({ field: at, message: `nome de parâmetro inválido "${key}": letras, números e _ (começando por letra ou _)` });
    const parsed = ParamSpecSchema.safeParse(spec);
    if (!parsed.success) {
      out.push({ field: at, message: `${key}: ${parsed.error.issues[0].message}` });
      continue;
    }
    if (spec.type === 'enum' && !spec.options.includes(spec.default)) out.push({ field: at, message: `${key}: o padrão "${spec.default}" não está nas opções` });
    if (spec.type === 'number' && spec.min !== undefined && spec.max !== undefined && spec.min > spec.max) out.push({ field: at, message: `${key}: mínimo maior que o máximo` });
    // the default must be a valid value of its own type (same check as instance values)
    for (const p of paramProblems({ [key]: spec }, { [key]: spec.default })) out.push({ field: at, message: `${key} (padrão): ${p.message}` });
  }
  const unknown = [...templateParams(def.layers)].filter((k) => !(k in def.params));
  if (unknown.length) out.push({ field: 'template', message: `o modelo usa {{params.${unknown[0]}}}${unknown.length > 1 ? ` (e mais ${unknown.length - 1})` : ''}, que não é um parâmetro declarado` });
  const structural = ComponentDefSchema.safeParse(def);
  if (!structural.success && !out.length) out.push({ field: 'template', message: structural.error.issues[0].message });
  return out;
}

/** Every layer of the project (scenes and comps) that is an instance of component `name`. */
export function componentInstances(project: Project, name: string): Extract<Layer, { type: 'component' }>[] {
  const all = [...project.scenes.flatMap((s) => s.layers), ...(project.comps ?? []).flatMap((c) => c.layers)];
  return all.filter((l): l is Extract<Layer, { type: 'component' }> => l.type === 'component' && l.props.ref === name);
}

/** "{{params.from}}" → "{{params.to}}" everywhere in a template value (keeps the surrounding text). */
function renameInTemplate(value: unknown, from: string, to: string): unknown {
  if (typeof value === 'string') return value.replace(new RegExp(`\\{\\{(\\s*)params\\.${from}(\\s*)\\}\\}`, 'g'), `{{$1params.${to}$2}}`);
  if (Array.isArray(value)) return value.map((v) => renameInTemplate(v, from, to));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renameInTemplate(v, from, to)]));
  return value;
}

/** A template with param renames ([old key, new key]) applied to its placeholders — what an edited draft will save. */
export function renameTemplateParams<T>(layers: T, renames: [from: string, to: string][]): T {
  let out: unknown = layers;
  for (const [from, to] of renames) out = renameInTemplate(out, from, to);
  return out as T;
}

/** Renames a key of a record keeping its position (params are shown in declaration order). */
function renameKey<T>(rec: Record<string, T>, from: string, to: string): Record<string, T> {
  return Object.fromEntries(Object.entries(rec).map(([k, v]) => [k === from ? to : k, v]));
}

const paramPath = (path: string, name: string) => path === `props.params.${name}` || path.startsWith(`props.params.${name}.`);

/** Renames param `from` → `to` of definition `defName`: the declaration, the template and every instance. */
export function renameParam(project: Project, defName: string, from: string, to: string): void {
  if (from === to) return;
  const def = project.components.find((c) => c.name === defName);
  if (def) {
    def.params = renameKey(def.params, from, to);
    def.layers = renameInTemplate(def.layers, from, to) as ComponentDef['layers'];
  }
  for (const l of componentInstances(project, defName)) {
    if (from in l.props.params) l.props.params = renameKey(l.props.params, from, to);
    const move = <T>(rec: Record<string, T> | undefined) =>
      rec && Object.fromEntries(Object.entries(rec).map(([k, v]) => [paramPath(k, from) ? `props.params.${to}${k.slice(`props.params.${from}`.length)}` : k, v]));
    l.keyframes = move(l.keyframes) as Record<string, Keyframe[]>;
    if (l.expressions) l.expressions = move(l.expressions) as typeof l.expressions;
  }
}

/** Renames a definition and points its instances at the new name (layers still named after it follow too). */
export function renameDefinition(project: Project, from: string, to: string): void {
  if (from === to) return;
  const def = project.components.find((c) => c.name === from);
  if (def) def.name = to;
  for (const l of componentInstances(project, from)) {
    l.props.ref = to;
    if (l.name === from) l.name = to;
  }
}

/**
 * Saves an edited definition (`next` = the draft, params already renamed; `renames` = [old key, new key] pairs): renames
 * rewrite the instances and the draft's template placeholders, then the new definition replaces the old
 * one; instances drop params (and their animation) that no longer exist, values that no longer fit the param's type go
 * back to the default, and instances drawn at the old size follow the new one.
 */
export function applyDefinitionEdit(project: Project, original: string, next: ComponentDef, renames: [from: string, to: string][] = []): void {
  const old = project.components.find((c) => c.name === original);
  if (!old) throw new Error(`componente ${original} não está no projeto`);
  const oldSize = { width: old.width, height: old.height };
  for (const [from, to] of renames) renameParam(project, original, from, to);
  renameDefinition(project, original, next.name);
  // the draft's params already carry the new keys; its template still says {{params.<old>}}
  const saved = structuredClone(next);
  for (const [from, to] of renames) saved.layers = renameInTemplate(saved.layers, from, to) as ComponentDef['layers'];
  const i = project.components.findIndex((c) => c.name === next.name);
  project.components[i] = saved;
  const keep = Object.keys(next.params);
  for (const l of componentInstances(project, next.name)) {
    for (const k of Object.keys(l.props.params)) if (!keep.includes(k)) delete l.props.params[k];
    for (const p of paramProblems(next.params, l.props.params)) delete l.props.params[p.name];
    const stale = (path: string) => path.startsWith('props.params.') && !keep.includes(path.slice('props.params.'.length).split('.')[0]);
    for (const k of Object.keys(l.keyframes)) if (stale(k)) delete l.keyframes[k];
    if (l.expressions) for (const k of Object.keys(l.expressions)) if (stale(k)) delete l.expressions[k];
    if (l.props.width === oldSize.width && l.props.height === oldSize.height) {
      l.props.width = next.width;
      l.props.height = next.height;
    }
  }
}

/**
 * Removes a definition. With instances: refused (`mode: 'refuse'`, returns their count) or each instance becomes a
 * `comp` layer showing the expanded component (same params → one shared comp; the protected timing becomes a linear
 * time remap, so the result plays exactly like before).
 */
export function deleteDefinition(project: Project, name: string, mode: 'refuse' | 'precomp' = 'refuse'): { removed: boolean; instances: number; comps: string[] } {
  const instances = componentInstances(project, name);
  if (instances.length && mode === 'refuse') return { removed: false, instances: instances.length, comps: [] };
  const mod = resolveComponent(project, name);
  const made = new Map<string, string>();
  for (const l of instances) {
    if (!mod) break;
    const key = JSON.stringify(l.props.params);
    let compId = made.get(key);
    if (!compId) {
      const comp: Comp = { ...expandComponent(mod, name, l.props.params, { duration: l.duration }) };
      const taken = new Set((project.comps ?? []).map((c) => c.id));
      compId = `${name.replace(/[^\w-]/g, '_')}`;
      for (let n = 2; taken.has(compId); n++) compId = `${name.replace(/[^\w-]/g, '_')}_${n}`;
      project.comps.push({ ...comp, id: compId, name: `${name}${made.size ? ` ${made.size + 1}` : ''}`, layers: reId(structuredClone(comp.layers), compId) });
      made.set(key, compId);
    }
    // componentTime is piecewise linear: keys at its breakpoints reproduce it exactly
    const L = l.duration;
    const times = [...new Set([0, Math.min(mod.protectIn, L), Math.max(0, L - mod.protectOut), L].map((t) => Math.round(t * 1e6) / 1e6))].sort((a, b) => a - b);
    const remap: Keyframe[] = times.map((t, k) => ({ id: `tr${k}`, time: t, value: componentTime(mod, L, t), easing: { type: 'linear' } }));
    const keyframes = { ...l.keyframes };
    for (const k of Object.keys(keyframes)) if (k.startsWith('props.params.')) delete keyframes[k];
    const target = l as unknown as Layer;
    Object.assign(target, {
      type: 'comp',
      props: { compId, width: l.props.width, height: l.props.height, time: 0, speed: 1, loop: false },
      keyframes: { ...keyframes, 'props.time': remap },
    });
  }
  const i = project.components.findIndex((c) => c.name === name);
  if (i >= 0) project.components.splice(i, 1);
  return { removed: true, instances: instances.length, comps: [...made.values()] };
}

/** Layer ids must be unique in the whole project: `<prefix>:<i>`, with parents, mattes and links remapped. */
function reId(layers: Layer[], prefix: string): Layer[] {
  const map = new Map(layers.map((l, i) => [l.id, `${prefix}:${i}`]));
  const re = (id: string | null | undefined) => (id && map.get(id)) ?? id;
  for (const l of layers) {
    l.id = map.get(l.id)!;
    if (l.parent) l.parent = re(l.parent);
    if (l.matte) l.matte = { ...l.matte, layer: re(l.matte.layer)! };
    for (const list of Object.values(l.expressions ?? {}))
      for (const e of Array.isArray(list) ? list : [list]) if (e.type === 'link') (e as { layer: string }).layer = re((e as { layer: string }).layer)!;
  }
  return layers;
}

/** A new param with a sensible default for its type (the dialog's "+ parâmetro"). */
export function defaultSpec(type: ParamSpec['type']): ParamSpec {
  switch (type) {
    case 'number': return { type, default: 0 };
    case 'color': return { type, default: '#FFFFFF' };
    case 'boolean': return { type, default: false };
    case 'enum': return { type, default: 'a', options: ['a', 'b'] };
    case 'numbers': return { type, default: [] };
    case 'colors': return { type, default: [] };
    default: return { type, default: '' };
  }
}

/** A free param key: base, base2, base3… */
export function freeParamName(params: Record<string, unknown>, base = 'param'): string {
  let n = base;
  for (let k = 2; n in params; k++) n = `${base}${k}`;
  return n;
}
