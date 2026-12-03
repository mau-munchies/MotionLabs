/**
 * Stage view state, shared by Preview, the rulers/guides/grid overlays, the menus and the shortcuts.
 * `view` + `size` + `world` give the live transform (`currentView()`); `guides` is what B3b snaps to.
 * Preferences are remembered per user (localStorage); guides per project (key = savedDir, else workDir), never in project.json.
 */
import { create } from 'zustand';
import { useEditor } from '../state/store';
import { STAGE_BOTTOM_INSET, STAGE_ROW_EXTRA, STAGE_TOP_INSET } from './layoutMath';
import {
  EMPTY_GUIDES, FIT_VIEW, RULER, clampZoom, fitView, panBy, rectView, resolveView, sanitizeGuides, zoomAt, zoomTo,
  type GridStep, type Guides, type Pad, type Pt, type Rect, type Size, type View,
} from './viewport';

const PREFS_KEY = 'motionlabs.stage.prefs';
const GUIDES_PREFIX = 'motionlabs.stage.guides:';

interface Prefs { rulers: boolean; grid: boolean; gridStep: GridStep; safe: boolean; guidesVisible: boolean; guidesLocked: boolean; snap: boolean }
const DEFAULT_PREFS: Prefs = { rulers: true, grid: false, gridStep: 'auto', safe: false, guidesVisible: true, guidesLocked: false, snap: true };

function read<T>(key: string): T | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch { /* private mode / quota: the view still works, it is just not remembered */ }
}
function loadPrefs(): Prefs {
  const p = read<Partial<Prefs>>(PREFS_KEY) ?? {};
  return {
    rulers: typeof p.rulers === 'boolean' ? p.rulers : DEFAULT_PREFS.rulers,
    grid: typeof p.grid === 'boolean' ? p.grid : DEFAULT_PREFS.grid,
    gridStep: p.gridStep === 40 || p.gridStep === 80 ? p.gridStep : 'auto',
    safe: typeof p.safe === 'boolean' ? p.safe : DEFAULT_PREFS.safe,
    guidesVisible: typeof p.guidesVisible === 'boolean' ? p.guidesVisible : DEFAULT_PREFS.guidesVisible,
    guidesLocked: typeof p.guidesLocked === 'boolean' ? p.guidesLocked : DEFAULT_PREFS.guidesLocked,
    snap: typeof p.snap === 'boolean' ? p.snap : DEFAULT_PREFS.snap,
  };
}

export type Axis = 'x' | 'y';

interface ViewportState extends Prefs {
  view: View;
  /** the stage area (the `.preview` element) in CSS px, and the project frame in project px — kept up to date by Preview */
  size: Size;
  world: Size;
  guides: Guides;
  /** key the current guides are stored under */
  guidesKey: string;
  /** pointer position over the stage area (screen px), for the rulers' cursor mark */
  cursor: Pt | null;
  /** a guide being dragged (index null = a new one) — drawn live; committed on release */
  dragGuide: { axis: Axis; index: number | null; pos: number; over: boolean } | null;
  /** the stage card is too narrow for the dock, crumb and zoom chip in one row (set by App from the card width) */
  crowded: boolean;
  /** the phone layout is on (≤ 760 px): the tools and the player are rows around the stage, not overlays */
  phone: boolean;
  /** Preview registers how to get the selection's bounds (world px) for "Ampliar seleção" */
  selectionBounds: (() => Rect | null) | null;

  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  toggle: (key: 'rulers' | 'grid' | 'safe' | 'guidesVisible' | 'guidesLocked' | 'snap') => void;
  setGeometry: (size: Size, world: Size) => void;
  setCrowded: (crowded: boolean) => void;
  setPhone: (phone: boolean) => void;
  setCursor: (p: Pt | null) => void;
  setDragGuide: (g: ViewportState['dragGuide']) => void;
  setSelectionBounds: (fn: (() => Rect | null) | null) => void;

  /** the transform in force right now (resolves "Ajustar") */
  currentView: () => View;
  fit: () => void;
  zoomBy: (factor: number, point?: Pt) => void;
  setZoom: (zoom: number, point?: Pt) => void;
  panBy: (dx: number, dy: number) => void;
  zoomToSelection: () => void;

  addGuide: (axis: Axis, pos: number) => void;
  moveGuide: (axis: Axis, index: number, pos: number) => void;
  removeGuide: (axis: Axis, index: number) => void;
  clearGuides: () => void;
}

/**
 * padding of "Ajustar": the frame sits between the tool dock (44 px up) and the player bar (76 px down) that float over the stage,
 * plus the rulers when shown, plus the second row (crumb, zoom) when the stage is too narrow for one row (`crowded`).
 * `phone` (≤ 760 px): no floating parts, so only a small margin.
 */
