// Jobs de render do MCP: o render roda em segundo plano e a chamada espera só o que o agente pediu (wait_seconds).
// Genérico de propósito: recebe a função que renderiza, então o teste dispensa navegador. O estado vive no processo
// do servidor MCP — se ele reiniciar, o job some e render_video (idempotente) responde pelo meta gravado no projeto.
import crypto from 'node:crypto';
import path from 'node:path';
import type { RenderResult } from '../src/node/engine';

/** quanto tempo um job terminado continua consultável */
export const RENDER_TICKET_TTL_MS = 600_000;

export interface RenderProgress {
  frame: number;
  total: number;
  state: string;
}

export interface RenderTicket {
  id: string;
  /** o que torna dois pedidos "o mesmo render" (impressão digital + saída) */
  key: string;
  out: string;
  startedAt: number;
  progress: RenderProgress;
  /** resolve quando o render termina (com sucesso ou não — nunca rejeita) */
  done: Promise<void>;
  result?: RenderResult;
  error?: unknown;
  finishedAt?: number;
  /** o que quem iniciou quer lembrar para os textos de quem consulta depois (formato, check…) */
  info?: unknown;
  /** a linha do video_check já calculada para este job (render_wait depois do fim não roda o ffmpeg de novo) */
  checkLine?: string;
}

export class RenderBusyError extends Error {
  constructor(public ticket: RenderTicket) {
    super(`já há um render em curso para ${ticket.out} (job ${ticket.id})`);
    this.name = 'RenderBusyError';
  }
}

const tickets = new Map<string, RenderTicket>();
const outKey = (out: string) => (process.platform === 'win32' ? path.resolve(out).toLowerCase() : path.resolve(out));

function purge(now: () => number) {
  for (const [id, t] of tickets) if (t.finishedAt !== undefined && now() - t.finishedAt > RENDER_TICKET_TTL_MS) tickets.delete(id);
}

/**
 * Entra no job em curso da mesma `key` (`joined: true`) ou começa um novo. Outro job em curso no mesmo `out` com outra
 * `key` lança RenderBusyError. Job terminado nunca é reaproveitado aqui: quem chega depois decide pelo meta do projeto.
 */
export function startOrJoin(
  key: string,
  out: string,
  run: (onProgress: (frame: number, total: number, state: string) => void) => Promise<RenderResult>,
  now: () => number = Date.now,
): { ticket: RenderTicket; joined: boolean } {
  purge(now);
  const target = outKey(out);
  for (const t of tickets.values()) {
    if (t.finishedAt !== undefined) continue;
    if (t.key === key) return { ticket: t, joined: true };
    if (outKey(t.out) === target) throw new RenderBusyError(t);
  }
  const ticket: RenderTicket = {
    id: `r${crypto.randomBytes(4).toString('hex')}`,
    key,
    out,
    startedAt: now(),
    progress: { frame: 0, total: 0, state: 'starting' },
    done: Promise.resolve(),
  };
  tickets.set(ticket.id, ticket);
  ticket.done = (async () => {
    try {
      ticket.result = await run((frame, total, state) => {
        ticket.progress = { frame, total, state };
      });
    } catch (e) {
      ticket.error = e;
    } finally {
      ticket.finishedAt = now();
    }
  })();
  return { ticket, joined: false };
}

/** O job em curso desta chave, se houver (quem decide "já está atualizado" não pode ignorá-lo). */
export function runningTicket(key: string): RenderTicket | undefined {
  for (const t of tickets.values()) if (t.finishedAt === undefined && t.key === key) return t;
  return undefined;
}

export function getTicket(id: string, now: () => number = Date.now): RenderTicket | undefined {
  purge(now);
  return tickets.get(id);
}

/**
 * Espera o job terminar ou `seconds` passarem (`undefined` = espera tudo). `onTick` recebe o progresso a cada mudança
 * (no máximo 1×/s) e uma última vez quando o job termina.
 */
export async function waitTicket(
  t: RenderTicket,
  seconds: number | undefined,
  onTick?: (p: RenderProgress) => void,
): Promise<'done' | 'timeout'> {
  const sig = () => `${t.progress.frame}/${t.progress.total}/${t.progress.state}`;
  let lastSig = '';
  let lastAt = 0;
  const tick = () => {
    lastSig = sig();
    lastAt = Date.now();
    try {
      onTick?.({ ...t.progress });
    } catch {
      /* a notificação é só informativa */
    }
  };
  if (t.finishedAt !== undefined) {
    tick();
    return 'done';
  }
  const poll = onTick ? setInterval(() => void (sig() !== lastSig && Date.now() - lastAt >= 1000 && tick()), 250) : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const outcome = await Promise.race([
      t.done.then(() => 'done' as const),
      seconds === undefined ? new Promise<never>(() => {}) : new Promise<'timeout'>((r) => (timer = setTimeout(() => r('timeout'), seconds * 1000))),
    ]);
    if (outcome === 'done') tick();
    return outcome;
  } finally {
    if (poll) clearInterval(poll);
    if (timer) clearTimeout(timer);
  }
}
