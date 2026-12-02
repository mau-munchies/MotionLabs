// Jobs de render do MCP (mcp/renderJobs.ts): genérico, sem navegador — a função que renderiza entra como argumento.
import { describe, expect, it, vi } from 'vitest';
import { RENDER_TICKET_TTL_MS, RenderBusyError, getTicket, startOrJoin, waitTicket } from '../../mcp/renderJobs';
import type { RenderResult } from '../../src/node/engine';

const result: RenderResult = { outPath: 'o.mp4', frames: 2, durationSec: 1, width: 2, height: 2, seconds: 0, warnings: [], reused: 0, sourceFrames: 2 };

describe('renderJobs', () => {
  it('mesma chave entra no mesmo job e roda uma vez', async () => {
    let release!: () => void;
    const run = vi.fn((p: (f: number, t: number, s: string) => void) => {
      p(1, 2, 'rendering');
      return new Promise<RenderResult>((r) => (release = () => r(result)));
    });
    const a = startOrJoin('k|o.mp4', 'o.mp4', run);
    const b = startOrJoin('k|o.mp4', 'o.mp4', run);
    expect(a.joined).toBe(false);
    expect(b).toMatchObject({ joined: true });
    expect(b.ticket.id).toBe(a.ticket.id);
    expect(a.ticket.id).toMatch(/^r[0-9a-f]{8}$/);
    expect(run).toHaveBeenCalledTimes(1);
    expect(await waitTicket(a.ticket, 0)).toBe('timeout');
    expect(a.ticket.progress).toEqual({ frame: 1, total: 2, state: 'rendering' });
    release();
    expect(await waitTicket(a.ticket, 5)).toBe('done');
    expect(a.ticket.result).toEqual(result);
    expect(a.ticket.finishedAt).toBeTypeOf('number');
  });

  it('outra versão no mesmo out em curso: RenderBusyError com o ticket em curso', () => {
    const first = startOrJoin('k1|x.mp4', 'x.mp4', () => new Promise(() => {}));
    let caught: unknown;
    try {
      startOrJoin('k2|x.mp4', 'x.mp4', async () => result);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(RenderBusyError);
    expect((caught as RenderBusyError).ticket.id).toBe(first.ticket.id);
  });

  it('terminado: fica por 10 min; a mesma chave (force) começa um ticket novo; erro vai para ticket.error', async () => {
    const a = startOrJoin('k|t.mp4', 't.mp4', async () => result);
    expect(await waitTicket(a.ticket, undefined)).toBe('done');
    const fin = a.ticket.finishedAt!;
    expect(RENDER_TICKET_TTL_MS).toBe(600_000);
    expect(getTicket(a.ticket.id, () => fin + 599_000)).toBe(a.ticket);
    const b = startOrJoin('k|t.mp4', 't.mp4', async () => {
      throw new Error('boom');
    });
    expect(b.joined).toBe(false);
    expect(b.ticket.id).not.toBe(a.ticket.id);
    expect(await waitTicket(b.ticket, undefined)).toBe('done');
    expect((b.ticket.error as Error).message).toBe('boom');
    expect(b.ticket.result).toBeUndefined();
    expect(getTicket(a.ticket.id, () => fin + 601_000)).toBeUndefined();
    expect(getTicket(a.ticket.id)).toBeUndefined();
    expect(getTicket('rinexistente')).toBeUndefined();
  });

  it('onTick: a cada mudança de progresso (máx. 1×/s) e uma última vez no fim', async () => {
    let release!: () => void;
    let report!: (f: number, t: number, s: string) => void;
    const { ticket } = startOrJoin('k|tick.mp4', 'tick.mp4', (p) => {
      report = p;
      return new Promise<RenderResult>((r) => (release = () => r(result)));
    });
    const ticks: string[] = [];
    const waiting = waitTicket(ticket, undefined, (p) => ticks.push(`${p.frame}/${p.total}`));
    report(1, 10, 'rendering');
    report(2, 10, 'rendering');
    await new Promise((r) => setTimeout(r, 1300));
    report(3, 10, 'rendering');
    release();
    expect(await waiting).toBe('done');
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expect(ticks.length).toBeLessThanOrEqual(4);
    expect(ticks[0]).toBe('2/10');
    expect(ticks.at(-1)).toBe('3/10');
  });

  it('já terminado: waitTicket devolve done mesmo com 0 s', async () => {
    const { ticket } = startOrJoin('k|d.mp4', 'd.mp4', async () => result);
    await ticket.done;
    expect(await waitTicket(ticket, 0)).toBe('done');
  });
});
