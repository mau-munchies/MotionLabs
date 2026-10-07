import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createProject, readProject, validateProject } from '../../src/node/io';
import { addProcedural, codeProblem, listProcedurals, paramProblems, proceduralLayer, testProcedural } from '../../src/node/procedural';
import { project, scene } from '../../src/sdk';

// several tests start the isolated runner (a child process): give them room when the machine is loaded
vi.setConfig({ testTimeout: 60_000 });
// the on-disk cache of isolated checks goes to a fresh folder: these tests never depend on earlier runs
const PROC_CACHE = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-proc-cache-'));
process.env.MOTIONLABS_PROC_CACHE = PROC_CACHE;

const ORBIT = `defineProcedural({
  params: { count: { type: 'number', default: 12, min: 3, max: 100 }, color: { type: 'color', default: '#F2C14E' } },
  draw(ctx, a) {
    for (let i = 0; i < a.params.count; i++) {
      const ang = a.rand(i) * a.TAU + a.t;
      ctx.fillStyle = a.params.color;
      ctx.beginPath(); ctx.arc(a.w / 2 + Math.cos(ang) * 200, a.h / 2 + Math.sin(ang) * 200, 8, 0, a.TAU); ctx.fill();
    }
  },
})`;
const STATEFUL = `(() => { let n = 0; return defineProcedural({ draw(ctx) { n++; ctx.fillRect(n, 0, 1, 1); } }); })()`;
const RANDOM = `defineProcedural({ draw(ctx) { ctx.fillRect(Math.random(), 0, 1, 1); } })`;

const tmpDir = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-proc-')), 'p.motion');

describe('procedurals: listing and checks', () => {
  it('lists built-ins and the project ones (a project procedural overrides a built-in of the same name)', () => {
    const all = listProcedurals();
    expect(all.some((p) => p.name === 'particles.burst' && p.source === 'builtin' && p.kind === 'draw')).toBe(true);
    const mine = listProcedurals({ procedurals: [{ name: 'particles.burst', params: {}, code: ORBIT }, { name: 'meu.orbita', params: {}, code: ORBIT }] });
    expect(mine.filter((p) => p.name === 'particles.burst')).toEqual([expect.objectContaining({ source: 'project' })]);
    expect(mine[1]).toMatchObject({ name: 'meu.orbita', source: 'project', kind: 'draw' });
  });

  it('paramProblems: unknown names, types, ranges, enums, lists', () => {
    const spec = {
      n: { type: 'number' as const, default: 1, min: 0, max: 10 }, c: { type: 'color' as const, default: '#fff' },
      e: { type: 'enum' as const, default: 'a', options: ['a', 'b'] }, b: { type: 'boolean' as const, default: true },
      ns: { type: 'numbers' as const, default: [1] }, cs: { type: 'colors' as const, default: ['#000'] },
    };
    expect(paramProblems(spec, { n: 5, c: '#00ff00', e: 'b', b: false, ns: [1, 2], cs: ['#123'] })).toEqual([]);
    const bad = paramProblems(spec, { n: 50, c: 'azul', e: 'z', b: 'sim', ns: [1, 'x'], cs: ['red'], zz: 1 });
    expect(bad.map((p) => p.name)).toEqual(['n', 'c', 'e', 'b', 'ns', 'cs', 'zz']);
    expect(bad[0].message).toMatch(/fora da faixa 0–10/);
    expect(bad[6].message).toMatch(/desconhecido/);
  });

  it('codeProblem: syntax errors, wrong shape, state kept between frames, Math.random', () => {
    expect(codeProblem({ code: ORBIT, params: {} })).toBeNull();
    expect(codeProblem({ code: 'defineProcedural({ draw(ctx { } })', params: {} })).toMatch(/procedural inválido/);
    expect(codeProblem({ code: '({ nada: 1 })', params: {} })).toMatch(/draw\(ctx, api\)/);
    expect(codeProblem({ code: STATEFUL, params: {} })).toMatch(/não é determinístico.*estado guardado/);
    expect(codeProblem({ code: RANDOM, params: {} })).toMatch(/Math\.random não é permitido/);
  }, 60_000); // each check starts an isolated process
});

