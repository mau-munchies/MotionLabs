// O que o agente está fazendo, para o Studio mostrar: os eventos de `.motionlabs/activity.jsonl` (histórico por
// GET /api/activity, ao vivo pelo /api/watch) viram estado ocupado/parado, fases da sessão, cursor e "chegando".
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import {
  cursorTarget,
  deriveAgentState,
  groupPhases,
  mergeEvents,
  SESSION_GAP_MS,
  splitSessions,
  type ActivityEvent,
  type ActivityPhase,
  type ActivityTarget,
  type AgentState,
} from '../model/agentActivity';
import type { Project } from '../model/schema';
import { useEditor } from '../state/store';
import { api } from './api';

/** Quanto tempo o destaque "chegando" fica na camada que o agente acabou de gravar. */
export const ARRIVING_MS = 1_500;
/** Um `end` de escrita que chega até isto depois de `markArriving` soma os alvos dele ao mesmo destaque. */
const ARRIVING_JOIN_MS = 1_000;
/** `markArriving` só vale para uma escrita desta idade: uma gravação sem atividade (CLI) não acende a camada que o agente tocou há horas. */
export const ARRIVING_FRESH_MS = 10_000;
const NO_IDS: string[] = [];

interface ActivityState {
  dir: string | null;
  events: ActivityEvent[];
  agentState: AgentState;
  target: ActivityTarget | null;
  lastAt: number | null;
  phases: ActivityPhase[];
  sessionOpen: boolean;
  cursor: ActivityTarget | null;
  arriving: { ids: string[]; until: number };
  ingest(events: ActivityEvent[], now?: number): void;
  recompute(now?: number): void;
  reset(dir: string | null): void;
  markArriving(now?: number): void;
}

const EMPTY_ARRIVING = { ids: NO_IDS, until: 0 };
const EMPTY_DERIVED: Derived = { agentState: 'idle', target: null, lastAt: null, phases: [], sessionOpen: false, cursor: null };
let lastMarkAt = -Infinity;

/** Layer do projeto a que o alvo se refere: por id; senão por nome (primeiro na cena indicada, depois em qualquer uma). */
export function resolveLayerId(project: Project, t: ActivityTarget | null): string | null {
  if (!t) return null;
  const layers = project.scenes.flatMap((s) => s.layers);
  if (t.layerId && layers.some((l) => l.id === t.layerId)) return t.layerId;
  if (!t.layerName) return null;
  const hinted = t.sceneId ? project.scenes.find((s) => s.id === t.sceneId) : t.sceneIndex !== undefined ? project.scenes[t.sceneIndex] : undefined;
  return (hinted?.layers.find((l) => l.name === t.layerName) ?? layers.find((l) => l.name === t.layerName))?.id ?? null;
}

const resolveAll = (ts: ActivityTarget[]): string[] => {
  const project = useEditor.getState().project;
  return [...new Set(ts.map((t) => resolveLayerId(project, t)).filter((id): id is string => id !== null))];
};
const writeTargets = (e: ActivityEvent): ActivityTarget[] => (e.targets?.length ? e.targets : e.target ? [e.target] : []);

type Derived = Pick<ActivityState, 'agentState' | 'target' | 'lastAt' | 'phases' | 'sessionOpen' | 'cursor'>;

function derive(events: ActivityEvent[], now: number): Derived {
  const d = deriveAgentState(events, now);
  const session = d.sessionOpen ? splitSessions(events, SESSION_GAP_MS).at(-1) ?? [] : [];
  return { agentState: d.state, target: d.target, lastAt: d.lastAt, sessionOpen: d.sessionOpen, phases: groupPhases(session, now), cursor: cursorTarget(events, now) };
}

/** Liga a trava do editor enquanto o agente grava; o "Destravar" do humano vale até a sessão fechar. */
function syncLock(d: Derived, wasOpen: boolean): void {
  const ed = useEditor.getState();
  const want = d.agentState === 'writing' ? 'agent' : null;
  if (ed.lockedBy !== want) ed.setAgentLock(want);
  if (wasOpen && !d.sessionOpen) ed.resetUnlock();
}

/** O tique de 1 s chama isto sem nada novo na maior parte das vezes: só grava (e re-renderiza) se algo mudou. */
const sameDerived = (a: Derived, b: Derived): boolean =>
  a.agentState === b.agentState && a.lastAt === b.lastAt && a.sessionOpen === b.sessionOpen && JSON.stringify([a.target, a.cursor, a.phases]) === JSON.stringify([b.target, b.cursor, b.phases]);

export const useAgentActivity = create<ActivityState>((set, get) => ({
  dir: null,
  events: [],
  agentState: 'idle',
  target: null,
  lastAt: null,
  phases: [],
  sessionOpen: false,
  cursor: null,
  arriving: EMPTY_ARRIVING,

  ingest(incoming, now = Date.now()) {
    if (!incoming.length) return;
    const events = mergeEvents(get().events, incoming);
    const d = derive(events, now);
    syncLock(d, get().sessionOpen);
    const patch: Partial<ActivityState> = { events, ...d };
    if (now - lastMarkAt <= ARRIVING_JOIN_MS) {
      const ids = resolveAll(incoming.filter((e) => e.kind === 'write' && e.phase === 'end').flatMap(writeTargets));
      const { arriving } = get();
      if (ids.some((id) => !arriving.ids.includes(id))) patch.arriving = { ids: [...new Set([...arriving.ids, ...ids])], until: arriving.until };
    }
    set(patch);
  },

  recompute(now = Date.now()) {
    const d = derive(get().events, now);
    if (sameDerived(d, get())) return;
    syncLock(d, get().sessionOpen);
    set(d);
  },

  reset(dir) {
    lastMarkAt = -Infinity;
    syncLock({ ...EMPTY_DERIVED }, get().sessionOpen);
    set({ dir, events: [], agentState: 'idle', target: null, lastAt: null, phases: [], sessionOpen: false, cursor: null, arriving: EMPTY_ARRIVING });
  },

  markArriving(now = Date.now()) {
    const write = [...get().events].reverse().find((e) => e.kind === 'write');
    if (write && Date.parse(write.at) < now - ARRIVING_FRESH_MS) return;
    lastMarkAt = now;
    set({ arriving: { ids: write ? resolveAll(writeTargets(write)) : NO_IDS, until: now + ARRIVING_MS } });
  },
}));

/** Liga o feed ao projeto salvo aberto: zera ao trocar de pasta, recupera os últimos 120 s e recalcula a cada 1 s. */
export function useAgentActivityFeed(savedDir: string | null): void {
  useEffect(() => {
    const store = useAgentActivity.getState();
    store.reset(savedDir);
    if (!savedDir) return;
    let live = true;
    api
      .activity(savedDir, Date.now() - SESSION_GAP_MS)
      .then((r) => {
        if (live) useAgentActivity.getState().ingest(r.events);
      })
      .catch(() => {
        /* sem histórico: o que chegar pelo vigia basta */
      });
    const tick = setInterval(() => useAgentActivity.getState().recompute(), 1_000);
    return () => {
      live = false;
      clearInterval(tick);
    };
  }, [savedDir]);
}

/** Ids das camadas com "chegando" ainda válido; re-renderiza quando o prazo termina. */
export function useArrivingIds(): string[] {
  const arriving = useAgentActivity((s) => s.arriving);
  const [, bump] = useState(0);
  useEffect(() => {
    const left = arriving.until - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => bump((n) => n + 1), left + 5);
    return () => clearTimeout(t);
  }, [arriving]);
  return arriving.until > Date.now() ? arriving.ids : NO_IDS;
}
