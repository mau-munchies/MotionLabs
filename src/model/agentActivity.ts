/**
 * Atividade do agente — o que o Studio mostra ao vivo. Cada chamada de ferramenta do agente grava um `start` e um `end`
 * em `.motionlabs/activity.jsonl` (I/O em `src/node/activity.ts`); aqui ficam só os tipos e o agrupamento em fases,
 * puros (nada de `Date.now()`: tudo vem dos `at` dos eventos).
 */

export type ActivityKind = 'read' | 'write' | 'render' | 'ask';

export interface ActivityTarget {
  sceneId?: string;
  sceneIndex?: number;
  layerId?: string;
  layerName?: string;
  time?: number;
}

export interface ActivityEvent {
  /** ISO 8601 */
  at: string;
  /** id da chamada: o mesmo no start e no end (casa os dois) */
  call: string;
  tool: string;
  kind: ActivityKind;
  phase: 'start' | 'end';
  ok?: boolean;
  ms?: number;
  target?: ActivityTarget;
  /** até 5, só no end de escrita */
  targets?: ActivityTarget[];
  requestIds?: string[];
  summary?: string;
}

/** Chamadas seguidas do mesmo kind, vistas como uma etapa do trabalho. */
export interface ActivityPhase {
  kind: ActivityKind;
  label: string;
  activeLabel: string;
  count: number;
  ms: number;
  startAt: string;
  endAt: string;
  /** alguma chamada da fase ainda não teve `end` */
  open: boolean;
}

export const PHASE_LABEL: Record<ActivityKind, string> = {
  read: 'Olhou o projeto',
  write: 'Escreveu na timeline',
  render: 'Renderizou',
  ask: 'Perguntou a você',
};

export const PHASE_ACTIVE_LABEL: Record<ActivityKind, string> = {
  read: 'Olhando o projeto…',
  write: 'Escrevendo na timeline…',
  render: 'Renderizando…',
  ask: 'Perguntando a você…',
};

/** pausa que separa duas sessões de trabalho do agente */
export const SESSION_GAP_MS = 120_000;
/** sem evento por tanto tempo, o agente conta como parado */
export const IDLE_AFTER_MS = 8_000;
/** um `start` sem `end` deixa de contar como em andamento depois disto */
export const ORPHAN_MS = 30_000;
/** o mesmo para renders (demoram mais) */
export const ORPHAN_RENDER_MS = 900_000;
/** quanto o cursor do agente fica na camada depois do fim da chamada */
export const CURSOR_LINGER_MS = 1_500;

/**
 * Agrupa eventos (em ordem cronológica) em fases: cada `start` abre uma chamada (conta 1) na fase do momento; um `end`
 * fecha a chamada na fase que a abriu (sem abrir fase nova, mesmo com chamadas paralelas intercaladas); um `end` sem
 * `start` conta 1. Fase nova quando o `kind` muda. Com `now`, um `start` sem `end` órfão (mais velho que o limite da
 * chamada, como em `openCalls`) não deixa a fase aberta: o processo do agente morreu e ninguém vai fechá-la.
 */
export function groupPhases(events: ActivityEvent[], now?: number): ActivityPhase[] {
  interface State {
    phase: ActivityPhase;
    first: number;
    last: number;
    pending: Set<string>;
  }
  const states: State[] = [];
  const owner = new Map<string, State>();
  let current: State | undefined;

  const touch = (s: State, e: ActivityEvent, t: number) => {
    if (t >= s.last) {
      s.last = t;
      s.phase.endAt = e.at;
    }
  };

  for (const e of events) {
    const t = Date.parse(e.at);
    const known = owner.get(e.call);
    if (known) {
      if (e.phase === 'end') known.pending.delete(e.call);
      touch(known, e, t);
      continue;
    }
    if (!current || current.phase.kind !== e.kind) {
      const phase: ActivityPhase = { kind: e.kind, label: PHASE_LABEL[e.kind], activeLabel: PHASE_ACTIVE_LABEL[e.kind], count: 0, ms: 0, startAt: e.at, endAt: e.at, open: false };
      current = { phase, first: t, last: t, pending: new Set() };
      states.push(current);
    }
    owner.set(e.call, current);
    current.phase.count++;
    if (e.phase === 'start' && (now === undefined || now - t < orphanLimit(e.kind))) current.pending.add(e.call);
    touch(current, e, t);
  }
  return states.map((s) => ({ ...s.phase, ms: s.last - s.first, open: s.pending.size > 0 }));
}