describe('validateProject: procedural layers and project procedurals', () => {
  const build = (o: { procedurals?: unknown[]; fn?: string; params?: Record<string, unknown> }) => {
    const p = project({ name: 'v', aspect: '9:16', scenes: [scene('a', 2, [])] }) as unknown as Record<string, unknown> & { scenes: { layers: unknown[] }[] };
    p.procedurals = o.procedurals ?? [];
    p.scenes[0].layers.push(proceduralLayer(o.fn ?? 'particles.burst', { width: 500, height: 500, x: 540, y: 960, duration: 2, params: o.params }));
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    return r.ok ? [] : r.issues;
  };

  it('accepts built-ins and project procedurals with matching params', () => {
    expect(build({ params: { count: 50 } })).toEqual([]);
    expect(build({ fn: 'meu.orbita', procedurals: [{ name: 'meu.orbita', params: {}, code: ORBIT }], params: { count: 20, color: '#ffffff' } })).toEqual([]);
  });

  it('reports unknown fn, bad params (code-declared spec included), bad code and duplicates', () => {
    expect(build({ fn: 'nada' })[0]).toMatchObject({ path: 'scenes[0].layers[0].props.fn', message: expect.stringMatching(/procedural inexistente: nada \(existem: .*particles\.burst/) });
    expect(build({ fn: 'meu.orbita', procedurals: [{ name: 'meu.orbita', params: {}, code: ORBIT }], params: { count: 500 } })).toEqual([
      { path: 'scenes[0].layers[0].props.params.count', message: 'fora da faixa 3–100: 500' },
    ]);
    const bad = build({ fn: 'x', procedurals: [{ name: 'x', params: {}, code: STATEFUL }, { name: 'x', params: {}, code: ORBIT }] });
    expect(bad).toEqual(expect.arrayContaining([
      { path: 'procedurals[0].code', message: expect.stringMatching(/x: não é determinístico/) },
      { path: 'procedurals[1].name', message: 'procedural duplicado: x' },
    ]));
  });
});

describe('procedurals: test and add', () => {
  it('testProcedural reports determinism for code and names, and rejects bad params', async () => {
    expect((await testProcedural({ code: ORBIT, name: 'orbita' })).report).toMatchObject({ ok: true });
    expect((await testProcedural({ name: 'chart.bars' })).report.ok).toBe(true);
    expect((await testProcedural({ code: STATEFUL })).report).toMatchObject({ ok: false, problem: expect.stringMatching(/estado guardado/) });
    await expect(testProcedural({ code: ORBIT, params: { count: 'x' } })).rejects.toThrow(/count: esperado número/);
    await expect(testProcedural({ name: 'nada' })).rejects.toThrow(/inexistente/);
  });

  it('addProcedural saves the procedural, places a layer, refuses duplicates and broken code (nothing written)', () => {
    const dir = tmpDir();
    createProject(dir, { aspect: '9:16', duration: 2 });
    const r = addProcedural(dir, { name: 'meu.orbita', code: ORBIT, description: 'órbitas' }, { place: { params: { count: 30 }, seed: 4 } });
    expect(r.layer).toMatchObject({ type: 'procedural', props: { fn: 'meu.orbita', width: 1080, height: 1920, params: { count: 30 }, seed: 4 } });
    const saved = readProject(dir);
    expect(saved.procedurals).toEqual([expect.objectContaining({ name: 'meu.orbita', description: 'órbitas' })]);
    expect(() => addProcedural(dir, { name: 'meu.orbita', code: ORBIT })).toThrow(/já existe/);
    expect(() => addProcedural(dir, { name: 'ruim', code: RANDOM })).toThrow(/Math\.random/);
    expect(readProject(dir).procedurals).toHaveLength(1);
    addProcedural(dir, { name: 'meu.orbita', code: ORBIT.replace('#F2C14E', '#FF5A36') }, { replace: true });
    expect(readProject(dir).procedurals[0].code).toContain('#FF5A36');
  });
});

describe('QA batch 2 (P3-9, P3-10)', () => {
  it('names the failure: execution error, invalid output and real non-determinism are told apart', () => {
    expect(codeProblem({ code: `defineProcedural({ draw() { throw new Error('boom no frame') } })`, params: {} })).toBe('erro ao executar: boom no frame');
    expect(codeProblem({ code: RANDOM, params: {} })).toMatch(/^erro ao executar: Math\.random/);
    expect(codeProblem({ code: STATEFUL, params: {} })).toMatch(/^não é determinístico: resultado diferente/);
    expect(codeProblem({ code: `defineProcedural({ generate() { return 5 } })`, params: {} })).toMatch(/^erro ao executar:/);
  });

  it('a project procedural or component cannot take a built-in name', () => {
    const p = project({ name: 's', aspect: '9:16', scenes: [scene('a', 1, [])] }) as unknown as Record<string, unknown>;
    p.procedurals = [{ name: 'particles.burst', params: {}, code: ORBIT }];
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok ? [] : r.issues).toEqual([{ path: 'procedurals[0].name', message: 'o nome particles.burst já é um procedural da biblioteca; use outro nome' }]);
  });
});

