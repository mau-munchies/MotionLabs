import { describe, expect, it } from 'vitest';
import { PIN_SETTLED_MS, trackSettled, visiblePins } from '../../src/editor/pins';
import type { AgentRequest, RequestStatus } from '../../src/node/requests';

const req = (id: string, status: RequestStatus): AgentRequest => ({ id, kind: 'point', text: 't', time: 0, points: [[0.5, 0.5]], status, createdAt: '2026-01-01T00:00:00.000Z' });

describe('pinos por estado', () => {
  it('aberto aparece; feito que o Studio viu virar aparece por 3 s', () => {
    const open = req('a', 'em_andamento'); const done = req('a', 'feito');
    const settled = trackSettled([open], [done], new Map(), 1_000);
    expect(PIN_SETTLED_MS).toBe(3_000);
    expect(visiblePins([done], settled, 3_999).map((p) => p.status)).toEqual(['feito']);
    expect(visiblePins([done], settled, 4_001)).toEqual([]);
  });
  it('pedido que já chegou fechado não aparece', () => {
    const settled = trackSettled([], [req('b', 'recusado')], new Map(), 1_000);
    expect(visiblePins([req('b', 'recusado')], settled, 1_001)).toEqual([]);
  });
  it('pendente e em_andamento sempre', () => {
    expect(visiblePins([req('a', 'pendente'), req('b', 'em_andamento')], new Map(), 0).map((p) => p.status)).toEqual(['pendente', 'em_andamento']);
  });
  it('recusado que o Studio viu virar aparece por 3 s e o instante não é reescrito', () => {
    const settled = trackSettled([req('c', 'pendente')], [req('c', 'recusado')], new Map(), 500);
    expect(trackSettled([req('c', 'recusado')], [req('c', 'recusado')], settled, 2_000).get('c')).toBe(500);
    expect(visiblePins([req('c', 'recusado')], settled, 3_400).map((p) => p.status)).toEqual(['recusado']);
  });
});
