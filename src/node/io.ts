// Node-side project I/O shared by the CLI, the MCP server and the SDK.
import { parseCube } from '../model/lut';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from 'image-size';
import { z } from 'zod';
import { ASPECT_SIZES, newScene, normalizeProject } from '../model/project';
import { animatablePaths, canonicalPath, getPath, propKind } from '../model/props';
import { ProjectSchema, type Asset, type Aspect, type ComponentDef, type Expression, type Layer, type ParamSpec, type Project, type VectorItem } from '../model/schema';
import { analyzeAsset, audioFileProblem, probeDuration } from '../audio/decode';
import { audioProblems } from '../audio/problems';
import { layerCompRefs } from '../components/refs';
import { vectorLayerFromSvg } from './svgImport';
import { codeInfo, codeProblem, paramProblems } from './proceduralCheck';
import { BUILTIN_PROCEDURALS } from '../procedural/library';
import { componentDefProblems } from './componentCheck';
import { BUILTIN_COMPONENTS } from '../components/library';
import { expandComponent, resolveComponent } from '../components/runtime';
import { probeVideo } from './video';
import { checkModelFile } from '../render/model3d/check';
import { FileLockedError, readTextWithRetry, writeFileAtomic } from './fsRetry';
import { asSetup, commitReplacement, holdPrevious } from './projectReplace';
import { getStyle, STYLE_IDS } from '../styles';
import { resolveVariables } from '../model/variables';
import { diffProjects, type ProjectChanges } from '../model/projectDiff';
import { projectVersion, recallVersion, rememberVersion } from './projectVersion';

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Human-friendly path like `scenes[2].layers[0].props.fontSize`. */
function formatPath(p: PropertyKey[]): string {
  return p.reduce<string>((acc, k) => (typeof k === 'number' ? `${acc}[${k}]` : acc ? `${acc}.${String(k)}` : String(k)), '') || '(root)';
}

const asList = (e: Expression | Expression[]) => (Array.isArray(e) ? e : [e]);

/** Numeric/color fields of the layer's effects and masks, by path ("effects.glow.radius"). */
const isColor = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v);
const STRUCTURAL = new Set(['type', 'name', 'id', 'time', 'hidden']);

function compositingPaths(layer: Layer): string[] {
  const out: string[] = [];
  for (const [group, list] of [['effects', layer.effects ?? []], ['masks', layer.masks ?? []]] as const)
    for (const item of list as { name: string }[])
      for (const [k, v] of Object.entries(item)) if (typeof v === 'number' || isColor(v)) out.push(`${group}.${item.name}.${k}`);
  // vector items by name: props.items.<name>.<field>, groups recurse through .items
  if (layer.type === 'vector') {
    const walk = (items: VectorItem[], prefix: string) => {
      for (const it of items) {
        for (const [k, v] of Object.entries(it)) if (!STRUCTURAL.has(k) && (typeof v === 'number' || isColor(v))) out.push(`${prefix}${it.name}.${k}`);
        if (it.type === 'group') walk(it.items, `${prefix}${it.name}.items.`);
      }
    };
    walk(layer.props.items, 'props.items.');
  }
  return out;
}

/** Vector item names must be unique per group and dot-free (they address keyframe paths). */
function vectorNameIssues(items: VectorItem[], at: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  items.forEach((it, i) => {
    const p = `${at}[${i}].name`;
    if (!it.name || it.name.includes('.')) issues.push({ path: p, message: `nome de item inválido "${it.name}" (não pode ser vazio nem ter ".")` });
    else if (seen.has(it.name)) issues.push({ path: p, message: `nome de item duplicado "${it.name}" no mesmo grupo — "props.items.${it.name}.…" ficaria ambíguo` });
    seen.add(it.name);
    if (it.type === 'group') issues.push(...vectorNameIssues(it.items, `${at}[${i}].items`));
  });
  return issues;
}

/** Checks a property path on a layer; returns an error message or null. */
function pathProblem(layer: Layer, prop: string, project?: Project): string | null {
  if (kindOf(layer, prop, project)) return null;
  const exists = getPath(layer, prop) !== undefined;
  const params = Object.entries(paramSpecOf(layer, project) ?? {})
    .filter(([, s]) => s.type === 'number' || s.type === 'color')
    .map(([k]) => `props.params.${k}`);
  const list = [...new Set([...animatablePaths(layer), ...compositingPaths(layer), ...params])];
  return `${exists ? 'propriedade não animável' : 'propriedade inexistente'} em camada ${layer.type}: "${prop}". Animáveis: ${list.join(', ')}`;
}

/** Param spec of a procedural/component layer (project definition first, then the library). */
function paramSpecOf(layer: Layer, project?: Project): Record<string, ParamSpec> | undefined {
  if (layer.type === 'procedural') {
    const own = project?.procedurals.find((d) => d.name === layer.props.fn);
    return own ? { ...safeParams(own.code), ...own.params } : BUILTIN_PROCEDURALS[layer.props.fn]?.params;
  }
  if (layer.type === 'component') return resolveComponent(project, layer.props.ref)?.params;
  return undefined;
}

/**
 * Kind of an animatable path. "props.params.<name>" of a procedural/component counts even when the instance keeps
 * the default (the value is not written in props.params): the spec says what it is.
 */
function kindOf(layer: Layer, prop: string, project?: Project): 'number' | 'color' | null {
  const k = propKind(layer, prop);
  if (k) return k;
  const m = /^props\.params\.(\w+)$/.exec(prop);
  const s = m ? paramSpecOf(layer, project)?.[m[1]] : undefined;
  return s?.type === 'number' ? 'number' : s?.type === 'color' ? 'color' : null;
}

/** A list of layers that reference each other: a scene or a composition. */
interface Container {
  at: string;
  layers: Layer[];
}

/** Reports `field` chains (parent, matte) that loop back to the layer. */
function chainCycles(c: Container, next: (l: Layer) => string | undefined, field: string, what: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const byId = new Map(c.layers.map((l) => [l.id, l]));
  c.layers.forEach((l, li) => {
    const chain = [l.id];
    for (let cur = byId.get(next(l) ?? ''); cur && cur.id !== l.id; cur = byId.get(next(cur) ?? '')) {
      if (chain.includes(cur.id)) return; // a cycle that does not include `l` — reported on its own members
      chain.push(cur.id);
      if (next(cur) === l.id) {
        issues.push({ path: `${c.at}.layers[${li}].${field}`, message: `ciclo de ${what}: ${[...chain, l.id].join(' → ')}` });
        return;
      }
    }
  });
  return issues;
}

