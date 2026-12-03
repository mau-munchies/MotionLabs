import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../state/store';
import { Icon } from './Icon';
import { SHORTCUTS_CHANGED_EVENT, effectiveShortcuts, formatCombo } from './shortcuts';
import { selectionSpan, zoomToRange } from './timelineMath';
import { useTimelineTools, ZOOM_SELECTION_EVENT } from './timelineTools';

const PAD = 10; // the timeline's left padding (Timeline.tsx)

/** The current key of a shortcut (follows the user's remapping); '' when it has none. */
function useKeyOf(id: string): string {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener(SHORTCUTS_CHANGED_EVENT, on);
    return () => window.removeEventListener(SHORTCUTS_CHANGED_EVENT, on);
  }, []);
  const k = effectiveShortcuts().find((x) => x.id === id)?.keys[0];
  return k ? formatCombo(k) : '';
}

/** "Lâmina (B)" tooltip text; the accessible name stays the bare label. */
const tip = (label: string, key: string, extra = '') => `${label}${key ? ` (${key})` : ''}${extra}`;

/** Timeline toolbar: select (V), blade (B), range request (D), magnet (N) and "zoom to selection" (Z). */
export function TimelineTools() {
  const tool = useTimelineTools((s) => s.tool);
  const magnet = useTimelineTools((s) => s.magnet);
  const kSelect = useKeyOf('select');
  const kBlade = useKeyOf('tool-blade');
  const kRange = useKeyOf('tool-range');
  const kSnap = useKeyOf('tool-snap');
  const kZoom = useKeyOf('zoom-selection');

  // outside "select", Esc goes back to it first (before the global Esc deselects), like the annotation layer
  useEffect(() => {
    if (tool === 'select') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.stopPropagation();
      useTimelineTools.getState().setTool('select');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tool]);

  return (
    <>
      <div className="tl-tools" role="toolbar" aria-label="Ferramentas da linha do tempo">
        <button
          className={`icon ${tool === 'select' ? 'on' : ''}`}
          aria-label="Seleção"
          title={tip('Seleção', kSelect)}
          aria-pressed={tool === 'select'}
          onClick={() => useTimelineTools.getState().setTool('select')}
          data-testid="tool-select"
        >
          <Icon name="cursor" size={16} />
        </button>
        <button
          className={`icon ${tool === 'blade' ? 'on' : ''}`}
          aria-label="Lâmina"
          title={tip('Lâmina', kBlade, ': clique numa barra para dividir ali; Esc volta')}
          aria-pressed={tool === 'blade'}
          onClick={() => useTimelineTools.getState().setTool('blade')}
          data-testid="tool-blade"
        >
          <Icon name="blade" size={16} />
        </button>
        <button
          className={`icon ${tool === 'range' ? 'on' : ''}`}
          aria-label={tip('Pedir por trecho', kRange)}
          title={tip('Pedir por trecho', kRange, ': arraste na régua para marcar um trecho e pedir ao agente; Esc volta')}
          aria-pressed={tool === 'range'}
          onClick={() => useTimelineTools.getState().setTool(tool === 'range' ? 'select' : 'range')}
          data-testid="tool-range"
        >
          <Icon name="pin" size={16} />
        </button>
        <button
          className={`icon ${magnet ? 'on' : ''}`}
          aria-label="Ímã"
          title={tip('Ímã', kSnap, ': barras, cortes e agulha grudam nas bordas; desligado, só o quadro')}
          aria-pressed={magnet}
          onClick={() => useTimelineTools.getState().toggleMagnet()}
          data-testid="tool-snap"
        >
          <Icon name="magnet" size={16} />
        </button>
      </div>
      <button
        className="small"
        aria-label="Zoom na seleção"
        title={tip('Zoom na seleção', kZoom)}
        onClick={() => window.dispatchEvent(new Event(ZOOM_SELECTION_EVENT))}
        data-testid="zoom-selection"
      >
        <Icon name="fit" size={14} />
        Seleção
      </button>
    </>
  );
}

/** Zooms the timeline to the selected layers (no selection: fits the whole film) when ZOOM_SELECTION_EVENT fires. */
export function useZoomToSelection(a: { scrollRef: React.RefObject<HTMLDivElement | null>; namesWidth: number; setPps: (pps: number) => void; fit: () => void }) {
  const latest = useRef(a);
  latest.current = a;
  useEffect(() => {
    const onZoom = () => {
      const { scrollRef, namesWidth, setPps, fit } = latest.current;
      const el = scrollRef.current;
      const s = useEditor.getState();
      const span = selectionSpan(s.project, s.selectedLayerIds);
      if (!el || !span) return fit();
      const r = zoomToRange(span.from, span.to, el.clientWidth - namesWidth - PAD - 30);
      setPps(r.pps);
      requestAnimationFrame(() => (el.scrollLeft = r.scrollLeft + PAD));
    };
    window.addEventListener(ZOOM_SELECTION_EVENT, onZoom);
    return () => window.removeEventListener(ZOOM_SELECTION_EVENT, onZoom);
  }, []);
}
