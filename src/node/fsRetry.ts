/**
 * Windows: antivirus, the search indexer or a preview pane can hold a file for a few ms, and fs calls then fail
 * with EPERM/EBUSY/EACCES although nothing is wrong. Reads and atomic writes (tmp → final) retry a few times first,
 * and a lock that does not go away becomes a message a person can act on (never a raw EPERM).
 */
import fs from 'node:fs';
import path from 'node:path';

const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** an fs error that comes from another program holding the file */
export function isLockError(e: unknown): boolean {
  return TRANSIENT.has((e as NodeJS.ErrnoException)?.code ?? '');
}

/** A file stayed locked by another program through every retry. */
export class FileLockedError extends Error {}

const lockedMessage = (verb: 'gravar' | 'ler', file: string) =>
  `não foi possível ${verb} ${path.basename(file)}: o arquivo está aberto em outro programa (antivírus, editor?). Tente de novo.`;

function retry<T>(fn: () => T, attempts: number): T {
  for (let i = 1; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (!isLockError(e) || i >= attempts) throw e;
      sleepSync(50 + Math.min(50, i * 10));
    }
  }
}

/** fs.renameSync, retried up to `attempts` times (50–100 ms apart) on the transient Windows lock errors. */
export function renameWithRetry(from: string, to: string, attempts = 6): void {
  retry(() => fs.renameSync(from, to), attempts);
}

/** fs.readFileSync(file, 'utf8') with the same retries; a lasting lock → FileLockedError with a readable message. */
export function readTextWithRetry(file: string, attempts = 6): string {
  try {
    return retry(() => fs.readFileSync(file, 'utf8'), attempts);
  } catch (e) {
    if (isLockError(e)) throw new FileLockedError(lockedMessage('ler', file));
    throw e;
  }
}

/**
 * Writes `content` to `file` atomically (a temp file next to it, then a rename with retries). When the rename gives
 * up, the temp file is removed and a FileLockedError says what to do.
 */
export function writeFileAtomic(file: string, content: string, attempts = 6): void {
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  fs.writeFileSync(tmp, content);
  try {
    renameWithRetry(tmp, file, attempts);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (isLockError(e)) throw new FileLockedError(lockedMessage('gravar', file));
    throw e;
  }
}
