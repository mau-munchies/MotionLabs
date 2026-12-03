// runAgentAction: uma ação por vez — o segundo clique de um duplo clique não manda um segundo pedido.
import { describe, expect, it, vi } from 'vitest';
import { runAgentAction, isAgentActionBusy, type ActionResult } from '../../src/editor/agentRoundActions';

const refused: ActionResult = { ok: false, kind: 'conflict', reason: 'x', hint: 'y' };

describe('runAgentAction', () => {
  it('ignora uma segunda chamada enquanto a primeira roda e libera depois', async () => {
    let release!: (r: ActionResult) => void;
    const first = vi.fn(() => new Promise<ActionResult>((res) => { release = res; }));
    const second = vi.fn(async () => refused);
    const a = runAgentAction(first, { onConflict: async () => true });
    expect(isAgentActionBusy()).toBe(true);
    expect(await runAgentAction(second)).toBe(false);
    expect(second).not.toHaveBeenCalled();
    release(refused);
    expect(await a).toBe(true);
    expect(isAgentActionBusy()).toBe(false);
    const third = vi.fn(async () => refused);
    await runAgentAction(third, { onConflict: async () => false });
    expect(third).toHaveBeenCalledTimes(1);
  });
  it('libera mesmo quando a ação lança', async () => {
    expect(await runAgentAction(async () => { throw new Error('boom'); })).toBe(false);
    expect(isAgentActionBusy()).toBe(false);
  });
});
