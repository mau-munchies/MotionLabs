import { useEffect, useMemo, useRef, useState } from 'react';
import { findLayer, isLayerActive, layerLocalTime, sceneIndexAt, setAnimatedValue } from '../model/project';
import { evaluatedLayer, numAt } from '../model/interpolate';
import { motionPathPolyline } from '../model/motionPath';
import type { Layer, Project, Scene } from '../model/schema';
import { assets, ensureFonts } from '../render/assets';
import { cursorPosition, getMeasureCtx, hitTest, invert, layerBox, layerCorners, layerPose, parentMatrix, type Mat } from '../render/geometry';
import { renderFrame } from '../render/renderFrame';
import { depthOrder, usesPerspective, type PlaneMap } from '../render/space3d';
import { movePlane, planeInteraction, positionPlane, projectedLines, transformPlane } from './planeInteraction';
import { useEditor } from '../state/store';
import { useAssetsVersion, useElementSize } from './hooks';
import { markFrame, previewScale, reportRenderTime, stopMeter } from './previewPerf';
import { addLayer, ASSET_ACCEPT, importFiles, pickFiles } from './actions';
import { Icon } from './Icon';
import { EmptyState } from './ui';
import { usePathTools } from './usePathTools';
import { AgentCursor } from './AgentCursor';
import { AnnotationLayer } from './RequestsUI';
import { GestureRecorder, isGestureRecording } from './GestureRecorder';
import { StageGrid, StageGuides, StageRulers, StageSafe } from './StageChrome';
import { FloatingStrip } from './FloatingStrip';
import { fitPad, useViewport } from './viewportStore';
import { backingScale, gridSpacing, resolveView, screenToWorld, wheelFactor, type Rect } from './viewport';
import { overlays } from './ui/overlay';
import { matchShortcut } from './shortcuts';
import { runShortcutAction } from './shortcutActions';
import { activeOverrides } from './shortcutPrefs';
import { ContextMenu } from './ui/Menu';
import { toast } from './ui/Toast';
import { layerMenuItems, restoreFocus, selectForMenu, stageMenuItems } from './layerMenu';
import { snapPoint, snapRect, type SnapInput, type SnapLine } from './snap';
import { HANDLES, freeScale, resizeCursor, type HandleDir, type ScaleStart } from './freeScale';
import { normRect, polyTouchesRect } from './marquee';
import { StageTextEditor } from './StageText';
import { HANDLE, ROT_OFFSET } from './floatingStripLogic';
import { wholeVarRef } from '../model/variables';

type MovePoint = { id: string; x: number; y: number };
type Drag =
  | {
      kind: 'move';
      start: [number, number];
      /** inv: inverse of the parent's matrix, to turn world deltas into the layer's own (parent) space */
      items: { id: string; x: number; y: number; inv: Mat; plane?: PlaneMap | null; points?: MovePoint[]; pathPoints?: MovePoint[] }[];
      moved: boolean;
      /** magnet: bounds of everything being moved, and what it snaps to */
      snap?: { box: Rect; input: SnapInput };
    }
  | { kind: 'fscale'; id: string; dir: HandleDir; start: ScaleStart; snap?: { input: SnapInput; span: Rect } }
  | { kind: 'marquee'; start: [number, number]; base: string[]; mode: 'replace' | 'add' | 'sub'; moved: boolean }
  | { kind: 'mpoint'; id: string; pointId: string; start: [number, number]; orig: [number, number]; plane: PlaneMap }
  | { kind: 'mhandle'; id: string; pointId: string; side: 'in' | 'out'; start: [number, number]; orig: [number, number]; plane: PlaneMap; mirror: boolean; oppositeLength: number }
  | { kind: 'scale'; id: string; anchor: [number, number]; startDist: number; startScale: number; plane?: PlaneMap }
  | { kind: 'rotate'; id: string; anchor: [number, number]; startAngle: number; startRot: number; plane?: PlaneMap }
  | { kind: 'point'; id: string; pointId: string; start: [number, number]; orig: [number, number]; plane: PlaneMap };


/** world delta → delta in the space of a layer whose parent matrix inverse is `inv` (translation ignored) */
function localDelta(inv: Mat, dx: number, dy: number): [number, number] {
  return [inv[0] * dx + inv[2] * dy, inv[1] * dx + inv[3] * dy];
}

type MoveItem = Extract<Drag, { kind: 'move' }>['items'][number];

/** moves items by a world delta (shared by dragging and the arrow keys): same keyframe rules, same motion-path / cursor handling */
function applyMove(p: Project, items: MoveItem[], start: [number, number], dx: number, dy: number, t: number, fps: number, precise = false) {
  const rd = (v: number) => (precise ? Math.round(v * 100) / 100 : Math.round(v));
  for (const it of items) {
    const hit = findLayer(p, it.id);
    if (!hit) continue;
    const localT = layerLocalTime(hit.scene, hit.layer, t);
    const l = hit.layer;
    const from = it.plane?.unproject(...start);
    const to = it.plane?.unproject(start[0] + dx, start[1] + dy);
    if (it.plane !== undefined && (!from || !to)) continue;
    const [ldx, ldy] = from && to ? [to[0] - from[0], to[1] - from[1]] : localDelta(it.inv, dx, dy);
    if (l.motionPath && it.pathPoints) {
      // a layer on a motion path moves with its whole path
      for (const q of l.motionPath.points) {
        const o = it.pathPoints.find((x) => x.id === q.id);
        if (o) {
          q.x = rd(o.x + ldx);
          q.y = rd(o.y + ldy);
        }
      }
    } else if (l.type === 'cursor' && it.points && it.points.length) {
      for (const q of l.props.points) {
        const o = it.points.find((x) => x.id === q.id);
        if (o) {
          q.x = rd(o.x + ldx);
          q.y = rd(o.y + ldy);
        }
      }
    } else {
      setAnimatedValue(l, 'x', rd(it.x + ldx), localT, fps);
      setAnimatedValue(l, 'y', rd(it.y + ldy), localT, fps);
    }
  }
}

