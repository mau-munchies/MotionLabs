import { useEffect, useRef, useState } from 'react';
import { totalDuration } from '../model/project';
import { formatSpan } from '../model/timeRange';
import { useEditor } from '../state/store';
import { useRequests } from './agentRequests';
import { askAboutRange, snapContext } from './timelineActions';
import { rangeFromDrag, snapTimeline } from './timelineMath';
import { useTimelineTools } from './timelineTools';

const PAD = 10; // the timeline's left padding (Timeline.tsx): film time t sits at PAD + t * pps inside a track

/**
 * Range tool, on the ruler: drag to mark a span of the film (snapped to the clip / scene edges, never to the playhead) and
 * ask the agent about it. Covers the ruler only while the tool is `range`; `timeAt` maps a client x to film seconds.
 */
export function RangeRulerOverlay({ timeAt, pps }: { timeAt: (clientX: number) => number; pps: number }) {
  const tool = useTimelineTools((s) => s.tool);
  const anchor = useRef<number | null>(null);
  const [live, setLive] = useState<{ a: number; b: number } | null>(null);
  // Esc mid-drag switches the tool but leaves this mounted: drop the stale drag so re-entering the tool draws no ghost band
  useEffect(() => {
    if (tool === 'range') return;
    anchor.current = null;
    setLive(null);
  }, [tool]);
  if (tool !== 'range') return null;

  /** film time under the pointer: clipped to the film, snapped to the edges of every scene and layer (else to the frame) */
  const at = (clientX: number) => {
    const { project } = useEditor.getState();
    const ctx = { ...snapContext(project.scenes[0], pps), targets: project.scenes.flatMap((sc) => snapContext(sc, pps).targets) };
    return snapTimeline(Math.min(totalDuration(project), Math.max(0, timeAt(clientX))), 0, ctx);
  };
  const finish = (clientX: number | null) => {
    const a = anchor.current;
    anchor.current = null;
    setLive(null);
    if (a === null || clientX === null) return;
    const { project } = useEditor.getState();
    const r = rangeFromDrag(a, at(clientX), totalDuration(project), project.settings.fps);
    if (r) void askAboutRange(r.from, r.to);
  };

  return (
    <div
      className="tl-range-hit"
      data-testid="range-ruler"
      onPointerDown={(e) => {
        e.stopPropagation(); // not a scrub
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        anchor.current = at(e.clientX);
        setLive({ a: anchor.current, b: anchor.current });
      }}
      onPointerMove={(e) => {
        if (anchor.current !== null) setLive({ a: anchor.current, b: at(e.clientX) });
      }}
      onPointerUp={(e) => finish(e.clientX)}
      onPointerCancel={() => finish(null)}
    >
      {live && (
        <div
          className="tl-range live"
          data-testid="range-live"
          style={{ left: PAD + Math.min(live.a, live.b) * pps, width: Math.abs(live.b - live.a) * pps }}
        >
          <span>{formatSpan(Math.min(live.a, live.b), Math.max(live.a, live.b))}</span>
        </div>
      )}
    </div>
  );
}

/** One hatched band over the whole timeline per "range" draft, with the draft's number; `left` maps film time to pixels. */
export function RangeDraftBands({ left }: { left: (filmTime: number) => number }) {
  const drafts = useRequests((s) => s.drafts);
  return (
    <>
      {drafts.map((d, i) =>
        d.kind === 'range' && d.from !== undefined && d.to !== undefined ? (
          <div key={d.id} className="tl-range" data-testid="range-draft" style={{ left: left(d.from), width: Math.max(0, left(d.to) - left(d.from)) }} aria-hidden>
            <b>{i + 1}</b>
          </div>
        ) : null,
      )}
    </>
  );
}
