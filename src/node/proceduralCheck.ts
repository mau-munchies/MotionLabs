/** Checks of procedurals: parameter values against a spec (pure) and agent code run in an isolated process. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ParamSpec, ProceduralDef } from '../model/schema';
import type { DeterminismReport } from '../procedural/testing';
import { renameWithRetry } from './fsRetry';

// parameter checks are pure and shared with the browser (SDK/editor): one source, in src/procedural/params.ts
export { paramProblems } from '../procedural/params';

// ---------- compile + determinism ----------

/** Longest stretch of procedural time the determinism check samples (s); beyond it, 24 samples would be too sparse anyway. */
export const MAX_CHECKED_DURATION = 60;

/**
 * Compiles and runs the determinism check once per code (cached). Returns null when fine, or a readable problem.
 * `duration`: the procedural time the project really uses (longest layer / time remap), so code that only breaks
 * late (after 5 s, say) is caught; the default 3 s keeps the check of code that is not placed yet fast.
 */
export function codeProblem(def: Pick<ProceduralDef, 'code' | 'params'>, o: { duration?: number } = {}): string | null {
  const long = o.duration !== undefined && o.duration > 3;
  const duration = long ? Math.min(o.duration!, MAX_CHECKED_DURATION) : undefined;
  // same number of samples as the default check (the cost of a heavy procedural must not grow), spread over the real time
  const r = runIsolated({ code: def.code, spec: def.params, ...(duration ? { duration } : {}) });
  if (r.ok) return null;
  return r.stage === 'compile' || r.stage === 'limit' ? (r.problem ?? '') : failureMessage(r.problem ?? '');
}

/** What the code declares (param spec, draw/generate), read in isolation; null when it does not run. */
export function codeInfo(code: string): { params: Record<string, ParamSpec>; kind: 'draw' | 'generate' } | null {
  // any isolated run of this code already knows what it declares (and a run that hit the limits will hit them again)
  const r = byCode.get(code) ?? runIsolated({ code });
  return r.params && r.kind ? { params: r.params, kind: r.kind } : null;
}

export interface IsolatedReport extends DeterminismReport {
  /** where it failed: compiling, running, or hitting the process limits */
  stage?: 'compile' | 'run' | 'limit';
  params?: Record<string, ParamSpec>;
  kind?: 'draw' | 'generate';
}

/** Seconds the isolated check may take (child start-up included) and the heap it may use. */
export const ISOLATION = { timeoutMs: 8000, heapMb: 256 };
const RUNNER_TSX = fileURLToPath(new URL('./proceduralRunner.mjs', import.meta.url));
const RUNNER_ENTRY = fileURLToPath(new URL('./proceduralRunnerEntry.ts', import.meta.url));

/**
 * The runner bundled to one plain .mjs (esbuild, which ships with tsx) so the child starts in ~node start-up time
 * instead of transpiling TypeScript on every check. Rebuilt when any of its source files changes; falls back to
 * the tsx runner if bundling is not possible.
 */
let runnerPath: string | null = null;
const PKG_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Runner bundled at release time into the plugin package: MOTIONLABS_PROC_RUNNER, or <root>/dist/procedural-runner.mjs; else null. */
export function shippedRunner(root: string = PKG_ROOT): string | null {
  const env = process.env.MOTIONLABS_PROC_RUNNER;
  if (env && fs.existsSync(env)) return env;
  const file = path.join(root, 'dist', 'procedural-runner.mjs');
  return fs.existsSync(file) ? file : null;
}

/** Bundles the isolated runner into one plain .mjs; returns the source files it was built from. */
export function buildProceduralRunner(outfile: string): string[] {
  const esbuild = createRequire(import.meta.url)('esbuild') as typeof import('esbuild');
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  const r = esbuild.buildSync({ entryPoints: [RUNNER_ENTRY], bundle: true, platform: 'node', format: 'esm', target: 'node20', outfile, metafile: true, logLevel: 'silent' });
  const root = process.cwd();
  return Object.keys(r.metafile!.inputs).map((f) => path.resolve(root, f));
}

function runner(): string {
  if (runnerPath) return runnerPath;
  const shipped = shippedRunner();
  if (shipped) return (runnerPath = shipped);
  try {
    const dir = path.join(os.tmpdir(), 'motionlabs-runner');
    const out = path.join(dir, 'runner.mjs');
    const meta = path.join(dir, 'inputs.json');
    const fresh = (() => {
      if (!fs.existsSync(out) || !fs.existsSync(meta)) return false;
      const built = fs.statSync(out).mtimeMs;
      const inputs = JSON.parse(fs.readFileSync(meta, 'utf8')) as string[];
      return inputs.every((f) => fs.existsSync(f) && fs.statSync(f).mtimeMs <= built);
    })();
    if (!fresh) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(meta, JSON.stringify(buildProceduralRunner(out)));
    }
    runnerPath = out;
  } catch {
    runnerPath = RUNNER_TSX;
  }
  return runnerPath;
}
const isolated = new Map<string, IsolatedReport>();
const byCode = new Map<string, IsolatedReport>();

