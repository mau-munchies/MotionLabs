/**
 * Editing a composition in isolation (After Effects "open precomp"): the editor swaps in a derived project whose
 * single scene is the composition, so every panel works unchanged; leaving writes the result back into the parent.
 */
import { produce } from 'immer';
import type { Project } from '../model/schema';

/** The project the editor shows while a composition is open. */
export function compProject(parent: Project, compId: string): Project | null {
  const comp = parent.comps?.find((c) => c.id === compId);
  if (!comp) return null;
  return {
    ...parent,
    name: `${parent.name} › ${comp.name}`,
    settings: { ...parent.settings, aspect: 'custom', width: comp.width, height: comp.height, durationSec: comp.duration },
    scenes: [{ id: `comp:${comp.id}`, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers }],
  };
}

/**
 * The parent with the open composition's edits applied. Everything project-wide edited inside (assets, other comps
 * created by precomposing, procedurals, components) comes back too. Extra scenes added inside are appended in time.
 */
export function writeBack(parent: Project, inner: Project, compId: string): Project {
  return produce(parent, (d) => {
    d.assets = inner.assets;
    d.procedurals = inner.procedurals;
    d.components = inner.components;
    d.comps = inner.comps.map((c) => (c.id === compId ? { ...c } : c));
    const comp = d.comps.find((c) => c.id === compId);
    if (!comp) return;
    comp.layers = inner.scenes.flatMap((sc) => sc.layers.map((l) => ({ ...l, start: l.start + sc.start })));
    comp.duration = inner.scenes.reduce((s, sc) => s + sc.duration, 0);
    comp.width = inner.settings.width;
    comp.height = inner.settings.height;
  });
}
