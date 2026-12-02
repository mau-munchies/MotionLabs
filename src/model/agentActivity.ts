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
 * `start` conta 1. Fase nova quando o `kind` muda.
 */
export function groupPhases(events: ActivityEvent[]): ActivityPhase[] {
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
    if (e.phase === 'start') current.pending.add(e.call);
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
