/**
 * The finish of the project's style or brand (grain, paper, light leaks… — `style(…).finish()`), as overlays on top of
 * each scene: `motionlabs apply <pasta> finish`, MCP motion_apply { id: "finish" }, and `init --style/--brand` (scene 1).
 * Idempotent: the previous "Acabamento · …" layers of a scene are replaced, never doubled.
 */
import type { Project } from '../model/schema';
import { applyFinish } from '../sdk';
import { projectStyle } from '../styles/brand';
import { readProject, writeProject } from './io';
import { asSetup } from './projectReplace';

export const FINISH_PREFIX = 'Acabamento · ';

/** adds the finish overlays to the given scenes (default: all) of a project in memory — the SDK's applyFinish */
export const applyStyleFinish = applyFinish;

/** the same, on a project folder (read → add → write) */
export function addStyleFinish(dir: string, scenes?: number[]) {
  const project = readProject(dir);
  const added = applyStyleFinish(project, scenes);
  asSetup(() => writeProject(dir, project));
  return { project, added, style: projectStyle(project)! };
}

/** "Estilo: Tech ousado · fundo #0B0F1A · fontes Unbounded / Inter / JetBrains Mono" (or "Marca: …") */
export function styleLine(project: Project): string | null {
  const st = projectStyle(project);
  if (!st) return null;
  const fonts = [st.fonts.display.family, st.fonts.support.family, st.fonts.label.family].filter((f, i, a) => a.indexOf(f) === i).join(' / ');
  return `${project.brand ? 'Marca' : 'Estilo'}: ${st.name} · fundo ${project.settings.background} · fontes ${fonts} · acabamento ${st.finish.map((f) => f.fn).join(', ') || '—'}`;
}
