import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { acceptFrame, createJob, frameBytes, publicJob, repeatRuns, type Job } from '../../server/exporter';

const kf = (time: number, value: number) => ({ id: `k${time}`, time, value, easing: { type: 'linear' } });

/** fps 4, 1 s (4 frames), 4×4; the circle moves only until `until` seconds */
function tinyProject(fps = 4, until = 0) {
  return {
    version: 1, name: 'tiny',
    settings: { durationSec: 1, aspect: 'custom', width: 4, height: 4, fps, background: '#000000' },
    scenes: [{ id: 's', name: 's', start: 0, duration: 1, layers: [{
      id: 'c', name: 'c', type: 'shape', visible: true, locked: false, start: 0, duration: 1, anchorX: 0.5, anchorY: 0.5,
      x: 2, y: 2, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
      keyframes: until > 0 ? { x: [kf(0, 0), kf(until, 4)] } : {},
      props: { shape: 'ellipse', width: 2, height: 2, color: '#ffffff', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 },
    }] }],
    assets: [], comps: [], audio: [], markers: [],
  };
}

function fakeFfmpeg(writes: Buffer[]): Job['ffmpeg'] {
  const stdin = new Writable({ write(chunk, _enc, cb) { writes.push(Buffer.from(chunk)); cb(); } });
  return { exitCode: null, signalCode: null, stdin, once() {}, off() {} } as unknown as Job['ffmpeg'];
}

const out = () => path.join(os.tmpdir(), 'x.mp4');

describe('export com quadros repetidos', () => {
  it('repetidos são escritos com o quadro anterior, em ordem, e o job termina', async () => {
    const job = createJob(tinyProject(), os.tmpdir(), out());
    job.repeats = new Set([2, 3]);
    const writes: Buffer[] = [];
    job.ffmpeg = fakeFfmpeg(writes);
    let done = false;
    job.finish = () => { done = true; };
    const f = (n: number) => Buffer.alloc(frameBytes(job), n);
    const boom = (e: Error) => { throw e; };
    acceptFrame(job, 1, f(1), () => {}, boom);
    acceptFrame(job, 0, f(0), () => {}, boom);
    await job.writing;
    expect(writes.map((b) => b[0])).toEqual([0, 1, 1, 1]);
    expect(done).toBe(true);
  });

  it('repetido no meio: o quadro seguinte continua a ordem', async () => {
    const job = createJob(tinyProject(), os.tmpdir(), out());
    job.repeats = new Set([1, 2]);
    const writes: Buffer[] = [];
    job.ffmpeg = fakeFfmpeg(writes);
    let done = false;
    job.finish = () => { done = true; };
    const f = (n: number) => Buffer.alloc(frameBytes(job), n);
    const boom = (e: Error) => { throw e; };
    acceptFrame(job, 3, f(3), () => {}, boom);
    acceptFrame(job, 0, f(0), () => {}, boom);
    await job.writing;
    expect(writes.map((b) => b[0])).toEqual([0, 0, 0, 3]);
    expect(done).toBe(true);
  });

  it('a página mandar um quadro repetido é erro', () => {
    const job = createJob(tinyProject(), os.tmpdir(), out());
    job.repeats = new Set([2]);
    let err = '';
    acceptFrame(job, 2, Buffer.alloc(frameBytes(job)), () => {}, (e) => { err = e.message; });
    expect(err).toBe('quadro repetido não devia vir da página: 2');
  });

  it('createJob decide os repetidos pelo projeto; dedup: false desliga', () => {
    const p = tinyProject(10, 0.2); // 1 s a 10 fps: parado a partir do quadro 3
    const on = createJob(p, os.tmpdir(), out());
    const off = createJob(p, os.tmpdir(), out(), { dedup: false });
    expect([...on.repeats].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(on.repeats.has(0)).toBe(false);
    expect(off.repeats.size).toBe(0);
    expect(publicJob(on).reused).toBe(6);
    expect(publicJob(off).reused).toBe(0);
  });

  it('repeatRuns agrupa os índices em faixas', () => {
    expect(repeatRuns(new Set([7, 3, 4, 5, 9]))).toEqual([[3, 5], [7, 7], [9, 9]]);
    expect(repeatRuns(new Set())).toEqual([]);
  });
});

describe('rascunho (draft)', () => {
  it('troca o fps do job, o tamanho dos quadros e a escala; os repetidos seguem o fps novo', () => {
    // 1 s a 30 fps, 40×24: draft = 20×12 a 15 fps (15 quadros)
    const p = { ...tinyProject(30, 0), settings: { durationSec: 1, aspect: 'custom', width: 40, height: 24, fps: 30, background: '#000000' } };
    const job = createJob(p, os.tmpdir(), out(), { draft: true });
    expect(job.project.settings.fps).toBe(15);
    expect(job.size).toEqual({ width: 20, height: 12 });
    expect(job.scale).toBe(0.5);
    expect(job.total).toBe(15);
    expect(frameBytes(job)).toBe(20 * 12 * 1.5);
    // projeto parado: quase todos se repetem, contados nos 15 quadros do rascunho (não nos 30 do projeto)
    expect(job.repeats.size).toBeGreaterThan(10);
    expect(Math.max(...job.repeats)).toBeLessThan(15);
    const full = createJob(p, os.tmpdir(), out());
    expect(full.project.settings.fps).toBe(30);
    expect(full.size).toEqual({ width: 40, height: 24 });
    expect(full.scale).toBe(1);
    expect(full.total).toBe(30);
  });
  it('só mp4: outro formato é recusado', () => {
    expect(() => createJob(tinyProject(), os.tmpdir(), out(), { draft: true, format: 'gif' })).toThrow('draft só sai em mp4');
    expect(() => createJob(tinyProject(), os.tmpdir(), out(), { draft: true, format: 'png' })).toThrow('draft só sai em mp4');
  });
});
