import { produce, setAutoFreeze } from 'immer';
import { create } from 'zustand';
import { normalizeProject, newProject, snapToFrame, totalDuration, findLayer } from '../model/project';
import type { Project } from '../model/schema';
import { compProject, writeBack } from './compEdit';

/** One open composition: the parent project and its editing state, restored on exit. */
export interface CompFrame {
  parent: Project;
  compId: string;
  past: Project[];
  future: Project[];
  time: number;
  selectedLayerIds: string[];
}

setAutoFreeze(true);

const HISTORY_LIMIT = 200;
const lastMerge: { key: string | null; at: number } = { key: null, at: 0 };

/** O que chama a atenção do humano quando uma edição é barrada pela trava do agente (o Studio instala o toast). */
let lockNotice: (() => void) | null = null;
export function setLockNotice(fn: (() => void) | null): void {
  lockNotice = fn;
}
/** Mostra o aviso da trava (para ações que conferem `isEditLocked` antes de começar: subir arquivo, salvar, gravar movimento). */
export function notifyLocked(): void {
  lockNotice?.();
}
/** Travada: o agente está gravando e o humano não clicou em "Destravar". Só edição do projeto passa por aqui. */
export function isEditLocked(s: Pick<EditorState, 'lockedBy' | 'unlockedByUser'>): boolean {
  return s.lockedBy === 'agent' && !s.unlockedByUser;
}

export interface KeyframeRef {
  layerId: string;
  prop: string;
  id: string;
}

export interface EditorState {
  project: Project;
  /** folder where assets live (a temp staging folder until the project is saved) */
  workDir: string | null;
  /** folder of the saved project, or null if never saved */
  savedDir: string | null;
  dirty: boolean;
  past: Project[];
  future: Project[];
  gesture: Project | null;
  /** o agente está gravando: a edição do projeto fica barrada (seleção, tempo e reprodução seguem livres) */
  lockedBy: null | 'agent';
  /** o humano clicou em "Destravar": vale até a sessão do agente acabar */
  unlockedByUser: boolean;

  time: number;
  playing: boolean;
  loop: boolean;
  selectedLayerIds: string[];
  selectedKeyframe: KeyframeRef | null;
  /** every selected keyframe (Shift/Ctrl+click adds); `selectedKeyframe` is the last one clicked */
  selectedKeyframes: KeyframeRef[];
  status: string;
  /** canvas tool: select/move, or the bezier pen */
  tool: 'select' | 'pen';
  /** vector path being edited on the canvas: layer + item path (group names…, item name) */
  pathEdit: { layerId: string; item: string[] } | null;
  /** vertex selected while editing a path (index in the flattened vertex list of the item) */
  editVertex: { path: number; vertex: number } | null;

  /**
   * mergeKey: consecutive commits with the same key within a short window become one undo step. true = the edit went in;
   * false = nothing changed, or the agent lock refused it (the lock notice was shown) — callers must not act as if it had.
   */
  commit: (fn: (draft: Project) => void, mergeKey?: string) => boolean;
  beginGesture: () => void;
  /** like `commit` without a history step (drags); same true/false */
  live: (fn: (draft: Project) => void) => boolean;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;
  setAgentLock: (by: null | 'agent') => void;
  unlockByUser: () => void;
  resetUnlock: () => void;

  loadProject: (project: Project, workDir: string | null, savedDir: string | null) => void;
  markSaved: (savedDir: string, workDir: string) => void;
  /**
   * Swaps in a version of the project that changed on disk (an agent wrote it) as ONE undo step; keeps time and the
   * selection that still exists. Call it with no composition open (exitComp(true) first).
   */
  replaceProject: (project: Project) => void;
  setTime: (t: number) => void;
  setPlaying: (p: boolean) => void;
  setLoop: (l: boolean) => void;
  selectLayers: (ids: string[]) => void;
  selectKeyframe: (ref: KeyframeRef | null) => void;
  /** adds/removes a keyframe from the selection */
  toggleKeyframeSelection: (ref: KeyframeRef) => void;
  setStatus: (s: string) => void;
  setTool: (tool: 'select' | 'pen') => void;
  setPathEdit: (edit: { layerId: string; item: string[] } | null) => void;
  setEditVertex: (v: { path: number; vertex: number } | null) => void;
  /** compositions opened for editing, outermost first (empty = editing the project itself) */
  compStack: CompFrame[];
  enterComp: (compId: string) => void;
  /** closes the innermost open composition (or all of them), writing the edits back as one undo step */
  exitComp: (all?: boolean) => void;
  /** the whole project with every open composition written back (what save/export must use) */
  rootProject: () => Project;
}

