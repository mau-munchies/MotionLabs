import { useEffect, useMemo, useRef, useState } from 'react';
import { findLayer, isLayerActive, layerLocalTime, sceneIndexAt, setAnimatedValue } from '../model/project';
import { numAt } from '../model/interpolate';
import { motionPathPolyline } from '../model/motionPath';
import type { Layer, Project, Scene } from '../model/schema';
import { assets, ensureFonts } from '../render/assets';
import { cursorPosition, hitTest, invert, layerCorners, layerPose, parentMatrix, type Mat } from '../render/geometry';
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
import { AnnotationLayer } from './RequestsUI';

type MovePoint = { id: string; x: number; y: number };
type Drag =
  | {
      kind: 'move';
      start: [number, number];
      /** inv: inverse of the parent's matrix, to turn world deltas into the layer's own (parent) space */
      items: { id: string; x: number; y: number; inv: Mat; plane?: PlaneMap | null; points?: MovePoint[]; pathPoints?: MovePoint[] }[];
      moved: boolean;
    }
  | { kind: 'mpoint'; id: string; pointId: string; start: [number, number]; orig: [number, number]; plane: PlaneMap }
  | { kind: 'mhandle'; id: string; pointId: string; side: 'in' | 'out'; start: [number, number]; orig: [number, number]; plane: PlaneMap; mirror: boolean; oppositeLength: number }
  | { kind: 'scale'; id: string; anchor: [number, number]; startDist: number; startScale: number; plane?: PlaneMap }
  | { kind: 'rotate'; id: string; anchor: [number, number]; startAngle: number; startRot: number; plane?: PlaneMap }
  | { kind: 'point'; id: string; pointId: string; start: [number, number]; orig: [number, number]; plane: PlaneMap };

const HANDLE = 7;
const ROT_OFFSET = 26;

/** world delta → delta in the space of a layer whose parent matrix inverse is `inv` (translation ignored) */
function localDelta(inv: Mat, dx: number, dy: number): [number, number] {
  return [inv[0] * dx + inv[2] * dy, inv[1] * dx + inv[3] * dy];
}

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

  const { width, height } = project.settings;
  // the camera shows what it frames: its handle sits at the frame center (its world position is what gets centered)
  const markerCorners = (layer: Layer, localT: number): [number, number][] =>
    layer.type === 'camera'
      ? [[-60, -40], [60, -40], [60, 40], [-60, 40]].map(([x, y]) => [width / 2 + x, height / 2 + y] as [number, number])
      : planes.get(layer.id)?.corners ?? layerCorners(layer, localT, ectx);
  const pad = 40;
  const k = Math.max(0.01, Math.min((size.w - pad * 2) / width, (size.h - pad * 2) / height));
  const dispW = Math.round(width * k);
  const dispH = Math.round(height * k);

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
    const pw = Math.max(1, Math.round(dispW * dpr * q));
    const ph = Math.max(1, Math.round(dispH * dpr * q));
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
  }, [project, time, dispW, dispH, assetsVersion, fontsVersion, width, playing, settled]);

  useEffect(() => () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
  }, []);

  const toWorld = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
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
    return { corners: c, rot: [midTop[0] + ux * ROT_OFFSET, midTop[1] + uy * ROT_OFFSET] as [number, number], midTop };
  }, [single, k, ectx, planes, width, height]);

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
      if (point && handles.corners.some(([cx, cy]) => Math.abs(sx - cx) <= HANDLE + 2 && Math.abs(sy - cy) <= HANDLE + 2)) {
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
      s.selectLayers([]);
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
    drag.current = { kind: 'move', start: [wx, wy], items, moved: false };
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
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      s.live((p) => {
        for (const it of d.items) {
          const hit = findLayer(p, it.id);
          if (!hit) continue;
          const localT = layerLocalTime(hit.scene, hit.layer, t);
          const l = hit.layer;
          const from = it.plane?.unproject(...d.start);
          const to = it.plane?.unproject(d.start[0] + dx, d.start[1] + dy);
          if (it.plane !== undefined && (!from || !to)) continue;
          const [ldx, ldy] = from && to ? [to[0] - from[0], to[1] - from[1]] : localDelta(it.inv, dx, dy);
          if (l.motionPath && it.pathPoints) {
            // a layer on a motion path moves with its whole path
            for (const q of l.motionPath.points) {
              const o = it.pathPoints.find((x) => x.id === q.id);
              if (o) {
                q.x = Math.round(o.x + ldx);
                q.y = Math.round(o.y + ldy);
              }
            }
          } else if (l.type === 'cursor' && it.points && it.points.length) {
            for (const q of l.props.points) {
              const o = it.points.find((x) => x.id === q.id);
              if (o) {
                q.x = Math.round(o.x + ldx);
                q.y = Math.round(o.y + ldy);
              }
            }
          } else {
            setAnimatedValue(l, 'x', Math.round(it.x + ldx), localT, fps);
            setAnimatedValue(l, 'y', Math.round(it.y + ldy), localT, fps);
          }
        }
      });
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
    drag.current = null;
    useEditor.getState().endGesture();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const [wx, wy] = toWorld(e);
    const hit = [...active].reverse().find(({ layer, localT }) => !layer.locked && layer.type !== 'camera' && pick(layer, localT, wx, wy, 0));
    if (hit?.layer.type === 'text') {
      useEditor.getState().selectLayers([hit.layer.id]);
      setTimeout(() => (document.querySelector('[data-testid="text-content"]') as HTMLTextAreaElement | null)?.focus(), 0);
    }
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

  return (
    <div className="preview" ref={wrapRef}>
      <div className="stage" style={{ width: dispW, height: dispH }}>
        <canvas ref={canvasRef} style={{ width: dispW, height: dispH }} data-testid="preview-canvas" />
        <svg
          className={`overlay ${pathTools.tool === 'pen' ? 'pen-mode' : ''}`}
          width={dispW}
          height={dispH}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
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
              {handles.corners.map(([x, y], i) => (
                <rect key={i} x={x - HANDLE / 2 - 1} y={y - HANDLE / 2 - 1} width={HANDLE + 2} height={HANDLE + 2} className="handle" />
              ))}
            </g>
          )}
        </svg>
        <AnnotationLayer width={dispW} height={dispH} />
      </div>
      {project.scenes[sceneIndexAt(project, time)].layers.length === 0 && pathTools.tool !== 'pen' && <div className="canvas-empty">
        <EmptyState size="lg" as="h1" icon="cursor" eyebrow="UM ESPAÇO PARA CRIAR" title="Dê movimento à sua ideia." help={<>Comece com um texto, uma forma<br />ou algo que você já criou.</>}
          action={<div className="empty-actions"><button className="primary" onClick={() => addLayer('text')}><Icon name="plus" size={16} />Adicionar texto</button><button onClick={async () => importFiles(await pickFiles(ASSET_ACCEPT))}><Icon name="upload" size={16} />Importar</button></div>}
          note="Ou arraste imagens e fontes para cá" />
      </div>}
      <div className="canvas-scale" title="Escala de visualização ajustada ao espaço disponível">Ajustar <span>{Math.round(k * 100)}%</span></div>
    </div>
  );
}