/** References between layers and property paths (parenting, links, mattes, motion paths) that the schema cannot express. */
function layerReferenceIssues(project: Project): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const containers: Container[] = [
    ...project.scenes.map((sc, si) => ({ at: `scenes[${si}]`, layers: sc.layers })),
    ...project.comps.map((cp, ci) => ({ at: `comps[${ci}]`, layers: cp.layers })),
  ];
  const containerOf = new Map<string, string>();
  for (const c of containers) for (const l of c.layers) if (!containerOf.has(l.id)) containerOf.set(l.id, c.at);
  const missing = (id: string) =>
    containerOf.has(id)
      ? `camada ${id} está em outra ${containerOf.get(id)!.startsWith('comps') ? 'composição' : 'cena'} (${containerOf.get(id)}) — só vale a mesma`
      : `camada inexistente: ${id}`;
  const compIds = new Set(project.comps.map((c) => c.id));

  for (const c of containers) {
    const byId = new Map(c.layers.map((l) => [l.id, l]));
    c.layers.forEach((l, li) => {
      const at = `${c.at}.layers[${li}]`;

      for (const [group, list] of [['effects', l.effects ?? []], ['masks', l.masks ?? []]] as const) {
        const seen = new Set<string>();
        (list as { name: string }[]).forEach((item, i) => {
          if (!item.name || item.name.includes('.'))
            issues.push({ path: `${at}.${group}[${i}].name`, message: `nome inválido "${item.name}" (não pode ser vazio nem ter ".")` });
          else if (seen.has(item.name))
            issues.push({ path: `${at}.${group}[${i}].name`, message: `nome duplicado "${item.name}" — "${group}.${item.name}.…" ficaria ambíguo` });
          seen.add(item.name);
        });
      }

      if (l.type === 'vector') issues.push(...vectorNameIssues(l.props.items, `${at}.props.items`));

      for (const [prop, list] of Object.entries(l.keyframes)) {
        if (!list.length) continue;
        const problem = pathProblem(l, prop, project);
        if (problem) {
          issues.push({ path: `${at}.keyframes["${prop}"]`, message: problem });
          continue;
        }
        // values must match the kind of the property
        const kind = kindOf(l, prop, project);
        list.forEach((k, ki) => {
          const okValue = kind === 'number' ? typeof k.value === 'number' && Number.isFinite(k.value) : isColor(k.value);
          if (!okValue)
            issues.push({
              path: `${at}.keyframes["${prop}"][${ki}].value`,
              message: kind === 'number' ? `esperado número, veio ${JSON.stringify(k.value)}` : `esperada cor hex (#RRGGBB), veio ${JSON.stringify(k.value)}`,
            });
        });
      }

      for (const [prop, value] of Object.entries(l.expressions ?? {})) {
        const kind = kindOf(l, prop, project);
        const problem = pathProblem(l, prop, project);
        if (problem) issues.push({ path: `${at}.expressions["${prop}"]`, message: problem });
        asList(value).forEach((e, ei) => {
          const ePath = `${at}.expressions["${prop}"]${Array.isArray(value) ? `[${ei}]` : ''}`;
          const onPath = (prop === 'x' || prop === 'y') && !!l.motionPath?.points.length; // already refused below
          if (e.type === 'loop' && kind && !onPath && (l.keyframes[prop] ?? l.keyframes[canonicalPath(prop)] ?? []).length < 2)
            issues.push({ path: ePath, message: `loop precisa de pelo menos 2 keyframes em "${prop}" (repete o trecho entre o primeiro e o último)` });
          if ((e.type === 'wiggle' || e.type === 'oscillate') && kind === 'color')
            issues.push({ path: ePath, message: `${e.type} só funciona em propriedades numéricas ("${prop}" é cor)` });
          if (e.type !== 'link') return;
          const target = byId.get(e.layer);
          if (!target) return issues.push({ path: `${ePath}.layer`, message: missing(e.layer) });
          const tKind = kindOf(target, e.prop, project);
          if (!tKind) return issues.push({ path: `${ePath}.prop`, message: pathProblem(target, e.prop, project)! });
          if (kind && tKind !== kind)
            issues.push({ path: `${ePath}.prop`, message: `tipos diferentes: "${prop}" é ${kind}, "${e.layer}.${e.prop}" é ${tKind}` });
        });
      }

      if (l.parent) {
        if (l.parent === l.id) issues.push({ path: `${at}.parent`, message: 'a camada não pode ser pai de si mesma' });
        else if (!byId.has(l.parent)) issues.push({ path: `${at}.parent`, message: missing(l.parent) });
      }

      if (l.matte) {
        if (l.matte.layer === l.id) issues.push({ path: `${at}.matte.layer`, message: 'a camada não pode ser matte de si mesma' });
        else if (!byId.has(l.matte.layer)) issues.push({ path: `${at}.matte.layer`, message: missing(l.matte.layer) });
      }

      if (l.type === 'comp' && !compIds.has(l.props.compId))
        issues.push({
          path: `${at}.props.compId`,
          message: `composição inexistente: ${l.props.compId}${compIds.size ? ` (existem: ${[...compIds].join(', ')})` : ' (project.comps está vazio)'}`,
        });

      if (l.motionPath?.points.length) {
        const posKeys = ['x', 'y'].filter((p) => l.keyframes[p]?.length);
        if (posKeys.length)
          issues.push({
            path: `${at}.motionPath`,
            message: `motionPath substitui x/y, então os keyframes de ${posKeys.join(' e ')} seriam ignorados — remova um dos dois`,
          });
        // wiggle/oscillate/posterize add on top of the curve; link/loop would fight it
        for (const p of ['x', 'y']) {
          const value = l.expressions?.[p];
          if (!value) continue;
          asList(value).forEach((e, ei) => {
            if (e.type === 'link' || e.type === 'loop')
              issues.push({
                path: `${at}.expressions["${p}"]${Array.isArray(value) ? `[${ei}]` : ''}`,
                message: `${e.type} em ${p} não combina com motionPath (a curva define a posição). ` +
                  'Use wiggle/oscillate/posterize por cima da curva, ou tire o motionPath',
              });
          });
        }
        const seen = new Set<string>();
        l.motionPath.points.forEach((p, pi) => {
          if (seen.has(p.id)) issues.push({ path: `${at}.motionPath.points[${pi}].id`, message: `id de ponto duplicado: ${p.id}` });
          seen.add(p.id);
        });
      }
    });

    issues.push(...chainCycles(c, (l) => l.parent ?? undefined, 'parent', 'parenting'));
    issues.push(...chainCycles(c, (l) => l.matte?.layer, 'matte.layer', 'mattes'));

    // link cycles over (layer, property) nodes
    const node = (id: string, prop: string) => `${id}|${canonicalPath(prop)}`;
    const edges = new Map<string, string[]>();
    for (const l of c.layers)
      for (const [prop, value] of Object.entries(l.expressions ?? {}))
        for (const e of asList(value)) if (e.type === 'link') edges.set(node(l.id, prop), [...(edges.get(node(l.id, prop)) ?? []), node(e.layer, e.prop)]);
    const state = new Map<string, 'open' | 'done'>();
    const reported = new Set<string>();
    const visit = (n: string, stack: string[]) => {
      state.set(n, 'open');
      for (const m of edges.get(n) ?? []) {
        if (state.get(m) === 'open') {
          const cycle = [...stack.slice(stack.indexOf(m)), m];
          const key = [...cycle].sort().join(',');
          if (reported.has(key)) continue;
          reported.add(key);
          const [id, prop] = n.split('|');
          const li = c.layers.findIndex((l) => l.id === id);
          issues.push({
            path: `${c.at}.layers[${li}].expressions["${prop}"]`,
            message: `ciclo de link: ${cycle.map((x) => x.replace('|', '.')).join(' → ')}`,
          });
        } else if (!state.has(m)) visit(m, [...stack, m]);
      }
      state.set(n, 'done');
    };
    for (const n of edges.keys()) if (!state.has(n)) visit(n, [n]);
  }

  issues.push(...compRecursionIssues(project));
  issues.push(...proceduralIssues(project, containers));
  issues.push(...componentIssues(project, containers));
  return issues;
}

