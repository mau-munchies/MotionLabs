import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { InOutOverlay, InOutRulerBand } from './TimelineOverlays';
import { BeatMagnetToggle, BeatOverlay, RulerBeats, SoundtrackRow } from './BeatLines';
import { findLayer, sceneIndexAt, snapToFrame, totalDuration } from '../model/project';
import { type Layer, type Project } from '../model/schema';
import { useEditor } from '../state/store';
import { useArrivingIds } from './agentActivity';
import { TimelineLockBadge } from './AgentLock';
import { Icon } from './Icon';
import { ClipHoverBar } from './ClipHoverBar';
import { ClipThumbs } from './ClipThumbs';
import { clampTimelineHeight, defaultTimelineHeight, MOBILE_MAX, TL_STEP } from './layoutMath';
import { LAYER_ICON, LAYER_KIND } from './LayersPanel';
import { durMs, EASE, tween } from './motion';
import { RangeDraftBands, RangeRulerOverlay } from './RangeTool';
import { RowGaps } from './RowGaps';
import { SeamBadges } from './SeamBadges';
import { TimelineTools, TimelineZoom, useZoomToSelection, ZoomSelectionButton } from './TimelineToolbar';
import { bladeAt, snapContext } from './timelineActions';
import { clipWords, kfDotLeft, scrollForAnchor, screenXOf, snapMove, snapTimeline, TIMELINE_PAD as PAD, zoomShare } from './timelineMath';
import { useTimelineTools } from './timelineTools';
import { EmptyState } from './ui';

export const PROP_LABEL: Record<string, string> = {
  x: 'Posição X',
  y: 'Posição Y',
  scale: 'Escala',
  scaleX: 'Esticar X',
  scaleY: 'Esticar Y',
  rotation: 'Rotação',
  'props.orbitX': 'Órbita X',
  'props.orbitY': 'Órbita Y',
  'props.dolly': 'Dolly',
  'props.fov': 'Campo de visão',
  rotationX: 'Rotação X',
  rotationY: 'Rotação Y',
  z: 'Profundidade',
  opacity: 'Opacidade',
  anchorX: 'Âncora X',
  anchorY: 'Âncora Y',
  color: 'Cor',
  'props.color': 'Cor',
  'props.width': 'Largura',
  'props.height': 'Altura',
  'props.cornerRadius': 'Cantos',
  'props.strokeWidth': 'Contorno',
  'props.strokeColor': 'Cor da borda',
  'props.fontSize': 'Tamanho da fonte',
  'props.letterSpacing': 'Espaçamento',
  'props.lineHeight': 'Entrelinha',
  'props.size': 'Tamanho',
  'props.rippleColor': 'Cor do clique',
};

/** Human label for a property path ("props.width" → "Largura"). */
const FIELD_LABEL: Record<string, string> = {
  x: 'X', y: 'Y', width: 'Largura', height: 'Altura', roundness: 'Cantos', rotation: 'Rotação', scale: 'Escala', opacity: 'Opacidade',
  color: 'Cor', start: 'Início', end: 'Fim', offset: 'Deslocamento', copies: 'Cópias', radius: 'Raio', amount: 'Quantidade',
  angle: 'Ângulo', size: 'Tamanho', ridges: 'Picos', speed: 'Velocidade', dashOffset: 'Desl. traço', outerRadius: 'Raio externo',
  innerRadius: 'Raio interno', points: 'Pontas', startOpacity: 'Opac. inicial', endOpacity: 'Opac. final',
  distance: 'Distância', softness: 'Suavidade', intensity: 'Intensidade', brightness: 'Brilho', contrast: 'Contraste',
  saturation: 'Saturação', hue: 'Matiz', count: 'Cópias', delay: 'Atraso', decay: 'Decaimento', feather: 'Borda suave',
};

/** Human label for a property path ("props.width" → "Largura", "props.items.anel.end" → "anel · Fim"). */
export function propLabel(path: string): string {
  if (PROP_LABEL[path]) return PROP_LABEL[path];
  if (path === 'props.time') return 'Tempo (remap)';
  if (path === 'props.speed') return 'Velocidade';
  if (path.startsWith('props.params.')) return `parâmetro · ${path.slice('props.params.'.length)}`;
  if (path.startsWith('effects.') || path.startsWith('masks.')) {
    const [, name, field] = path.split('.');
    return `${name} · ${FIELD_LABEL[field] ?? field}`;
  }
  if (path.startsWith('props.items.')) {
    const parts = path.slice('props.items.'.length).split('.items.');
    const last = parts.pop()!;
    const dot = last.lastIndexOf('.');
    const names = [...parts, last.slice(0, dot)];
    const field = last.slice(dot + 1);
    return `${names.join(' › ')} · ${FIELD_LABEL[field] ?? field}`;
  }
  return path.replace(/^props\./, '');
}

