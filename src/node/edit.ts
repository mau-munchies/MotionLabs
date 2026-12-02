/**
 * Editing a saved project (MCP timeline_edit / CLI `motionlabs edit`): one operation from src/sdk/edit.ts, applied to
 * project.json and saved only when the result still validates.
 */
import { didYouMean } from '../model/closest';
import type { Layer, Project, Scene } from '../model/schema';
import { snapToBeat } from '../sdk/audio';
import { CLIP_TRANSITIONS, EditError, closeGap, cutOnBeat, deleteLayer, nextClip, slipVideo, splitInScene, transition, type ClipTransition } from '../sdk/edit';
import { ProjectError, readProject, resolveProjectDir, writeProject } from './io';

export const EDIT_OPS = ['split', 'delete', 'close_gap', 'slip', 'transition', 'cut_on_beat'] as const;
export type EditOp = (typeof EDIT_OPS)[number];

export interface EditRequest {
  op: EditOp;
  /** the layer to edit (split/delete/slip; transition and cut_on_beat: the clip that goes out) */
  layer?: string;
  /** split: SCENE seconds of the cut; close_gap: a SCENE time inside the gap */
  at?: number;
  /** close_gap: the scene (index), when no layer is given */
  scene?: number;
  /** delete: pull the later clips back (default true) */
  ripple?: boolean;
  /** slip: source seconds to move the clip content (+ later in the clip, − earlier) */
  delta?: number;
  /** transition: cut | crossfade | dip | whip (default crossfade) */
  kind?: ClipTransition;
  /** transition length (s) */
  duration?: number;
  /** dip color */
  color?: string;
  /** transition / cut_on_beat: the clip that comes in (default: the next one in the scene) */
  next?: string;
  /** cut_on_beat: 1 = beat, 2 = half beat, 4 = quarter */
  division?: number;
}

function sceneOf(project: Project, layerId: string): { scene: Scene; si: number; layer: Layer } {
  for (const [si, scene] of project.scenes.entries()) {
    const layer = scene.layers.find((l) => l.id === layerId);
    if (layer) return { scene, si, layer };
  }
  const all = project.scenes.flatMap((s) => s.layers);
  throw new ProjectError(`camada inexistente: ${layerId}${didYouMean(layerId, all.flatMap((l) => [l.id, l.name]).filter(Boolean))}`);
}

const need = <T>(v: T | undefined, what: string): T => {
  if (v === undefined) throw new ProjectError(`faltou ${what}`);
  return v;
};

/** Applies one edit to the project in memory; returns a summary line per change. */
export function editInProject(project: Project, r: EditRequest): string[] {
  const out: string[] = [];
  try {
    switch (r.op) {
      case 'split': {
        const { scene, si } = sceneOf(project, need(r.layer, 'layer'));
        const res = splitInScene(scene, r.layer!, need(r.at, 'at (segundos da cena)'));
        out.push(`Cena ${si}: "${res.first.name}" (${res.first.id}) ${res.first.start}–${(res.first.start + res.first.duration).toFixed(3)} s + "${res.second.name}" (${res.second.id}) ${res.second.start}–${(res.second.start + res.second.duration).toFixed(3)} s`, ...res.notes.map((n) => `Nota: ${n}`));
        break;
      }
      case 'delete': {
        const { scene, si, layer } = sceneOf(project, need(r.layer, 'layer'));
        const res = deleteLayer(scene, layer.id, { ripple: r.ripple ?? true });
        out.push(`Cena ${si}: "${layer.name}" removida${(r.ripple ?? true) ? ' com ripple (o que vinha depois foi puxado)' : ''}; a cena dura ${scene.duration} s`, ...res.notes.map((n) => `Nota: ${n}`));
        break;
      }
      case 'close_gap': {
        const si = r.layer ? sceneOf(project, r.layer).si : (r.scene ?? 0);
        const scene = project.scenes[si];
        if (!scene) throw new ProjectError(`cena inexistente: ${si}`);
        const res = closeGap(scene, need(r.at, 'at (um instante dentro do vão, segundos da cena)'));
        out.push(`Cena ${si}: vão ${res.gap[0]}–${res.gap[1]} s fechado; a cena dura ${scene.duration} s`);
        break;
      }
      case 'slip': {
        const { scene, layer } = sceneOf(project, need(r.layer, 'layer'));
        const asset = layer.type === 'video' ? project.assets.find((a) => a.id === layer.props.assetId) : undefined;
        const slipped = slipVideo(layer, need(r.delta, 'delta (segundos do clipe)'), asset?.duration);
        scene.layers[scene.layers.indexOf(layer)] = slipped;
        out.push(`"${layer.name}": trimIn ${slipped.type === 'video' ? slipped.props.trimIn : ''} s (a barra não mudou de lugar)`);
        break;
      }
      case 'transition': {
        const kind = r.kind ?? 'crossfade';
        if (!CLIP_TRANSITIONS.includes(kind)) throw new ProjectError(`kind inválido: ${kind} (use ${CLIP_TRANSITIONS.join(', ')})`);
        const { scene, si, layer } = sceneOf(project, need(r.layer, 'layer (o clipe que sai)'));
        const b = nextClip(scene, layer, r.next);
        const { width, height } = project.settings;
        const res = transition(scene, layer.id, b.id, { kind, duration: r.duration, color: r.color, width, height, dipId: `${layer.id}_dip` });
        out.push(`Cena ${si}: ${kind} de "${layer.name}" para "${b.name}" (que agora começa em ${b.start} s)${res.dip ? `; camada "${res.dip.name}" (${res.dip.id}) adicionada` : ''}`, ...res.notes.map((n) => `Nota: ${n}`));
        break;
      }
      case 'cut_on_beat': {
        const grid = project.settings.beat;
        if (!grid) throw new ProjectError('o projeto não tem grade de batida (settings.beat): importe a trilha e rode motionlabs audio analyze --set-beat');
        const { scene, si, layer } = sceneOf(project, need(r.layer, 'layer (o clipe que sai)'));
        const b = nextClip(scene, layer, r.next);
        const res = cutOnBeat(scene, layer.id, b.id, (t) => snapToBeat(scene.start + t, grid, r.division ?? 1) - scene.start);
        out.push(`Cena ${si}: corte entre "${layer.name}" e "${b.name}" em ${res.cut} s da cena`, ...res.notes.map((n) => `Nota: ${n}`));
        break;
      }
      default:
        throw new ProjectError(`operação desconhecida: ${String(r.op)} (use ${EDIT_OPS.join(', ')})`);
    }
  } catch (e) {
    if (e instanceof EditError) throw new ProjectError(e.message);
    throw e;
  }
  return out;
}

/** Reads, edits and saves (only if the result validates — writeProject checks it). */
export function editProject(dirOrFile: string, r: EditRequest, opts: { baseVersion?: string } = {}): { project: Project; summary: string[] } {
  const dir = resolveProjectDir(dirOrFile);
  const project = readProject(dir);
  const summary = editInProject(project, r);
  return { project: writeProject(dir, project, opts), summary };
}
