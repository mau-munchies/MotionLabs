/**
 * Procedurals for agents (Node side): list what exists, test code before using it, add it to a project.
 * The runtime and the built-in library live in src/procedural; this file only wires them to projects and files.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { uid } from '../model/project';
import type { Layer, ParamSpec, Project, ProceduralDef } from '../model/schema';
import { BUILTIN_PROCEDURALS } from '../procedural/library';
import type { ProceduralModule } from '../procedural/runtime';
import { checkDeterminism, type DeterminismReport } from '../procedural/testing';
import { ProjectError, readProject, resolveProjectDir, writeProject } from './io';

export interface ProceduralInfo {
  name: string;
  source: 'builtin' | 'project';
  kind: 'draw' | 'generate';
  description?: string;
  tags?: string[];
  params: Record<string, ParamSpec>;
}

const kindOf = (m: ProceduralModule): 'draw' | 'generate' => (m.generate ? 'generate' : 'draw');

/** Built-ins plus the project's own (a project procedural with a built-in name overrides it). */
export function listProcedurals(project?: Pick<Project, 'procedurals'>): ProceduralInfo[] {
  const own = (project?.procedurals ?? []).map((d): ProceduralInfo => {
    // read in the isolated runner (listed anyway when broken; validation reports the error)
    const info = codeInfo(d.code);
    return { name: d.name, source: 'project', kind: info?.kind ?? 'draw', description: d.description, params: { ...info?.params, ...d.params } };
  });
  const builtins = Object.entries(BUILTIN_PROCEDURALS)
    .filter(([name]) => !own.some((o) => o.name === name))
    .map(([name, m]): ProceduralInfo => ({ name, source: 'builtin', kind: kindOf(m), description: m.description, tags: m.tags, params: m.params ?? {} }));
  return [...own, ...builtins];
}

const describeSpec = (s: ParamSpec) =>
  s.type === 'number' ? `número${s.min !== undefined || s.max !== undefined ? ` ${s.min ?? ''}–${s.max ?? ''}` : ''} = ${s.default}`
  : s.type === 'enum' ? `${s.options.join('|')} = ${s.default}`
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
export function formatProcedurals(list: ProceduralInfo[], withParams: boolean | 'compact' = true): string {
  if (!list.length) return 'Nenhum procedural.';
  return list
    .map((p) => {
      const head = `${p.name}  [${p.source === 'project' ? 'do projeto' : 'embutido'} · ${p.kind}]${p.description ? `\n  ${p.description}` : ''}`;
      if (!withParams) return head;
      if (withParams === 'compact') {
        const all = Object.entries(p.params).map(([k, s]) => compactSpec(k, s));
        return all.length ? `${head}\n  parâmetros: ${all.join(' · ')}` : head;
      }
      const params = Object.entries(p.params).map(([k, s]) => `    ${k} (${describeSpec(s)})${s.label ? ` — ${s.label}` : ''}`);
      return [head, ...params].join('\n');
    })
    .join('\n');
}

export { codeProblem, paramProblems } from './proceduralCheck';
import { codeInfo, codeProblem, failureMessage, paramProblems, runIsolated } from './proceduralCheck';

export interface ProceduralTestResult {
  name: string;
  kind: 'draw' | 'generate';
  report: DeterminismReport;
  /** contact sheet of a temporary project (when requested) */
  sheet?: Buffer;
  times?: number[];
}

/**
 * What to test: agent code (inline or a project procedural) is only ever run in the isolated runner; built-ins are
 * trusted library code and run here.
 */
function targetFor(o: { code?: string; name?: string; project?: Project }):
  | { name: string; def: ProceduralDef; builtin?: undefined }
  | { name: string; builtin: ProceduralModule; def?: undefined } {
  if (o.code) return { name: o.name ?? 'teste', def: { name: o.name ?? 'teste', params: {}, code: o.code } };
  if (!o.name) throw new ProjectError('informe code (o código) ou name (um procedural existente)');
  const own = o.project?.procedurals.find((d) => d.name === o.name);
  if (own) return { name: own.name, def: own };
  const builtin = BUILTIN_PROCEDURALS[o.name];
  if (!builtin) throw new ProjectError(`procedural inexistente: ${o.name} (veja procedural_list)`);
  return { name: o.name, builtin };
}

/**
 * Determinism report for code or a named procedural and, with `stills`, a contact sheet rendered by the real
 * engine in a temporary 1080×1080 project (the procedural fills the frame).
 */
