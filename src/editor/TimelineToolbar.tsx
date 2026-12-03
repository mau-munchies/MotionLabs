import { useEffect, useRef } from 'react';
import { useEditor } from '../state/store';
import { IconButton } from './ui/IconButton';
import { Icon } from './Icon';
import { useKeyLabel } from './shortcutPrefs';
import { screenXOf, selectionSpan, TIMELINE_PAD as PAD, zoomToRange } from './timelineMath';
import { useTimelineTools, ZOOM_SELECTION_EVENT } from './timelineTools';
import { overlays } from './ui/overlay';

/** one press of − / +: ×1.4 (or ÷) */
const ZOOM_STEP = 1.4;

/** "Lâmina (B)" tooltip text; the accessible name stays the bare label. */
const tip = (label: string, key: string, extra = '') => `${label}${key ? ` (${key})` : ''}${extra}`;

/** Timeline toolbar, the segmented rail: select (V), blade (B), range request (D) and magnet (N); the active ones are inverted. */
export function TimelineTools() {
  const tool = useTimelineTools((s) => s.tool);
  const magnet = useTimelineTools((s) => s.magnet);
  const kSelect = useKeyLabel('select');
  const kBlade = useKeyLabel('tool-blade');
  const kRange = useKeyLabel('tool-range');
  const kSnap = useKeyLabel('tool-snap');

  // outside "select", Esc goes back to it first (before the global Esc deselects), like the annotation layer
  useEffect(() => {
    if (tool === 'select') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || overlays.length) return; // a dialog/menu open: its Esc closes it, the tool stays
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.stopPropagation();
      useTimelineTools.getState().setTool('select');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tool]);

  return (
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
  );
}

/** Zoom of the timeline: − · slider · + and "Encaixar" (the whole film in the width). Ctrl + wheel zooms too. */
export function TimelineZoom({ pps, min, max, onSlide, onStep, onFit }: { pps: number; min: number; max: number; onSlide: (pps: number) => void; onStep: (factor: number) => void; onFit: () => void }) {
  return (
    <>
      <div className="tl-zoom" role="group" aria-label="Zoom da linha do tempo">
        <IconButton icon="minus" aria-label="Menos zoom" data-testid="tl-zoom-out" onClick={() => onStep(1 / ZOOM_STEP)} />
        <input type="range" min={min} max={max} value={pps} aria-label="Zoom da linha do tempo (também Ctrl + roda do mouse)" title="Zoom da linha do tempo (também Ctrl + roda do mouse)" onChange={(e) => onSlide(Number(e.target.value))} />
        <IconButton icon="plus" aria-label="Mais zoom" data-testid="tl-zoom-in" onClick={() => onStep(ZOOM_STEP)} />
      </div>
      <button className="small tl-pill" onClick={onFit} title="Encaixar o vídeo inteiro na largura">Encaixar</button>
    </>
  );
}

/** "Seleção Z": zoom to the selected layers (nothing selected: the whole film) */
export function ZoomSelectionButton() {
  const kZoom = useKeyLabel('zoom-selection');
  return (
    <button
      className="small tl-pill"
      aria-label="Zoom na seleção"
      title={tip('Zoom na seleção', kZoom)}
      onClick={() => window.dispatchEvent(new Event(ZOOM_SELECTION_EVENT))}
      data-testid="zoom-selection"
    >
      <Icon name="fit" size={14} />
      Seleção
      {kZoom && <kbd>{kZoom}</kbd>}
    </button>
  );
}

/**
 * Zooms the timeline to the selected layers (no selection: fits the whole film) when ZOOM_SELECTION_EVENT fires. `zoom` animates to a
 * zoom keeping film time `anchorT` still while its screen position glides to `xTo`; `fit` animates to the whole film.
 */
export function useZoomToSelection(a: { scrollRef: React.RefObject<HTMLDivElement | null>; namesWidth: number; zoomTo: (to: number, anchorT: number, xTo: number) => void; fit: () => void }) {
  const latest = useRef(a);
  latest.current = a;
  useEffect(() => {
    const onZoom = () => {
      const { scrollRef, namesWidth, zoomTo, fit } = latest.current;
      const el = scrollRef.current;
      const s = useEditor.getState();
      const span = selectionSpan(s.project, s.selectedLayerIds);
      if (!el || !span) return fit();
      const r = zoomToRange(span.from, span.to, el.clientWidth - namesWidth - PAD - 30);
      // the middle of the selection stays still while it glides to where the target view puts it
      const mid = (span.from + span.to) / 2;
      zoomTo(r.pps, mid, screenXOf(mid, r.pps, namesWidth, r.scrollLeft + PAD));
    };
    window.addEventListener(ZOOM_SELECTION_EVENT, onZoom);
    return () => window.removeEventListener(ZOOM_SELECTION_EVENT, onZoom);
  }, []);
}