export function fitPad(rulers: boolean, crowded = false, phone = false): Pad {
  const r = rulers ? RULER : 0;
  // a phone keeps today's layout (tools and player are rows of their own, nothing floats over the frame)
  if (phone) return { l: 12 + r, t: 12 + r, r: 12, b: 12 };
  return { l: 24 + r, t: STAGE_TOP_INSET + r + (crowded ? STAGE_ROW_EXTRA : 0), r: 24, b: STAGE_BOTTOM_INSET };
}

const guidesKeyOf = () => {
  const s = useEditor.getState();
  return GUIDES_PREFIX + (s.savedDir ?? s.workDir ?? 'untitled');
};
const roundPos = (n: number) => Math.round(n * 100) / 100;

export const useViewport = create<ViewportState>((set, get) => {
  const saveGuides = () => write(get().guidesKey, get().guides);
  const center = (): Pt => [get().size.w / 2, get().size.h / 2];
  return {
    ...loadPrefs(),
    view: FIT_VIEW,
    size: { w: 0, h: 0 },
    world: { w: 1920, h: 1080 },
    guides: EMPTY_GUIDES,
    guidesKey: '',
    cursor: null,
    dragGuide: null,
    selectionBounds: null,
    crowded: false,
    phone: false,

    setPref: (key, value) => {
      set({ [key]: value } as Partial<ViewportState>);
      const { rulers, grid, gridStep, safe, guidesVisible, guidesLocked, snap } = get();
      write(PREFS_KEY, { rulers, grid, gridStep, safe, guidesVisible, guidesLocked, snap });
    },
    toggle: (key) => get().setPref(key, !get()[key]),
    setGeometry: (size, world) => {
      const s = get();
      if (s.size.w !== size.w || s.size.h !== size.h || s.world.w !== world.w || s.world.h !== world.h) set({ size, world });
    },
    setCrowded: (crowded) => { if (get().crowded !== crowded) set({ crowded }); },
    setPhone: (phone) => { if (get().phone !== phone) set({ phone }); },
    setCursor: (cursor) => set({ cursor }),
    setDragGuide: (dragGuide) => set({ dragGuide }),
    setSelectionBounds: (selectionBounds) => set({ selectionBounds }),

    currentView: () => {
      const s = get();
      return resolveView(s.view, s.size, s.world, fitPad(s.rulers, s.crowded, s.phone));
    },
    fit: () => set({ view: FIT_VIEW }),
    zoomBy: (factor, point) => set({ view: zoomAt(get().currentView(), point ?? center(), factor) }),
    setZoom: (zoom, point) => set({ view: zoomTo(get().currentView(), point ?? center(), clampZoom(zoom)) }),
    panBy: (dx, dy) => set({ view: panBy(get().currentView(), dx, dy) }),
    zoomToSelection: () => {
      const s = get();
      const r = s.selectionBounds?.();
      if (r) set({ view: rectView(s.size, r, { ...fitPad(s.rulers, s.crowded, s.phone), l: 60 + (s.rulers ? RULER : 0), t: 60 + (s.rulers ? RULER : 0) + (s.crowded ? STAGE_ROW_EXTRA : 0), r: 60, b: s.phone ? 60 : STAGE_BOTTOM_INSET }) });
    },

    addGuide: (axis, pos) => {
      set({ guides: { ...get().guides, [axis]: [...get().guides[axis], roundPos(pos)] } });
      saveGuides();
    },
    moveGuide: (axis, index, pos) => {
      set({ guides: { ...get().guides, [axis]: get().guides[axis].map((v, i) => (i === index ? roundPos(pos) : v)) } });
      saveGuides();
    },
    removeGuide: (axis, index) => {
      set({ guides: { ...get().guides, [axis]: get().guides[axis].filter((_, i) => i !== index) } });
      saveGuides();
    },
    clearGuides: () => {
      set({ guides: EMPTY_GUIDES });
      saveGuides();
    },
  };
});

// guides follow the project: reload them whenever the project's folder (savedDir/workDir) changes
function syncGuides() {
  const key = guidesKeyOf();
  const { guidesKey: prev, guides } = useViewport.getState();
  if (key === prev) return;
  // "Salvar" on an untitled project gives it a folder: the guides drawn so far come along
  if (prev.endsWith('untitled') && (guides.x.length || guides.y.length) && !read(key)) {
    write(key, guides);
    useViewport.setState({ guidesKey: key });
    return;
  }
  useViewport.setState({ guidesKey: key, guides: sanitizeGuides(read(key)) });
}
syncGuides();
useEditor.subscribe(syncGuides);