/** Corta a lista cronológica em sessões: nova sessão quando a pausa entre dois eventos é ≥ `gapMs`. */
export function splitSessions(events: ActivityEvent[], gapMs: number = SESSION_GAP_MS): ActivityEvent[][] {
  const sessions: ActivityEvent[][] = [];
  let prev = 0;
  for (const e of events) {
    const t = Date.parse(e.at);
    if (!sessions.length || t - prev >= gapMs) sessions.push([]);
    sessions[sessions.length - 1].push(e);
    prev = t;
  }
  return sessions;
}

// ---------- Estado do agente (derivado dos eventos; `now` sempre vem de fora) ----------

export type AgentState = 'idle' | 'reading' | 'writing' | 'rendering';

/** Quantos eventos o Studio guarda em memória. */
export const ACTIVITY_MEMORY = 500;

const ageOf = (e: ActivityEvent, now: number): number => now - Date.parse(e.at);
const orphanLimit = (kind: ActivityKind): number => (kind === 'render' ? ORPHAN_RENDER_MS : ORPHAN_MS);

/** Estado que cada `kind` produz; pergunta ao humano conta como leitura. */
const STATE_OF: Record<ActivityKind, Exclude<AgentState, 'idle'>> = { read: 'reading', ask: 'reading', render: 'rendering', write: 'writing' };
const STRENGTH: Record<AgentState, number> = { idle: 0, reading: 1, rendering: 2, writing: 3 };

/**
 * Chamadas em andamento: `start` sem `end` (o end pode vir antes na lista), com idade menor que 30 s (15 min se `render`) —
 * passado disso a chamada é tratada como órfã (o processo do agente morreu). Um `end` sem `start` (project_create) nunca abre nada.
 */
export function openCalls(events: ActivityEvent[], now: number): ActivityEvent[] {
  const ended = new Set<string>();
  for (const e of events) if (e.phase === 'end') ended.add(e.call);
  return events.filter((e) => e.phase === 'start' && !ended.has(e.call) && ageOf(e, now) < orphanLimit(e.kind));
}

/** O evento mais novo (empate: o que vem depois na lista) que passa em `keep`. */
function newest(events: ActivityEvent[], keep: (e: ActivityEvent) => boolean = () => true): ActivityEvent | null {
  let best: ActivityEvent | null = null;
  let bestAt = -Infinity;
  for (const e of events) {
    if (!keep(e)) continue;
    const t = Date.parse(e.at);
    if (t >= bestAt) {
      best = e;
      bestAt = t;
    }
  }
  return best;
}

export function deriveAgentState(events: ActivityEvent[], now: number): { state: AgentState; target: ActivityTarget | null; lastAt: number | null; sessionOpen: boolean } {
  const last = newest(events);
  const lastAt = last ? Date.parse(last.at) : null;
  let state: AgentState = 'idle';
  for (const e of openCalls(events, now)) if (STRENGTH[STATE_OF[e.kind]] > STRENGTH[state]) state = STATE_OF[e.kind];
  if (state === 'idle' && last && ageOf(last, now) < IDLE_AFTER_MS) state = STATE_OF[last.kind];
  return {
    state,
    target: newest(events, (e) => !!e.target)?.target ?? null,
    lastAt,
    sessionOpen: lastAt !== null && now - lastAt < SESSION_GAP_MS,
  };
}

/**
 * Onde o cursor do agente aparece: a camada do evento mais novo com `target.layerId`, enquanto a chamada dele está aberta
 * ou até 1,5 s depois do `end`; senão `null`.
 */
export function cursorTarget(events: ActivityEvent[], now: number): ActivityTarget | null {
  const e = newest(events, (x) => !!x.target?.layerId);
  if (!e) return null;
  const end = newest(events, (x) => x.phase === 'end' && x.call === e.call);
  const visible = end ? ageOf(end, now) <= CURSOR_LINGER_MS : ageOf(e, now) < orphanLimit(e.kind);
  return visible ? e.target! : null;
}

/**
 * A fase conta como em andamento (spinner) só se o agente está ocupado e a última chamada dela não é órfã: `open` vindo
 * de fora (o servidor agrupa sem `now`) pode ser um `start` velho que ninguém fechou.
 */
export function isPhaseOpen(phase: ActivityPhase, now: number, agentBusy: boolean): boolean {
  return phase.open && agentBusy && now - Date.parse(phase.endAt) < orphanLimit(phase.kind);
}

/** Junta lotes sem repetir (call + phase; fica o que já estava), em ordem de `at`, só os últimos `ACTIVITY_MEMORY`. */
export function mergeEvents(a: ActivityEvent[], b: ActivityEvent[]): ActivityEvent[] {
  const seen = new Set<string>();
  const out: ActivityEvent[] = [];
  for (const e of [...a, ...b]) {
    const key = `${e.call}\u0000${e.phase}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  out.sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  return out.length > ACTIVITY_MEMORY ? out.slice(-ACTIVITY_MEMORY) : out;
}