const boundsOf = (pts: [number, number][]): Rect => {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
const unionRect = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

/** stage view keys that only act while the pointer is over the stage */
const ZOOM_KEYS = new Set(['view-fit', 'view-100', 'view-zoom-in', 'view-zoom-out']);

function activeLayers(project: Project, time: number) {
  const scene = project.scenes[sceneIndexAt(project, time)];
  return depthOrder(scene, time, project.settings)
    .map((layer) => ({ layer, localT: layerLocalTime(scene, layer, time) }))
    .filter(({ layer, localT }) => isLayerActive(layer, localT));
}

export function Preview() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selected = useEditor((s) => s.selectedLayerIds);
  const assetsVersion = useAssetsVersion();
  const [fontsVersion, setFontsVersion] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const size = useElementSize(wrapRef);
  // B3b: snap lines while dragging, marquee rectangle (project px), text being edited on the stage, right-click menu
  const [snapLines, setSnapLines] = useState<SnapLine[]>([]);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [textEdit, setTextEdit] = useState<string | null>(null);
  const finishTextEdit = useRef<((ok: boolean) => void) | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; layerId: string | null } | null>(null);

  const { width, height } = project.settings;
  // the camera shows what it frames: its handle sits at the frame center (its world position is what gets centered)
  const markerCorners = (layer: Layer, localT: number): [number, number][] =>
    layer.type === 'camera'
      ? [[-60, -40], [60, -40], [60, 40], [-60, 40]].map(([x, y]) => [width / 2 + x, height / 2 + y] as [number, number])
      : planes.get(layer.id)?.corners ?? layerCorners(layer, localT, ectx);
  // the stage view (viewport.ts): zoom + pan, or "Ajustar" (follows the size of the area). k = project px -> css px.
  const storedView = useViewport((s) => s.view);
  const rulers = useViewport((s) => s.rulers);
  const crowded = useViewport((s) => s.crowded);
  const phone = useViewport((s) => s.phone);
  const view = useMemo(() => resolveView(storedView, size, { w: width, h: height }, fitPad(rulers, crowded, phone)), [storedView, size, width, height, rulers, crowded, phone]);
  const k = view.zoom;
  const dispW = width * k;
  const dispH = height * k;

  // fonts: re-render once they are ready
  useEffect(() => {
    let alive = true;
    ensureFonts(project).then(() => alive && setFontsVersion((v) => v + 1));
    return () => {
      alive = false;
    };
  }, [project.scenes]);

  useEffect(() => {
    const onDone = () => setFontsVersion((v) => v + 1);
    document.fonts.addEventListener('loadingdone', onDone);
    return () => document.fonts.removeEventListener('loadingdone', onDone);
  }, []);

  // interactive = playing, or the playhead moved in the last moments (scrubbing, stepping): the preview may draw at a
  // reduced resolution then (previewPerf.ts); once it settles, one full-resolution frame. The export never does this.
  const playing = useEditor((s) => s.playing);
  const lastTime = useRef(time);
  const scrubbing = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [settled, setSettled] = useState(0);
  useEffect(() => {
    if (!playing) stopMeter();
  }, [playing]);

  // draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || dispW <= 0) return;
    if (time !== lastTime.current && !playing) {
      scrubbing.current = true;
      if (settleTimer.current) clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(() => {
        scrubbing.current = false;
        setSettled((n) => n + 1);
      }, 180);
    }
    lastTime.current = time;
    const interactive = playing || scrubbing.current;
    const q = previewScale(interactive);
    const dpr = window.devicePixelRatio || 1;
    // sharp at any zoom: the backing store follows zoom x dpr, up to a pixel budget (viewport.ts)
    const bs = backingScale(k, dpr, q, { w: width, h: height });
    const pw = Math.max(1, Math.round(width * bs));
    const ph = Math.max(1, Math.round(height * bs));
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    // willReadFrequently: the same (CPU) raster path as the export page, so preview pixels match export and
    // do not change after the first readback (Chrome otherwise switches GPU → CPU mid-session)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const t0 = performance.now();
    renderFrame(project, time, ctx, pw / width);
    const now = performance.now();
    if (interactive) reportRenderTime(now - t0, 1000 / project.settings.fps);
    if (playing) markFrame(now, q);
    canvas.dataset.scale = String(q);
  }, [project, time, k, dispW, assetsVersion, fontsVersion, width, playing, settled]);

  useEffect(() => () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
  }, []);

  const toWorld = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = wrapRef.current!.getBoundingClientRect();
    return screenToWorld(view, [e.clientX - r.left, e.clientY - r.top]);
  };

  const active = useMemo(() => activeLayers(project, time), [project, time]);
  const scene: Scene = project.scenes[sceneIndexAt(project, time)];
  const ectx = useMemo(() => ({ scene }), [scene]);
  const planes = useMemo(() => new Map(active.filter(({ layer, localT }) => usesPerspective(layer, localT, scene))
    .map(({ layer, localT }) => [layer.id, planeInteraction(layer, localT, scene, project.settings)])), [active, scene, project.settings, assetsVersion]); // a model's outline appears once it loads
  const pick = (layer: Layer, localT: number, x: number, y: number, padding: number) =>
    planes.has(layer.id) ? planes.get(layer.id)!.hit(x, y, padding) : hitTest(layer, localT, x, y, padding, ectx);
  const pathTools = usePathTools({ k, scene, ectx, active, settings: project.settings });
  const selectedActive = active.filter(({ layer }) => selected.includes(layer.id));
  const single = selectedActive.length === 1 && selected.length === 1 ? selectedActive[0] : null;
  // the floating strip (FloatingStrip.tsx): one active, unlocked layer, no text being typed on the stage, select tool; never while
  // playing (the strip hides then — no corners worked out on every frame)
  const stripTarget = single && !playing && !single.layer.locked && !textEdit && pathTools.tool === 'select'
    ? { layer: single.layer, localT: single.localT, corners: markerCorners(single.layer, single.localT) }
    : null;

  const handles = useMemo(() => {
    if (!single || single.layer.type === 'cursor') return null;
    const c = markerCorners(single.layer, single.localT).map(([x, y]) => [x * k, y * k] as [number, number]);
    if (c.length !== 4) return null;
    const midTop: [number, number] = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
    const midBot: [number, number] = [(c[3][0] + c[2][0]) / 2, (c[3][1] + c[2][1]) / 2];
    let ux = midTop[0] - midBot[0];
    let uy = midTop[1] - midBot[1];
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
    // free scale (corners and edges) for ordinary layers; perspective planes and the camera keep the 4 uniform corners
    const free = !planes.has(single.layer.id) && single.layer.type !== 'camera';
    const mid = (a: number, b: number): [number, number] => [(c[a][0] + c[b][0]) / 2, (c[a][1] + c[b][1]) / 2];
    const all = free ? [...c, mid(0, 1), mid(1, 2), mid(2, 3), mid(3, 0)] : c;
    const rotDeg = (Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]) * 180) / Math.PI;
    return { corners: c, all, free, rotDeg, rot: [midTop[0] + ux * ROT_OFFSET, midTop[1] + uy * ROT_OFFSET] as [number, number], midTop };
  }, [single, k, ectx, planes, width, height]);

  /** what the magnet snaps to: the frame, the other visible layers, the guides and (grid on) the grid */
  const snapInput = (exclude: string[]): SnapInput => {
    const vp = useViewport.getState();
    return {
      frame: { w: width, h: height },
      others: active.filter(({ layer }) => layer.visible && layer.type !== 'camera' && !exclude.includes(layer.id)).map(({ layer, localT }) => boundsOf(markerCorners(layer, localT))),
      guides: vp.guidesVisible ? vp.guides : { x: [], y: [] },
      grid: vp.grid ? gridSpacing(vp.gridStep, { w: width, h: height }, k) : null,
    };
  };
  /** Alt/Ctrl held switches the magnet off on the spot (Alt means "from the center" when scaling) */
  const snapOn = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean }, altOff = true) => useViewport.getState().snap && !(altOff && e.altKey) && !e.ctrlKey && !e.metaKey;

  // motion path overlay (in world space; path points live in the parent's space)
  const motion = useMemo(() => {
    const l = single?.layer;
    if (!l || !l.motionPath?.points.length) return null;
    const plane = positionPlane(l, single!.localT, scene, project.settings);
    const w = plane.project;
    return {
      plane,
      lines: projectedLines(motionPathPolyline(l.motionPath).map(([x, y]) => w(x, y)), k),
      points: l.motionPath.points.map((q) => ({ q, p: w(q.x, q.y), hin: w(q.x + q.inX, q.y + q.inY), hout: w(q.x + q.outX, q.y + q.outY) })),
    };
  }, [single, k, scene, project.settings]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (textEdit) finishTextEdit.current?.(true);
    const s = useEditor.getState();
    const { project: p, time: t } = s;
    const fps = p.settings.fps;
    const [wx, wy] = toWorld(e);
    const sx = wx * k;
    const sy = wy * k;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (pathTools.onPointerDown(e, wx, wy)) return;

    // 1. transform handles of a single selected layer
    if (single && handles && !pathTools.info && !single.layer.locked) {
      const pose = layerPose(single.layer, single.localT, ectx);
      const plane = planes.has(single.layer.id) ? transformPlane(single.layer, single.localT, scene, p.settings) : undefined;
      const point = plane ? plane.unproject(wx, wy) : [wx, wy];
      const anchor: [number, number] = plane ? [0, 0] : [pose.matrix[4], pose.matrix[5]];
      if (point && Math.hypot(sx - handles.rot[0], sy - handles.rot[1]) <= HANDLE + 3) {
        s.beginGesture();
        drag.current = {
          kind: 'rotate',
          id: single.layer.id,
          anchor,
          startAngle: Math.atan2(point[1] - anchor[1], point[0] - anchor[0]),
          plane,
          startRot: numAt(single.layer, 'rotation', single.localT),
        };
        return;
      }
      const hi = point ? handles.all.findIndex(([cx, cy]) => Math.abs(sx - cx) <= HANDLE + 2 && Math.abs(sy - cy) <= HANDLE + 2) : -1;
      if (point && hi >= 0 && handles.free) {
        const cur = layerPose(single.layer, single.localT, ectx);
        const box = layerBox(evaluatedLayer(single.layer, single.localT, ectx), getMeasureCtx(), cur.r, single.localT);
        const wc = markerCorners(single.layer, single.localT);
        const aligned = Math.abs(wc[0][1] - wc[1][1]) < 0.01 || Math.abs(wc[0][0] - wc[1][0]) < 0.01;
        s.beginGesture();
        drag.current = {
          kind: 'fscale',
          id: single.layer.id,
          dir: HANDLES[hi],
          start: { box, x: cur.r.x, y: cur.r.y, rotation: cur.r.rotation, scale: cur.r.scale, scaleX: cur.r.scaleX, scaleY: cur.r.scaleY, inv: invert(cur.matrix) },
          snap: aligned ? { input: snapInput([single.layer.id]), span: boundsOf(wc) } : undefined,
        };
        return;
      }
      if (point && hi >= 0) {
        s.beginGesture();
        drag.current = {
          kind: 'scale',
          id: single.layer.id,
          anchor,
          startDist: Math.max(1, Math.hypot(point[0] - anchor[0], point[1] - anchor[1])),
          plane,
          startScale: numAt(single.layer, 'scale', single.localT),
        };
        return;
      }
    }

    // 2a. motion path points and bezier handles
    if (motion && single && !single.layer.locked) {
      const plane = motion.plane;
      const hitAt = (pt: [number, number] | null) => !!pt && !!plane.unproject(wx, wy) && Math.hypot(pt[0] * k - sx, pt[1] * k - sy) <= HANDLE + 3;
      for (const { q, p: pt, hin, hout } of motion.points) {
        if (!pt) continue;
        for (const [side, h] of [['out', hout], ['in', hin]] as const) {
          if ((side === 'out' ? q.outX || q.outY : q.inX || q.inY) && hitAt(h)) {
            s.beginGesture();
            drag.current = { kind: 'mhandle', id: single.layer.id, pointId: q.id, side, start: [wx, wy],
              orig: side === 'out' ? [q.outX, q.outY] : [q.inX, q.inY], plane, mirror: !e.altKey, oppositeLength: side === 'out' ? Math.hypot(q.inX, q.inY) : Math.hypot(q.outX, q.outY) };
            return;
          }
        }
        if (hitAt(pt)) {
          s.beginGesture();
          drag.current = { kind: 'mpoint', id: single.layer.id, pointId: q.id, start: [wx, wy], orig: [q.x, q.y], plane };
          return;
        }
      }
    }

    // 2b. cursor path points
    if (single?.layer.type === 'cursor' && !single.layer.locked && cursorPath) {
      const plane = cursorPath.plane;
      const pt = cursorPath.points.find(({ p }) => p && plane.unproject(wx, wy) && Math.hypot(p[0] * k - sx, p[1] * k - sy) <= HANDLE + 3)?.q;
      if (pt) {
        s.beginGesture();
        drag.current = { kind: 'point', id: single.layer.id, pointId: pt.id, start: [wx, wy], orig: [pt.x, pt.y], plane };
        return;
      }
    }

    // 3. layers, top-most first
    // the camera sits at the frame center: never pick it by clicking the canvas (select it in Camadas)
    const hit = [...active].reverse().find(({ layer, localT }) => !layer.locked && layer.type !== 'camera' && pick(layer, localT, wx, wy, 4 / k));
    if (!hit) {
      const mode = e.shiftKey ? 'add' : e.altKey ? 'sub' : 'replace';
      if (mode === 'replace') s.selectLayers([]);
      drag.current = { kind: 'marquee', start: [wx, wy], base: mode === 'replace' ? [] : s.selectedLayerIds, mode, moved: false };
      return;
    }
    let ids = s.selectedLayerIds;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      ids = ids.includes(hit.layer.id) ? ids.filter((i) => i !== hit.layer.id) : [...ids, hit.layer.id];
      s.selectLayers(ids);
      if (!ids.includes(hit.layer.id)) return;
    } else if (!ids.includes(hit.layer.id)) {
      ids = [hit.layer.id];
      s.selectLayers(ids);
    }
    const items = ids
      .map((id) => active.find((a) => a.layer.id === id))
      .filter((a): a is { layer: Layer; localT: number } => !!a && !a.layer.locked)
      .map(({ layer, localT }) => ({
        id: layer.id,
        x: numAt(layer, 'x', localT),
        y: numAt(layer, 'y', localT),
        inv: invert(parentMatrix(layer, localT, ectx)),
        plane: planes.has(layer.id) ? movePlane(layer, localT, scene, p.settings, [wx, wy]) : undefined,
        points: layer.type === 'cursor' ? layer.props.points.map((q) => ({ id: q.id, x: q.x, y: q.y })) : undefined,
        pathPoints: layer.motionPath?.points.length ? layer.motionPath.points.map((q) => ({ id: q.id, x: q.x, y: q.y })) : undefined,
      }));
    s.beginGesture();
    const movedPts = items.flatMap((it) => {
      const a = active.find((q) => q.layer.id === it.id);
      return a ? markerCorners(a.layer, a.localT) : [];
    });
    drag.current = {
      kind: 'move', start: [wx, wy], items, moved: false,
      // no magnet for layers on a 3D plane or for cursor paths (a path is a gesture, not an object to align)
      snap: movedPts.length && !items.some((it) => it.plane || it.points) ? { box: boundsOf(movedPts), input: snapInput(items.map((it) => it.id)) } : undefined,
    };
    void fps;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    {
      const [pwx, pwy] = toWorld(e);
      if (pathTools.onPointerMove(e, pwx, pwy)) return;
    }
    const d = drag.current;
    if (!d) return;
    const s = useEditor.getState();
    const fps = s.project.settings.fps;
    const [wx, wy] = toWorld(e);
    const t = s.time;

    const withLayer = (id: string, fn: (layer: Layer, localT: number) => void) =>
      s.live((p) => {
        const hit = findLayer(p, id);
        if (hit) fn(hit.layer, layerLocalTime(hit.scene, hit.layer, t));
      });

    if (d.kind === 'move') {
      let dx = wx - d.start[0];
      let dy = wy - d.start[1];
      if (!d.moved && Math.hypot(dx, dy) * k < 3) return;
      d.moved = true;
      let lockX = false, lockY = false;
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) { dy = 0; lockY = true; }
        else { dx = 0; lockX = true; }
      }
      if (d.snap) {
        const raw = { x: d.snap.box.x + dx, y: d.snap.box.y + dy, w: d.snap.box.w, h: d.snap.box.h };
        const sn = snapRect(raw, d.snap.input, { zoom: k, enabled: snapOn(e) });
        if (!lockX) dx += sn.dx;
        if (!lockY) dy += sn.dy;
        setSnapLines(sn.lines.filter((l) => !(lockX && l.orient === 'v') && !(lockY && l.orient === 'h')));
      }
      s.live((p) => applyMove(p, d.items, d.start, dx, dy, t, fps));
    } else if (d.kind === 'fscale') {
      let pt: [number, number] = [wx, wy];
      if (d.snap) {
        const sn = snapPoint(pt, { x: d.dir.hx !== 0, y: d.dir.hy !== 0 }, d.snap.input, { zoom: k, enabled: snapOn(e, false) }, d.snap.span);
        pt = [wx + sn.dx, wy + sn.dy];
        setSnapLines(sn.lines);
      }
      const res = freeScale(d.start, d.dir, pt, { proportional: e.shiftKey, fromCenter: e.altKey });
      withLayer(d.id, (l, lt) => {
        if (res.scale !== undefined) setAnimatedValue(l, 'scale', Math.max(0.01, res.scale), lt, fps);
        if (res.scaleX !== undefined) setAnimatedValue(l, 'scaleX', res.scaleX, lt, fps);
        if (res.scaleY !== undefined) setAnimatedValue(l, 'scaleY', res.scaleY, lt, fps);
        setAnimatedValue(l, 'x', res.x, lt, fps);
        setAnimatedValue(l, 'y', res.y, lt, fps);
      });
    } else if (d.kind === 'marquee') {
      if (!d.moved && Math.hypot(wx - d.start[0], wy - d.start[1]) * k < 3) return;
      d.moved = true;
      const r = normRect(d.start, [wx, wy]);
      setMarquee(r);
      const hits = active
        .filter(({ layer, localT }) => layer.visible && !layer.locked && layer.type !== 'camera' && polyTouchesRect(markerCorners(layer, localT), r))
        .map(({ layer }) => layer.id);
      const ids = d.mode === 'add' ? [...new Set([...d.base, ...hits])] : d.mode === 'sub' ? d.base.filter((id) => !hits.includes(id)) : hits;
      if (ids.join() !== s.selectedLayerIds.join()) s.selectLayers(ids);
    } else if (d.kind === 'scale') {
      const point = d.plane ? d.plane.unproject(wx, wy) : [wx, wy];
      if (!point) return;
      const dist = Math.hypot(point[0] - d.anchor[0], point[1] - d.anchor[1]);
      let v = (d.startScale * dist) / d.startDist;
      v = e.shiftKey ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
      withLayer(d.id, (l, lt) => setAnimatedValue(l, 'scale', Math.max(0.01, v), lt, fps));
    } else if (d.kind === 'rotate') {
      const point = d.plane ? d.plane.unproject(wx, wy) : [wx, wy];
      if (!point) return;
      const a = Math.atan2(point[1] - d.anchor[1], point[0] - d.anchor[0]);
      let v = d.startRot + ((a - d.startAngle) * 180) / Math.PI;
      v = e.shiftKey ? Math.round(v / 15) * 15 : Math.round(v * 10) / 10;
      withLayer(d.id, (l, lt) => setAnimatedValue(l, 'rotation', v, lt, fps));
    } else if (d.kind === 'mpoint' || d.kind === 'mhandle') {
      let dx = wx - d.start[0];
      let dy = wy - d.start[1];
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const start = d.plane.unproject(...d.start), end = d.plane.unproject(d.start[0] + dx, d.start[1] + dy);
      if (!start || !end) return;
      const [ldx, ldy] = [end[0] - start[0], end[1] - start[1]];
      withLayer(d.id, (l) => {
        const q = l.motionPath?.points.find((x) => x.id === d.pointId);
        if (!q) return;
        if (d.kind === 'mpoint') {
          q.x = Math.round(d.orig[0] + ldx);
          q.y = Math.round(d.orig[1] + ldy);
          return;
        }
        const hx = Math.round(d.orig[0] + ldx);
        const hy = Math.round(d.orig[1] + ldy);
        if (d.side === 'out') {
          q.outX = hx;
          q.outY = hy;
          // smooth point: the opposite handle mirrors the direction, keeping its own length (Alt breaks it)
          if (d.mirror) {
            const len = d.oppositeLength || Math.hypot(hx, hy);
            const n = Math.hypot(hx, hy) || 1;
            q.inX = Math.round((-hx / n) * len);
            q.inY = Math.round((-hy / n) * len);
          }
        } else {
          q.inX = hx;
          q.inY = hy;
          if (d.mirror) {
            const len = d.oppositeLength || Math.hypot(hx, hy);
            const n = Math.hypot(hx, hy) || 1;
            q.outX = Math.round((-hx / n) * len);
            q.outY = Math.round((-hy / n) * len);
          }
        }
      });
    } else if (d.kind === 'point') {
      let dx = wx - d.start[0];
      let dy = wy - d.start[1];
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const from = d.plane.unproject(...d.start), to = d.plane.unproject(d.start[0] + dx, d.start[1] + dy);
      if (!from || !to) return;
      dx = to[0] - from[0]; dy = to[1] - from[1];
      withLayer(d.id, (l) => {
        if (l.type !== 'cursor') return;
        const q = l.props.points.find((x) => x.id === d.pointId);
        if (q) {
          q.x = Math.round(d.orig[0] + dx);
          q.y = Math.round(d.orig[1] + dy);
        }
      });
    }
  };

  const onPointerUp = () => {
    if (pathTools.onPointerUp()) return;
    if (!drag.current) return;
    const wasGesture = drag.current.kind !== 'marquee';
    drag.current = null;
    setSnapLines([]);
    setMarquee(null);
    if (wasGesture) useEditor.getState().endGesture();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const [wx, wy] = toWorld(e);
    const hit = [...active].reverse().find(({ layer, localT }) => !layer.locked && layer.type !== 'camera' && pick(layer, localT, wx, wy, 0));
    if (hit?.layer.type === 'text') {
      useEditor.getState().selectLayers([hit.layer.id]);
      if (wholeVarRef(hit.layer.props.content)) {
        // the text comes from a variable: the value is edited in Variáveis (or the Texto field), not on the stage
        toast('Este texto vem de uma variável: edite o valor em Variáveis.', 'info');
        setTimeout(() => (document.querySelector('[data-testid="text-content"]') as HTMLTextAreaElement | null)?.focus(), 0);
        return;
      }
      setTextEdit(hit.layer.id);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (pathTools.tool === 'pen') return;
    const [wx, wy] = toWorld(e);
    const hit = [...active].reverse().find(({ layer, localT }) => layer.type !== 'camera' && pick(layer, localT, wx, wy, 0));
    if (hit) selectForMenu(hit.layer.id);
    setMenu({ x: e.clientX, y: e.clientY, layerId: hit?.layer.id ?? null });
  };

  // arrow keys nudge the selection: 1 px, Shift 10 px; a burst is one undo step (the commits merge)
  const arrowMove = useRef<(dx: number, dy: number) => boolean>(() => false);
  arrowMove.current = (dx, dy) => {
    const st = useEditor.getState();
    const ids = st.selectedLayerIds;
    if (!ids.length || st.tool === 'pen' || st.pathEdit || textEdit) return false;
    const cur = st.project;
    const sc = cur.scenes[sceneIndexAt(cur, st.time)];
    const picked = ids.map((id) => sc.layers.find((l) => l.id === id)).filter((l): l is Layer => !!l && l.type !== 'camera');
    if (!picked.length) return false;
    const t = st.time;
    const items: MoveItem[] = picked.filter((l) => !l.locked).map((layer) => {
      const lt = layerLocalTime(sc, layer, t);
      return {
        id: layer.id, x: numAt(layer, 'x', lt), y: numAt(layer, 'y', lt), inv: invert(parentMatrix(layer, lt, { scene: sc })),
        points: layer.type === 'cursor' ? layer.props.points.map((q) => ({ id: q.id, x: q.x, y: q.y })) : undefined,
        pathPoints: layer.motionPath?.points.length ? layer.motionPath.points.map((q) => ({ id: q.id, x: q.x, y: q.y })) : undefined,
      };
    });
    if (items.length) st.commit((p) => applyMove(p, items, [0, 0], dx, dy, t, cur.settings.fps, true), 'arrow-move');
    return true; // locked layers do not move, but the keys are not frame steps either
  };

  // cursor path overlay
  const cursorPath = useMemo(() => {
    if (single?.layer.type !== 'cursor') return null;
    const c = single.layer.props;
    if (c.points.length === 0) return null;
    const t0 = c.points[0].time;
    const t1 = c.points[c.points.length - 1].time;
    const plane = positionPlane(single.layer, single.localT, scene, project.settings);
    const pts: ([number, number] | null)[] = [];
    const n = 60;
    for (let i = 0; i <= n; i++) {
      const [x, y] = cursorPosition(c, t0 + ((t1 - t0) * i) / n, [0, 0]);
      pts.push(plane.project(x, y));
    }
    return { plane, lines: projectedLines(pts, k), points: c.points.map(q => ({ q, p: plane.project(q.x, q.y) })) };
  }, [single, k, scene, project.settings]);

  // ---- stage view: sync with the store, wheel zoom/pan, hand (space / middle button), shortcuts ----
  const hover = useRef(false);
  const spaceHeld = useRef(false);
  const spaceUsed = useRef(false);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const [hand, setHand] = useState<'' | 'ready' | 'panning'>('');
  const selectionRect = useRef<() => Rect | null>(() => null);
  selectionRect.current = () => {
    const pts = selectedActive.flatMap(({ layer, localT }) => markerCorners(layer, localT));
    if (!pts.length) return null;
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  };
  useEffect(() => {
    useViewport.getState().setSelectionBounds(() => selectionRect.current());
    return () => useViewport.getState().setSelectionBounds(null);
  }, []);
  useEffect(() => {
    useViewport.getState().setGeometry({ w: size.w, h: size.h }, { w: width, h: height });
  }, [size.w, size.h, width, height]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.ui-popover, [role="menu"]')) return;
      e.preventDefault();
      const vp = useViewport.getState();
      const r = el.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      if (e.ctrlKey || e.metaKey) vp.zoomBy(wheelFactor(e.deltaY, e.deltaMode), [e.clientX - r.left, e.clientY - r.top]);
      else if (e.shiftKey) vp.panBy(-(e.deltaX || e.deltaY) * unit, 0);
      else vp.panBy(-e.deltaX * unit, -e.deltaY * unit);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    };
    const endHand = () => {
      spaceHeld.current = false;
      setHand((h) => (h === 'panning' ? h : ''));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // a dialog, or "Gravar movimento" (Esc is the recorder's own): the stage keys are off
      if (overlays.length || isGestureRecording()) return;
      // space + drag pans; a plain space still does what Space is mapped to — play/pause (decided on key-up, when no drag happened)
      if (e.key === ' ' && !e.ctrlKey && !e.metaKey && hover.current && !typing(e) && !(e.target as HTMLElement | null)?.closest('button, a')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!spaceHeld.current) { spaceHeld.current = true; spaceUsed.current = false; setHand('ready'); }
        return;
      }
      if (typing(e)) return;
      if (e.key.startsWith('Arrow') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tg = e.target as HTMLElement | null;
        if (tg && (tg === document.body || tg.closest('.preview, [data-testid="layers"]'))) {
          const n = e.shiftKey ? 10 : 1;
          const [ax, ay] = e.key === 'ArrowLeft' ? [-n, 0] : e.key === 'ArrowRight' ? [n, 0] : e.key === 'ArrowUp' ? [0, -n] : e.key === 'ArrowDown' ? [0, n] : [0, 0];
          if ((ax || ay) && arrowMove.current(ax, ay)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        }
      }
      const sc = matchShortcut(e, { overrides: activeOverrides() });
      if (!sc || !sc.id.startsWith('view-')) return;
      // the zoom keys only over the stage: elsewhere the browser keeps Ctrl+0/1/+/-
      if (ZOOM_KEYS.has(sc.id) && !hover.current) return;
      if (runShortcutAction(sc.id)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !spaceHeld.current) return;
      const used = spaceUsed.current;
      endHand();
      // no drag happened: Space does what it is mapped to (play/pause unless remapped; nothing if Space is free)
      if (!used) {
        const sc = matchShortcut(e, { overrides: activeOverrides() });
        if (sc) runShortcutAction(sc.id);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', endHand);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', endHand);
    };
  }, []);

  const onWrapPointerDownCapture = (e: React.PointerEvent) => {
    if (!((spaceHeld.current && e.button === 0) || e.button === 1)) return;
    if ((e.target as HTMLElement).closest('.stage-ruler, .canvas-scale, .ui-popover')) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pan.current = { x: e.clientX, y: e.clientY };
    spaceUsed.current = true;
    setHand('panning');
  };
  const onWrapPointerMove = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    useViewport.getState().setCursor([e.clientX - r.left, e.clientY - r.top]);
    if (!pan.current) return;
    useViewport.getState().panBy(e.clientX - pan.current.x, e.clientY - pan.current.y);
    pan.current = { x: e.clientX, y: e.clientY };
  };
  const onWrapPointerUp = () => {
    if (!pan.current) return;
    pan.current = null;
    setHand(spaceHeld.current ? 'ready' : '');
  };

  return (
    <div
      className={`preview ${hand ? 'hand ' + hand : ''}`}
      ref={wrapRef}
      data-testid="preview-area"
      tabIndex={-1}
      onPointerEnter={() => { hover.current = true; }}
      onPointerLeave={() => { hover.current = false; useViewport.getState().setCursor(null); }}
      onPointerDownCapture={onWrapPointerDownCapture}
      onPointerMove={onWrapPointerMove}
      onPointerUp={onWrapPointerUp}
      onPointerCancel={onWrapPointerUp}
    >
      <div className="stage" style={{ left: view.panX, top: view.panY, width: dispW, height: dispH }} data-zoom={k}>
        <canvas ref={canvasRef} style={{ width: dispW, height: dispH }} data-testid="preview-canvas" />
        <StageGrid zoom={k} />
        <StageSafe zoom={k} />
        <svg
          className={`overlay ${pathTools.tool === 'pen' ? 'pen-mode' : ''}`}
          width={dispW}
          height={dispH}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
          onContextMenu={onContextMenu}
          data-testid="preview-overlay"
        >
          {active
            .filter(({ layer }) => (layer.type === 'null' || layer.type === 'camera') && layer.visible)
            .map(({ layer, localT }) => {
              const c = markerCorners(layer, localT).map(([x, y]) => [x * k, y * k]);
              if (c.length !== 4) return null;
              const cx = (c[0][0] + c[2][0]) / 2;
              const cy = (c[0][1] + c[2][1]) / 2;
              return (
                <g key={`null-${layer.id}`} className="null-marker">
                  <polygon points={c.map(([x, y]) => `${x},${y}`).join(' ')} />
                  <line x1={(c[0][0] + c[3][0]) / 2} y1={(c[0][1] + c[3][1]) / 2} x2={(c[1][0] + c[2][0]) / 2} y2={(c[1][1] + c[2][1]) / 2} />
                  <line x1={(c[0][0] + c[1][0]) / 2} y1={(c[0][1] + c[1][1]) / 2} x2={(c[3][0] + c[2][0]) / 2} y2={(c[3][1] + c[2][1]) / 2} />
                  <circle cx={cx} cy={cy} r={3} />
                </g>
              );
            })}
          {selectedActive.map(({ layer, localT }) => (
            <polygon
              key={layer.id}
              points={markerCorners(layer, localT).map(([x, y]) => `${x * k},${y * k}`).join(' ')}
              className={layer.locked ? 'sel-box locked' : 'sel-box'}
            />
          ))}
          {motion && (
            <g data-testid="motion-path">
              {motion.lines.map((line, i) => <polyline key={i} points={line} className="motion-path" />)}
              {motion.points.map(({ q, p, hin, hout }, i) => p && (
                <g key={q.id}>
                  {hin && (q.inX !== 0 || q.inY !== 0) && (
                    <>
                      <line x1={p[0] * k} y1={p[1] * k} x2={hin[0] * k} y2={hin[1] * k} className="tangent-line" />
                      <circle cx={hin[0] * k} cy={hin[1] * k} r={HANDLE - 2} className="tangent-handle" />
                    </>
                  )}
                  {hout && (q.outX !== 0 || q.outY !== 0) && (
                    <>
                      <line x1={p[0] * k} y1={p[1] * k} x2={hout[0] * k} y2={hout[1] * k} className="tangent-line" />
                      <circle cx={hout[0] * k} cy={hout[1] * k} r={HANDLE - 2} className="tangent-handle" />
                    </>
                  )}
                  <rect x={p[0] * k - HANDLE / 2 - 1} y={p[1] * k - HANDLE / 2 - 1} width={HANDLE + 2} height={HANDLE + 2} className="motion-point" />
                  <text x={p[0] * k + 10} y={p[1] * k - 10} className="cursor-point-label">{i + 1}</text>
                </g>
              ))}
            </g>
          )}
          {cursorPath && (
            <g data-testid="cursor-path">
              {cursorPath.lines.map((line, i) => <polyline key={i} points={line} className="cursor-path" />)}
              {cursorPath.points.map(({ q, p }, i) => p && (
                <g key={q.id}>
                  <circle cx={p[0] * k} cy={p[1] * k} r={HANDLE} className="cursor-point" />
                  <text x={p[0] * k + 10} y={p[1] * k - 10} className="cursor-point-label">{i + 1}</text>
                </g>
              ))}
            </g>
          )}
          {pathTools.overlay}
          {handles && !pathTools.info && (
            <g>
              <line x1={handles.midTop[0]} y1={handles.midTop[1]} x2={handles.rot[0]} y2={handles.rot[1]} className="rot-line" />
              <circle cx={handles.rot[0]} cy={handles.rot[1]} r={HANDLE - 1} className="handle rot" />
              {handles.all.map(([x, y], i) => (
                <rect key={i} x={x - HANDLE / 2 - 1} y={y - HANDLE / 2 - 1} width={HANDLE + 2} height={HANDLE + 2} className={`handle ${i >= 4 ? 'edge' : ''}`} data-testid={`handle-${i}`}
                  style={{ cursor: handles.free ? resizeCursor(HANDLES[i], handles.rotDeg) : 'nwse-resize' }} />
              ))}
            </g>
          )}
          {marquee && <rect className="marquee" data-testid="marquee" x={marquee.x * k} y={marquee.y * k} width={marquee.w * k} height={marquee.h * k} />}
          {snapLines.length > 0 && (
            <g className="snap-lines" data-testid="snap-lines" pointerEvents="none">
              {snapLines.map((l, i) => {
                const [x1, y1, x2, y2] = l.orient === 'v' ? [l.pos * k, l.lo * k, l.pos * k, l.hi * k] : [l.lo * k, l.pos * k, l.hi * k, l.pos * k];
                return (
                  <g key={i} className={`snap-line ${l.kind}`} data-kind={l.kind}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} />
                    {l.kind === 'gap' && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} textAnchor="middle" className="snap-label">{Math.round(l.hi - l.lo)}</text>}
                  </g>
                );
              })}
            </g>
          )}
        </svg>
        {(() => {
          const ed = textEdit ? active.find((a) => a.layer.id === textEdit) : null;
          if (!ed || ed.layer.type !== 'text') return null;
          const pose = layerPose(ed.layer, ed.localT, ectx);
          const box = layerBox(evaluatedLayer(ed.layer, ed.localT, ectx), getMeasureCtx(), pose.r, ed.localT);
          return <StageTextEditor layer={ed.layer} matrix={pose.matrix} box={box} k={k} finishRef={finishTextEdit} onClose={() => setTextEdit(null)} />;
        })()}
        <AgentCursor k={k} cornersOf={(id) => { const a = active.find((x) => x.layer.id === id); return a ? markerCorners(a.layer, a.localT) : null; }} />
        <AnnotationLayer width={dispW} height={dispH} />
        <GestureRecorder k={k} />
      </div>
      {project.scenes[sceneIndexAt(project, time)].layers.length === 0 && pathTools.tool !== 'pen' && <div className="canvas-empty">
        <EmptyState size="lg" as="h1" icon="cursor" eyebrow="UM ESPAÇO PARA CRIAR" title="Dê movimento à sua ideia." help={<>Comece com um texto, uma forma<br />ou algo que você já criou.</>}
          action={<div className="empty-actions"><button className="primary" onClick={() => addLayer('text')}><Icon name="plus" size={16} />Adicionar texto</button><button onClick={async () => importFiles(await pickFiles(ASSET_ACCEPT))}><Icon name="upload" size={16} />Importar</button></div>}
          note="Ou arraste imagens e fontes para cá" />
      </div>}
      <StageGuides />
      {rulers && <StageRulers />}
      <FloatingStrip view={view} target={stripTarget} />
      {menu && (
        <ContextMenu
          at={menu}
          label={menu.layerId ? 'Menu da camada' : 'Menu do palco'}
          items={menu.layerId ? layerMenuItems(menu.layerId) : stageMenuItems()}
          onClose={() => { setMenu(null); restoreFocus(wrapRef.current); }}
        />
      )}
    </div>
  );
}