/**
 * Procedurals: the project's own must compile and be deterministic (same time → same drawing, whatever was drawn
 * before); procedural layers must name an existing procedural and pass params that match its spec.
 */
function proceduralIssues(project: Project, containers: Container[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  // procedural time each one is drawn at: longest layer (× speed), or the largest remapped time
  const used = new Map<string, number>();
  for (const c of containers)
    for (const l of c.layers) {
      if (l.type !== 'procedural') continue;
      const remap = l.keyframes['props.time'];
      const t = remap?.length ? Math.max(...remap.map((k) => Number(k.value) || 0)) : l.duration * Math.abs(l.props.speed);
      used.set(l.props.fn, Math.max(used.get(l.props.fn) ?? 0, t));
    }
  project.procedurals.forEach((d, i) => {
    if (seen.has(d.name)) issues.push({ path: `procedurals[${i}].name`, message: `procedural duplicado: ${d.name}` });
    if (BUILTIN_PROCEDURALS[d.name]) issues.push({ path: `procedurals[${i}].name`, message: `o nome ${d.name} já é um procedural da biblioteca; use outro nome` });
    seen.add(d.name);
    const problem = codeProblem(d, { duration: used.get(d.name) });
    if (problem) issues.push({ path: `procedurals[${i}].code`, message: `${d.name}: ${problem}` });
  });
  for (const c of containers)
    c.layers.forEach((l, li) => {
      if (l.type !== 'procedural') return;
      const at = `${c.at}.layers[${li}].props`;
      const own = project.procedurals.find((d) => d.name === l.props.fn);
      const spec = own ? { ...safeParams(own.code), ...own.params } : BUILTIN_PROCEDURALS[l.props.fn]?.params;
      if (!own && !BUILTIN_PROCEDURALS[l.props.fn]) {
        const names = [...project.procedurals.map((d) => d.name), ...Object.keys(BUILTIN_PROCEDURALS)];
        issues.push({ path: `${at}.fn`, message: `procedural inexistente: ${l.props.fn} (existem: ${names.join(', ')})` });
        return;
      }
      for (const p of paramProblems(spec ?? {}, l.props.params)) issues.push({ path: `${at}.params.${p.name}`, message: p.message });
    });
  return issues;
}

/**
 * Components: the project's definitions must declare every placeholder they use and expand with their defaults;
 * instances must reference an existing component, pass params that match its spec (asset params → existing assets)
 * and expand with those params.
 */
function componentIssues(project: Project, containers: Container[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const assetIds = new Set(project.assets.map((a) => a.id));
  const assetProblems = (spec: Record<string, ParamSpec>, values: Record<string, unknown>, at: string) => {
    for (const [k, s] of Object.entries(spec)) {
      const v = k in values ? values[k] : s.default;
      if (s.type === 'asset' && typeof v === 'string' && v && !assetIds.has(v))
        issues.push({ path: `${at}.${k}`, message: `asset inexistente: ${v}${k in values ? '' : ' (valor padrão do parâmetro)'}` });
      if (s.type === 'comp' && typeof v === 'string' && v && !project.comps.some((c) => c.id === v))
        issues.push({ path: `${at}.${k}`, message: `composição inexistente: ${v} (liste-a em project.comps)${k in values ? '' : ' (valor padrão do parâmetro)'}` });
    }
  };
  const seen = new Set<string>();
  const broken = new Set<string>(); // definitions already reported: their instances would only repeat the error
  project.components.forEach((d, i) => {
    if (seen.has(d.name)) issues.push({ path: `components[${i}].name`, message: `componente duplicado: ${d.name}` });
    if (BUILTIN_COMPONENTS[d.name]) issues.push({ path: `components[${i}].name`, message: `o nome ${d.name} já é um componente da biblioteca; use outro nome` });
    seen.add(d.name);
    const defProblems = componentDefProblems(d, `components[${i}]`);
    if (defProblems.length) broken.add(d.name);
    issues.push(...defProblems);
    assetProblems(d.params, {}, `components[${i}].params`);
    issues.push(...templateReferenceIssues(project, d, i));
  });
  issues.push(...componentRecursionIssues(project));
  for (const c of containers)
    c.layers.forEach((l, li) => {
      if (l.type !== 'component') return;
      const at = `${c.at}.layers[${li}].props`;
      const mod = resolveComponent(project, l.props.ref);
      if (!mod) {
        const names = [...project.components.map((d) => d.name), ...Object.keys(BUILTIN_COMPONENTS)];
        issues.push({ path: `${at}.ref`, message: `componente inexistente: ${l.props.ref} (existem: ${names.join(', ')})` });
        return;
      }
      const typed = paramProblems(mod.params, l.props.params);
      const problems = typed.length ? typed : (mod.check?.(l.props.params) ?? []);
      for (const p of problems) issues.push({ path: `${at}.params.${p.name}`, message: p.message });
      assetProblems(mod.params, l.props.params, `${at}.params`);
      if (problems.length || broken.has(l.props.ref)) return;
      try {
        expandComponent(mod, l.props.ref, l.props.params);
      } catch (e) {
        issues.push({ path: `${at}.params`, message: (e as Error).message });
      }
    });
  return issues;
}

/**
 * Inside a component template, parents, mattes and links must point to layers of the same template, without cycles
 * (the expanded composition is checked with the default params; ids are shown as written in the template).
 */
function templateReferenceIssues(project: Project, def: ComponentDef, i: number): ValidationIssue[] {
  const mod = resolveComponent({ components: [def] }, def.name);
  let layers: Layer[];
  try {
    layers = mod ? expandComponent(mod, def.name, {}).layers : [];
  } catch {
    return []; // expansion errors are reported by componentDefProblems
  }
  const at = `components[${i}]`;
  // expanded ids are "<name>:<index>"; show the template's own ids/names instead
  const label = (id: string) => {
    const j = Number(id.slice(def.name.length + 1));
    const raw = def.layers[j] as { id?: unknown; name?: unknown } | undefined;
    return id.startsWith(`${def.name}:`) && raw ? String(raw.id ?? raw.name ?? id) : id;
  };
  const issues: ValidationIssue[] = [];
  const ids = new Set(layers.map((l) => l.id));
  const outside = (field: string, target: string, j: number) =>
    issues.push({ path: `${at}.layers[${j}].${field}`, message: `aponta para "${target}", que não é uma camada deste componente (referências só valem dentro do template)` });
  layers.forEach((l, j) => {
    if (l.parent && !ids.has(l.parent)) outside('parent', l.parent, j);
    if (l.matte && !ids.has(l.matte.layer)) outside('matte.layer', l.matte.layer, j);
    for (const [prop, value] of Object.entries(l.expressions ?? {}))
      asList(value).forEach((e) => e.type === 'link' && !ids.has(e.layer) && outside(`expressions["${prop}"]`, e.layer, j));
  });
  const container = { at, layers };
  for (const issue of [...chainCycles(container, (l) => l.parent ?? undefined, 'parent', 'parenting'), ...chainCycles(container, (l) => l.matte?.layer, 'matte.layer', 'mattes')])
    issues.push({ ...issue, message: issue.message.replace(new RegExp(`${def.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\d+`, 'g'), label) });
  return issues;
}

/** A component must not contain itself, directly or through other project components. */
function componentRecursionIssues(project: Project): ValidationIssue[] {
  const uses = (name: string) => {
    const d = project.components.find((c) => c.name === name);
    return (d?.layers ?? []).flatMap((l, j) => {
      const raw = l as { type?: unknown; props?: { ref?: unknown } };
      return raw.type === 'component' && typeof raw.props?.ref === 'string' ? [{ to: raw.props.ref, j }] : [];
    });
  };
  const issues: ValidationIssue[] = [];
  project.components.forEach((d, i) => {
    const prev = new Map<string, string>();
    const queue = [d.name];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const { to } of uses(cur)) {
        if (to === d.name) {
          const chain = [to];
          for (let x: string | undefined = cur; x && x !== d.name; x = prev.get(x)) chain.unshift(x);
          chain.unshift(d.name);
          const j = uses(d.name).find((u) => u.to === (chain[1] ?? d.name))?.j ?? 0;
          issues.push({ path: `components[${i}].layers[${j}].props.ref`, message: `componente ${d.name} contém a si mesmo (${chain.join(' → ')})` });
          return;
        }
        if (project.components.some((c) => c.name === to) && !prev.has(to) && to !== d.name) {
          prev.set(to, cur);
          queue.push(to);
        }
      }
    }
  });
  return issues;
}

