// The render engine (Playwright + server, Vite in dev) loads only when something renders (wave 3: `motionlabs run`
// of a JSON-only script took ~45 s, most of it importing the engine).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { engineCall, engineState, engineWork, stillTimes } from '../../src/node/engineState';

describe('lazy render engine', () => {
  it('a lazy render counts as engine work from the first moment, while the engine is still being imported (run waits)', async () => {
    let release!: () => void;
    const loading = new Promise<void>((r) => (release = r));
    const call = engineCall(() => loading); // e.g. renderStills() not awaited by the script
    expect(engineWork.inflight).toBe(1); // synchronously, before any await
    release();
    await call;
    expect(engineWork.inflight).toBe(0);
  });

  it('importing motionlabs/node does not load the engine; stopEngine is then a no-op', async () => {
    const node = await import('../../src/node');
    expect(engineState.loaded).toBe(false);
    await node.stopEngine();
    expect(engineState.loaded).toBe(false);
    expect(node.stillTimes).toBe(stillTimes);
    expect(typeof node.renderVideo).toBe('function');
  }, 60_000); // the src/node graph is big: slow to import on a loaded machine

  it('the CLI and the server do not import the engine / Vite at the top', () => {
    const cli = fs.readFileSync(path.resolve('cli/index.ts'), 'utf8');
    expect(cli).not.toMatch(/^import .* from '\.\.\/src\/node\/engine';/m);
    const app = fs.readFileSync(path.resolve('server/app.ts'), 'utf8');
    expect(app).not.toMatch(/^import .* from 'vite';/m);
    expect(app).toMatch(/await import\('vite'\)/);
  });

  it('once loaded, the engine counts its work in the same engineWork the CLI waits on (renders started without await)', async () => {
    const engine = await import('../../src/node/engine');
    expect(engineState.loaded).toBe(true);
    expect(engine.engineWork).toBe(engineWork);
    let release!: () => void;
    const job = engine.trackEngineWork(() => new Promise<void>((r) => (release = r)));
    expect(engineWork.inflight).toBe(1);
    release();
    await job;
    expect(engineWork.inflight).toBe(0);
    expect(engineWork.lastEnded).toBeGreaterThan(0);
  }, 60_000);
});
