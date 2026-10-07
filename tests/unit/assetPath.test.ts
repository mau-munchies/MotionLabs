import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assetFile } from '../../src/node/assetPath';
import { AssetSchema } from '../../src/model/schema';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-asset-'));
fs.mkdirSync(path.join(dir, 'assets'));

describe('asset paths stay inside the project (QA P1-9)', () => {
  it('accepts assets/<file>', () => {
    expect(assetFile(dir, 'assets/som.wav')).toBe(path.join(dir, 'assets', 'som.wav'));
  });
  it('refuses .., absolute, drive, UNC, backslash and protocol tricks', () => {
    for (const bad of ['../../fora/som.wav', 'assets/../../fora.wav', 'C:/Windows/win.ini', '/etc/passwd', String.raw`\\host\share\x.wav`, String.raw`assets\..\..\x.wav`, 'concat:assets/a.wav|/etc/x', 'som.wav']) {
      expect(() => assetFile(dir, bad), bad).toThrow(/caminho de asset/);
    }
  });
  it('refuses a link inside assets/ that points outside', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-outside-'));
    try {
      fs.symlinkSync(outside, path.join(dir, 'assets', 'link'), 'junction');
    } catch {
      return;
    }
    expect(() => assetFile(dir, 'assets/link/segredo.wav')).toThrow(/fora do projeto/);
  });
  it('the schema refuses the same paths in project.json', () => {
    const base = { id: 'a', originalName: 'x', type: 'audio', hash: 'h' };
    expect(AssetSchema.safeParse({ ...base, relativePath: 'assets/x.wav' }).success).toBe(true);
    for (const bad of ['../../qa-mcp-outside/som-secreto.wav', 'C:/Windows/win.ini', 'D:/Motionlabs/projects/x/fora.png', 'assets/../x.wav', String.raw`assets\x.wav`]) {
      expect(AssetSchema.safeParse({ ...base, relativePath: bad }).success, bad).toBe(false);
    }
  });
});
