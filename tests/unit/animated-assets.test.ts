import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { animatedAssetIds, isAnimatedImage } from '../../src/node/animatedAssets';
import { parseProject } from '../../src/model/schema';

const svg = (body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">${body}</svg>`);
const png = (animated: boolean) => Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('\0\0\0\rIHDR' + '\0'.repeat(13) + '\0\0\0\0', 'latin1'),
  animated ? Buffer.from('\0\0\0\bacTL\0\0\0\x02\0\0\0\0\0\0\0\0', 'latin1') : Buffer.alloc(0),
  Buffer.from('\0\0\0\0IDAT\0\0\0\0', 'latin1'),
]);
const webp = (animated: boolean) => {
  const b = Buffer.alloc(40);
  b.write('RIFF', 0); b.write('WEBP', 8); b.write('VP8X', 12); b.writeUInt32LE(10, 16);
  b[20] = animated ? 0x12 : 0x10;
  if (animated) b.write('ANIM', 30);
  return b;
};

describe('isAnimatedImage', () => {
  it('svg: SMIL e @keyframes animam; estático não', () => {
    expect(isAnimatedImage('a.svg', svg('<rect><animate attributeName="x" from="0" to="5" dur="1s"/></rect>'))).toBe(true);
    expect(isAnimatedImage('a.svg', svg('<g><animateTransform type="rotate"/></g>'))).toBe(true);
    expect(isAnimatedImage('a.svg', svg('<style>@keyframes s{to{opacity:0}}</style><rect/>'))).toBe(true);
    expect(isAnimatedImage('a.svg', svg('<rect width="3" height="3" fill="red"/><settings/>'))).toBe(false);
  });
  it('webp com ANIM, png com acTL e gif animam; estáticos não', () => {
    expect(isAnimatedImage('a.webp', webp(true))).toBe(true);
    expect(isAnimatedImage('a.webp', webp(false))).toBe(false);
    expect(isAnimatedImage('a.png', png(true))).toBe(true);
    expect(isAnimatedImage('a.png', png(false))).toBe(false);
    expect(isAnimatedImage('a.gif', Buffer.from('GIF89a'))).toBe(true);
  });
});

describe('animatedAssetIds', () => {
  it('lê os arquivos do projeto; arquivo ilegível conta como animado', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anim-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'a.svg'), svg('<animate/>'));
    fs.writeFileSync(path.join(dir, 'assets', 'b.svg'), svg('<rect/>'));
    fs.writeFileSync(path.join(dir, 'assets', 'c.png'), png(false));
    const asset = (id: string, file: string, type = 'image') => ({ id, originalName: file, relativePath: `assets/${file}`, type, hash: 'h' });
    const project = parseProject({
      version: 1, name: 't',
      settings: { durationSec: 1, aspect: 'custom', width: 4, height: 4, fps: 4, background: '#000' },
      scenes: [{ id: 's', name: 's', start: 0, duration: 1, layers: [] }],
      assets: [asset('a', 'a.svg', 'svg'), asset('b', 'b.svg', 'svg'), asset('c', 'c.png'), asset('d', 'faltando.png'), asset('f', 'x.ttf', 'font')],
      comps: [], audio: [], markers: [],
    });
    expect([...animatedAssetIds(project, dir)].sort()).toEqual(['a', 'd']);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