describe('P1-6: project code runs isolated, with time and memory limits', () => {
  it('an infinite loop that escapes the per-frame guard fails as "demorou demais" (the test process survives)', () => {
    const p = codeProblem({ code: `defineProcedural({ draw() { ({}).constructor.constructor('while (true) {}')(); } })`, params: {} });
    expect(p).toMatch(/^demorou demais/);
  }, 30_000);

  it('a giant allocation fails as "memória demais"', () => {
    // 8 MB blocks reach the 256 MB cap fast, but V8 fights for memory near the cap (last-resort GCs): on a loaded
    // machine that can pass the time limit first (8 s, then one 16 s retry) — either way the process is stopped and the check fails cleanly
    expect(codeProblem({ code: `defineProcedural({ draw(ctx) { const a = []; for (let i = 0; i < 1e4; i++) a.push(new Array(1e6).fill(i)); ctx.fillRect(0, 0, a.length % 9, 1); } })`, params: {} })).toMatch(/^(memória demais|demorou demais)/);
  }, 30_000);

  it('P3-29: the check samples the procedural time the project uses (a failure after 5 s is caught)', () => {
    const LATE = `defineProcedural({ draw(ctx, a) { if (a.t > 5) throw new Error('quebrou tarde'); ctx.fillRect(0, 0, 1, 1); } })`;
    expect(codeProblem({ code: LATE, params: {} })).toBeNull();
    expect(codeProblem({ code: LATE, params: {} }, { duration: 8 })).toMatch(/quebrou tarde/);
    const p = project({ name: 't', aspect: '9:16', scenes: [scene('a', 8, [])] }) as unknown as Record<string, unknown> & { scenes: { layers: unknown[] }[] };
    p.procedurals = [{ name: 'qa.tarde', params: {}, code: LATE }];
    p.scenes[0].layers.push(proceduralLayer('qa.tarde', { width: 100, height: 100, x: 50, y: 50, duration: 8 }));
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok ? [] : r.issues).toEqual([{ path: 'procedurals[0].code', message: expect.stringMatching(/qa.tarde: erro ao executar: quebrou tarde/) }]);
  });

  it('results are cached on disk: a new process (fresh module) reads them without spawning; limit hits are not stored', async () => {
    const code = ORBIT.replace('#F2C14E', '#ABCDEF');
    expect(codeProblem({ code, params: {} })).toBeNull();
    const files = () => fs.readdirSync(PROC_CACHE).filter((f) => f.endsWith('.json'));
    const before = files().length;
    expect(before).toBeGreaterThan(0);
    vi.resetModules();
    const fresh = await import('../../src/node/proceduralCheck');
    const t0 = Date.now();
    expect(fresh.codeProblem({ code, params: {} })).toBeNull();
    expect(Date.now() - t0).toBeLessThan(200);
    // an infinite loop is a limit hit: reported, never written to disk
    fresh.codeProblem({ code: `defineProcedural({ draw() { for (;;) {} } })`, params: {} });
    const stored = files().map((f) => fs.readFileSync(path.join(PROC_CACHE, f), 'utf8'));
    expect(stored.some((s) => s.includes('"stage":"limit"'))).toBe(false);
  }, 60_000);

  it('results are cached: the second check of the same code does not spawn again', () => {
    const t0 = Date.now();
    codeProblem({ code: ORBIT, params: {} });
    expect(Date.now() - t0).toBeLessThan(200);
  });
});