function apply(project: Project, fn: (d: Project) => void): Project {
  return produce(project, (d) => {
    fn(d);
    normalizeProject(d);
  });
}

function cleanSelection(project: Project, s: Pick<EditorState, 'selectedLayerIds' | 'selectedKeyframe' | 'selectedKeyframes' | 'time'>) {
  const ids = s.selectedLayerIds.filter((id) => findLayer(project, id));
  let kf = s.selectedKeyframe;
  if (kf) {
    const hit = findLayer(project, kf.layerId);
    if (!hit || !hit.layer.keyframes[kf.prop]?.some((k) => k.id === kf!.id)) kf = null;
  }
  const time = Math.min(s.time, Math.max(0, totalDuration(project) - 1 / project.settings.fps));
  const live = (r: KeyframeRef) => !!findLayer(project, r.layerId)?.layer.keyframes[r.prop]?.some((k) => k.id === r.id);
  const kfs = s.selectedKeyframes.filter(live);
  return { selectedLayerIds: ids, selectedKeyframe: kf, selectedKeyframes: kfs, time };
}

export const useEditor = create<EditorState>((set, get) => ({
  project: newProject(),
  workDir: null,
  savedDir: null,
  dirty: false,
  past: [],
  future: [],
  gesture: null,
  lockedBy: null,
  unlockedByUser: false,

  time: 0,
  playing: false,
  loop: true,
  selectedLayerIds: [],
  selectedKeyframe: null,
  selectedKeyframes: [],
  status: '',
  tool: 'select',
  pathEdit: null,
  editVertex: null,
  compStack: [],

  commit: (fn, mergeKey) => {
    const { project, past } = get();
    const next = apply(project, fn);
    if (next === project) return false;
    if (isEditLocked(get())) {
      lockNotice?.();
      return false;
    }
    const now = Date.now();
    const merge = !!mergeKey && lastMerge.key === mergeKey && now - lastMerge.at < 1000 && past.length > 0;
    lastMerge.key = mergeKey ?? null;
    lastMerge.at = now;
    set((s) => ({
      project: next,
      past: merge ? past : [...past, project].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
      ...cleanSelection(next, s),
    }));
    return true;
  },

  // A gesture (drag) is a single history step: the snapshot is taken on begin and pushed on end.
  beginGesture: () => {
    if (!get().gesture) set({ gesture: get().project });
  },
  live: (fn) => {
    const { project } = get();
    const next = apply(project, fn);
    if (next === project) return false;
    if (isEditLocked(get())) {
      lockNotice?.();
      return false;
    }
    set({ project: next, dirty: true });
    return true;
  },
  endGesture: () => {
    const { gesture, project, past } = get();
    if (!gesture) return;
    if (gesture === project) set({ gesture: null });
    else set({ gesture: null, past: [...past, gesture].slice(-HISTORY_LIMIT), future: [] });
  },

  undo: () => {
    lastMerge.key = null;
    const { past, future, project } = get();
    if (past.length === 0) return;
    if (isEditLocked(get())) return lockNotice?.();
    const prev = past[past.length - 1];
    set((s) => ({ project: prev, past: past.slice(0, -1), future: [project, ...future], dirty: true, ...cleanSelection(prev, s) }));
  },
  redo: () => {
    lastMerge.key = null;
    const { past, future, project } = get();
    if (future.length === 0) return;
    if (isEditLocked(get())) return lockNotice?.();
    const next = future[0];
    set((s) => ({ project: next, past: [...past, project], future: future.slice(1), dirty: true, ...cleanSelection(next, s) }));
  },

  setAgentLock: (lockedBy) => set({ lockedBy }),
  unlockByUser: () => set({ unlockedByUser: true }),
  resetUnlock: () => set({ unlockedByUser: false }),

  loadProject: (project, workDir, savedDir) => {
    const p = apply(project, () => undefined);
    set({
      compStack: [],
      project: p,
      workDir,
      savedDir,
      dirty: false,
      past: [],
      future: [],
      gesture: null,
      time: 0,
      playing: false,
      selectedLayerIds: [],
      selectedKeyframe: null,
      selectedKeyframes: [],
    });
  },
  markSaved: (savedDir, workDir) => set({ savedDir, workDir, dirty: false }),
  replaceProject: (project) => {
    lastMerge.key = null;
    const { project: cur, past } = get();
    const next = apply(project, () => undefined);
    set((s) => ({
      project: next,
      past: [...past, cur].slice(-HISTORY_LIMIT),
      future: [],
      dirty: false,
      gesture: null,
      pathEdit: null,
      editVertex: null,
      ...cleanSelection(next, s),
    }));
  },
  setTime: (t) => {
    const { project } = get();
    const max = Math.max(0, totalDuration(project) - 1 / project.settings.fps);
    set({ time: Math.min(max, Math.max(0, t)) });
  },
  setPlaying: (playing) => set({ playing }),
  setLoop: (loop) => set({ loop }),
  selectLayers: (ids) => set({ selectedLayerIds: ids, selectedKeyframe: null, selectedKeyframes: [] }),
  selectKeyframe: (ref) => set({ selectedKeyframe: ref, selectedKeyframes: ref ? [ref] : [], selectedLayerIds: ref ? [ref.layerId] : get().selectedLayerIds }),
  toggleKeyframeSelection: (ref) => {
    const cur = get().selectedKeyframes;
    const has = cur.some((k) => k.id === ref.id);
    const next = has ? cur.filter((k) => k.id !== ref.id) : [...cur, ref];
    const layers = [...new Set(next.map((k) => k.layerId))];
    set({ selectedKeyframes: next, selectedKeyframe: has ? next[next.length - 1] ?? null : ref, selectedLayerIds: layers.length ? layers : get().selectedLayerIds });
  },
  setStatus: (status) => set({ status }),
  setTool: (tool) => set({ tool, ...(tool === 'pen' ? { pathEdit: null, editVertex: null } : {}) }),
  setPathEdit: (pathEdit) => set({ pathEdit, editVertex: null, tool: 'select' }),
  setEditVertex: (editVertex) => set({ editVertex }),

  enterComp: (compId) => {
    const { project, past, future, time, selectedLayerIds, compStack } = get();
    const inner = compProject(project, compId);
    if (!inner) return;
    set({
      compStack: [...compStack, { parent: project, compId, past, future, time, selectedLayerIds }],
      project: apply(inner, () => undefined),
      past: [],
      future: [],
      gesture: null,
      time: 0,
      playing: false,
      selectedLayerIds: [],
      selectedKeyframe: null,
      selectedKeyframes: [],
      pathEdit: null,
      editVertex: null,
    });
  },
  exitComp: (all = false) => {
    let { compStack, project } = get();
    if (!compStack.length) return;
    let frame: CompFrame | undefined;
    do {
      frame = compStack[compStack.length - 1];
      const back = apply(writeBack(frame.parent, project, frame.compId), () => undefined);
      // the whole visit is a single step in the parent's history (only if something changed)
      const changed = JSON.stringify(back) !== JSON.stringify(frame.parent);
      set({
        project: changed ? back : frame.parent,
        past: changed ? [...frame.past, frame.parent].slice(-HISTORY_LIMIT) : frame.past,
        future: changed ? [] : frame.future,
        time: frame.time,
        selectedLayerIds: frame.selectedLayerIds,
        selectedKeyframe: null,
        selectedKeyframes: [],
        gesture: null,
        playing: false,
        pathEdit: null,
        editVertex: null,
        compStack: compStack.slice(0, -1),
      });
      compStack = get().compStack;
      project = get().project;
    } while (all && compStack.length);
  },
  rootProject: () => {
    const { compStack, project } = get();
    let cur = project;
    for (let i = compStack.length - 1; i >= 0; i--) cur = writeBack(compStack[i].parent, cur, compStack[i].compId);
    return cur;
  },
}));

export function frameTime(t: number, project: Project) {
  return snapToFrame(t, project.settings.fps);
}

// handy for e2e tests and debugging
if (typeof window !== 'undefined') (window as unknown as { __editor: typeof useEditor }).__editor = useEditor;
