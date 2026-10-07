/**
 * The audio of video layers, as soundtrack clips the export mixes (see mix.ts). Pure.
 * Scene-level video layers play their audio — looping ones too (the trimmed stretch repeats). Left out, with a
 * message (videoAudioSkipped): time-remapped layers ("props.time" keyframed or an expression) and video inside comps.
 */
import { keyframesFor } from '../model/interpolate';
import type { AudioClip, Layer, Project } from '../model/schema';

export type VideoAudioClip = AudioClip & {
  /** playback rate (atempo); 1 = original */
  rate: number;
  /** looping layer: length (output seconds) of the stretch that repeats */
  loopSpan?: number;
};

const remapped = (l: Layer) => Boolean(keyframesFor(l, 'props.time')?.length || l.expressions?.['props.time']);

/** a video layer whose clip has audio and that asked for it */
function audible(project: Project, l: Layer): l is Extract<Layer, { type: 'video' }> {
  if (l.type !== 'video' || !l.visible || l.props.muted || l.props.volume <= 0) return false;
  return Boolean(project.assets.find((a) => a.id === l.props.assetId && a.type === 'video')?.hasAudio);
}

export function videoAudioClips(project: Project): VideoAudioClip[] {
  const out: VideoAudioClip[] = [];
  for (const scene of project.scenes ?? [])
    for (const layer of scene.layers) {
      if (!audible(project, layer) || remapped(layer)) continue;
      const p = layer.props;
      const asset = project.assets.find((a) => a.id === p.assetId)!;
      if (!asset.duration) continue;
      const start = scene.start + layer.start;
      const sceneEnd = scene.start + scene.duration;
      const span = (asset.duration - p.trimIn) / p.playbackRate;
      if (!(span > 0.001)) continue;
      const duration = Math.min(layer.duration, sceneEnd - start, p.loop ? Infinity : span);
      if (!(duration > 0.001)) continue;
      out.push({
        id: `video:${layer.id}`, assetId: asset.id, start, offset: p.trimIn, duration, volume: p.volume,
        fadeIn: 0, fadeOut: 0, rate: p.playbackRate, ...(p.loop && duration > span + 0.001 ? { loopSpan: span } : {}),
      });
    }
  return out;
}

/** One message per video layer whose audio cannot go into the export (remapped, or inside a composition). */
export function videoAudioSkipped(project: Project): { layer: Layer; where: string; message: string }[] {
  const out: { layer: Layer; where: string; message: string }[] = [];
  (project.scenes ?? []).forEach((scene, si) =>
    scene.layers.forEach((layer, li) => {
      if (audible(project, layer) && remapped(layer))
        out.push({ layer, where: `scenes[${si}].layers[${li}]`, message: `o áudio do vídeo "${layer.name}" não entra no export: o tempo dele é remapeado (props.time)` });
    }),
  );
  (project.comps ?? []).forEach((comp, ci) =>
    comp.layers.forEach((layer, li) => {
      if (audible(project, layer))
        out.push({ layer, where: `comps[${ci}].layers[${li}]`, message: `o áudio do vídeo "${layer.name}" não entra no export: ele está dentro da composição "${comp.name}"` });
    }),
  );
  return out;
}

/** atempo accepts 0.5–2 per filter: split any rate into a chain of factors in that range. */
export function atempoChain(rate: number): string[] {
  const out: string[] = [];
  let r = rate;
  while (r > 2) {
    out.push('atempo=2');
    r /= 2;
  }
  while (r < 0.5) {
    out.push('atempo=0.5');
    r /= 0.5;
  }
  if (Math.abs(r - 1) > 1e-9) out.push(`atempo=${Math.round(r * 1e6) / 1e6}`);
  return out;
}
