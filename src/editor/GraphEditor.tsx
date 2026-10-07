import { useMemo, useRef, useState } from 'react';
import { valueAt } from '../model/interpolate';
import { findLayer, snapToFrame } from '../model/project';
import type { Easing, Keyframe, Layer, Project } from '../model/schema';
import { useEditor } from '../state/store';
import { Modal } from './ui';
import { propLabel } from './Timeline';

/**
 * Value graph of one numeric property (After Effects "Graph Editor", value mode): the real curve (sampled, so it
 * shows overshoot and expressions), keyframes you can drag in time and value, and per segment two bezier handles
 * that ARE that keyframe's easing (x = 0–1 of the segment's time, y = fraction of its value change; y may leave
 * 0–1 for anticipation/overshoot). Spring and hold segments show their curve without handles.
 */

const W = 760;
const H = 340;
const PAD = 34;

/** cubic-bezier parameters of an easing, when it is (or is equivalent to) one */
function bezierOf(e: Easing): [number, number, number, number] | null {
  switch (e.type) {
    case 'linear':
      return [0, 0, 1, 1];
    case 'easeIn':
      return [0.42, 0, 1, 1];
    case 'easeOut':
      return [0, 0, 0.58, 1];
    case 'easeInOut':
      return [0.42, 0, 0.58, 1];
    case 'cubicBezier':
      return [e.x1, e.y1, e.x2, e.y2];
    default:
      return null;
  }
}

type Drag =
  | { kind: 'key'; id: string }
  | { kind: 'handle'; id: string; which: 1 | 2 };

