/**
 * Replacing a project (createProject with overwrite) without losing it to a failed script. The previous project.json
 * is kept aside until the new content is saved: writeProject commits it — the setup writes after createProject
 * (importAssets, a brand, the style finish) do not. If the process ends with an error before that (a recipe refused,
 * an invalid project), the previous project comes back instead of the empty skeleton; a clean exit keeps the new one.
 * Ctrl+C (SIGINT) or SIGTERM while a replacement waits counts as an error: the previous project comes back too. Only a
 * hard kill (SIGKILL, closing the terminal on Windows) skips it — the backup then stays next to project.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './fsRetry';

const BACKUP = '.project.previous.json';
/** project dir → its backup, while a replacement is not committed */
const pending = new Map<string, string>();
let hooked = false;
let setupDepth = 0;
const SIGNALS = ['SIGINT', 'SIGTERM'] as const;

/**
 * Ctrl+C / SIGTERM while a replacement waits: restore, then let the signal do what it would have done (end the
 * process) — unless the script has its own handler for it, which then decides. Listening only while something waits.
 */
function onSignal(sig: NodeJS.Signals) {
  settle(1);
  unlistenSignals();
  if (process.listenerCount(sig) === 0) process.kill(process.pid, sig);
}
function listenSignals() {
  for (const sig of SIGNALS) if (!process.listeners(sig).includes(onSignal)) process.on(sig, onSignal);
}
function unlistenSignals() {
  for (const sig of SIGNALS) process.off(sig, onSignal);
}

/** createProject is about to overwrite dir/project.json: keep the current one aside (until commit or exit). */
export function holdPrevious(dir: string): void {
  if (pending.has(dir)) return; // already replacing: the backup is the project from before the first replacement
  const backup = path.join(dir, BACKUP);
  fs.copyFileSync(path.join(dir, 'project.json'), backup);
  pending.set(dir, backup);
  listenSignals();
  if (!hooked) {
    hooked = true;
    process.on('exit', settle);
  }
}

/** The new project was saved for real: the previous one is gone for good. */
export function commitReplacement(dir: string): void {
  if (setupDepth > 0) return;
  const backup = pending.get(dir);
  if (!backup) return;
  pending.delete(dir);
  fs.rmSync(backup, { force: true });
  if (!pending.size) unlistenSignals();
}

/** Runs a setup write (assets, brand, finish) that does not count as saving the new project. */
export function asSetup<T>(fn: () => T): T {
  setupDepth++;
  try {
    return fn();
  } finally {
    setupDepth--;
  }
}

/** At exit: an error restores every uncommitted replacement, a clean exit keeps them. Exported for tests. */
export function settle(code: number): void {
  for (const [dir, backup] of pending) {
    try {
      if (code !== 0 && fs.existsSync(backup)) {
        writeFileAtomic(path.join(dir, 'project.json'), fs.readFileSync(backup, 'utf8'));
        process.stderr.write(`motionlabs: terminou com erro antes de gravar o projeto novo — ${dir} voltou ao project.json anterior (createProject com overwrite)\n`);
      }
      fs.rmSync(backup, { force: true });
    } catch {
      // best effort while the process exits: the backup stays next to project.json
    }
  }
  pending.clear();
  unlistenSignals();
}
