/**
 * Everything the stage shows around the frame besides the frame itself: rulers, guides, grid, safe areas, and the
 * zoom/view menus. None of it is ever part of the render (renderFrame/captureFrame know nothing about this file).
 */
import { useMemo, useState } from 'react';
import { Menu, type MenuItem } from './ui/Menu';
import { useKeyLabel } from './shortcutPrefs';
import { useEditor } from '../state/store';
import { fitPad, useViewport, type Axis } from './viewportStore';
import { RULER, gridSpacing, resolveView, rulerTicks, safeAreas, screenToWorld, worldToScreen, type Rect, type View } from './viewport';

/** the transform in force (resolves "Ajustar") as a hook, for overlays that live outside Preview */
export function useCurrentView(): View {
  const view = useViewport((s) => s.view);
  const size = useViewport((s) => s.size);
  const world = useViewport((s) => s.world);
  const rulers = useViewport((s) => s.rulers);
  const crowded = useViewport((s) => s.crowded);
  const phone = useViewport((s) => s.phone);
  return useMemo(() => resolveView(view, size, world, fitPad(rulers, crowded, phone)), [view, size, world, rulers, crowded, phone]);
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

// ---- rulers + guide creation ----

export function StageRulers() {
  const size = useViewport((s) => s.size);
  const world = useViewport((s) => s.world);
  const cursor = useViewport((s) => s.cursor);
  const v = useCurrentView();
  const startGuide = useGuideDrag();
  const top = useMemo(() => rulerTicks(v.zoom, v.panX, RULER, size.w), [v.zoom, v.panX, size.w]);
  const left = useMemo(() => rulerTicks(v.zoom, v.panY, RULER, size.h), [v.zoom, v.panY, size.h]);
  if (size.w <= 0) return null;
  const [fx0, fy0] = worldToScreen(v, [0, 0]);
  const [fx1, fy1] = worldToScreen(v, [world.w, world.h]);
  return (
    <div className="rulers" data-testid="rulers">
      <svg className="stage-ruler ruler-top" width={size.w} height={RULER} data-testid="ruler-top" onPointerDown={(e) => startGuide(e, 'y')}>
        <rect className="ruler-frame" x={fx0} y={0} width={fx1 - fx0} height={RULER} />
        {top.map((t) => (
          <g key={t.world}>
            <line className="ruler-tick" x1={t.pos} x2={t.pos} y1={t.major ? 8 : 14} y2={RULER} />
            {t.major && <text className="ruler-label" x={t.pos + 3} y={9}>{fmt(t.world)}</text>}
          </g>
        ))}
        {cursor && cursor[0] >= RULER && <line className="ruler-cursor" x1={cursor[0]} x2={cursor[0]} y1={0} y2={RULER} />}
      </svg>
      <svg className="stage-ruler ruler-left" width={RULER} height={Math.max(0, size.h - RULER)} data-testid="ruler-left" onPointerDown={(e) => startGuide(e, 'x')}>
        <g transform={`translate(0 ${-RULER})`}>
          <rect className="ruler-frame" x={0} y={fy0} width={RULER} height={fy1 - fy0} />
          {left.map((t) => (
            <g key={t.world}>
              <line className="ruler-tick" y1={t.pos} y2={t.pos} x1={t.major ? 8 : 14} x2={RULER} />
              {t.major && <text className="ruler-label" transform={`translate(9 ${t.pos - 3}) rotate(-90)`}>{fmt(t.world)}</text>}
            </g>
          ))}
          {cursor && cursor[1] >= RULER && <line className="ruler-cursor" y1={cursor[1]} y2={cursor[1]} x1={0} x2={RULER} />}
        </g>
      </svg>
      <div className="ruler-corner" />
    </div>
  );
}

/** pointer position inside the stage area (screen px) and the world coordinate along `axis` */
function areaPoint(e: { clientX: number; clientY: number }, from: Element) {
  const r = (from.closest('.preview') as HTMLElement).getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top] as const;
}

/**
 * Drag from a ruler (axis 'y' = top ruler = horizontal guide) to create a guide; drag an existing one (index) to move it;
 * letting go over the ruler deletes it. `axis` names the coordinate the guide fixes: 'x' = vertical line.
 */
function useGuideDrag() {
  return (e: React.PointerEvent, axis: Axis, index: number | null = null) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const vp = useViewport.getState();
    if (!vp.guidesVisible) vp.setPref('guidesVisible', true);
    const el = e.currentTarget as SVGElement;
    const from = el;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const [sx, sy] = areaPoint(ev, from);
      const w = screenToWorld(useViewport.getState().currentView(), [sx, sy]);
      const over = axis === 'y' ? sy < RULER : sx < RULER;
      useViewport.getState().setDragGuide({ axis, index, pos: Math.round(axis === 'y' ? w[1] : w[0]), over });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      try { el.releasePointerCapture(ev.pointerId); } catch { /* already released */ }
      const s = useViewport.getState();
      const d = s.dragGuide;
      s.setDragGuide(null);
      if (!d) return;
      if (d.index === null) { if (!d.over) s.addGuide(axis, d.pos); }
      else if (d.over) s.removeGuide(axis, d.index);
      else s.moveGuide(axis, d.index, d.pos);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    move(e.nativeEvent);
  };
}

