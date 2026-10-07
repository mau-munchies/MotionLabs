/**
 * The finish of the project's style or brand (grain, paper, light leaks… — `style(…).finish()`), as overlays on top of
 * each scene: `motionlabs apply <pasta> finish`, MCP motion_apply { id: "finish" }, and `init --style/--brand` (scene 1).
 * Idempotent: the previous "Acabamento · …" layers of a scene are replaced, never doubled.
 */
import type { Project } from '../model/schema';
import { scene as sdkScene, style as kitOf } from '../sdk';
import { projectStyle } from '../styles/brand';
import { readProject, writeProject } from './io';

export const FINISH_PREFIX = 'Acabamento · ';

/** adds the finish overlays to the given scenes (default: all) of a project in memory; returns what was added per scene */
export function applyStyleFinish(project: Project, scenes?: number[]): { scene: number; layers: string[] }[] {
  const st = projectStyle(project);
  if (!st) throw new Error('o projeto não tem estilo nem marca (settings.style / kit de marca): não há acabamento para aplicar');
  const kit = kitOf(project.brand ? (project.brand as never) : st.id);
  const { width, height } = project.settings;
  const which = scenes ?? project.scenes.map((_, i) => i);
  const out: { scene: number; layers: string[] }[] = [];
  for (const si of which) {
    const sc = project.scenes[si];
    if (!sc) throw new Error(`cena inexistente: ${si} (o projeto tem ${project.scenes.length})`);
    sc.layers = sc.layers.filter((l) => !l.name.startsWith(FINISH_PREFIX));
    // placed like scene() places them: the whole scene, on top of everything
    const placed = sdkScene(sc.name, sc.duration, kit.finish({ width, height })).layers;
    sc.layers.push(...placed);
    out.push({ scene: si, layers: placed.map((l) => l.name) });
  }
  return out;
}

/** the same, on a project folder (read → add → write) */
export function addStyleFinish(dir: string, scenes?: number[]) {
  const project = readProject(dir);
  const added = applyStyleFinish(project, scenes);
  writeProject(dir, project);
  return { project, added, style: projectStyle(project)! };
}

/** "Estilo: Tech ousado · fundo #0B0F1A · fontes Unbounded / Inter / JetBrains Mono" (or "Marca: …") */
export function styleLine(project: Project): string | null {
  const st = projectStyle(project);
  if (!st) return null;
  const fonts = [st.fonts.display.family, st.fonts.support.family, st.fonts.label.family].filter((f, i, a) => a.indexOf(f) === i).join(' / ');
  return `${project.brand ? 'Marca' : 'Estilo'}: ${st.name} · fundo ${project.settings.background} · fontes ${fonts} · acabamento ${st.finish.map((f) => f.fn).join(', ') || '—'}`;
}
