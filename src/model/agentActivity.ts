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
 * Agrupa eventos (em ordem cronológica) em fases: cada `start` abre uma chamada (conta 1); um `end` de uma chamada já
 * aberta só a fecha; um `end` sem `start` conta 1. Fase nova quando o `kind` muda.
 */
export function groupPhases(events: ActivityEvent[]): ActivityPhase[] {
  const phases: ActivityPhase[] = [];
  const seen = new Set<string>();
  let pending = new Set<string>();
  let current: ActivityPhase | undefined;
  let firstMs = 0;
  let lastMs = 0;

  const close = () => {
    if (!current) return;
    current.ms = lastMs - firstMs;
    current.open = pending.size > 0;
  };

  for (const e of events) {
    const t = Date.parse(e.at);
    if (!current || current.kind !== e.kind) {
      close();
      current = { kind: e.kind, label: PHASE_LABEL[e.kind], activeLabel: PHASE_ACTIVE_LABEL[e.kind], count: 0, ms: 0, startAt: e.at, endAt: e.at, open: false };
      phases.push(current);
      pending = new Set();
      firstMs = t;
    }
    lastMs = t;
    current.endAt = e.at;
    if (e.phase === 'start') {
      if (!seen.has(e.call)) current.count++;
      seen.add(e.call);
      pending.add(e.call);
    } else {
      if (!seen.has(e.call)) {
        current.count++;
        seen.add(e.call);
      }
      pending.delete(e.call);
    }
  }
  close();
  return phases;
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