// ---- guides ----

export function StageGuides() {
  const guides = useViewport((s) => s.guides);
  const visible = useViewport((s) => s.guidesVisible);
  const locked = useViewport((s) => s.guidesLocked);
  const drag = useViewport((s) => s.dragGuide);
  const size = useViewport((s) => s.size);
  const v = useCurrentView();
  const startDrag = useGuideDrag();
  const [edit, setEdit] = useState<{ axis: Axis; index: number; value: string } | null>(null);
  if (!visible || size.w <= 0) return null;
  const line = (axis: Axis, index: number | null, pos: number, key: string) => {
    const s = axis === 'x' ? worldToScreen(v, [pos, 0])[0] : worldToScreen(v, [0, pos])[1];
    const dragging = !!drag && drag.axis === axis && drag.index === index;
    const [x1, y1, x2, y2] = axis === 'x' ? [s, RULER, s, size.h] : [RULER, s, size.w, s];
    return (
      <g key={key} className={`stage-guide ${dragging ? 'dragging' : ''} ${dragging && drag.over ? 'removing' : ''}`} data-guide={`${axis}:${pos}`}>
        <line className="guide-line" x1={x1} y1={y1} x2={x2} y2={y2} />
        {index !== null && !locked && (
          <line className={`guide-hit ${axis}`} x1={x1} y1={y1} x2={x2} y2={y2} data-testid={`guide-${axis}-${index}`}
            onPointerDown={(e) => startDrag(e, axis, index)}
            onDoubleClick={() => setEdit({ axis, index, value: fmt(pos) })} />
        )}
      </g>
    );
  };
  const items: React.ReactNode[] = [];
  // the guide being dragged keeps its element (it holds the pointer capture) and follows the pointer
  for (const axis of ['x', 'y'] as const)
    guides[axis].forEach((pos, i) => {
      const dragging = !!drag && drag.axis === axis && drag.index === i;
      items.push(line(axis, i, dragging ? drag.pos : pos, `${axis}${i}`));
    });
  if (drag && drag.index === null && !drag.over) items.push(line(drag.axis, null, drag.pos, 'drag'));
  const editPos = edit ? (edit.axis === 'x' ? worldToScreen(v, [guides.x[edit.index] ?? 0, 0])[0] : worldToScreen(v, [0, guides.y[edit.index] ?? 0])[1]) : 0;
  const commit = () => {
    if (!edit) return;
    const n = Number(edit.value.replace(',', '.'));
    if (Number.isFinite(n)) useViewport.getState().moveGuide(edit.axis, edit.index, n);
    setEdit(null);
  };
  return (
    <div className="guides" data-testid="guides">
      <svg width={size.w} height={size.h}>{items}</svg>
      {drag && !drag.over && (
        <span className="guide-badge" style={drag.axis === 'x' ? { left: worldToScreen(v, [drag.pos, 0])[0] + 6, top: RULER + 6 } : { top: worldToScreen(v, [0, drag.pos])[1] + 6, left: RULER + 6 }}>
          {drag.axis === 'x' ? 'X' : 'Y'} {fmt(drag.pos)}
        </span>
      )}
      {edit && (
        <input className="guide-input" aria-label={`Posição da guia ${edit.axis === 'x' ? 'vertical' : 'horizontal'} (px)`} data-testid="guide-input" autoFocus
          style={edit.axis === 'x' ? { left: editPos + 6, top: RULER + 8 } : { top: editPos + 6, left: RULER + 8 }}
          value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setEdit(null); }} />
      )}
    </div>
  );
}

// ---- grid + safe areas: live inside the stage, over the frame only ----

export function StageGrid({ zoom }: { zoom: number }) {
  const on = useViewport((s) => s.grid);
  const step = useViewport((s) => s.gridStep);
  const world = useViewport((s) => s.world);
  if (!on) return null;
  const px = gridSpacing(step, world, zoom) * zoom;
  return <div className="stage-grid" data-testid="stage-grid" style={{ backgroundSize: `${px}px ${px}px` }} />;
}