/** Param spec declared inside the code itself (empty when it does not compile — reported elsewhere). */
function safeParams(code: string) {
  // read in the isolated runner: project code never runs inside the validating process
  return codeInfo(code)?.params ?? {};
}

/** A composition must not draw itself, directly or through other compositions. */
function compRecursionIssues(project: Project): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const byId = new Map(project.comps.map((c, ci) => [c.id, { comp: c, ci }]));
  // comp layers and components with a `comp` param (phone-frame.screenComp) both draw a composition
  const uses = (id: string) => (byId.get(id)?.comp.layers ?? []).flatMap((l, li) => layerCompRefs(project, l).map((to) => ({ to, li })));
  project.comps.forEach((comp, ci) => {
    // breadth-first search for a path back to `comp`
    const prev = new Map<string, string>();
    const queue = [comp.id];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const { to } of uses(cur)) {
        if (to === comp.id) {
          const chain = [to];
          for (let x: string | undefined = cur; x && x !== comp.id; x = prev.get(x)) chain.unshift(x);
          chain.unshift(comp.id);
          const li = comp.layers.findIndex((l) => layerCompRefs(project, l).includes(chain[1] ?? comp.id));
          const at = comp.layers[li]?.type === 'component' ? 'props.params' : 'props.compId';
          issues.push({ path: `comps[${ci}].layers[${li}].${at}`, message: `recursão de composições: ${chain.join(' → ')}` });
          return;
        }
        if (byId.has(to) && !prev.has(to) && to !== comp.id) {
          prev.set(to, cur);
          queue.push(to);
        }
      }
    }
  });
  return issues;
}

