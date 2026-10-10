// "Adicionar no playhead": applies a catalog recipe to the current scene at the current time as ONE undo step.
import { applyRecipe, RecipeError } from '../catalog';
import { sceneIndexAt } from '../model/project';
import { useEditor } from '../state/store';
import { availability } from './libraryLogic';

export interface AddedRecipe {
  name: string;
  notes: string[];
  ids: string[];
}

/** Throws an Error with a readable (PT) message when the recipe cannot be applied. */
export function addRecipeAtPlayhead(id: string, params: Record<string, unknown>): AddedRecipe {
  const s = useEditor.getState();
  const si = sceneIndexAt(s.project, s.time);
  const scene = s.project.scenes[si];
  const av = availability(s.project, id, si, s.selectedLayerIds);
  if (!av.ok) throw new Error(av.reason);
  let out: AddedRecipe | undefined;
  try {
    s.commit((p) => {
      // the drafts die with the commit: keep only names and ids
      const r = applyRecipe(p, id, params, { scene: si, layer: av.layerId, at: Math.max(0, s.time - scene.start) });
      const made = r.added.length ? r.added : r.addedNext;
      out = { name: r.recipe.name, notes: r.notes, ids: made.length ? made.map((l) => l.id) : r.target ? [r.target.id] : [] };
    });
  } catch (e) {
    if (e instanceof RecipeError) throw new Error(e.message);
    throw e;
  }
  if (!out) throw new Error('Nada foi alterado.');
  useEditor.getState().selectLayers(out.ids);
  useEditor.getState().setStatus(`${out.name} adicionada`);
  return out;
}