export function StageSafe({ zoom }: { zoom: number }) {
  const on = useViewport((s) => s.safe);
  const world = useViewport((s) => s.world);
  if (!on) return null;
  const a = safeAreas(world);
  const box = (r: Rect) => ({ x: r.x * zoom, y: r.y * zoom, width: r.w * zoom, height: r.h * zoom });
  return (
    <svg className="stage-safe" data-testid="stage-safe" width={world.w * zoom} height={world.h * zoom}>
      {a.ui.map((r, i) => <rect key={i} className="safe-ui" {...box(r)} />)}
      <rect className="safe-action" {...box(a.action)} />
      <rect className="safe-title" {...box(a.title)} />
      <text className="safe-label" x={a.action.x * zoom + 4} y={a.action.y * zoom + 11}>Ação 90 %</text>
      <text className="safe-label" x={a.title.x * zoom + 4} y={a.title.y * zoom + 11}>Títulos 80 %</text>
      {a.ui.length > 0 && <text className="safe-label ui" x={4} y={11}>Interface Reels/TikTok</text>}
    </svg>
  );
}

// ---- menus ----

const ZOOMS = [0.5, 1, 2];

/** the key labels of the zoom entries, from the shortcut map (they follow the user's remaps) */
function useZoomKeys() {
  return { fit: useKeyLabel('view-fit') || undefined, hundred: useKeyLabel('view-100') || undefined, zoomIn: useKeyLabel('view-zoom-in') || undefined, zoomOut: useKeyLabel('view-zoom-out') || undefined };
}

function zoomItems(keys: ReturnType<typeof useZoomKeys>): MenuItem[] {
  const vp = useViewport.getState();
  const cur = vp.currentView();
  return [
    { label: 'Ajustar', shortcut: keys.fit, testId: 'zoom-fit', onSelect: () => vp.fit() },
    ...ZOOMS.map((z) => ({ label: `${z * 100} %`, shortcut: z === 1 ? keys.hundred : undefined, testId: `zoom-${z * 100}`, onSelect: () => vp.setZoom(z) })),
    { label: 'Ampliar seleção', testId: 'stage-zoom-selection', disabled: useEditor.getState().selectedLayerIds.length === 0, onSelect: () => vp.zoomToSelection() },
    { label: 'Aproximar', shortcut: keys.zoomIn, testId: 'zoom-in', disabled: cur.zoom >= 8, onSelect: () => vp.zoomBy(1.25) },
    { label: 'Afastar', shortcut: keys.zoomOut, testId: 'zoom-out', disabled: cur.zoom <= 0.1, onSelect: () => vp.zoomBy(0.8) },
  ];
}

/** the corner control: current zoom, and the zoom presets */
export function ZoomMenu() {
  const v = useCurrentView();
  const fit = useViewport((s) => s.view.fit);
  useEditor((s) => s.selectedLayerIds);
  const keys = useZoomKeys();
  const pct = Math.round(v.zoom * 100);
  return (
    <div className="canvas-scale glass" title="Zoom do palco (Ctrl + roda do mouse)">
      <Menu label={fit ? `Ajustar ${pct}%` : `${pct}%`} accessibleLabel="Zoom do palco" testId="zoom-menu" className="zoom-trigger" items={zoomItems(keys)} />
    </div>
  );
}

/** "Vista" in the stage toolbar: what the stage shows, and zoom */
export function ViewMenu() {
  const s = useViewport();
  const rulersKey = useKeyLabel('view-rulers'), gridKey = useKeyLabel('view-grid'), zoomKeys = useZoomKeys();
  useEditor((st) => st.selectedLayerIds);
  const items: MenuItem[] = [
    { heading: 'Mostrar' },
    { label: 'Réguas', shortcut: rulersKey || undefined, checked: s.rulers, testId: 'view-rulers', onSelect: () => s.toggle('rulers') },
    { label: 'Guias', checked: s.guidesVisible, testId: 'view-guides', onSelect: () => s.toggle('guidesVisible') },
    { label: 'Travar guias', checked: s.guidesLocked, testId: 'view-guides-lock', onSelect: () => s.toggle('guidesLocked') },
    { label: 'Limpar guias', testId: 'view-guides-clear', disabled: !s.guides.x.length && !s.guides.y.length, onSelect: () => s.clearGuides() },
    { label: 'Grade', shortcut: gridKey || undefined, checked: s.grid, testId: 'view-grid', onSelect: () => s.toggle('grid') },
    { label: 'Área segura', checked: s.safe, testId: 'view-safe', onSelect: () => s.toggle('safe') },
    { label: 'Ímã (encaixe ao arrastar)', checked: s.snap, testId: 'view-snap', onSelect: () => s.toggle('snap') },
    { heading: 'Espaçamento da grade' },
    { label: '8 % do lado menor', checked: s.gridStep === 'auto', testId: 'grid-auto', onSelect: () => s.setPref('gridStep', 'auto') },
    { label: '40 px', checked: s.gridStep === 40, testId: 'grid-40', onSelect: () => s.setPref('gridStep', 40) },
    { label: '80 px', checked: s.gridStep === 80, testId: 'grid-80', onSelect: () => s.setPref('gridStep', 80) },
    { heading: 'Zoom' },
    ...zoomItems(zoomKeys),
  ];
  return <Menu label="Vista" icon="eye" compact testId="view-menu" accessibleLabel="Vista do palco" items={items} />;
}
