import { memo, useEffect, useRef, useState } from 'react';
import { useEditor } from '../state/store';
import { findLayer } from '../model/project';
import { formatSec } from '../model/timeRange';
import type { ClipTransition } from '../sdk/edit';
import { deleteSelection, splitAt, transitionToNext } from './actions';
import { askAboutLayer } from './agentRequests';
import { bladeCut } from './timelineActions';
import { IconButton } from './ui/IconButton';
import { Menu } from './ui/Menu';

/** below this bar width (px) the bar would cover the clip: it is not shown */
export const HOVERBAR_MIN_WIDTH = 120;
const TRANSITION_SECONDS = 0.4;

/** selects exactly this clip (dropping any other layer or keyframe selection, which the actions would act on), then runs `then` */
function onClip(id: string, then: () => void) {
  useEditor.getState().selectLayers([id]);
  then();
}

function splitHere(id: string) {
  onClip(id, () => {
    const s = useEditor.getState();
    try {
      const r = splitAt(s.time, [id]);
      if (!r) return; // agent lock: its notice is the message
      if (!r.second.length) return s.setStatus('A agulha não está dentro desta camada');
      s.selectLayers(r.second);
      s.setStatus(`Dividida em ${formatSec(s.time)}`);
    } catch (e) {
      s.setStatus((e as Error).message);
    }
  });
}

const transitions: { label: string; kind: ClipTransition; testId: string }[] = [
  { label: 'Corte seco', kind: 'cut', testId: 'clip-transition-cut' },
  { label: 'Crossfade 0,4 s', kind: 'crossfade', testId: 'clip-transition-crossfade' },
  { label: 'Mergulho 0,4 s', kind: 'dip', testId: 'clip-transition-dip' },
  { label: 'Chicote 0,4 s', kind: 'whip', testId: 'clip-transition-whip' },
];

/** Hover action bar of a timeline clip: Dividir (at the playhead), Pedir ao agente, Transição, Excluir. */
export const ClipHoverBar = memo(function ClipHoverBar({ layerId, width }: { layerId: string; width: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // the bar only shows while its clip is hovered (CSS): "can it split here?" is worked out only then, not for every clip on every store tick
  const [hovered, setHovered] = useState(false);
  const shown = width >= HOVERBAR_MIN_WIDTH;
  useEffect(() => {
    const bar = ref.current?.parentElement;
    if (!bar) return;
    const on = () => setHovered(true), off = () => setHovered(false);
    bar.addEventListener('pointerenter', on);
    bar.addEventListener('pointerleave', off);
    if (bar.matches(':hover')) setHovered(true);
    return () => { bar.removeEventListener('pointerenter', on); bar.removeEventListener('pointerleave', off); };
  }, [shown]);
  const canSplit = useEditor((s) => {
    if (!hovered) return false;
    if (s.playing) return true; // the playhead runs: Dividir stays on and says so if the cut falls outside the clip
    const hit = findLayer(s.project, layerId);
    return !!hit && bladeCut(hit.scene, layerId, s.time - hit.scene.start, s.project.settings.fps);
  });
  if (!shown) return null;
  return (
    <div ref={ref} className="clip-hoverbar" data-testid="clip-hoverbar" onPointerDown={(e) => e.stopPropagation()}>
      <IconButton icon="blade" aria-label="Dividir" data-testid="clip-split" disabled={!canSplit} onClick={() => splitHere(layerId)} />
      <IconButton icon="comment" aria-label="Pedir ao agente" data-testid="clip-ask" onClick={() => void askAboutLayer(layerId)} />
      <Menu
        label="Transição"
        icon="film"
        compact
        testId="clip-transition"
        items={transitions.map((t) => ({ label: t.label, testId: t.testId, onSelect: () => onClip(layerId, () => transitionToNext(t.kind, TRANSITION_SECONDS)) }))}
      />
      <IconButton icon="trash" aria-label="Excluir" data-testid="clip-delete" onClick={() => onClip(layerId, () => deleteSelection())} />
    </div>
  );
});
