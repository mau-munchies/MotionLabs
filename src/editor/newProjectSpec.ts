/**
 * "Novo projeto": the formats offered, the catalog scenes a project can start from, and the pure builder (name +
 * format + optional scene recipe → project). Browser-safe: the catalog applies in the editor itself.
 */
import { CATALOG, applyRecipe, type Recipe } from '../catalog';
import { ASPECT_SIZES, newProject, normalizeProject } from '../model/project';
import type { Aspect, Project } from '../model/schema';

export interface FormatOption {
  aspect: Exclude<Aspect, 'custom'>;
  label: string;
  hint: string;
}

export const NEW_FORMATS: FormatOption[] = [
  { aspect: '9:16', label: 'Vertical', hint: 'Reels, Stories, TikTok, Shorts' },
  { aspect: '1:1', label: 'Quadrado', hint: 'Feed' },
  { aspect: '4:5', label: 'Retrato', hint: 'Feed (ocupa mais tela)' },
  { aspect: '16:9', label: 'Horizontal', hint: 'YouTube, apresentações, site' },
];

/** size in px of a format at a quality (1 = 1080p, 2 = 4K) */
export function formatSize(aspect: Exclude<Aspect, 'custom'>, quality = 1): [number, number] {
  const [w, h] = ASPECT_SIZES[aspect];
  // H.264 needs even sizes
  return [Math.round((w * quality) / 2) * 2, Math.round((h * quality) / 2) * 2];
}

/** Whole-scene recipes a project can start from (they build a scene; no layer or second clip needed). */
export function sceneRecipes(): Recipe[] {
  return CATALOG.filter((r) => r.category === 'cena' && r.target === 'scene' && !r.edit);
}

export interface NewProjectOptions {
  name: string;
  aspect: Exclude<Aspect, 'custom'>;
  /** 1 = 1080p (default), 2 = 4K */
  quality?: number;
  /** blank project length (s); a scene recipe uses its own preview length */
  duration?: number;
  /** id of a catalog scene recipe to start from */
  recipe?: string;
}

export function buildNewProject(o: NewProjectOptions): { project: Project; notes: string[] } {
  const p = newProject(o.name.trim() || 'Sem título');
  const [width, height] = formatSize(o.aspect, o.quality ?? 1);
  const recipe = o.recipe ? CATALOG.find((r) => r.id === o.recipe) : undefined;
  if (o.recipe && !recipe) throw new Error(`receita inexistente: ${o.recipe}`);
  const duration = recipe ? Math.max(4, recipe.preview?.duration ?? 6) : (o.duration ?? 10);
  p.settings = { ...p.settings, aspect: o.aspect, width, height };
  p.scenes[0].duration = duration;
  p.settings.durationSec = duration;
  normalizeProject(p);
  const notes = recipe ? applyRecipe(p, recipe.id, {}, { scene: 0 }).notes : [];
  return { project: p, notes };
}
