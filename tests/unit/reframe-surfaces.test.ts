// Reframe surfaces (dev2): the node wrapper the CLI/MCP use — sizes, the copy next to the original, overwrite rules.
// The core (src/model/reframe.ts) has its own tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, readProject, writeProject } from '../../src/node/io';
import { formatReframe, reframeDir, reframeSize, reframeTarget } from '../../src/node/reframe';
import { layer, project, scene } from '../../src/sdk';

const tmp: string[] = [];
afterEach(() => {
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function reels(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-reframe-'));
  tmp.push(root);
  const dir = path.join(root, 'lancamento.motion');
  createProject(dir, { aspect: '9:16' });
  writeProject(dir, project({ name: 'Lançamento', aspect: '9:16', scenes: [
    scene('Gancho', 2, [layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318' }), layer.text('Olá', { x: 540, y: 900, size: 160 })] as never[]),
  ] }));
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'logo.txt'), 'x');
  return dir;
}

describe('reframe: sizes and names', () => {
  it('keeps the quality (1080- or 4K-based) and names the copy after the format', () => {
    expect(reframeSize({ settings: { width: 1080, height: 1920 } } as never, '16:9')).toEqual({ width: 1920, height: 1080 });
    expect(reframeSize({ settings: { width: 2160, height: 3840 } } as never, '16:9')).toEqual({ width: 3840, height: 2160 });
    expect(reframeSize({ settings: { width: 1080, height: 1920 } } as never, '4:5')).toEqual({ width: 1080, height: 1350 });
    expect(path.basename(reframeTarget('/v/lancamento.motion', '16:9'))).toBe('lancamento-16x9.motion');
  });
});

describe('reframeDir', () => {
  it('writes a copy next to the original (aspect, size, assets); the original is untouched', () => {
    const dir = reels();
    const r = reframeDir(dir, '16:9');
    expect(r.dir).toBe(path.join(path.dirname(dir), 'lancamento-16x9.motion'));
    const copy = readProject(r.dir);
    expect(copy.settings).toMatchObject({ aspect: '16:9', width: 1920, height: 1080 });
    expect(fs.existsSync(path.join(r.dir, 'assets', 'logo.txt'))).toBe(true);
    expect(readProject(dir).settings).toMatchObject({ aspect: '9:16', width: 1080, height: 1920 });
    expect(formatReframe(r)).toMatch(/9:16 1080×1920 → 16:9 1920×1080[\s\S]*Gancho: conteúdo em escala/);
  });

  it('never overwrites silently: an existing copy needs force; the original needs inPlace', () => {
    const dir = reels();
    reframeDir(dir, '1:1');
    expect(() => reframeDir(dir, '1:1')).toThrow(/já existe um projeto/);
    expect(() => reframeDir(dir, '1:1', { force: true })).not.toThrow();
    expect(() => reframeDir(dir, '1:1', { out: dir })).toThrow(/inPlace/);
    reframeDir(dir, '1:1', { inPlace: true });
    expect(readProject(dir).settings).toMatchObject({ aspect: '1:1', width: 1080, height: 1080 });
  });

  it('an unknown format is refused before touching anything', () => {
    const dir = reels();
    expect(() => reframeDir(dir, '21:9')).toThrow(/formato inválido: 21:9/);
    expect(fs.readdirSync(path.dirname(dir))).toEqual(['lancamento.motion']);
  });
});
