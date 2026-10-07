import { describe, expect, it } from 'vitest';
import { BUILTIN_PROCEDURALS } from '../../src/procedural/library';
import { bufferSize, hash01 } from '../../src/procedural/library/pixels';
import { makeApi, resolveParams } from '../../src/procedural/runtime';
import { checkDeterminism, recordingCtx } from '../../src/procedural/testing';

const NAMES = ['texture.grain', 'light.leaks', 'fx.glitch', 'texture.paper', 'texture.halftone-overlay', 'bg.gradient-noise'];

function draw(name: string, t: number, params: Record<string, unknown> = {}, size = 300) {
  const mod = BUILTIN_PROCEDURALS[name];
  const api = makeApi({ t, duration: 6, fps: 30, w: size, h: size, seed: 3, params: resolveParams(mod.params, params) });
  const { ctx, log } = recordingCtx();
  mod.draw!(ctx, api);
  return log.join('\n');
}

describe('finishing procedurals', () => {
  it('are registered, documented as finishing layers and deterministic', () => {
    for (const n of NAMES) {
      const mod = BUILTIN_PROCEDURALS[n];
      expect(mod, n).toBeTruthy();
      expect(mod.description, n).toMatch(n === 'bg.gradient-noise' ? /fundo/ : /acabamento por cima de tudo/);
      expect(checkDeterminism(mod, { w: 400, h: 400, duration: 4 }), n).toMatchObject({ ok: true });
    }
  }, 60_000);

  it('grain: same pattern within one grain frame, a new one on the next (24 changes/s)', () => {
    expect(draw('texture.grain', 0.01)).toBe(draw('texture.grain', 0.03)); // both grain frame 0
    expect(draw('texture.grain', 0.01)).not.toBe(draw('texture.grain', 0.05)); // frame 1
    expect(draw('texture.grain', 0.01, { fps: 2 })).toBe(draw('texture.grain', 0.4, { fps: 2 }));
  });

  it('glitch: nothing between hits; explicit times win over "every"', () => {
    const quiet = draw('fx.glitch', 0.1); // first hit at 0.4 s
    expect(quiet).not.toMatch(/fillRect/);
    expect(draw('fx.glitch', 0.45)).toMatch(/fillRect/);
    expect(draw('fx.glitch', 2.05)).toMatch(/fillRect/); // 0.4 + 1.6
    expect(draw('fx.glitch', 0.45, { times: [3] })).not.toMatch(/fillRect/);
    expect(draw('fx.glitch', 3.1, { times: [3] })).toMatch(/fillRect/);
    expect(draw('fx.glitch', 3.1, { times: [], every: 0 })).not.toMatch(/fillRect/);
  });

  it('static textures do not change over time; the gradient only moves with drift', () => {
    for (const n of ['texture.paper', 'texture.halftone-overlay', 'bg.gradient-noise']) expect(draw(n, 0), n).toBe(draw(n, 5));
    expect(draw('bg.gradient-noise', 0, { drift: 10 })).not.toBe(draw('bg.gradient-noise', 2, { drift: 10 }));
  });

  it('light leaks: one soft radial gradient per blob, added with "lighter"', () => {
    const log = draw('light.leaks', 1, { count: 4 });
    expect(log.match(/^createRadialGradient\(/gm)).toHaveLength(4);
    expect(log).toContain('globalCompositeOperation=lighter');
  });

  it('pixel helpers: hash in [0, 1) and stable; buffers capped for huge layers', () => {
    for (let i = 0; i < 200; i++) {
      const v = hash01(i, i * 3, 7, 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(hash01(i, i * 3, 7, 1)).toBe(v);
    }
    const { bw, bh } = bufferSize(8000, 8000, 1);
    expect(bw * bh).toBeLessThanOrEqual(1_400_000);
  });
});
