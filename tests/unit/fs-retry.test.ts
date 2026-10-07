import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renameWithRetry } from '../../src/node/fsRetry';

const lockError = (code: string) => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });

describe('renameWithRetry (QA P3-42: files locked for a moment on Windows)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('retries EPERM/EBUSY and succeeds once the lock is gone', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-rename-'));
    const from = path.join(dir, 'project.json.tmp');
    fs.writeFileSync(from, '{}');
    const real = fs.renameSync;
    let calls = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => {
      calls++;
      if (calls === 1) throw lockError('EPERM');
      if (calls === 2) throw lockError('EBUSY');
      real(a, b);
    });
    renameWithRetry(from, path.join(dir, 'project.json'));
    expect(calls).toBe(3);
    expect(fs.existsSync(path.join(dir, 'project.json'))).toBe(true);
  });

  it('gives up after the attempts, and other errors are not retried', () => {
    let calls = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      calls++;
      throw lockError('EPERM');
    });
    expect(() => renameWithRetry('a', 'b', 3)).toThrow(/EPERM/);
    expect(calls).toBe(3);
    calls = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      calls++;
      throw lockError('ENOENT');
    });
    expect(() => renameWithRetry('a', 'b')).toThrow(/ENOENT/);
    expect(calls).toBe(1);
  });
});

describe('locked project.json (QA P3-50 / P3-51)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a write that keeps failing removes its temp file and says what to do', async () => {
    const { writeFileAtomic, FileLockedError } = await import('../../src/node/fsRetry');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lock-'));
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw lockError('EPERM');
    });
    expect(() => writeFileAtomic(path.join(dir, 'project.json'), '{}', 2)).toThrow(FileLockedError);
    expect(() => writeFileAtomic(path.join(dir, 'project.json'), '{}', 2)).toThrow(/não foi possível gravar project\.json: o arquivo está aberto em outro programa/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('reads retry the lock; a lasting lock is reported as locked, a broken file as invalid JSON', async () => {
    const { readTextWithRetry } = await import('../../src/node/fsRetry');
    const { createProject, readProject } = await import('../../src/node/io');
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lockread-')), 'p.motion');
    createProject(dir, { aspect: '9:16' });
    const file = path.join(dir, 'project.json');
    const real = fs.readFileSync;
    let calls = 0;
    const spy = vi.spyOn(fs, 'readFileSync').mockImplementation(((p: fs.PathOrFileDescriptor, o?: unknown) => {
      if (String(p) === file && ++calls <= 2) throw lockError('EBUSY');
      return (real as (p: fs.PathOrFileDescriptor, o?: unknown) => string | Buffer)(p, o);
    }) as typeof fs.readFileSync);
    expect(JSON.parse(readTextWithRetry(file)).version).toBe(1);
    spy.mockImplementation(((p: fs.PathOrFileDescriptor, o?: unknown) => {
      if (String(p) === file) throw lockError('EBUSY');
      return (real as (p: fs.PathOrFileDescriptor, o?: unknown) => string | Buffer)(p, o);
    }) as typeof fs.readFileSync);
    expect(() => readProject(dir)).toThrow(/não foi possível ler project\.json: o arquivo está aberto/);
    spy.mockRestore();
    fs.writeFileSync(file, '{ quebrado');
    expect(() => readProject(dir)).toThrow(/project\.json inválido \(JSON\)/);
  }, 30_000); // io.ts pulls a big module graph: slow to import on a loaded machine
});
