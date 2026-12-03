import { describe, expect, it } from 'vitest';
import { overlayLabel } from '../../server/requests';

describe('faixa do PNG do pedido (server/requests.ts)', () => {
  it('trecho: "1,0–2,0 s"; vão: "Vão · 0,0–1,0 s"', () => {
    expect(overlayLabel({ kind: 'range', from: 1, to: 2 })).toBe('1,0–2,0 s');
    expect(overlayLabel({ kind: 'range', from: 6.6, to: 8.2 })).toBe('6,6–8,2 s');
    expect(overlayLabel({ kind: 'gap', from: 0, to: 1 })).toBe('Vão · 0,0–1,0 s');
  });

  it('sem faixa quando o tipo não é de intervalo ou faltam os tempos', () => {
    expect(overlayLabel({ kind: 'layer', from: 1, to: 2 })).toBeUndefined();
    expect(overlayLabel({ kind: 'point' })).toBeUndefined();
    expect(overlayLabel({ kind: 'range', from: 1 })).toBeUndefined();
    expect(overlayLabel({ kind: 'gap', to: 1 })).toBeUndefined();
  });
});