export function validateProject(data: unknown): { ok: true; project: Project } | { ok: false; issues: ValidationIssue[] } {
  const r = ProjectSchema.safeParse(data);
  if (r.success) {
    const original = r.data;
    const project = resolveVariables(original); // references are checked as they will be drawn ({{var.x}} filled in)
    const issues: ValidationIssue[] = [];
    // references the schema cannot express
    const assetIds = new Set(project.assets.map((a) => a.id));
    const layerIds = new Set<string>();
    const compIds = new Set<string>();
    project.comps.forEach((c, ci) => {
      if (compIds.has(c.id)) issues.push({ path: `comps[${ci}].id`, message: `id de composição duplicado: ${c.id}` });
      compIds.add(c.id);
    });
    const containers = [
      ...project.scenes.map((sc, si) => ({ at: `scenes[${si}]`, layers: sc.layers })),
      ...project.comps.map((cp, ci) => ({ at: `comps[${ci}]`, layers: cp.layers })),
    ];
    for (const c of containers)
      c.layers.forEach((l, li) => {
        if (layerIds.has(l.id)) issues.push({ path: `${c.at}.layers[${li}].id`, message: `id duplicado: ${l.id}` });
        layerIds.add(l.id);
        if (l.type === 'image' && !assetIds.has(l.props.assetId))
          issues.push({ path: `${c.at}.layers[${li}].props.assetId`, message: `asset inexistente: ${l.props.assetId}` });
        if (l.type === 'model' && l.props.screen) {
          if (!project.comps.some((cp) => cp.id === l.props.screen))
            issues.push({ path: `${c.at}.layers[${li}].props.screen`, message: `composição da tela inexistente: ${l.props.screen} (crie-a em comps — 564×1204 enche a tela do celular)` });
          else if (l.props.assetId || l.props.shape !== 'celular')
            issues.push({ path: `${c.at}.layers[${li}].props.screen`, message: 'props.screen (tela viva) só vale para a forma pronta shape: "celular" (sem assetId)' });
        }
        if (l.type === 'model' && !l.props.assetId && !l.props.shape)
          issues.push({ path: `${c.at}.layers[${li}].props`, message: 'camada model sem modelo: informe assetId (um .glb/.obj importado) ou shape (frasco, lata, caixa, esfera, joia, anel)' });
        if (l.type === 'model' && l.props.assetId) {
          const a = project.assets.find((x) => x.id === l.props.assetId);
          if (!a) issues.push({ path: `${c.at}.layers[${li}].props.assetId`, message: `asset inexistente: ${l.props.assetId}` });
          else if (a.type !== 'model')
            issues.push({ path: `${c.at}.layers[${li}].props.assetId`, message: `o asset ${a.id} é ${a.type}, não um modelo 3D (camada model precisa de um .glb ou .obj)` });
        }
        if (l.type === 'video') {
          const a = project.assets.find((x) => x.id === l.props.assetId);
          if (!a) issues.push({ path: `${c.at}.layers[${li}].props.assetId`, message: `asset inexistente: ${l.props.assetId}` });
          else if (a.type !== 'video')
            issues.push({ path: `${c.at}.layers[${li}].props.assetId`, message: `o asset ${a.id} é ${a.type}, não vídeo (camada video precisa de um .mp4/.mov/.webm)` });
          else if (a.duration && l.props.trimIn >= a.duration)
            issues.push({ path: `${c.at}.layers[${li}].props.trimIn`, message: `trimIn ${l.props.trimIn}s passa do fim do vídeo (${a.duration}s)` });
        }
        (l.effects ?? []).forEach((fx, fi) => {
          if (fx.type !== 'lut') return;
          const msg = lutRefProblem(project, fx.assetId);
          if (msg) issues.push({ path: `${c.at}.layers[${li}].effects[${fi}].assetId`, message: msg });
        });
      });
    if (project.settings.grade?.lut) {
      const msg = lutRefProblem(project, project.settings.grade.lut);
      if (msg) issues.push({ path: 'settings.grade.lut', message: msg });
    }
    issues.push(...layerReferenceIssues(project));
    issues.push(...audioProblems(project));
    const { width, height } = project.settings;
    if (width % 2 || height % 2) issues.push({ path: 'settings', message: 'largura e altura precisam ser pares (H.264)' });
    if (issues.length) return { ok: false, issues };
    normalizeProject(original);
    return { ok: true, project: original };
  }
  return { ok: false, issues: r.error.issues.map((i) => ({ path: formatPath(i.path), message: withLayerName(data, i) })) };
}

/** The message with the layer's name in front (agents fix "listras-1", not "scenes[0].layers[3]"). */
function withLayerName(data: unknown, i: z.core.$ZodIssue): string {
  const msg = friendlyZod(i);
  const k = i.path.findIndex((seg, n) => typeof seg === 'number' && i.path[n - 1] === 'layers');
  if (k < 0) return msg;
  let node: unknown = data;
  for (const seg of i.path.slice(0, k + 1)) node = node && typeof node === 'object' ? (node as Record<PropertyKey, unknown>)[seg as never] : undefined;
  const name = node && typeof node === 'object' && 'name' in node ? String((node as { name: unknown }).name) : null;
  if (!name) return msg;
  const rest = i.path.slice(k + 1);
  // the classic: a LayerSpec added after scene() (no duration yet)
  if (rest.length === 1 && rest[0] === 'duration' && node && (node as { duration?: unknown }).duration === undefined)
    return `camada "${name}" sem duration: passe as camadas dentro de scene(nome, duração, [...]) (ou dê duration à camada)`;
  return `camada "${name}": ${msg}`;
}

/** A few schema messages rewritten into something an agent can act on. */
function friendlyZod(i: z.core.$ZodIssue): string {
  if (i.code === 'invalid_key' && i.path.some((p) => p === 'params'))
    return `nome de parâmetro inválido "${String(i.path.at(-1))}": use letras, números e _ (começando por letra ou _), sem hífen nem ponto`;
  return i.message;
}

export function formatIssues(issues: ValidationIssue[]): string {
  return issues.map((i) => `- ${i.path}: ${i.message}`).join('\n');
}

export class ProjectError extends Error {
  constructor(message: string, public issues: ValidationIssue[] = []) {
    super(issues.length ? `${message}\n${formatIssues(issues)}` : message);
  }
}