const TRANSFORM_ORDER = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'rotationX', 'rotationY', 'z', 'opacity', 'anchorX', 'anchorY'];
/** Every animated path of a layer (keyframes or expressions), transform first. */
function animatedPaths(l: Layer): { path: string; keyed: boolean; expr: boolean }[] {
  const keyed = Object.keys(l.keyframes).filter((k) => l.keyframes[k]?.length);
  const expr = Object.keys(l.expressions ?? {});
  const all = [...new Set([...keyed, ...expr])];
  all.sort((a, b) => {
    const ia = TRANSFORM_ORDER.indexOf(a);
    const ib = TRANSFORM_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  return all.map((path) => ({ path, keyed: keyed.includes(path), expr: expr.includes(path) }));
}

/** the zoom range (px per second) and how long after the last wheel turn the stretched tracks become the real zoom */
const PPS_MIN = 10;
const PPS_MAX = 600;
const WHEEL_COMMIT_MS = 150;

const labelWidth = () => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--names-w')) || 232;

type DragKind =
  | { kind: 'scrub' }
  | { kind: 'scene'; index: number; d0: number }
  | { kind: 'layer-move'; id: string; s0: number }
  | { kind: 'layer-start'; id: string; s0: number; d0: number }
  | { kind: 'layer-end'; id: string; d0: number }
  | { kind: 'kf'; items: { id: string; prop: string; kfId: string; t0: number }[] }
  | { kind: 'cpoint'; id: string; pointId: string; t0: number }
  | { kind: 'mpoint'; id: string; pointId: string; t0: number }
  | { kind: 'click'; id: string; clickId: string; t0: number }
  /** Alt+drag on a video bar: slip (the content moves inside the bar; trimIn changes, the bar stays) */
  | { kind: 'layer-slip'; id: string; trim0: number; rate: number; max: number };

/** Shifts everything time-based inside a layer (keyframes, cursor points/clicks). */
function shiftLayerContent(l: Layer, dt: number) {
  for (const list of Object.values(l.keyframes)) for (const k of list) k.time += dt;
  if (l.type === 'cursor') {
    for (const p of l.props.points) p.time += dt;
    for (const c of l.props.clicks) c.time += dt;
  }
  if (l.motionPath) for (const p of l.motionPath.points) p.time += dt;
}

/** Click on a layer row/bar: plain click selects only it; Shift/Ctrl/Cmd toggles it. Returns true when toggled. */
function pickLayer(e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }, id: string): boolean {
  const s = useEditor.getState();
  if (e.shiftKey || e.ctrlKey || e.metaKey) {
    const cur = s.selectedLayerIds;
    s.selectLayers(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
    return true;
  }
  s.selectLayers([id]);
  return false;
}

const TL_HEIGHT_KEY = 'ml.timelineHeight';

/** the height the user chose and the Studio remembers (null: none, or storage blocked) */
function storedTimelineHeight(): number | null {
  try {
    const v = Number(localStorage.getItem(TL_HEIGHT_KEY));
    return v > 0 ? v : null;
  } catch {
    return null; /* storage blocked: the default height */
  }
}

/**
 * --tl-h on the app: the chosen height (kept inside the window), else 40 % of the window. On a phone, with nothing chosen, the CSS
 * keeps its own height (the phone layout is the one of before the skin).
 */
function placeTimeline(app: HTMLElement | null, h: number | null) {
  if (!app) return;
  const chosen = h ?? (window.innerWidth <= MOBILE_MAX ? null : defaultTimelineHeight(window.innerHeight));
  if (chosen === null) app.style.removeProperty('--tl-h');
  else app.style.setProperty('--tl-h', `${clampTimelineHeight(chosen, window.innerHeight)}px`);
}

/**
 * Handle on the timeline's top edge: drag it up/down to change the timeline's height (the canvas gives/takes the
 * room). The height is remembered; double-click goes back to the default. Arrow keys move it TL_STEP px when focused.
 */
function TimelineResizer() {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const app = ref.current?.closest<HTMLElement>('.app') ?? null;
    placeTimeline(app, storedTimelineHeight());
    // the default follows the window; a chosen height stays inside it
    const onResize = () => placeTimeline(app, storedTimelineHeight());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const save = (h: number | null) => {
    try {
      if (h === null) localStorage.removeItem(TL_HEIGHT_KEY);
      else localStorage.setItem(TL_HEIGHT_KEY, String(clampTimelineHeight(h, window.innerHeight)));
    } catch {
      /* not remembered */
    }
  };
  const current = () => ref.current?.parentElement?.getBoundingClientRect().height ?? 0;
  const set = (h: number) => {
    placeTimeline(ref.current?.closest<HTMLElement>('.app') ?? null, h);
    save(h);
  };

  return (
    <div
      ref={ref}
      className={`tl-resizer${dragging ? ' dragging' : ''}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Altura da linha do tempo"
      title="Arraste para cima ou para baixo para mudar a altura da linha do tempo (duplo clique: tamanho padrão)"
      tabIndex={0}
      data-testid="timeline-resizer"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const startY = e.clientY;
        const startH = current();
        setDragging(true);
        const move = (ev: PointerEvent) => placeTimeline(el.closest<HTMLElement>('.app'), startH + (startY - ev.clientY));
        const up = (ev: PointerEvent) => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          setDragging(false);
          save(startH + (startY - ev.clientY));
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }}
      onDoubleClick={() => {
        save(null);
        placeTimeline(ref.current?.closest<HTMLElement>('.app') ?? null, null);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        e.stopPropagation(); // not a frame step
        set(current() + (e.key === 'ArrowUp' ? TL_STEP : -TL_STEP));
      }}
    />
  );
}

/** the second line of a row label: the type, then how many keyframes the layer animates */
function layerKindLine(l: Layer, animatedPaths: number): string {
  const kfs = Object.values(l.keyframes).reduce((n, list) => n + list.length, 0);
  return kfs ? `${LAYER_KIND[l.type]} · ${kfs} keyframe${kfs === 1 ? '' : 's'}` : animatedPaths ? `${LAYER_KIND[l.type]} · animada` : LAYER_KIND[l.type];
}

/**
 * The label of a row after the chevron: type icon, name over type line, eye and padlock. Memoized on the layer object (the
 * project only changes it when it is edited), so a playing timeline, which re-renders on every frame, does not rebuild it.
 */
const LayerLabel = memo(function LayerLabel({ layer, animatedPaths }: { layer: Layer; animatedPaths: number }) {
  return (
    <>
      <span className="tl-kind-icon"><Icon name={LAYER_ICON[layer.type]} size={14} /></span>
      <span className="tl-label">
        <span className="tl-label-name ellipsis">{layer.name}</span>
        <small className="tl-label-kind ellipsis">{layerKindLine(layer, animatedPaths)}</small>
      </span>
      <LayerToggles layer={layer} />
    </>
  );
});

/** the eye and the padlock of a row label: they show on hover/focus of the row (or when they hold a state), never leave the layout */
function LayerToggles({ layer }: { layer: Layer }) {
  const set = (fn: (l: Layer) => void) =>
    useEditor.getState().commit((p) => {
      const hit = findLayer(p, layer.id);
      if (hit) fn(hit.layer);
    });
  return (
    <span className={`tl-toggles${!layer.visible || layer.locked ? ' has-state' : ''}`} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <button className="icon tiny" aria-label={layer.visible ? 'Ocultar camada' : 'Exibir camada'} title={layer.visible ? 'Ocultar camada' : 'Exibir camada'} onClick={() => set((l) => void (l.visible = !l.visible))}>
        <Icon name="eye" size={13} style={{ opacity: layer.visible ? 1 : 0.35 }} />
      </button>
      <button className={`icon tiny${layer.locked ? ' on' : ''}`} aria-label={layer.locked ? 'Desbloquear camada' : 'Bloquear camada'} title={layer.locked ? 'Desbloquear camada (permite selecionar no preview)' : 'Bloquear camada (impede selecionar e mover no preview)'} onClick={() => set((l) => void (l.locked = !l.locked))}>
        <Icon name={layer.locked ? 'lock' : 'unlock'} size={13} />
      </button>
    </span>
  );
}

export function Timeline() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selected = useEditor((s) => s.selectedLayerIds);
  const selectedKf = useEditor((s) => s.selectedKeyframe);
  const selectedKfs = useEditor((s) => s.selectedKeyframes);
  const arriving = useArrivingIds();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [pps, setPps] = useState(80);
  const [namesWidth, setNamesWidth] = useState(labelWidth);
  /** the clip being dragged (layer-move): it floats on --shadow-drag meanwhile */
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const playing = useEditor((s) => s.playing);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const tool = useTimelineTools((s) => s.tool);
  const drag = useRef<{ d: DragKind; x0: number } | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    const resize = () => setNamesWidth(labelWidth());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const total = totalDuration(project);
  const fps = project.settings.fps;
  const si = sceneIndexAt(project, time);
  const scene = project.scenes[si];
  const layers = [...scene.layers].reverse();

  /** the zoom that fits the whole film in the width */
  const fitPps = () => {
    const avail = (scrollRef.current?.clientWidth ?? 800) - namesWidth - PAD - 30;
    return Math.max(PPS_MIN, Math.min(PPS_MAX, avail / Math.max(total, 0.5)));
  };
  useEffect(() => {
    if (!fitted.current && scrollRef.current) {
      fitted.current = true;
      setPps(fitPps());
    }
  });

  // ---- zoom: the buttons and Z/"Encaixar" glide (spec §4), the wheel stretches the tracks and commits when it stops ----
  const latest = useRef({ pps, namesWidth });
  latest.current = { pps, namesWidth };
  const zoomTween = useRef<(() => void) | null>(null);
  const wheelZoom = useRef<{ k: number; pps0: number; t: number; sx: number; timer: number } | null>(null);
  const setPpsNow = (v: number) => {
    zoomTween.current?.();
    zoomTween.current = null;
    setPps(v);
  };
  /**
   * Animates the zoom to `to` px/s keeping film time `anchorT` still: its screen position glides from where it is now to `xTo`
   * (the same place, or where the target view wants it), and the scroll follows on every frame. Reduced motion: it jumps.
   */
  const zoomTo = (to: number, anchorT: number, xTo: number) => {
    const el = scrollRef.current;
    if (!el) return setPpsNow(to);
    zoomTween.current?.();
    const { pps: from, namesWidth: names } = latest.current;
    const target = Math.max(PPS_MIN, Math.min(PPS_MAX, to));
    const xFrom = screenXOf(anchorT, from, names, el.scrollLeft);
    zoomTween.current = tween({
      from, to: target, ms: durMs('zoom'), ease: EASE.cubic, geometric: true,
      onFrame: (v) => {
        flushSync(() => setPps(v)); // the content is as wide as the new zoom before the scroll is set
        el.scrollLeft = scrollForAnchor(anchorT, v, names, xFrom + (xTo - xFrom) * zoomShare(from, target, v));
      },
      onDone: () => { zoomTween.current = null; },
    });
  };
  /** the whole film in the width ("Encaixar"; also Z with nothing selected): from the start, the 0 s mark under the names column */
  const fitAnimated = () => zoomTo(fitPps(), 0, namesWidth + PAD);
  /** one step of the − / + buttons, around the middle of the visible tracks */
  const zoomStep = (factor: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const { pps: cur, namesWidth: names } = latest.current;
    const cx = names + (el.clientWidth - names) / 2;
    zoomTo(cur * factor, (cx + el.scrollLeft - names - PAD) / cur, cx);
  };
  useZoomToSelection({ scrollRef, namesWidth, zoomTo, fit: fitAnimated });
  useEffect(() => () => {
    zoomTween.current?.();
    if (wheelZoom.current) window.clearTimeout(wheelZoom.current.timer);
  }, []);

  // Ctrl + wheel (a native, non-passive listener: React's own onWheel is passive and cannot stop the page zoom): the tracks stretch
  // at once around the pointer (scaleX from CSS), and the real zoom is set 150 ms after the last turn
  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    const commit = () => {
      const z = wheelZoom.current;
      wheelZoom.current = null;
      if (!z) return;
      const next = z.pps0 * z.k;
      flushSync(() => setPps(next));
      content.removeAttribute('data-zooming');
      for (const v of ['--zk', '--zpx', '--zcx']) content.style.removeProperty(v);
      el.scrollLeft = scrollForAnchor(z.t, next, latest.current.namesWidth, z.sx);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomTween.current?.();
      zoomTween.current = null;
      let z = wheelZoom.current;
      if (!z) {
        const { pps: p0, namesWidth: names } = latest.current;
        const sx = e.clientX - el.getBoundingClientRect().left;
        const t = (sx + el.scrollLeft - names - PAD) / p0;
        z = wheelZoom.current = { k: 1, pps0: p0, t, sx, timer: 0 };
        content.setAttribute('data-zooming', '');
        content.style.setProperty('--zpx', `${PAD + t * p0}px`);
        content.style.setProperty('--zcx', `${names + PAD + t * p0}px`);
      }
      z.k = Math.max(PPS_MIN / z.pps0, Math.min(PPS_MAX / z.pps0, z.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      content.style.setProperty('--zk', String(z.k));
      window.clearTimeout(z.timer);
      z.timer = window.setTimeout(commit, WHEEL_COMMIT_MS);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // expand selected layers automatically so their keyframes are reachable
  useEffect(() => {
    if (selected.length === 1) setExpanded((e) => (e[selected[0]] === undefined ? { ...e, [selected[0]]: true } : e));
  }, [selected]);

  const timeFromClientX = (clientX: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return (clientX - r.left + el.scrollLeft - namesWidth - PAD) / pps;
  };

  const startDrag = (e: React.PointerEvent, d: DragKind) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { d, x0: e.clientX };
    if (d.kind === 'layer-move') setDraggingId(d.id);
    const s = useEditor.getState();
    if (d.kind === 'scrub') {
      s.setPlaying(false);
      s.setTime(snapToFrame(timeFromClientX(e.clientX), fps));
    } else s.beginGesture();
  };

  const onMove = (e: React.PointerEvent) => {
    const cur = drag.current;
    if (!cur) return;
    const s = useEditor.getState();
    const d = cur.d;
    const dt = (e.clientX - cur.x0) / pps;
    // magnet: edges of the other layers / scene / playhead (and the beat when its button is on), else the frame grid.
    // `base` = absolute time of t's origin; `id` = the layer being dragged (its own edges are not targets)
    const sceneOf = (id: string) => s.project.scenes.find((sc) => sc.layers.some((l) => l.id === id));
    const snapAt = (t: number, base: number, id?: string, keepOwnEdges = false) => {
      const sc = id ? sceneOf(id) : undefined;
      const ctx = sc ? snapContext(sc, pps, { exclude: keepOwnEdges ? undefined : id, playhead: s.time }) : { ...snapContext(s.project.scenes[0], pps), targets: [] };
      return snapTimeline(t, base, ctx);
    };
    const snap = (t: number) => snapAt(t, 0);
    const sceneBase = (id: string) => {
      const hit = findLayer(s.project, id);
      return hit ? (s.project.scenes.find((sc) => sc.layers.includes(hit.layer))?.start ?? 0) : 0;
    };
    const layerBase = (id: string) => {
      const hit = findLayer(s.project, id);
      return hit ? sceneBase(id) + hit.layer.start : 0;
    };
    const minDur = 1 / fps;
    const onLayer = (id: string, fn: (l: Layer) => void) =>
      s.live((p: Project) => {
        const hit = findLayer(p, id);
        if (hit) fn(hit.layer);
      });

    switch (d.kind) {
      case 'scrub':
        {
          // the scrub snaps to edges of the scene under the pointer (no exclusion, no playhead: it IS the playhead)
          const t = timeFromClientX(e.clientX);
          const under = s.project.scenes[sceneIndexAt(s.project, t)];
          s.setTime(snapTimeline(t, 0, snapContext(under, pps)));
        }
        break;
      case 'scene':
        s.live((p) => void (p.scenes[d.index].duration = Math.max(minDur, snap(d.d0 + dt))));
        break;
      case 'layer-move':
        onLayer(d.id, (l) => void (l.start = Math.max(0, snapMove(d.s0 + dt, l.duration, sceneBase(d.id), snapContext(sceneOf(d.id)!, pps, { exclude: d.id, playhead: s.time })))));
        break;
      case 'layer-slip':
        // dragging right pulls earlier content into the bar (NLE slip)
        onLayer(d.id, (l) => {
          if (l.type !== 'video') return;
          l.props.trimIn = Math.round(Math.min(d.max, Math.max(0, d.trim0 - dt * d.rate)) * 1000) / 1000;
          l.props.time = l.props.trimIn;
        });
        s.setStatus(`Slip: trimIn ${Math.min(d.max, Math.max(0, d.trim0 - dt * d.rate)).toFixed(2)} s`);
        break;
      case 'layer-start':
        onLayer(d.id, (l) => {
          const end = d.s0 + d.d0;
          const ns = Math.min(end - minDur, Math.max(0, snapAt(d.s0 + dt, sceneBase(d.id), d.id)));
          // keep keyframes at the same absolute time while trimming the start
          shiftLayerContent(l, l.start - ns);
          l.start = ns;
          l.duration = end - ns;
        });
        break;
      case 'layer-end':
        onLayer(d.id, (l) => void (l.duration = Math.max(minDur, snapAt(d.d0 + dt, layerBase(d.id), d.id))));
        break;
      case 'kf': {
        // the clicked keyframe snaps; the others keep their distance to it
        const lead = d.items[0];
        const shift = snapAt(lead.t0 + dt, layerBase(lead.id), lead.id, true) - lead.t0;
        const minShift = Math.max(...d.items.map((it) => -it.t0));
        const delta = Math.max(shift, minShift);
        s.live((p: Project) => {
          for (const it of d.items) {
            const hit = findLayer(p, it.id);
            const k = hit?.layer.keyframes[it.prop]?.find((x) => x.id === it.kfId);
            if (k) k.time = it.t0 + delta;
          }
        });
        break;
      }
      case 'cpoint':
        onLayer(d.id, (l) => {
          if (l.type !== 'cursor') return;
          const q = l.props.points.find((x) => x.id === d.pointId);
          if (q) q.time = Math.max(0, snap(d.t0 + dt));
        });
        break;
      case 'mpoint':
        onLayer(d.id, (l) => {
          const q = l.motionPath?.points.find((x) => x.id === d.pointId);
          if (q) q.time = Math.max(0, snap(d.t0 + dt));
        });
        break;
      case 'click':
        onLayer(d.id, (l) => {
          if (l.type !== 'cursor') return;
          const c = l.props.clicks.find((x) => x.id === d.clickId);
          if (c) c.time = Math.max(0, snap(d.t0 + dt));
        });
        break;
    }
  };

  const onUp = () => {
    if (!drag.current) return;
    const kind = drag.current.d.kind;
    drag.current = null;
    setDraggingId(null);
    if (kind !== 'scrub') useEditor.getState().endGesture();
  };

  // ruler ticks
  const tickStep = pps > 200 ? 0.25 : pps > 60 ? 1 : pps > 25 ? 2 : 5;
  const ticks: number[] = [];
  for (let t = 0; t <= total + 1e-6; t += tickStep) ticks.push(Number(t.toFixed(3)));
  const contentW = namesWidth + PAD + total * pps + 60;
  /** absolute time → x inside a track */
  const x = (t: number) => PAD + t * pps;
  /** duration → width */
  const w = (d: number) => d * pps;

  const layerAbs = (l: Layer) => scene.start + l.start;
  const sel = useEditor.getState();

  return (
    <div className="timeline" data-tool={tool}>
      <TimelineResizer />
      <div className="tl-toolbar">
        <span className="timeline-title"><b>Linha do tempo</b><span className="count-badge">{total.toFixed(1)}s</span></span>
        <TimelineLockBadge />
        <span className="tl-spacer" />
        <TimelineTools />
        <TimelineZoom pps={pps} min={PPS_MIN} max={PPS_MAX} onSlide={setPpsNow} onStep={zoomStep} onFit={fitAnimated} />
        <BeatMagnetToggle />
        <ZoomSelectionButton />
      </div>
      <div
        className="tl-scroll"
        ref={scrollRef}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        data-testid="timeline"
      >
        <div className="tl-content" ref={contentRef} style={{ width: contentW, '--second-width': `${pps}px` } as CSSProperties}>
          {/* ruler */}
          <div className="tl-row ruler sticky-top">
            <div className="tl-name">{scene.name}</div>
            <div className="tl-track" onPointerDown={(e) => startDrag(e, { kind: 'scrub' })} data-testid="ruler">
              {ticks.map((t) => (
                <div key={t} className="tick" style={{ left: x(t) }}>
                  <span>{t % 1 === 0 ? `${t}s` : ''}</span>
                </div>
              ))}
              <RulerBeats x={x} pps={pps} total={total} />
              <div className="playhead-seg head" style={{ left: playing ? x(time) : Math.round(x(time)) }} aria-hidden="true" />
              <InOutRulerBand x={x} />
              <RangeRulerOverlay timeAt={timeFromClientX} pps={pps} />
            </div>
          </div>

          {/* scenes */}
          <div className="tl-row scenes sticky-top2">
            <div className="tl-name">Cenas</div>
            <div className="tl-track">
              <div className="playhead-seg" style={{ left: playing ? x(time) : Math.round(x(time)) }} aria-hidden="true" />
              {project.scenes.map((sc, i) => (
                <div
                  key={sc.id}
                  className={`scene-block ${i === si ? 'active' : ''}`}
                  style={{ left: x(sc.start), width: w(sc.duration) }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    sel.setTime(sc.start);
                  }}
                  title={`${sc.name} — ${sc.duration.toFixed(2)}s`}
                >
                  <span className="ellipsis">{sc.name}</span>
                  <div
                    className="edge right"
                    title="Arraste para mudar a duração da cena"
                    onPointerDown={(e) => startDrag(e, { kind: 'scene', index: i, d0: sc.duration })}
                    data-testid={`scene-edge-${i}`}
                  />
                </div>
              ))}
            </div>
          </div>

          <SoundtrackRow x={x} w={w} total={total} />

          {layers.length === 0 && <EmptyState size="sm" icon="layers" title="Suas camadas e keyframes aparecem aqui." className="timeline-empty" />}
          {layers.map((l) => {
            const animated = animatedPaths(l);
            const isOpen = !!expanded[l.id];
            const isSel = selected.includes(l.id);
            const base = layerAbs(l);
            return (
              <div key={l.id} className="tl-layer">
                <div className={`tl-row layer ${isSel ? 'selected' : ''}`}>
                  <div className="tl-name" onClick={(e) => pickLayer(e, l.id)}>
                    <button
                      className="icon tiny"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpanded({ ...expanded, [l.id]: !isOpen });
                      }}
                      title={isOpen ? 'Recolher propriedades' : 'Mostrar propriedades animadas'}
                    >
                      <Icon name={isOpen ? 'down' : 'chevron'} size={13} />
                    </button>
                    <LayerLabel layer={l} animatedPaths={animated.length} />
                  </div>
                  <div className="tl-track">
                    <div
                      className={`layer-bar ${isSel ? 'selected' : ''} ${l.visible ? '' : 'hidden-layer'} ${arriving.includes(l.id) ? 'arriving' : ''} ${draggingId === l.id ? 'dragging' : ''} ${l.type === 'video' || l.type === 'image' ? 'media' : ''}`}
                      style={{ left: x(base), width: Math.max(4, w(l.duration)) }}
                      onPointerDown={(e) => {
                        if (useTimelineTools.getState().tool === 'blade') {
                          e.stopPropagation();
                          bladeAt(l.id, timeFromClientX(e.clientX), pps);
                          return;
                        }
                        // Shift/Ctrl+click toggles it in the selection (same as the Layers panel) without dragging
                        if (pickLayer(e, l.id)) return;
                        if (e.altKey && l.type === 'video') {
                          const clipDur = project.assets.find((a) => a.id === l.props.assetId)?.duration ?? Infinity;
                          const max = l.props.loop ? Infinity : Math.max(0, clipDur - l.duration * l.props.playbackRate);
                          startDrag(e, { kind: 'layer-slip', id: l.id, trim0: l.props.trimIn, rate: l.props.playbackRate, max });
                          return;
                        }
                        startDrag(e, { kind: 'layer-move', id: l.id, s0: l.start });
                      }}
                      title={`${l.name}: começa em ${l.start.toFixed(2)}s, dura ${l.duration.toFixed(2)}s`}
                      data-testid={`layer-bar-${l.id}`}
                    >
                      <div className="edge left" onPointerDown={(e) => startDrag(e, { kind: 'layer-start', id: l.id, s0: l.start, d0: l.duration })} />
                      <div className={`clip-band${l.type === 'video' || l.type === 'image' ? ' media' : ''}`}><span className="ellipsis">{l.name}</span></div>
                      <div className="clip-body">
                        {l.type === 'text' && <span className="clip-words">{clipWords(l.props.content)}</span>}
                        {(l.type === 'video' || l.type === 'image') && <ClipThumbs layer={l} width={Math.max(4, w(l.duration))} />}
                        {animated.flatMap(({ path: p }) =>
                          (l.keyframes[p] ?? []).map((k) => (
                            <span key={`${p}${k.id}`} className="kf-dot" style={{ left: kfDotLeft(w(k.time), Math.max(4, w(l.duration))) }} />
                          )),
                        )}
                      </div>
                      <ClipHoverBar layerId={l.id} width={w(l.duration)} />
                      <div className="edge right" onPointerDown={(e) => startDrag(e, { kind: 'layer-end', id: l.id, d0: l.duration })} />
                    </div>
                    <RowGaps scene={scene} layer={l} pad={PAD} pps={pps} />
                    <SeamBadges scene={scene} layerId={l.id} pad={PAD} pps={pps} />
                  </div>
                </div>

                {isOpen &&
                  animated.map(({ path: p, expr }) => (
                    <div key={p} className="tl-row prop">
                      <div className="tl-name sub" title={expr ? 'Esta propriedade tem expressão (movimento procedural)' : undefined}>
                        {propLabel(p)}
                        {expr && <span className="expr-badge">ƒ</span>}
                      </div>
                      <div className="tl-track">
                        {expr && <div className="expr-bar" style={{ left: x(base), width: Math.max(4, w(l.duration)) }} />}
                        {(l.keyframes[p] ?? []).map((k) => (
                          <span
                            key={k.id}
                            className={`kf ${selectedKf?.id === k.id || selectedKfs.some((r) => r.id === k.id) ? 'selected' : ''} ${k.easing.type === 'spring' ? 'spring' : ''}`}
                            style={{ left: x(base + k.time) }}
                            title={`${propLabel(p)} = ${typeof k.value === 'number' ? Number(k.value.toFixed(2)) : k.value} em ${(base + k.time).toFixed(2)}s · arraste para mover no tempo`}
                            data-testid={`kf-${p}-${k.id}`}
                            onPointerDown={(e) => {
                              const ref = { layerId: l.id, prop: p, id: k.id };
                              const st = useEditor.getState();
                              const inSel = st.selectedKeyframes.some((r) => r.id === k.id);
                              // Shift/Ctrl adds to the selection; clicking a selected one drags the whole group
                              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                if (!inSel) st.toggleKeyframeSelection(ref);
                              } else if (!inSel || st.selectedKeyframes.length < 2) sel.selectKeyframe(ref);
                              const group = useEditor.getState().selectedKeyframes;
                              const items = [ref, ...group.filter((r) => r.id !== k.id)].flatMap((r) => {
                                const hit = findLayer(st.project, r.layerId);
                                const kk = hit?.layer.keyframes[r.prop]?.find((x) => x.id === r.id);
                                return kk ? [{ id: r.layerId, prop: r.prop, kfId: r.id, t0: kk.time }] : [];
                              });
                              startDrag(e, { kind: 'kf', items });
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}

                {isOpen && l.motionPath && l.motionPath.points.length > 0 && (
                  <div className="tl-row prop">
                    <div className="tl-name sub" title="Momentos em que a camada passa por cada ponto da trajetória curva">Trajetória</div>
                    <div className="tl-track">
                      {l.motionPath.points.map((q, i) => (
                        <span
                          key={q.id}
                          className="cpoint"
                          style={{ left: x(base + q.time) }}
                          title={`Ponto ${i + 1} em ${(base + q.time).toFixed(2)}s · arraste para mudar o tempo`}
                          onPointerDown={(e) => startDrag(e, { kind: 'mpoint', id: l.id, pointId: q.id, t0: q.time })}
                        >
                          {i + 1}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {isOpen && l.type === 'cursor' && (
                  <>
                    <div className="tl-row prop">
                      <div className="tl-name sub" title="Momentos em que o cursor chega a cada ponto da trajetória">Trajetória</div>
                      <div className="tl-track">
                        {l.props.points.map((q, i) => (
                          <span
                            key={q.id}
                            className="cpoint"
                            style={{ left: x(base + q.time) }}
                            title={`Ponto ${i + 1} em ${(base + q.time).toFixed(2)}s`}
                            onPointerDown={(e) => startDrag(e, { kind: 'cpoint', id: l.id, pointId: q.id, t0: q.time })}
                          >
                            {i + 1}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="tl-row prop">
                      <div className="tl-name sub">Cliques</div>
                      <div className="tl-track">
                        {l.props.clicks.map((c) => (
                          <span
                            key={c.id}
                            className="click-mark"
                            style={{ left: x(base + c.time) }}
                            title={`Clique em ${(base + c.time).toFixed(2)}s`}
                            onPointerDown={(e) => startDrag(e, { kind: 'click', id: l.id, clickId: c.id, t0: c.time })}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          <BeatOverlay left={(t) => namesWidth + x(t)} pps={pps} total={total} />
          <InOutOverlay left={(t) => namesWidth + x(t)} />
          <RangeDraftBands left={(t) => namesWidth + x(t)} />
          <div className="playhead" style={{ left: playing ? namesWidth + x(time) : Math.round(namesWidth + x(time)), '--pl': `${namesWidth + x(time)}px` } as CSSProperties} />
        </div>
      </div>
    </div>
  );
}
