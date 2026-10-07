/**
 * Components for agents (Node side): list, preview and define. The runtime and the built-in library live in
 * src/components; this file wires them to projects and files.
 */
import fs from 'node:fs';
import { assetFile } from './assetPath';
import os from 'node:os';
import path from 'node:path';
import { BUILTIN_COMPONENTS } from '../components/library';
import { expandComponent, resolveComponent, type ComponentModule } from '../components/runtime';
import { uid } from '../model/project';
import type { ComponentDef, Layer, ParamSpec, Project } from '../model/schema';
import { ProjectError, readProject, resolveProjectDir, writeProject } from './io';
import { paramProblems } from './proceduralCheck';

export interface ComponentInfo {
  name: string;
  source: 'builtin' | 'project';
  description?: string;
  tags?: string[];
  width: number;
  height: number;
  duration: number;
  protectIn: number;
  protectOut: number;
  params: Record<string, ParamSpec>;
}

const info = (name: string, source: ComponentInfo['source'], m: Omit<ComponentModule, 'build'>): ComponentInfo => ({
  name, source, description: m.description, tags: m.tags, width: m.width, height: m.height, duration: m.duration,
  protectIn: m.protectIn, protectOut: m.protectOut, params: m.params,
});

/** Built-ins plus the project's own (a project component with a built-in name overrides it). */
export function listComponents(project?: Pick<Project, 'components'>): ComponentInfo[] {
  const own = (project?.components ?? []).map((d) => info(d.name, 'project', d));
  const builtins = Object.entries(BUILTIN_COMPONENTS).filter(([n]) => !own.some((o) => o.name === n)).map(([n, m]) => info(n, 'builtin', m));
  return [...own, ...builtins];
}

const describeSpec = (s: ParamSpec) =>
  s.type === 'number' ? `número${s.min !== undefined || s.max !== undefined ? ` ${s.min ?? ''}–${s.max ?? ''}` : ''} = ${s.default}`
  : s.type === 'enum' ? `${s.options.join('|')} = ${s.default}`
  : s.type === 'asset' ? `asset (id de imagem) = ${JSON.stringify(s.default)}`
  : s.type === 'comp' ? `comp (id de composição do projeto) = ${JSON.stringify(s.default)}`
  : `${s.type} = ${JSON.stringify(s.default)}`;

/** "name: type = default [min–max]" — one short entry per param for the compact listing. */
const compactSpec = (k: string, s: ParamSpec) => {
  const short = (v: unknown) => {
    const t = JSON.stringify(v);
    return t.length > 28 ? `${t.slice(0, 25)}…` : t;
  };
  if (s.type === 'number') return `${k}: número = ${s.default}${s.min !== undefined || s.max !== undefined ? ` [${s.min ?? ''}–${s.max ?? ''}]` : ''}`;
  if (s.type === 'enum') return `${k}: ${s.options.join('|')} = ${s.default}`;
  return `${k}: ${s.type} = ${short(s.default)}`;
};

/** withParams: true = one line per param (with labels), 'compact' = all params on one line, false = none. */
export function formatComponents(list: ComponentInfo[], withParams: boolean | 'compact' = true): string {
  if (!list.length) return 'Nenhum componente.';
  return list
    .map((c) => {
      const head = `${c.name}  [${c.source === 'project' ? 'do projeto' : 'embutido'} · ${c.width}×${c.height} · ${c.duration}s` +
        `${c.protectIn || c.protectOut ? ` · protege ${c.protectIn}s no início, ${c.protectOut}s no fim` : ''}]${c.description ? `\n  ${c.description}` : ''}`;
      if (!withParams) return head;
      if (withParams === 'compact') {
        const all = Object.entries(c.params).map(([k, s]) => compactSpec(k, s));
        return all.length ? `${head}\n  parâmetros: ${all.join(' · ')}` : head;
      }
      return [head, ...Object.entries(c.params).map(([k, s]) => `    ${k} (${describeSpec(s)})${s.label ? ` — ${s.label}` : ''}`)].join('\n');
    })
    .join('\n');
}

export { componentDefProblems } from './componentCheck';
import { componentDefProblems } from './componentCheck';

/** A component instance layer (plain JSON — the SDK builder lives in src/sdk). */
export function componentLayer(ref: string, m: Pick<ComponentModule, 'width' | 'height' | 'duration'>, o: {
  x: number; y: number; width?: number; height?: number; duration?: number; start?: number; params?: Record<string, unknown>; name?: string;
}): Layer {
  return {
    id: uid('ly'), name: o.name ?? ref, type: 'component', visible: true, locked: false, start: o.start ?? 0, duration: o.duration ?? m.duration,
    anchorX: 0.5, anchorY: 0.5, x: o.x, y: o.y, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
    props: { ref, params: o.params ?? {}, width: o.width ?? m.width, height: o.height ?? m.height },
  } as Layer;
}