/** O projeto mudou depois da versão que o agente leu (baseVersion): nada foi gravado. */
export class ConflictError extends ProjectError {
  constructor(
    public base: string,
    public current: string | null,
    /** o que mudou entre a versão lida e a atual; null se a versão lida não está mais guardada */
    public changes: ProjectChanges | null,
  ) {
    super(
      `o projeto mudou desde a versão ${base} que você leu (agora ${current ?? 'sem project.json'}) — nada foi gravado` +
        (changes ? '' : '; a versão que você leu não está mais guardada, então não sei dizer o que mudou'),
    );
  }
}

/** Lança ConflictError se o project.json atual não é a versão `base` (sem gravar nada). */
export function assertBaseVersion(dirOrFile: string, base: string): void {
  const dir = resolveProjectDir(dirOrFile);
  const current = projectVersion(dir);
  if (current === base) return;
  let changes: ProjectChanges | null = null;
  const before = recallVersion(dir, base);
  if (before && current) {
    try {
      changes = diffProjects(before, JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')));
    } catch {
      changes = null;
    }
  }
  throw new ConflictError(base, current, changes);
}

/** JSON Schema (draft 2020-12) of project.json — hand it to any LLM or validator. */
export function projectJsonSchema(): object {
  // repeated subschemas (layers, vector items, keyframes) as $defs: ~8× smaller for agents' context
  return z.toJSONSchema(ProjectSchema, { io: 'input', target: 'draft-2020-12', reused: 'ref' });
}

// ---------- folders ----------
/** Accepts a `.motion` folder or a path to its project.json. */
export function resolveProjectDir(p: string): string {
  const abs = path.resolve(p);
  return path.basename(abs) === 'project.json' ? path.dirname(abs) : abs;
}

export function readProject(dirOrFile: string): Project {
  const dir = resolveProjectDir(dirOrFile);
  const file = path.join(dir, 'project.json');
  if (!fs.existsSync(file)) throw new ProjectError(`project.json não encontrado em ${dir}`);
  let text: string;
  try {
    text = readTextWithRetry(file);
  } catch (e) {
    // a locked file is not an invalid one: say what to do (FileLockedError), not "JSON inválido"
    throw new ProjectError((e as Error).message);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new ProjectError(`project.json inválido (JSON): ${(e as Error).message}`);
  }
  const r = validateProject(data);
  if (!r.ok) throw new ProjectError(`project.json não passou na validação (${file})`, r.issues);
  return r.project;
}

/** `baseVersion`: a versão que o agente leu; se o projeto mudou depois, recusa com ConflictError sem gravar. */
export function writeProject(dirOrFile: string, data: unknown, opts: { baseVersion?: string } = {}): Project {
  const dir = resolveProjectDir(dirOrFile);
  const r = validateProject(data);
  if (!r.ok) throw new ProjectError('Projeto inválido — nada foi gravado', r.issues);
  if (opts.baseVersion) assertBaseVersion(dir, opts.baseVersion);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  try {
    // temp file + rename with retries; a lasting lock removes the temp file and explains (QA P3-42 / P3-50)
    writeFileAtomic(path.join(dir, 'project.json'), JSON.stringify(r.project, null, 2));
  } catch (e) {
    if (e instanceof FileLockedError) throw new ProjectError(e.message);
    throw e;
  }
  // after createProject(overwrite): this is the new project, the previous one is no longer kept aside
  commitReplacement(dir);
  rememberVersion(dir);
  return r.project;
}

export interface CreateOptions {
  name?: string;
  aspect?: Exclude<Aspect, 'custom'>;
  /** multiplier on the 1080-based size: 1 = 1080p, 2 = 4K */
  quality?: number;
  width?: number;
  height?: number;
  fps?: number;
  background?: string;
  duration?: number;
  /**
   * replace a project already there. The previous project.json stays aside until writeProject saves the new one: if
   * the script fails or is stopped (Ctrl+C) before that — a recipe refused, an invalid project — it comes back instead
   * of the empty project (kept meanwhile in .project.previous.json)
   */
  overwrite?: boolean;
  /** a ready-made style id (`motionlabs styles`): sets settings.style and the style's background */
  style?: string;
}

export function createProject(dir: string, opts: CreateOptions = {}): { dir: string; project: Project } {
  const abs = resolveProjectDir(dir);
  const exists = fs.existsSync(path.join(abs, 'project.json'));
  if (exists && !opts.overwrite)
    throw new ProjectError(`Já existe um projeto em ${abs} (use overwrite para substituir)`);
  const aspect = opts.aspect ?? '16:9';
  const [bw, bh] = ASPECT_SIZES[aspect];
  const q = opts.quality ?? 1;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const width = even(opts.width ?? bw * q);
  const height = even(opts.height ?? bh * q);
  const duration = opts.duration ?? 5;
  const style = opts.style ? getStyle(opts.style) : undefined;
  if (opts.style && !style) throw new ProjectError(`estilo inexistente: ${opts.style} (existem: ${STYLE_IDS.join(', ')})`);
  const project: Project = {
    version: 1,
    name: opts.name ?? path.basename(abs).replace(/\.motion$/, ''),
    settings: {
      durationSec: duration,
      aspect: opts.width || opts.height ? 'custom' : aspect,
      width,
      height,
      fps: opts.fps ?? 30,
      background: opts.background ?? style?.palette.background ?? '#0f1115',
      shutterAngle: 180,
      motionBlurSamples: 8,
      ...(style ? { style: style.id } : {}),
    },
    scenes: [newScene('Cena 1', duration)],
    assets: [],
    comps: [],
    procedurals: [],
    components: [],
    audio: [],
    markers: [],
  };
  // replacing: the previous project waits aside until the new one is saved (the empty skeleton is not "saved")
  if (exists) holdPrevious(abs);
  return { dir: abs, project: asSetup(() => writeProject(abs, project)) };
}

// ---------- assets ----------
const EXT_TYPE: Record<string, Asset['type']> = {
  '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image',
  '.svg': 'svg', '.ttf': 'font', '.otf': 'font', '.woff2': 'font', '.woff': 'font',
  '.mp3': 'audio', '.wav': 'audio', '.m4a': 'audio', '.aac': 'audio', '.ogg': 'audio', '.flac': 'audio',
  '.mp4': 'video', '.mov': 'video', '.m4v': 'video', '.webm': 'video',
  '.cube': 'lut',
  '.glb': 'model', '.obj': 'model', '.mtl': 'material',
};

/** a LUT reference (settings.grade.lut / lut effect) must name an imported `.cube` asset */
function lutRefProblem(project: Project, id: string): string | null {
  if (!id) return 'escolha o LUT: importe um .cube (motionlabs assets <pasta> filme.cube / importAssets) e use o id do asset';
  const a = project.assets.find((x) => x.id === id);
  if (!a) return `asset inexistente: ${id}`;
  if (a.type !== 'lut') return `o asset ${a.id} é ${a.type}, não um LUT (.cube)`;
  return null;
}

function safeStem(name: string) {
  return name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'arquivo';
}

/** Guesses a font file's weight from its name ("Inter-Bold.ttf" → 700). */
export function guessFontWeight(fileName: string): number {
  const n = fileName.toLowerCase();
  const num = n.match(/(?:^|[-_ ])([1-9]00)(?:[-_ .]|$)/);
  if (num) return Number(num[1]);
  const table: [RegExp, number][] = [
    [/extra-?bold|ultra-?bold/, 800], [/semi-?bold|demi-?bold/, 600], [/black|heavy/, 900], [/bold/, 700],
    [/medium/, 500], [/extra-?light|ultra-?light/, 200], [/light/, 300], [/thin|hairline/, 100],
  ];
  return table.find(([re]) => re.test(n))?.[1] ?? 400;
}

function fontFamilyFromName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '');
  // "Fredoka-Bold" → "Fredoka"; "fredoka-latin-700-normal" → "fredoka"
  const base = stem.split(/[-_ ](?:latin|ext|regular|normal|italic|bold|semibold|medium|light|black|thin|extrabold|[1-9]00)\b/i)[0];
  return (base || stem).replace(/[-_]+/g, ' ').trim();
}