export function GraphEditor({ layerId, prop, onClose }: { layerId: string; prop: string; onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const hit = findLayer(project, layerId);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** the axes stay put while dragging (otherwise the range follows the dragged key and fights the mouse) */
  const frozen = useRef<{ ta: number; tb: number; lo: number; hi: number } | null>(null);
  const layer = hit?.layer;
  const keys = (layer?.keyframes[prop] ?? []).filter((k) => typeof k.value === 'number') as (Keyframe & { value: number })[];
  const fps = project.settings.fps;

  // view: the keyed span (+ a little) and the value range the curve actually reaches
  const computed = useMemo(() => {
    if (!layer || keys.length < 2) return null;
    const t0 = keys[0].time;
    const t1 = keys[keys.length - 1].time;
    const span = Math.max(1 / fps, t1 - t0);
    const ta = t0 - span * 0.05;
    const tb = t1 + span * 0.05;
    let lo = Infinity;
    let hi = -Infinity;
    const samples: [number, number][] = [];
    for (let i = 0; i <= 240; i++) {
      const t = ta + ((tb - ta) * i) / 240;
      const v = Number(valueAt(layer, prop, t, { scene: hit!.scene }));
      samples.push([t, v]);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (const k of keys) {
      lo = Math.min(lo, k.value);
      hi = Math.max(hi, k.value);
    }
    if (hi - lo < 1e-6) {
      lo -= 1;
      hi += 1;
    }
    const m = (hi - lo) * 0.12;
    return { ta, tb, lo: lo - m, hi: hi + m, samples };
  }, [layer, prop, keys, fps, hit]);

  const view = computed && frozen.current ? { ...computed, ...frozen.current } : computed;
  if (!layer || !hit) return null;
  if (!view) {
    return (
      <Modal title={`Gráfico · ${propLabel(prop)}`} onClose={onClose}>
        <p className="muted">Precisa de pelo menos 2 keyframes numéricos nesta propriedade para editar o gráfico.</p>
      </Modal>
    );
  }
  const sx = (t: number) => PAD + ((t - view.ta) / (view.tb - view.ta)) * (W - 2 * PAD);
  const sy = (v: number) => H - PAD - ((v - view.lo) / (view.hi - view.lo)) * (H - 2 * PAD);
  const fromX = (x: number) => view.ta + ((x - PAD) / (W - 2 * PAD)) * (view.tb - view.ta);
  const fromY = (y: number) => view.lo + ((H - PAD - y) / (H - 2 * PAD)) * (view.hi - view.lo);
  const offset = hit.scene.start + layer.start;

  const edit = (fn: (l: Layer) => void) =>
    useEditor.getState().live((p: Project) => {
      const h = findLayer(p, layerId);
      if (h) fn(h.layer);
    });

  const onMove = (e: React.PointerEvent) => {
    if (!drag || !svg.current) return;
    const r = svg.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    const t = fromX(x);
    const v = fromY(y);
    edit((l) => {
      const list = l.keyframes[prop];
      if (!list) return;
      const i = list.findIndex((k) => k.id === drag.id);
      if (i < 0) return;
      if (drag.kind === 'key') {
        const prev = list[i - 1]?.time ?? -Infinity;
        const next = list[i + 1]?.time ?? Infinity;
        // stays between its neighbours, on a frame
        list[i].time = Math.min(next - 1 / fps, Math.max(prev + 1 / fps, Math.max(0, snapToFrame(t, fps))));
        list[i].value = e.shiftKey ? list[i].value : Math.round(v * 1000) / 1000;
        return;
      }
      const a = list[i];
      const b = list[i + 1];
      if (!b || typeof a.value !== 'number' || typeof b.value !== 'number') return;
      const cur = bezierOf(a.easing) ?? [0.42, 0, 0.58, 1];
      const dt = b.time - a.time;
      const dv = b.value - a.value || 1e-9;
      const fx = Math.min(1, Math.max(0, (t - a.time) / dt));
      const fy = Math.max(-2, Math.min(3, (v - a.value) / dv));
      const nb: [number, number, number, number] = drag.which === 1 ? [fx, fy, cur[2], cur[3]] : [cur[0], cur[1], fx, fy];
      a.easing = { type: 'cubicBezier', x1: round(nb[0]), y1: round(nb[1]), x2: round(nb[2]), y2: round(nb[3]) };
    });
  };
  const start = (d: Drag) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    if (view) frozen.current = { ta: view.ta, tb: view.tb, lo: view.lo, hi: view.hi };
    useEditor.getState().beginGesture();
    setDrag(d);
  };
  const stop = () => {
    if (drag) useEditor.getState().endGesture();
    frozen.current = null;
    setDrag(null);
  };

  const ticks = niceTicks(view.ta + offset, view.tb + offset, 6);
  const vticks = niceTicks(view.lo, view.hi, 5);
  return (
    <Modal title={`Gráfico · ${layer.name} · ${propLabel(prop)}`} onClose={onClose}>
      <p className="muted small-text">
        Arraste os pontos (tempo e valor; Shift mantém o valor) e as alças: elas são a curva de velocidade do trecho, como no After Effects.
        Alças fora da faixa dão antecipação e overshoot.
      </p>
      <svg ref={svg} className="graph-editor" viewBox={`0 0 ${W} ${H}`} data-testid="graph-editor" onPointerMove={onMove} onPointerUp={stop} onPointerCancel={stop}>
        {ticks.map((t) => (
          <g key={`t${t}`} className="graph-grid">
            <line x1={sx(t - offset)} x2={sx(t - offset)} y1={PAD / 2} y2={H - PAD} />
            <text x={sx(t - offset)} y={H - PAD / 3} textAnchor="middle">{fmt(t)}s</text>
          </g>
        ))}
        {vticks.map((v) => (
          <g key={`v${v}`} className="graph-grid">
            <line x1={PAD} x2={W - PAD / 2} y1={sy(v)} y2={sy(v)} />
            <text x={4} y={sy(v) + 4}>{fmt(v)}</text>
          </g>
        ))}
        <polyline className="graph-curve" points={view.samples.map(([t, v]) => `${sx(t)},${sy(v)}`).join(' ')} />
        {keys.slice(0, -1).map((a, i) => {
          const b = keys[i + 1];
          const bz = bezierOf(a.easing);
          if (!bz) {
            return (
              <text key={`s${a.id}`} className="graph-note" x={(sx(a.time) + sx(b.time)) / 2} y={PAD} textAnchor="middle">
                {a.easing.type === 'spring' ? 'mola' : 'segurar'}
              </text>
            );
          }
          const dt = b.time - a.time;
          const dv = b.value - a.value;
          const h1 = [sx(a.time + bz[0] * dt), sy(a.value + bz[1] * dv)];
          const h2 = [sx(a.time + bz[2] * dt), sy(a.value + bz[3] * dv)];
          return (
            <g key={`h${a.id}`} className="graph-handles">
              <line x1={sx(a.time)} y1={sy(a.value)} x2={h1[0]} y2={h1[1]} />
              <line x1={sx(b.time)} y1={sy(b.value)} x2={h2[0]} y2={h2[1]} />
              {Math.abs(dv) > 1e-9 && (
                <>
                  <circle cx={h1[0]} cy={h1[1]} r={6} className="graph-handle" data-testid={`graph-h1-${a.id}`} onPointerDown={start({ kind: 'handle', id: a.id, which: 1 })} />
                  <circle cx={h2[0]} cy={h2[1]} r={6} className="graph-handle" data-testid={`graph-h2-${a.id}`} onPointerDown={start({ kind: 'handle', id: a.id, which: 2 })} />
                </>
              )}
            </g>
          );
        })}
        {keys.map((k) => (
          <rect key={k.id} x={sx(k.time) - 6} y={sy(k.value) - 6} width={12} height={12} className="graph-key" data-testid={`graph-key-${k.id}`}
            transform={`rotate(45 ${sx(k.time)} ${sy(k.value)})`} onPointerDown={start({ kind: 'key', id: k.id })}>
            <title>{`${fmt(k.time + offset)}s = ${fmt(k.value)}`}</title>
          </rect>
        ))}
      </svg>
    </Modal>
  );
}

const round = (n: number) => Math.round(n * 1000) / 1000;
function fmt(n: number) {
  const a = Math.abs(n);
  return String(a >= 100 ? Math.round(n) : a >= 1 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100);
}
/** about `count` round tick values in [a, b] */
function niceTicks(a: number, b: number, count: number): number[] {
  const raw = (b - a) / count;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
