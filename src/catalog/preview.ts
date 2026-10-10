/**
 * The 9:16 test project each recipe is checked in (quality sheet and unit tests): a neutral scaffold, the sample
 * target for "layer" recipes and, for transitions/exits, a following scene.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../model/schema';
import { contrastRatio } from '../node/lint';
import { comp, expr, layer, project, scene, textAnim, v, type Comp, type LayerSpec } from '../sdk';
import { PALETTE } from './helpers';
import { applyRecipe, type ApplyResult, type RecipeSummary } from './index';
import type { Recipe } from './types';

export const PREVIEW = { width: 1080, height: 1920 };

/** Where scripts/catalog-sheet.ts writes the sheets (<id>.png) and animated previews (<id>.webp). */
export const PREVIEW_DIR = path.resolve(import.meta.dirname, '..', '..', 'examples', 'out', 'catalog');

/** Absolute path of the recipe's animated preview, when it has been generated. */
export function previewPath(id: string): string | undefined {
  const file = path.join(PREVIEW_DIR, `${id}.webp`);
  return fs.existsSync(file) ? file : undefined;
}

/** Adds `preview` to the summaries that have one. */
export function withPreviews(list: RecipeSummary[]): RecipeSummary[] {
  return list.map((r) => {
    const preview = previewPath(r.id);
    return preview ? { ...r, preview } : r;
  });
}

const { width: W, height: H } = PREVIEW;

/** subtle drift so the scaffold itself never reads as a frozen frame */
const drift = { y: expr.oscillate(0.25, 6) };

export function sampleLayer(kind: 'text' | 'card' | 'logo'): LayerSpec {
  if (kind === 'text') return layer.text('Movimento', { id: 'alvo', x: W / 2, y: H / 2, size: 150, color: PALETTE.paper, expressions: drift });
  if (kind === 'logo')
    return layer.vector([
      v.group('marca', [v.circle(150, { name: 'c' }), v.fill(PALETTE.accent, { name: 'fill' })]),
      v.group('estrela', [v.star(5, 105, 46, { name: 's', outerRoundness: 8 }), v.fill(PALETTE.paper, { name: 'fill' })]),
    ], { id: 'alvo', name: 'Logo', x: W / 2, y: H / 2, expressions: drift });
  return layer.rect({ id: 'alvo', name: 'Card', x: W / 2, y: H / 2, width: 620, height: 400, radius: 40, color: PALETTE.accent2, expressions: drift });
}

const readable = (bg: string) => (contrastRatio(PALETTE.paper, bg) >= contrastRatio(PALETTE.ink, bg) ? PALETTE.paper : PALETTE.ink);

/** Edit recipes: two full-frame "clips" (color + label, as comps so the label travels with its clip) back to back. */
function editPreview(r: Recipe, params: Record<string, unknown>, duration: number): { project: Project; result: ApplyResult } {
  if (r.preview?.build) {
    const { project: own, layer: target } = r.preview.build();
    return { project: own, result: applyRecipe(own, r.id, params, { layer: target }) };
  }
  const clipComp = (id: string, label: string, bg: string): Comp =>
    comp(label, { width: W, height: H, duration: 4, id }, [
      layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: bg }),
      layer.text(label, { x: W / 2, y: H / 2, size: 150, color: readable(bg), expressions: drift }),
    ]);
  const ca = clipComp('cp_a', 'Clipe A', PALETTE.ink2);
  const cb = clipComp('cp_b', 'Clipe B', PALETTE.accent2);
  // A ends a little after a beat (100 BPM → beats every 0.6 s): cut-on-beat moves the cut back to 3.0 s
  const p = project({
    name: `catalog · ${r.id}`, aspect: '9:16', background: PALETTE.ink, comps: [ca, cb], beat: { bpm: 100, offset: 0, beatsPerBar: 4 },
    scenes: [scene('A', duration, [
      layer.comp(ca, { id: 'alvo', name: 'Clipe A', x: W / 2, y: H / 2, start: 0, duration: 3.2 }),
      layer.comp(cb, { id: 'prox', name: 'Clipe B', x: W / 2, y: H / 2, start: 3.2, duration: duration - 3.2 }),
    ])],
  });
  const result = applyRecipe(p, r.id, params, { layer: 'alvo' });
  // the incoming clip runs to the end of the test scene wherever the edit put it
  const b = p.scenes[0].layers.find((l) => l.id === 'prox')!;
  b.duration = Math.max(0.1, duration - b.start);
  return { project: p, result };
}

/** Builds the test project and applies the recipe with `params` (defaults when omitted). */
export function previewProject(r: Recipe, params: Record<string, unknown> = {}): { project: Project; result: ApplyResult } {
  const duration = r.preview?.duration ?? 2.6;
  const resolved = r.params.parse(params) as Record<string, unknown>;
  const a: LayerSpec[] = [];
  if (r.edit) return editPreview(r, params, duration);
  if (r.target === 'layer') a.push(sampleLayer(r.preview?.sample ?? (r.accepts?.includes('vector') ? 'logo' : 'card')));
  else if (r.category === 'transicao') {
    a.push(layer.rect({ name: 'Fundo A', x: W / 2, y: H / 2, width: W, height: H, color: PALETTE.ink2 }));
    a.push(layer.text('Cena A', { x: W / 2, y: H / 2, size: 130, color: PALETTE.paper, expressions: drift }));
  } else if (r.category === 'camera') {
    // something to look at: a dot grid, a card and a title, so zooms and pans read in the sheet
    const dots = Array.from({ length: 9 * 15 }, (_, i) =>
      v.group(`d${i}`, [v.circle(7), v.fill(PALETTE.muted)], { x: ((i % 9) - 4) * 120, y: (Math.floor(i / 9) - 7) * 130 }));
    a.push(layer.vector(dots, { name: 'Grade', x: W / 2, y: H / 2, opacity: 0.35 }));
    a.push(layer.rect({ name: 'Card', x: W * 0.68, y: H * 0.3, width: 380, height: 260, radius: 32, color: PALETTE.accent2 }));
    a.push(layer.text('Cena A', { x: W / 2, y: H / 2, size: 130, color: PALETTE.paper }));
  } else if (r.category === 'ui' || r.category === 'dados' || r.category === 'texto')
    a.push(layer.text('Cena A', { x: W / 2, y: H * 0.86, size: 64, weight: 600, color: PALETTE.muted, expressions: drift }));
  const scenes = [scene('A', duration, a)];
  if (r.preview?.next) {
    const c = r.preview.nextBg ?? String(resolved.color ?? resolved.c ?? PALETTE.ink);
    scenes.push(scene('B', 1.8, [
      layer.rect({ name: 'Fundo B', x: W / 2, y: H / 2, width: W, height: H, color: c }),
      // scene B's title enters on the cut (what the transition-gap rule asks of the scene after a wipe)
      ...(r.preview.nextBare ? [] : [layer.text('Cena B', { x: W / 2, y: H / 2, size: 130, color: readable(c), animate: textAnim.rise({ delay: 0.05 }) })]),
    ]));
  }
  const p = project({ name: `catalog · ${r.id}`, aspect: '9:16', background: PALETTE.ink, scenes });
  const result = applyRecipe(p, r.id, params, r.target === 'layer' ? { layer: 'alvo' } : {});
  return { project: p, result };
}
