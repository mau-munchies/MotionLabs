import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { waveformPeaks, waveformPointCount } from '../../src/audio/analyze';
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
      return Float32Array.from([0, 1, 0, -0.5]);
    };
    const [a, b] = await Promise.all([readOrBuildWaveformAsync(dir, asset, decode), readOrBuildWaveformAsync(dir, asset, decode)]);
    expect(a).toEqual(b);
    expect(await readOrBuildWaveformAsync(dir, asset, decode)).toEqual(a);
    expect(calls).toBe(1);
    await expect(readOrBuildWaveformAsync(dir, { ...asset, relativePath: 'assets/../x.wav' }, decode)).rejects.toThrow(/asset/);
  });
});