/**
 * Renders a contact sheet of a temporary project with one instance (a project component needs `dir`, or pass the
 * definition inline). The frame is the component size plus a margin; `duration` stretches the instance.
 */
export async function previewComponent(o: {
  ref?: string; def?: ComponentDef; dir?: string; params?: Record<string, unknown>; duration?: number; background?: string; frames?: number;
}): Promise<{ sheet: Buffer; times: number[]; name: string }> {
  const project = o.dir ? readProject(o.dir) : undefined;
  const components = (project?.components ?? []).filter((c) => !o.def || c.name !== o.def.name);
  if (o.def) components.push(o.def);
  const name = o.def?.name ?? o.ref;
  if (!name) throw new ProjectError('informe ref (nome do componente) ou def (definição completa)');
  if (o.duration !== undefined && !(o.duration > 0)) throw new ProjectError('duration precisa ser > 0');
  // the same checks as component_add, so a preview never passes what saving would refuse
  if (o.def) {
    const problems = componentDefProblems(o.def, 'def');
    if (problems.length) throw new ProjectError(`componente ${o.def.name} inválido`, problems);
  }
  const mod = resolveComponent({ components }, name);
  if (!mod) throw new ProjectError(`componente inexistente: ${name} (veja component_list)`);
  const params = o.params ?? {};
  const problems = paramProblems(mod.params, params);
  if (problems.length) throw new ProjectError(`parâmetros inválidos: ${problems.map((p) => `${p.name}: ${p.message}`).join('; ')}`);
  expandComponent(mod, name, params); // readable error before rendering

  const pad = 40;
  const even = (n: number) => Math.ceil(n / 2) * 2;
  const W = even(mod.width + pad * 2);
  const H = even(mod.height + pad * 2);
  const duration = o.duration ?? mod.duration;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-component-'));
  const dir = path.join(tmp, 'preview.motion');
  try {
    const p = {
      version: 1, name: `preview ${name}`, assets: project?.assets ?? [], comps: [], procedurals: project?.procedurals ?? [], components,
      settings: { durationSec: duration, aspect: 'custom', width: W, height: H, fps: 30, background: o.background ?? '#111318' },
      scenes: [{ id: uid('sc'), name: 'preview', start: 0, duration, layers: [componentLayer(name, mod, { x: W / 2, y: H / 2, duration, params })] }],
    };
    // assets are referenced from the original folder: copy the files the project uses
    if (project && o.dir)
      for (const a of project.assets) {
        let src: string;
        let dst: string;
        try {
          src = assetFile(resolveProjectDir(o.dir), a.relativePath);
          dst = assetFile(dir, a.relativePath);
        } catch {
          continue;
        }
        if (fs.existsSync(src)) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(src, dst);
        }
      }
    writeProject(dir, p);
    const { renderStills } = await import('./engine');
    const n = o.frames ?? 10;
    const times = Array.from({ length: n }, (_, i) => Math.round(((duration - 1 / 30) * i) / (n - 1) * 30) / 30);
    const r = await renderStills(dir, { times, columns: 5, thumbWidth: Math.min(320, Math.max(160, Math.round(1600 / 5))) });
    return { sheet: r.sheet, times, name };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Adds (or replaces) a component definition in the project after checking it; optionally places an instance. */
export function addComponent(
  dirOrFile: string,
  def: ComponentDef,
  o: { replace?: boolean; place?: { scene?: number; x?: number; y?: number; width?: number; height?: number; params?: Record<string, unknown>; start?: number; duration?: number } } = {},
): { project: Project; layer?: Layer } {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const problems = componentDefProblems(def, 'componente');
  if (problems.length) throw new ProjectError(`componente ${def.name} inválido — nada foi gravado`, problems);
  const i = project.components.findIndex((c) => c.name === def.name);
  if (i >= 0 && !o.replace) throw new ProjectError(`já existe um componente "${def.name}" no projeto (use replace: true no MCP ou --force no CLI para substituir)`);
  if (i >= 0) project.components[i] = def;
  else project.components.push(def);
  let layer: Layer | undefined;
  if (o.place) {
    const sc = project.scenes[o.place.scene ?? 0];
    if (!sc) throw new ProjectError(`cena inexistente: ${o.place.scene}`);
    const { width: W, height: H } = project.settings;
    layer = componentLayer(def.name, def, {
      x: o.place.x ?? W / 2, y: o.place.y ?? H / 2, width: o.place.width, height: o.place.height, params: o.place.params,
      start: o.place.start, duration: o.place.duration ?? Math.min(def.duration, sc.duration - (o.place.start ?? 0)),
    });
    sc.layers.push(layer);
  }
  const saved = writeProject(dir, project);
  return { project: saved, layer: layer && saved.scenes.flatMap((s) => s.layers).find((l) => l.id === layer!.id) };
}
