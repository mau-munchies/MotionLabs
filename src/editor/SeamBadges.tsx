import { memo, useMemo } from 'react';
import { useEditor } from '../state/store';
import type { Scene } from '../model/schema';
import { CLIP_TRANSITIONS, type ClipTransition } from '../sdk/edit';
import { applySeamTransition, askAboutSeam } from './timelineActions';
import { findSeams } from './timelineMath';
import { Menu } from './ui/Menu';

const BADGE = 20;
const LABELS: Record<ClipTransition, string> = { cut: 'Corte seco', crossfade: 'Crossfade 0,4 s', dip: 'Mergulho 0,4 s', whip: 'Chicote 0,4 s' };

/**
 * Badges on the seams where a media layer starts right where another ends (±1 frame): each one is a small menu that
 * applies a 0.4 s transition or asks the agent about the seam. Drawn on the row of the incoming layer `layerId`; film time
 * t sits at `pad + t * pps` px (plain numbers, like RowGaps, so the memo holds across the timeline's renders).
 */
export const SeamBadges = memo(function SeamBadges({ scene, layerId, pad, pps }: { scene: Scene; layerId: string; pad: number; pps: number }) {
  const x = (t: number) => pad + t * pps;
  const fps = useEditor((s) => s.project.settings.fps);
  const names = useMemo(() => new Map(scene.layers.map((l) => [l.id, l.name])), [scene]);
  const seams = useMemo(() => findSeams(scene, fps).filter((s) => s.bId === layerId), [scene, fps, layerId]);
  return (
    <>
      {seams.map((s, i) => {
        // several clips ending at the same instant: their badges sit side by side instead of on top of each other
        const group = seams.filter((o) => Math.abs(o.t - s.t) < 1e-3);
        const shift = (group.indexOf(s) - (group.length - 1) / 2) * (BADGE + 2);
        return (
          <div key={`${s.aId}-${i}`} className="seam-badge" style={{ left: x(scene.start + s.t) + shift }} onPointerDown={(e) => e.stopPropagation()}>
            <Menu
              label={`Transição entre "${names.get(s.aId)}" e "${names.get(s.bId)}"`}
              icon="sparkle"
              compact
              testId={`seam-${s.aId}-${s.bId}`}
              items={[
                ...CLIP_TRANSITIONS.map((kind) => ({ label: LABELS[kind], testId: `seam-${kind}`, onSelect: () => applySeamTransition(s.aId, s.bId, kind) })),
                { separator: true as const },
                { label: 'Pedir ao agente sobre esta emenda', testId: 'seam-ask', onSelect: () => void askAboutSeam(s.aId, s.bId) },
              ]}
            />
          </div>
        );
      })}
    </>
  );
});