function svgSize(svg: string): [number, number] {
  const num = (attr: string) => {
    const m = svg.match(new RegExp(`<svg[^>]*\\s${attr}="([\\d.]+)(?:px)?"`));
    return m ? Number(m[1]) : NaN;
  };
  let w = num('width');
  let h = num('height');
  if (!(w && h)) {
    const vb = svg.match(/viewBox="[\d.\-]+[ ,]+[\d.\-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/);
    if (vb) [w, h] = [Number(vb[1]), Number(vb[2])];
  }
  return [Math.round(w) || 512, Math.round(h) || 512];
}

export interface ImportOptions {
  /** font family name to register (fonts only) — applies to EVERY font of the call; per file: pass { file, fontFamily } */
  fontFamily?: string;
  /** font weight (fonts only) — applies to every font of the call; per file: { file, fontWeight }. Default: from the file name */
  fontWeight?: number;
}

/** One file to import, with its own font family/weight (a family's Regular and Bold in one call). */
export interface ImportFile {
  file: string;
  fontFamily?: string;
  fontWeight?: number;
}

/**
 * Copies files into `<dir>/assets/` (bytes unchanged, content-addressed) and adds them to project.json.
 * Importing the same content twice returns the existing asset. Fonts: `opts.fontFamily/fontWeight` apply to all the
 * fonts of the call; to give each file its own, pass `{ file, fontFamily, fontWeight }` entries, e.g.
 * importAssets(dir, [{ file: 'Marca-Regular.ttf', fontFamily: 'Marca', fontWeight: 400 }, { file: 'Marca-Bold.ttf', fontFamily: 'Marca', fontWeight: 700 }]).
 */
export function importAssets(dirOrFile: string, files: (string | ImportFile)[], opts: ImportOptions = {}): Asset[] {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const out: Asset[] = [];
  const importOne = (entry: string | ImportFile): Asset => {
    const file = typeof entry === 'string' ? entry : entry.file;
    const own: Partial<ImportFile> = typeof entry === 'string' ? {} : entry;
    const src = path.resolve(file);
    if (!fs.existsSync(src)) throw new ProjectError(`Arquivo não encontrado: ${src}`);
    const ext = path.extname(src).toLowerCase();
    const type = EXT_TYPE[ext];
    if (!type) throw new ProjectError(`Formato não suportado: ${src}. Use PNG, JPG, WebP, SVG, TTF, OTF, WOFF, WOFF2, áudio (MP3, WAV, M4A, AAC, OGG, FLAC), vídeo (MP4, MOV, M4V, WebM) LUT 3D (.cube) ou modelo 3D (.glb, .obj + .mtl).`);
    // read before copying: a video that ffprobe cannot read is refused without touching the project
    const video = type === 'video' ? probeVideo(src) : null;
    if (type === 'audio') {
      const problem = audioFileProblem(src);
      if (problem) throw new ProjectError(`Áudio inválido: ${problem}`);
    }
    const data = fs.readFileSync(src);
    if (type === 'lut') {
      try {
        parseCube(data.toString('utf8'));
      } catch (e) {
        throw new ProjectError(`LUT inválido (${path.basename(src)}): ${(e as Error).message}`);
      }
    }
    // 3D models: parsed now (a file the renderer cannot draw is refused); the .mtl / textures an .obj names are
    // imported from next to it and recorded in `refs`
    let model: { triangles: number; refs: Record<string, string> } | null = null;
    if (type === 'model' || type === 'material') {
      let info;
      try {
        info = checkModelFile(new Uint8Array(data), ext);
      } catch (e) {
        throw new ProjectError(`${type === 'model' ? 'Modelo 3D' : 'Material'} inválido (${path.basename(src)}): ${(e as Error).message}`);
      }
      const refs: Record<string, string> = {};
      for (const name of info.references) {
        const near = path.resolve(path.dirname(src), name.replace(/\\/g, '/'));
        const listed = files.map((f) => path.resolve(typeof f === 'string' ? f : f.file)).find((f) => path.basename(f).toLowerCase() === path.basename(near).toLowerCase());
        const dep = fs.existsSync(near) ? near : listed;
        if (!dep) {
          console.warn(`aviso: ${path.basename(src)} usa "${name}", que não está ao lado dele — importe-o junto (o modelo usa a cor base sem ele)`);
          continue;
        }
        refs[name] = importOne(dep).id;
      }
      model = { triangles: info.triangles, refs };
    }
    const hash = createHash('sha256').update(data).digest('hex');
    const existing = project.assets.find((a) => a.hash === hash);
    if (existing) {
      if (model && Object.keys(model.refs).length) existing.refs = { ...existing.refs, ...model.refs };
      return existing;
    }
    const originalName = path.basename(src);
    const relativePath = `assets/${hash.slice(0, 12)}-${safeStem(path.basename(src, ext))}${ext}`;
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, relativePath), data);
    const asset: Asset = { id: `as_${hash.slice(0, 10)}`, originalName, relativePath, type, hash };
    if (type === 'font') {
      asset.fontFamily = own.fontFamily ?? opts.fontFamily ?? fontFamilyFromName(originalName);
      asset.fontWeight = own.fontWeight ?? opts.fontWeight ?? guessFontWeight(originalName);
    } else if (type === 'svg') {
      [asset.width, asset.height] = svgSize(data.toString('utf8'));
    } else if (video) {
      // frames are extracted on demand (or by prepareVideoFrames) into .cache/video/<hash>
      Object.assign(asset, video);
    } else if (type === 'audio') {
      // duration + beat/loudness analysis next to the file (best effort: needs ffmpeg)
      asset.duration = probeDuration(path.join(dir, relativePath)) ?? undefined;
      try {
        analyzeAsset(dir, asset);
      } catch {
        /* no ffmpeg or unreadable file: the asset still imports; `motionlabs audio analyze` can retry */
      }
    } else if (type === 'lut') {
      // validated above (parseCube); nothing else to record
    } else if (model) {
      if (type === 'model') asset.triangles = model.triangles;
      if (Object.keys(model.refs).length) asset.refs = model.refs;
    } else {
      const s = imageSize(data);
      asset.width = s.width;
      asset.height = s.height;
    }
    project.assets.push(asset);
    return asset;
  };
  for (const entry of files) {
    const a = importOne(entry);
    if (!out.includes(a)) out.push(a);
  }
  asSetup(() => writeProject(dir, project));
  return out;
}