export async function testProcedural(o: {
  code?: string; name?: string; dir?: string; params?: Record<string, unknown>; seed?: number; duration?: number;
  stills?: boolean; width?: number; height?: number; background?: string;
}): Promise<ProceduralTestResult> {
  const project = o.dir ? readProject(o.dir) : undefined;
  const target = targetFor({ code: o.code, name: o.name, project });
  const { name, def } = target;
  const params = o.params ?? {};
  const duration = o.duration ?? 3;
  const run = { seed: o.seed ?? 1, duration, w: o.width ?? 1080, h: o.height ?? 1080, samples: 12 };
  let report: DeterminismReport;
  let kind: 'draw' | 'generate';
  if (target.builtin) {
    const problems = paramProblems(target.builtin.params ?? {}, params);
    if (problems.length) throw new ProjectError(`parâmetros inválidos: ${problems.map((p) => `${p.name}: ${p.message}`).join('; ')}`);
    const b = checkDeterminism(target.builtin, { ...run, params });
    report = b.ok ? b : { ...b, problem: failureMessage(b.problem ?? '') };
    kind = kindOf(target.builtin);
  } else {
    const info = codeInfo(target.def.code);
    if (info) {
      const problems = paramProblems({ ...info.params, ...target.def.params }, params);
      if (problems.length) throw new ProjectError(`parâmetros inválidos: ${problems.map((p) => `${p.name}: ${p.message}`).join('; ')}`);
    }
    const r = runIsolated({ code: target.def.code, spec: target.def.params, values: params, ...run });
    report = r.ok ? r : { ...r, problem: r.stage === 'compile' || r.stage === 'limit' ? r.problem : failureMessage(r.problem ?? '') };
    kind = info?.kind ?? 'draw';
  }
  const result: ProceduralTestResult = { name, kind, report };
  if (!o.stills || !report.ok) return result;

  const W = o.width ?? 1080;
  const H = o.height ?? 1080;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-procedural-'));
  const dir = path.join(tmp, 'teste.motion');
  try {
    const layer = proceduralLayer(name, { width: W, height: H, x: W / 2, y: H / 2, duration, params, seed: o.seed ?? 1 });
    const procedurals = (project?.procedurals ?? []).filter((d) => d.name !== name);
    if (def) procedurals.push({ ...def, name });
    const p = {
      version: 1, name: `teste ${name}`, assets: [], comps: [], procedurals,
      settings: { durationSec: duration, aspect: 'custom', width: W, height: H, fps: 30, background: o.background ?? '#111318' },
      scenes: [{ id: uid('sc'), name: 'teste', start: 0, duration, layers: [layer] }],
    };
    writeProject(dir, p);
    const { renderStills } = await import('./engine');
    const times = Array.from({ length: 8 }, (_, i) => Math.round(((duration - 1 / 30) * i) / 7 * 30) / 30);
    const sheet = await renderStills(dir, { times, columns: 4, thumbWidth: 240 });
    return { ...result, sheet: sheet.sheet, times };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** A procedural layer (plain JSON — the SDK builder lives in src/sdk). */
export function proceduralLayer(fn: string, o: { width: number; height: number; x: number; y: number; duration: number; params?: Record<string, unknown>; seed?: number; name?: string; start?: number }): Layer {
  return {
    id: uid('ly'), name: o.name ?? fn, type: 'procedural', visible: true, locked: false, start: o.start ?? 0, duration: o.duration,
    anchorX: 0.5, anchorY: 0.5, x: o.x, y: o.y, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
    props: { fn, seed: o.seed ?? 1, width: o.width, height: o.height, params: o.params ?? {}, clip: false, time: 0, speed: 1 },
  } as Layer;
}

export function formatTest(r: ProceduralTestResult): string {
  return r.report.ok
    ? `OK — ${r.name} (${r.kind}) é determinístico · ~${r.report.msPerFrame.toFixed(2)} ms/frame no teste · até ${r.report.maxOps} operações por frame`
    : `FALHOU — ${r.name}: ${r.report.problem}`;
}

/**
 * Adds (or replaces) a procedural in project.procedurals after compiling and checking it, optionally placing a
 * layer that uses it. Saves the project.
 */
export function addProcedural(
  dirOrFile: string,
  def: { name: string; code: string; description?: string; params?: Record<string, ParamSpec> },
  o: { replace?: boolean; place?: { scene?: number; x?: number; y?: number; width?: number; height?: number; params?: Record<string, unknown>; seed?: number; start?: number; duration?: number } } = {},
): { project: Project; layer?: Layer } {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const full: ProceduralDef = { name: def.name, description: def.description, params: def.params ?? {}, code: def.code };
  const problem = codeProblem(full, { duration: o.place?.duration });
  if (problem) throw new ProjectError(`procedural ${def.name}: ${problem}`);
  const i = project.procedurals.findIndex((d) => d.name === def.name);
  if (i >= 0 && !o.replace) throw new ProjectError(`já existe um procedural "${def.name}" no projeto (use replace: true no MCP ou --force no CLI para substituir)`);
  if (i >= 0) project.procedurals[i] = full;
  else project.procedurals.push(full);
  let layer: Layer | undefined;
  if (o.place) {
    const si = o.place.scene ?? 0;
    const sc = project.scenes[si];
    if (!sc) throw new ProjectError(`cena inexistente: ${si}`);
    const { width: W, height: H } = project.settings;
    const start = o.place.start ?? 0;
    layer = proceduralLayer(def.name, {
      width: o.place.width ?? W, height: o.place.height ?? H, x: o.place.x ?? W / 2, y: o.place.y ?? H / 2,
      duration: o.place.duration ?? Math.max(1e-3, sc.duration - start), start, params: o.place.params, seed: o.place.seed,
    });
    sc.layers.push(layer);
  }
  const saved = writeProject(dir, project);
  return { project: saved, layer: layer && saved.scenes.flatMap((s) => s.layers).find((l) => l.id === layer!.id) };
}

/** Reads procedural code from a .js file or returns the text as is. */
export function readCode(fileOrCode: string): string {
  if (/\.(m?js|ts)$/i.test(fileOrCode) && fs.existsSync(fileOrCode)) return fs.readFileSync(fileOrCode, 'utf8');
  return fileOrCode;
}
