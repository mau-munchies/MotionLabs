/** Timeline actions that read the editor store: blade cut, snap context and "select by playhead". */
import { useEditor } from '../state/store';
import { EPS, findLayer, sceneIndexAt } from '../model/project';
import type { Scene } from '../model/schema';
import { formatSec } from '../model/timeRange';
import { splitAt } from './actions';
import { isBeatMagnetOn } from './BeatLines';
import { edgeTargets, layersEndingBefore, layersStartingAfter, snapTimeline, type SnapContext } from './timelineMath';
import { useTimelineTools } from './timelineTools';

const S = () => useEditor.getState();

/** pure: true only when the cut `localT` (scene time) leaves at least one frame on each side of the layer */
export function bladeCut(scene: Scene, layerId: string, localT: number, fps: number): boolean {
  const l = scene.layers.find((x) => x.id === layerId);
  if (!l) return false;
  const frame = 1 / fps;
  return localT >= l.start + frame - EPS && localT <= l.start + l.duration - frame + EPS;
}

/** snap context for the timeline gestures: magnet from the toolbar, beat button, edge targets of `scene` */
export function snapContext(scene: Scene, pps: number, o: { exclude?: string; playhead?: number } = {}): SnapContext {
  const { project } = S();
  const beat = project.settings.beat;
  return {
    fps: project.settings.fps,
    pps,
    magnet: useTimelineTools.getState().magnet,
    beatOn: isBeatMagnetOn(),
    beat: beat ? { bpm: beat.bpm, offset: beat.offset ?? 0, beatsPerBar: beat.beatsPerBar ?? 4 } : undefined,
    targets: edgeTargets(scene, o),
  };
}

/** Blade tool: splits `layerId` at film time `absTime` (snapped like a drag). Returns false when nothing was split. */
export function bladeAt(layerId: string, absTime: number, pps: number): boolean {
  const s = S();
  const hit = findLayer(s.project, layerId);
  if (!hit) return false;
  const { scene } = hit;
  const ctx = snapContext(scene, pps, { exclude: layerId, playhead: s.time });
  const local = snapTimeline(absTime - scene.start, scene.start, ctx);
  if (!bladeCut(scene, layerId, local, s.project.settings.fps)) {
    s.setStatus('O corte cai na borda da camada: nada foi dividido');
    return false;
  }
  const abs = scene.start + local;
  try {
    const r = splitAt(abs, [layerId]);
    if (!r.second.length) {
      s.setStatus('O corte cai na borda da camada: nada foi dividido');
      return false;
    }
    s.selectLayers(r.second);
    s.setStatus(`Dividida em ${formatSec(abs)}`);
    return true;
  } catch (e) {
    s.setStatus((e as Error).message);
    return false;
  }
}

function selectByPlayhead(pick: (scene: Scene, localT: number) => string[], none: string) {
  const { project, time } = S();
  const scene = project.scenes[sceneIndexAt(project, time)];
  const ids = pick(scene, time - scene.start);
  S().selectLayers(ids);
  S().setStatus(ids.length ? `${ids.length} camada${ids.length > 1 ? 's' : ''} selecionada${ids.length > 1 ? 's' : ''}` : none);
}

/** `[` — selects the layers (not camera / locked) that end at or before the playhead */
export function selectBeforePlayhead() {
  selectByPlayhead(layersEndingBefore, 'Nenhuma camada termina antes da agulha');
}

/** `]` — selects the layers (not camera / locked) that start at or after the playhead */
export function selectAfterPlayhead() {
  selectByPlayhead(layersStartingAfter, 'Nenhuma camada começa depois da agulha');
}