/** Writes an SVG string as an asset (handy for generated shapes: waves, stickers, icons). */
export function importSvgString(dirOrFile: string, name: string, svg: string): Asset {
  const dir = resolveProjectDir(dirOrFile);
  const tmpDir = fs.mkdtempSync(path.join(dir, '.svg-'));
  const tmp = path.join(tmpDir, `${safeStem(name)}.svg`);
  fs.writeFileSync(tmp, svg);
  try {
    return importAssets(dir, [tmp])[0];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Writes GLB bytes (e.g. `mesh.toGlb([...])` from the SDK) as a model asset — for 3D models made in code.
 *   const [joia] = [importGlb(dir, 'joia', mesh.toGlb([mesh.part(mesh.torusKnot(), { color: '#E8B04A', metallic: 1 })]))];
 */
export function importGlb(dirOrFile: string, name: string, glb: Uint8Array): Asset {
  const dir = resolveProjectDir(dirOrFile);
  const tmpDir = fs.mkdtempSync(path.join(dir, '.glb-'));
  const tmp = path.join(tmpDir, `${safeStem(name)}.glb`);
  fs.writeFileSync(tmp, glb);
  try {
    return importAssets(dir, [tmp])[0];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export interface SvgLayerOptions {
  /** scale the SVG uniformly to fit this box (px); default: 1 SVG unit = 1 px */
  fit?: { width: number; height: number };
  /** position of the SVG center; default: center of the frame */
  x?: number;
  y?: number;
  /** scene index (0-based); default 0 */
  scene?: number;
  name?: string;
}

/**
 * Turns an SVG (file path or SVG text) into an editable `vector` layer, adds it on top of a scene
 * for the whole scene duration and saves project.json. Returns the new layer.
 */
export function addSvgLayer(dirOrFile: string, fileOrSvg: string, o: SvgLayerOptions = {}): { layer: Layer; scene: number; project: Project } {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const si = o.scene ?? 0;
  const sc = project.scenes[si];
  if (!sc) throw new ProjectError(`cena inexistente: ${si} (o projeto tem ${project.scenes.length}; índices começam em 0)`);
  const isText = fileOrSvg.trimStart().startsWith('<');
  if (!isText && !fs.existsSync(fileOrSvg)) throw new ProjectError(`Arquivo não encontrado: ${path.resolve(fileOrSvg)}`);
  const source = isText ? fileOrSvg : fs.readFileSync(fileOrSvg, 'utf8');
  if (!/<svg[\s>]/i.test(source))
    throw new ProjectError(`não é um SVG: ${isText ? 'o texto informado' : path.resolve(fileOrSvg)} (não encontrei a tag <svg>)`);
  const spec = vectorLayerFromSvg(isText ? fileOrSvg : path.resolve(fileOrSvg), {
    fit: o.fit,
    x: o.x ?? project.settings.width / 2,
    y: o.y ?? project.settings.height / 2,
    ...(o.name ? { name: o.name } : {}),
  });
  if (!(spec.props as { items?: unknown[] }).items?.length) throw new ProjectError('o SVG não tem nenhuma forma visível (fill ou stroke)');
  const { fromEnd: _fromEnd, ...rest } = spec;
  const layer = { ...rest, start: 0, duration: sc.duration } as Layer;
  sc.layers.push(layer);
  const saved = writeProject(dir, project);
  return { layer: saved.scenes[si].layers[saved.scenes[si].layers.length - 1], scene: si, project: saved };
}

/** Short human summary of a project (for agents and CLIs). */
export function describeProject(project: Project): string {
  const { width, height, fps, durationSec } = project.settings;
  const lines = [
    `${project.name} · ${width}×${height} · ${fps} fps · ${durationSec.toFixed(2)}s · ${Math.round(durationSec * fps)} frames`,
    ...project.scenes.map(
      (s, i) => `  ${i + 1}. ${s.name} [${s.start.toFixed(2)}–${(s.start + s.duration).toFixed(2)}s] ${s.layers.length} camadas`,
    ),
    `  assets: ${project.assets.map((a) => `${a.id} (${a.type}${a.fontFamily ? ` ${a.fontFamily} ${a.fontWeight ?? 400}` : a.width ? ` ${a.width}×${a.height}` : ''})`).join(', ') || 'nenhum'}`,
  ];
  return lines.join('\n');
}
