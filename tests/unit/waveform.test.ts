import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PeakAccumulator, waveformPeaks, waveformPointCount } from '../../src/audio/analyze';
import { ANALYSIS_RATE, decodeAudio, waveformOfFileAsync } from '../../src/audio/decode';
import { loadWaveform } from '../../src/editor/waveformClient';
import type { Asset } from '../../src/model/schema';
import { readOrBuildWaveform, readOrBuildWaveformAsync, waveformCachePath } from '../../src/node/waveform';

describe('forma de onda', () => {
  it('picos: máximo absoluto por faixa, normalizado e com 3 casas', () => {
    expect(waveformPeaks(Float32Array.from([0, 0.5, -1, 0.25, 0, 0, 0.1, -0.2]), 4)).toEqual([0.5, 1, 0, 0.2]);
    expect(waveformPeaks(Float32Array.from([0.5, -0.25]), 10)).toEqual([1, 0.5]);
    expect(waveformPeaks(new Float32Array(100), 10)).toEqual(Array(10).fill(0));
  });

  it('no máximo 2000 pontos', () => {
    expect(waveformPointCount(3)).toBe(150);
    expect(waveformPointCount(60)).toBe(2000);
    expect(waveformPointCount(0)).toBe(1);
  });

  it('calcula uma vez e guarda em .motionlabs/cache/', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-wave-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'aaaaaaaaaaaa-trilha.wav'), 'x');
    const asset = { id: 'as_1', type: 'audio', originalName: 'trilha.wav', relativePath: 'assets/aaaaaaaaaaaa-trilha.wav', hash: 'a'.repeat(32) } as Asset;
    let calls = 0;
    const decode = () => {
      calls++;
      return Float32Array.from([0, 1, 0, -0.5]);
    };
    expect(readOrBuildWaveform(dir, asset, decode)).toEqual({ version: 1, duration: 4 / 22050, peaks: [1] });
    readOrBuildWaveform(dir, asset, decode);
    expect(calls).toBe(1);
    expect(waveformCachePath(dir, asset)).toBe(path.join(dir, '.motionlabs', 'cache', `waveform-${'a'.repeat(24)}.json`));
    expect(fs.existsSync(waveformCachePath(dir, asset))).toBe(true);
    expect(() => readOrBuildWaveform(dir, { ...asset, type: 'image' } as Asset, decode)).toThrow(/não é de áudio/);
    expect(() => waveformCachePath(dir, { hash: '../x' })).toThrow(/hash/);
  });

  it('cliente: falha fica guardada e não repete o pedido', async () => {
    let calls = 0;
    const get = async () => {
      calls++;
      throw new Error('404');
    };
    expect(await loadWaveform('/api/waveform?x=1', get)).toBeNull();
    expect(await loadWaveform('/api/waveform?x=1', get)).toBeNull();
    expect(calls).toBe(1);
  });

  it('versão assíncrona: pedidos juntos decodificam uma vez e o cache vale para os seguintes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-wave-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'bbbbbbbbbbbb-voz.wav'), 'x');
    const asset = { id: 'as_2', type: 'audio', originalName: 'voz.wav', relativePath: 'assets/bbbbbbbbbbbb-voz.wav', hash: 'b'.repeat(32) } as Asset;
    let calls = 0;
    const decode = async () => {
      calls++;
      return { duration: 4 / 22050, peaks: [1] };
    };
    const [a, b] = await Promise.all([readOrBuildWaveformAsync(dir, asset, decode), readOrBuildWaveformAsync(dir, asset, decode)]);
    expect(a).toEqual(b);
    expect(await readOrBuildWaveformAsync(dir, asset, decode)).toEqual(a);
    expect(calls).toBe(1);
    await expect(readOrBuildWaveformAsync(dir, { ...asset, relativePath: 'assets/../x.wav' }, decode)).rejects.toThrow(/asset/);
  });

  it('acumulador de picos: igual a waveformPeaks enquanto cabe, recebendo aos pedaços', () => {
    const samples = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 7) * (i % 13) / 13);
    const acc = new PeakAccumulator();
    for (let i = 0; i < samples.length; i += 777) acc.push(samples.subarray(i, i + 777));
    expect(acc.total).toBe(5000);
    expect(acc.peaks(120)).toEqual(waveformPeaks(samples, 120));
    expect(new PeakAccumulator().peaks(10)).toEqual(waveformPeaks(new Float32Array(0), 10));
  });

  it('acumulador de picos: memória limitada numa faixa longa, picos próximos dos exatos', () => {
    const len = 200_000;
    const samples = Float32Array.from({ length: len }, (_, i) => Math.sin(i / 3) * (0.2 + 0.8 * Math.abs(Math.sin(i / 20_000))));
    const acc = new PeakAccumulator(1024);
    for (let i = 0; i < len; i += 4096) acc.push(samples.subarray(i, i + 4096));
    expect(acc.blocks).toBeLessThanOrEqual(1024);
    const got = acc.peaks(100);
    const exact = waveformPeaks(samples, 100);
    expect(got).toHaveLength(100);
    expect(Math.max(...got.map((v, i) => Math.abs(v - exact[i])))).toBeLessThan(0.05);
  });

  const ff = !spawnSync('ffmpeg', ['-version']).error;
  it.skipIf(!ff)('arquivo de verdade: o caminho em fluxo dá o mesmo que decodificar tudo', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-wave-'));
    const file = path.join(dir, 'tom.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=2', '-af', 'volume=0.5', file]);
    const all = decodeAudio(file);
    const w = await waveformOfFileAsync(file);
    expect(w.duration).toBeCloseTo(all.length / ANALYSIS_RATE, 6);
    expect(w.peaks).toEqual(waveformPeaks(all, waveformPointCount(all.length / ANALYSIS_RATE)));
    await expect(waveformOfFileAsync(path.join(dir, 'nada.wav'))).rejects.toThrow(/ffmpeg não conseguiu ler/);
    fs.rmSync(dir, { recursive: true, force: true });
  }, 30_000);
});
