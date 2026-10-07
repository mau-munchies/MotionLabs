/**
 * Reframing a project folder to another format (`motionlabs reframe`, MCP project_reframe): the pure core
 * (src/model/reframe.ts) fits each scene's content into the new frame; this writes the result — by default a copy
 * next to the original (`<name>-9x16.motion`, assets copied), never over the original unless asked (`inPlace`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ASPECT_SIZES } from '../model/project';
import { reframeProject, type ReframeOptions, type ReframeReport } from '../model/reframe';
import type { Aspect, Project } from '../model/schema';
import { ProjectError, readProject, resolveProjectDir, writeProject } from './io';

export type ReframeAspect = Exclude<Aspect, 'custom'>;
export const REFRAME_ASPECTS = Object.keys(ASPECT_SIZES) as ReframeAspect[];

export interface ReframeDirOptions extends ReframeOptions {
  /** folder of the reframed copy (default: `<name>-<w>x<h ratio>.motion` next to the original) */
  out?: string;
  /** write over the original project instead of a copy */
  inPlace?: boolean;
  /** replace an existing project at `out` */
  force?: boolean;
}

export interface ReframeResult {
  /** the folder written */
  dir: string;
  project: Project;
  report: ReframeReport;
  /** size before → after */
  from: { width: number; height: number; aspect: Aspect };
  to: { width: number; height: number; aspect: ReframeAspect };
}

/** the new size: the aspect's base size at the project's current quality (1080- or 4K-based), even numbers */
export function reframeSize(project: Pick<Project, 'settings'>, aspect: ReframeAspect): { width: number; height: number } {
  const quality = Math.min(project.settings.width, project.settings.height) / 1080;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const [w, h] = ASPECT_SIZES[aspect];
  return { width: even(w * quality), height: even(h * quality) };
}

/** `lancamento.motion` + 9:16 → `lancamento-9x16.motion`, next to it */
export function reframeTarget(dir: string, aspect: ReframeAspect): string {
  const base = path.basename(dir).replace(/\.motion$/, '');
  return path.join(path.dirname(dir), `${base}-${aspect.replace(':', 'x')}.motion`);
}

/** Reframes the project in `dirOrFile` to `aspect` and writes it (see the module comment). */
export function reframeDir(dirOrFile: string, aspect: string, o: ReframeDirOptions = {}): ReframeResult {
  if (!(REFRAME_ASPECTS as string[]).includes(aspect)) throw new ProjectError(`formato inválido: ${aspect} (use ${REFRAME_ASPECTS.join(', ')})`);
  const a = aspect as ReframeAspect;
  const src = resolveProjectDir(dirOrFile);
  const project = readProject(src);
  const from = { width: project.settings.width, height: project.settings.height, aspect: project.settings.aspect };
  const size = reframeSize(project, a);
  const report = reframeProject(project, size.width, size.height, o);
  project.settings.aspect = a;

  const dest = o.inPlace ? src : path.resolve(o.out ?? reframeTarget(src, a));
  if (!o.inPlace) {
    if (path.resolve(dest) === path.resolve(src)) throw new ProjectError('o destino é o próprio projeto: use inPlace (--in-place) para reenquadrar o original');
    if (fs.existsSync(path.join(dest, 'project.json')) && !o.force)
      throw new ProjectError(`já existe um projeto em ${dest} (use --force para substituir, ou --out <outra pasta>)`);
    fs.mkdirSync(dest, { recursive: true });
    // the assets travel with the copy (relative paths in project.json keep working); the render caches do not
    const assets = path.join(src, 'assets');
    if (fs.existsSync(assets)) fs.cpSync(assets, path.join(dest, 'assets'), { recursive: true, force: true });
  }
  writeProject(dest, project);
  return { dir: dest, project, report, from, to: { ...size, aspect: a } };
}

/** "9:16 1080×1920 → 16:9 1920×1080" + one line per scene (scale, stretched backgrounds, grouped layers) */
export function formatReframe(r: ReframeResult): string {
  const f = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
  return [
    `Reenquadrado: ${r.from.aspect} ${r.from.width}×${r.from.height} → ${r.to.aspect} ${r.to.width}×${r.to.height}`,
    `Salvo em: ${r.dir}`,
    ...r.report.scenes.map(
      (s) => `  ${s.scene}: conteúdo em escala ${f(s.scale)} · ${s.backgrounds} fundo(s) cobrindo o quadro novo · ${s.grouped} camada(s) no "Reenquadro"`,
    ),
    'Revise: motionlabs review (ou project_review) e ajuste à mão o que o lint apontar — texto que encolheu demais, peças que agora encostam nas bordas.',
  ].join('\n');
}
