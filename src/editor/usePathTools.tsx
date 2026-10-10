// Canvas tools for vector paths: the bezier pen and vertex/handle editing.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findLayer, layerLocalTime, uid } from '../model/project';
import type { BezierPathData, Layer, Project, Scene } from '../model/schema';
import type { Point2 } from '../render/space3d';
import { composePlane, contentPlane, projectedLines } from './planeInteraction';
import { evaluatedLayer, type EvalContext } from '../model/interpolate';
import { useEditor } from '../state/store';
import { editablePaths, findItem, itemMatrix, mutateEditable, newPenPath, removeVertex, toggleSmooth } from './pathEditing';
import { CONTENT } from './contentDefaults';

type Active = { layer: Layer; localT: number }[];
type Drag =
  | { kind: 'vertex'; path: number; vertex: number; grab: [number, number] }
  | { kind: 'handle'; path: number; vertex: number; side: 'in' | 'out'; mirror: boolean }
  | { kind: 'pen'; path: number; vertex: number };

const HIT = 9;

function uniqueItemName(layer: Layer, base: string) {
  if (layer.type !== 'vector') return `${base}1`;
  const names = new Set<string>();
  const walk = (l: { name: string; type: string; items?: unknown }[]) => l.forEach((i) => { names.add(i.name); if (Array.isArray(i.items)) walk(i.items as never); });
  walk(layer.props.items as never);
  let n = 1;
  while (names.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

export function usePathTools(opts: { k: number; scene: Scene; ectx: EvalContext; active: Active; settings: Project['settings'] }) {
  const { k, ectx, active, scene, settings } = opts;
  const tool = useEditor((s) => s.tool);
  const pathEdit = useEditor((s) => s.pathEdit);
  const editVertex = useEditor((s) => s.editVertex);
  const fps = useEditor((s) => s.project.settings.fps);
  const [pen, setPen] = useState<{ layerId: string; item: string[] } | null>(null);
  const drag = useRef<Drag | null>(null);

  // leaving the pen tool ends the current pen path
  useEffect(() => {
    if (tool !== 'pen') setPen(null);
  }, [tool]);

  const target = pen ?? pathEdit;
  const info = useMemo(() => {
    if (!target) return null;
    const a = active.find((x) => x.layer.id === target.layerId);
    if (!a) return null;
    const hit = findItem(a.layer, target.item);
    if (!hit) return null;
    const evaluated = findItem(evaluatedLayer(a.layer, a.localT, ectx), target.item);
    if (!evaluated) return null;
    const groups = itemMatrix([1, 0, 0, 1, 0, 0], evaluated.groups);
    const map = composePlane(contentPlane(a.layer, a.localT, scene, settings), groups);
    const e = editablePaths(hit.item, a.localT, fps);
    return { map, paths: e?.paths ?? null, localT: a.localT, layer: a.layer, between: !e };
  }, [target, active, ectx, fps, scene, settings]);

  const edit = (fn: (paths: BezierPathData[]) => void, liveOnly = false) => {
    if (!target || !info) return;
    const s = useEditor.getState();
    const t = info.localT;
    const run = (p: Project) => {
      const hit = findLayer(p, target.layerId);
      if (hit) mutateEditable(hit.layer, target.item, t, fps, fn);
    };
    if (liveOnly || s.gesture) s.live(run);
    else s.commit(run);
  };

  const toLocal = (wx: number, wy: number) => info!.map.unproject(wx, wy);
  const toScreen = (lx: number, ly: number): Point2 | null => {
    const p = info!.map.project(lx, ly);
    return p && info!.map.unproject(...p) ? [p[0] * k, p[1] * k] : null;
  };

  /** Returns true when the event was handled by a path tool. */
  const onPointerDown = (e: React.PointerEvent, wx: number, wy: number): boolean => {
    const s = useEditor.getState();
    const sx = wx * k;
    const sy = wy * k;

    if (tool === 'pen') {
      if (info?.layer.locked) return true;
      // start a new path (in the selected vector layer, or a new layer whose local space is the frame)
      if (!pen || !info?.paths) {
        const sel = s.selectedLayerIds.length === 1 ? active.find((a) => a.layer.id === s.selectedLayerIds[0] && a.layer.type === 'vector') : undefined;
        const start = sel ? contentPlane(sel.layer, sel.localT, scene, settings).unproject(wx, wy) : [wx, wy];
        if (!start || sel?.layer.locked) return true;
        let layerId = sel?.layer.id ?? '';
        let name = '';
        s.commit((p) => {
          const sceneIdx = p.scenes.findIndex((sc) => sc.id === opts.scene.id);
          const sc = p.scenes[sceneIdx];
          if (sel) {
            const hit = findLayer(p, sel.layer.id);
            if (!hit || hit.layer.type !== 'vector') return;
            const [lx, ly] = start;
            name = uniqueItemName(hit.layer, 'caminho');
            hit.layer.props.items.push({ type: 'path', name, paths: [newPenPath(lx, ly)] });
          } else {
            const layer: Layer = {
              id: uid('ly'), name: 'Desenho', visible: true, locked: false, start: 0, duration: sc.duration,
              anchorX: 0, anchorY: 0, x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
              type: 'vector',
              props: { items: [
                { type: 'path', name: 'caminho1', paths: [newPenPath(wx, wy)] },
                { type: 'stroke', name: 'traço', color: CONTENT.white, opacity: 1, width: 8, cap: 'round', join: 'round', miterLimit: 4, dash: [], dashOffset: 0 },
              ] },
            };
            const local = contentPlane(layer, layerLocalTime(sc, layer, s.time), sc, p.settings).unproject(wx, wy);
            if (!local) return;
            const first = layer.props.items[0];
            if (first.type === 'path') first.paths = [newPenPath(...local)];
            name = 'caminho1';
            layerId = layer.id;
            sc.layers.push(layer);
          }
        });
        if (!layerId || !name) return true;
        s.selectLayers([layerId]);
        setPen({ layerId, item: [name] });
        s.beginGesture();
        drag.current = { kind: 'pen', path: 0, vertex: 0 };
        return true;
      }
      const path = info.paths[0];
      const first = toScreen(...path.vertices[0]);
      if (first && path.vertices.length >= 3 && Math.hypot(first[0] - sx, first[1] - sy) <= HIT + 3) {
        edit((ps) => void (ps[0].closed = true));
        setPen(null);
        s.setStatus('Forma fechada. Clique de novo para começar outra, ou V para voltar à seleção.');
        return true;
      }
      const local = toLocal(wx, wy);
      if (!local) return true;
      const [lx, ly] = local;
      s.beginGesture();
      edit((ps) => {
        ps[0].vertices.push([Math.round(lx * 100) / 100, Math.round(ly * 100) / 100]);
        ps[0].inTangents.push([0, 0]);
        ps[0].outTangents.push([0, 0]);
      }, true);
      drag.current = { kind: 'pen', path: 0, vertex: path.vertices.length };
      return true;
    }

    if (!pathEdit || !info?.paths) return false;
    if (info.layer.locked) return true;
    // handles first (they sit on top of vertices), then vertices
    for (let pi = 0; pi < info.paths.length; pi++) {
      const p = info.paths[pi];
      for (let vi = 0; vi < p.vertices.length; vi++) {
        const [vx, vy] = p.vertices[vi];
        for (const side of ['out', 'in'] as const) {
          const tg = side === 'out' ? p.outTangents[vi] : p.inTangents[vi];
          if (Math.hypot(tg[0], tg[1]) < 0.01) continue;
          const handle = toScreen(vx + tg[0], vy + tg[1]);
          if (!handle || !toLocal(wx, wy)) continue;
          const [hx, hy] = handle;
          if (Math.hypot(hx - sx, hy - sy) <= HIT) {
            s.beginGesture();
            drag.current = { kind: 'handle', path: pi, vertex: vi, side, mirror: !e.altKey };
            s.setEditVertex({ path: pi, vertex: vi });
            return true;
          }
        }
      }
    }
    for (let pi = 0; pi < info.paths.length; pi++) {
      const p = info.paths[pi];
      for (let vi = 0; vi < p.vertices.length; vi++) {
        const point = toScreen(...p.vertices[vi]);
        if (!point) continue;
        const [px, py] = point;
        if (Math.hypot(px - sx, py - sy) > HIT) continue;
        s.setEditVertex({ path: pi, vertex: vi });
        if (e.altKey) {
          edit((ps) => toggleSmooth(ps[pi], vi));
          return true;
        }
        const local = toLocal(wx, wy);
        if (!local) return true;
        const [lx, ly] = local;
        s.beginGesture();
        drag.current = { kind: 'vertex', path: pi, vertex: vi, grab: [p.vertices[vi][0] - lx, p.vertices[vi][1] - ly] };
        return true;
      }
    }
    return false;
  };

  const onPointerMove = (e: React.PointerEvent, wx: number, wy: number): boolean => {
    const d = drag.current;
    if (!d || !info) return false;
    const local = toLocal(wx, wy);
    if (!local || info.layer.locked) return true;
    const [lx, ly] = local;
    const r = (v: number) => Math.round(v * 100) / 100;
    edit((ps) => {
      const p = ps[d.path];
      if (!p) return;
      const v = p.vertices[d.vertex];
      if (!v) return;
      if (d.kind === 'vertex') {
        p.vertices[d.vertex] = [r(lx + d.grab[0]), r(ly + d.grab[1])];
      } else {
        // pen drag pulls a symmetric handle; handle drag mirrors the other side unless Alt
        const side = d.kind === 'pen' ? 'out' : d.side;
        const t: [number, number] = [r(lx - v[0]), r(ly - v[1])];
        if (side === 'out') p.outTangents[d.vertex] = t;
        else p.inTangents[d.vertex] = t;
        const mirror = d.kind === 'pen' ? true : d.mirror && !e.altKey;
        if (mirror) {
          const other = side === 'out' ? p.inTangents[d.vertex] : p.outTangents[d.vertex];
          const len = d.kind === 'pen' ? Math.hypot(t[0], t[1]) : Math.hypot(other[0], other[1]) || Math.hypot(t[0], t[1]);
          const n = Math.hypot(t[0], t[1]) || 1;
          const m: [number, number] = [r((-t[0] / n) * len), r((-t[1] / n) * len)];
          if (side === 'out') p.inTangents[d.vertex] = m;
          else p.outTangents[d.vertex] = m;
        }
      }
    }, true);
    return true;
  };

  const onPointerUp = (): boolean => {
    if (!drag.current) return false;
    drag.current = null;
    useEditor.getState().endGesture();
    return true;
  };

  // keyboard: Enter/Esc end the pen path; Delete removes the selected vertex
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      const s = useEditor.getState();
      if (pen && (e.key === 'Enter' || e.key === 'Escape')) {
        setPen(null);
        s.setStatus('Caminho concluído.');
        return;
      }
      if (s.pathEdit && s.editVertex && (e.key === 'Delete' || e.key === 'Backspace') && info?.paths && !info.layer.locked) {
        const { path, vertex } = s.editVertex;
        edit((ps) => {
          if (!ps[path]) return;
          removeVertex(ps[path], vertex);
          if (ps[path].vertices.length === 0) ps.splice(path, 1);
        });
        s.setEditVertex(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let overlay: ReactNode = null;
  if (info?.paths) {
    const outlines = info.paths.map((p, pi) => {
      const pts: (Point2 | null)[] = [];
      const n = p.vertices.length;
      const segs = p.closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = p.vertices[i];
        const b = p.vertices[(i + 1) % n];
        const c1: [number, number] = [a[0] + p.outTangents[i][0], a[1] + p.outTangents[i][1]];
        const c2: [number, number] = [b[0] + p.inTangents[(i + 1) % n][0], b[1] + p.inTangents[(i + 1) % n][1]];
        for (let s = 0; s <= 16; s++) {
          const t = s / 16;
          const u = 1 - t;
          const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0];
          const y = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1];
          pts.push(toScreen(x, y));
        }
      }
      return projectedLines(pts).map((line, i) => <polyline key={`o${pi}-${i}`} points={line} className="edit-path-outline" />);
    });
    const handles = info.paths.flatMap((p, pi) =>
      p.vertices.map((v, vi) => {
        const point = toScreen(...v);
        if (!point) return null;
        const [x, y] = point;
        const sel = editVertex?.path === pi && editVertex.vertex === vi;
        const parts: ReactNode[] = [];
        for (const [side, tg] of [['in', p.inTangents[vi]], ['out', p.outTangents[vi]]] as const) {
          if (Math.hypot(tg[0], tg[1]) < 0.01) continue;
          const handle = toScreen(v[0] + tg[0], v[1] + tg[1]);
          if (!handle) continue;
          const [hx, hy] = handle;
          parts.push(<line key={`l-${side}`} x1={x} y1={y} x2={hx} y2={hy} className="tangent-line" />);
          parts.push(<circle key={`c-${side}`} cx={hx} cy={hy} r={4.5} className="tangent-handle" />);
        }
        const first = pen && pi === 0 && vi === 0 && p.vertices.length >= 3;
        parts.push(<rect key="v" x={x - 4.5} y={y - 4.5} width={9} height={9} className={`edit-vertex ${sel ? 'selected' : ''} ${first ? 'closable' : ''}`} />);
        return <g key={`${pi}-${vi}`}>{parts}</g>;
      }),
    );
    overlay = <g data-testid="path-edit-overlay">{outlines}{handles}</g>;
  }

  return { tool, pen, info, overlay, onPointerDown, onPointerMove, onPointerUp, editingBetweenKeys: !!info && info.between };
}