/**
 * Results also live on disk, so the same code is never checked twice across processes (every validate/render/save
 * used to pay the isolated run again). Key: the whole input (code, spec, values, seed, sampled duration…) + the
 * runner version. Limit hits (time/memory) are never stored: on a loaded machine they may not happen next time.
 * MOTIONLABS_PROC_CACHE moves the folder (tests use a temporary one).
 */
const cacheDir = () => process.env.MOTIONLABS_PROC_CACHE ?? path.join(fileURLToPath(new URL('../..', import.meta.url)), 'node_modules', '.cache', 'motionlabs-proc');
let runnerVersion: string | null = null;
function diskKey(input: string): string {
  if (!runnerVersion) {
    try {
      runnerVersion = createHash('sha256').update(fs.readFileSync(runner())).digest('hex').slice(0, 16);
    } catch {
      runnerVersion = 'unknown';
    }
  }
  return createHash('sha256').update(`${runnerVersion}\n${input}`).digest('hex');
}
function readDisk(input: string): IsolatedReport | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(cacheDir(), `${diskKey(input)}.json`), 'utf8')) as IsolatedReport;
  } catch {
    return null;
  }
}
function writeDisk(input: string, report: IsolatedReport) {
  if (report.stage === 'limit') return;
  try {
    const dir = cacheDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${diskKey(input)}.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(report));
    renameWithRetry(tmp, file);
  } catch {
    /* a read-only or full disk only costs the next process a re-check */
  }
}

/**
 * Compiles and checks agent code in a separate Node process with a time limit and a heap cap, so an infinite loop,
 * deep recursion, catastrophic regex or a giant allocation fails with a message instead of hanging or killing the
 * CLI, the MCP server or the studio. Results are cached by input (validation runs on every save).
 */
export function runIsolated(o: { code: string; spec?: Record<string, ParamSpec>; values?: Record<string, unknown>; seed?: number; duration?: number; w?: number; h?: number; samples?: number }): IsolatedReport {
  const key = JSON.stringify(o);
  const hit = isolated.get(key) ?? readDisk(key);
  if (hit) {
    isolated.set(key, hit);
    if (hit.params || hit.stage === 'compile') byCode.set(o.code, hit);
    return hit;
  }
  const spawn = (timeout: number) =>
    spawnSync(process.execPath, [`--max-old-space-size=${ISOLATION.heapMb}`, `--stack-size=4000`, runner()], {
      input: JSON.stringify(o), encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    });
  const timedOut = (r: ReturnType<typeof spawn>) =>
    (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || (!!r.signal && r.status === null && !/heap/i.test(r.stderr ?? ''));
  let res = spawn(ISOLATION.timeoutMs);
  // a heavy but legitimate procedural can cross the limit on a busy machine: one retry with twice the time before
  // calling it a hang (a real infinite loop then costs 3× the limit, once — and the result is cached on disk)
  if (timedOut(res)) res = spawn(ISOLATION.timeoutMs * 2);
  let report: IsolatedReport;
  const stderr = res.stderr ?? '';
  if (timedOut(res)) {
    report = { ok: false, stage: 'limit', msPerFrame: 0, maxOps: 0,
      problem: `demorou demais: passou de ${(ISOLATION.timeoutMs * 2) / 1000} s (loop infinito, recursão profunda, regex catastrófica ou trabalho demais?)` };
  } else if (/heap out of memory|allocation failed|Reached heap limit|invalid array length/i.test(stderr) || res.status === 134) {
    report = { ok: false, stage: 'limit', msPerFrame: 0, maxOps: 0, problem: `memória demais: passou de ${ISOLATION.heapMb} MB (arrays ou strings gigantes?)` };
  } else {
    try {
      report = JSON.parse(res.stdout) as IsolatedReport;
      if (!report.ok && !report.stage) report.stage = 'run';
    } catch {
      report = { ok: false, stage: 'limit', msPerFrame: 0, maxOps: 0, problem: `o código derrubou o processo de teste (${stderr.trim().split('\n').slice(-1)[0] || `saída ${res.status}`})` };
    }
  }
  isolated.set(key, report);
  writeDisk(key, report);
  if (report.params || report.stage === 'limit' || report.stage === 'compile') byCode.set(o.code, report);
  return report;
}

/**
 * Names what went wrong in a determinism run: a frame-to-frame difference (the only real "not deterministic"),
 * the time budget (infinite loop / too much work), or the code throwing / returning something invalid.
 */
export function failureMessage(problem: string): string {
  if (/^resultado diferente/.test(problem)) return `não é determinístico: ${problem}`;
  if (/excedeu o tempo/.test(problem)) return `demorou demais: ${problem}`;
  return `erro ao executar: ${problem}`;
}

