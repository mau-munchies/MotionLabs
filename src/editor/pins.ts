// Pinos dos pedidos enviados ao agente: abertos ficam até o agente fechar; ao fechar (feito/recusado) ficam 3 s com o
// novo estilo, para a pessoa ver o resultado — só se o Studio viu a virada (quem já chega fechado não reaparece).
import type { AgentRequest } from '../node/requests';
import { isOpen } from './agentRequests';

export type PinStatus = 'rascunho' | 'pendente' | 'em_andamento' | 'feito' | 'recusado';
/** Quanto tempo um pino feito/recusado fica no quadro depois que o Studio viu o pedido fechar. */
export const PIN_SETTLED_MS = 3_000;

/** Anota o instante em que o Studio VIU um pedido aberto virar feito/recusado (quem já chega fechado não entra). */
export function trackSettled(prev: AgentRequest[], next: AgentRequest[], settled: Map<string, number>, now: number): Map<string, number> {
  const out = new Map<string, number>();
  const wasOpen = new Set(prev.filter(isOpen).map((r) => r.id));
  for (const r of next) {
    if (isOpen(r)) continue; // reaberto: a contagem recomeça quando fechar de novo
    const at = settled.get(r.id);
    if (at !== undefined) out.set(r.id, at);
    else if (wasOpen.has(r.id)) out.set(r.id, now);
  }
  return out;
}

/** Pedidos com pino no quadro: abertos sempre; feito/recusado só até `settled + 3000`. */
export function visiblePins(sent: AgentRequest[], settled: Map<string, number>, now: number): { r: AgentRequest; status: PinStatus }[] {
  return sent
    .filter((r) => isOpen(r) || (settled.get(r.id) ?? -Infinity) + PIN_SETTLED_MS > now)
    .map((r) => ({ r, status: r.status }));
}

/** Próximo instante em que um pino fechado vence (para um timer re-renderizar), ou null. */
export function nextPinExpiry(sent: AgentRequest[], settled: Map<string, number>, now: number): number | null {
  let next: number | null = null;
  for (const r of sent) {
    const at = settled.get(r.id);
    if (at === undefined || isOpen(r)) continue;
    const end = at + PIN_SETTLED_MS;
    if (end > now && (next === null || end < next)) next = end;
  }
  return next;
}
