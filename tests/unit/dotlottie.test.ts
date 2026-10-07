import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { dotLottieBytes, readLottieFile } from '../../src/node/dotLottie';
import { exportProjectLottie } from '../../src/node/lottieExport';
import { lottieToScene } from '../../src/node/lottieImport';
import { layer, project, scene, v } from '../../src/sdk';

const st = (k: unknown) => ({ a: 0, k });
const anim = {
  v: '5.7.4', fr: 30, ip: 0, op: 30, w: 200, h: 200, nm: 'bolinha', ddd: 0, assets: [],
  layers: [{ ddd: 0, ind: 1, ty: 4, nm: 'bola', sr: 1, ip: 0, op: 30, st: 0, bm: 0, ao: 0,
    ks: { o: st(100), r: st(0), p: st([100, 100, 0]), a: st([0, 0, 0]), s: st([100, 100, 100]) },
    shapes: [{ ty: 'el', nm: 'e', p: st([0, 0]), s: st([80, 80]), d: 1 }, { ty: 'fl', nm: 'f', c: st([1, 0.5, 0, 1]), o: st(100), r: 1 }] }],
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ml-dotlottie-'));

describe('Lottie files: .json and .lottie (dotLottie)', () => {
  it('reads plain JSON (with BOM) and refuses what is not a Lottie', () => {
    expect(readLottieFile(Buffer.from('﻿' + JSON.stringify(anim))).json.nm).toBe('bolinha');
    expect(() => readLottieFile(Buffer.from('{"version":1,"scenes":[]}'))).toThrow(/layers/);
  });

  it('dotLottie round trip: manifest + animations/<id>.json', () => {
    const bytes = dotLottieBytes(anim, 'minha anim');
    const zip = new AdmZip(bytes);
    expect(JSON.parse(zip.readAsText('manifest.json')).animations[0].id).toBe('minha_anim');
    expect(zip.getEntry('animations/minha_anim.json')).toBeTruthy();
    expect(readLottieFile(bytes).json).toEqual(anim);
  });

  it('reads the v2 layout (a/<id>.json) and inlines images stored in the zip', () => {
    const zip = new AdmZip();
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({ version: '2', animations: [{ id: 'x' }, { id: 'y' }] })));
    const withImage = { ...anim, assets: [{ id: 'img', w: 2, h: 2, u: '/i/', p: 'a.png', e: 0 }] };
    zip.addFile('a/x.json', Buffer.from(JSON.stringify(withImage)));
    zip.addFile('i/a.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const r = readLottieFile(zip.toBuffer());
    expect(r.json.assets[0]).toMatchObject({ e: 1, u: '' });
    expect(r.json.assets[0].p).toMatch(/^data:image\/png;base64,/);
    expect(r.warnings.join()).toMatch(/2 animações/);
  });

  it('the importer takes a .lottie path or Buffer', () => {
    const dir = tmp();
    const file = path.join(dir, 'b.lottie');
    fs.writeFileSync(file, dotLottieBytes(anim));
    for (const input of [file, fs.readFileSync(file)]) {
      const r = lottieToScene(input, { fit: { width: 400, height: 400 } });
      expect(r.scene.layers.some((l) => l.name === 'bola')).toBe(true);
    }
  });

  it('exports a project as .json, .lottie and .zip (JSON + fonts/)', () => {
    const dir = tmp();
    const p = project({ name: 'pack', width: 400, height: 400, scenes: [scene('s', 1, [layer.vector([v.circle(50), v.fill('#ff0')], { x: 200, y: 200 }), layer.text('Oi', { x: 200, y: 300 })])] });
    const json = exportProjectLottie(p, dir, path.join(dir, 'out', 'a.json'));
    expect(JSON.parse(fs.readFileSync(json.outPath, 'utf8')).layers.length).toBeGreaterThan(1);
    const dot = exportProjectLottie(p, dir, path.join(dir, 'out', 'a.lottie'));
    expect(readLottieFile(dot.outPath).json.w).toBe(400);
    expect(fs.existsSync(path.join(dir, 'out', 'a.lottie.partial.json'))).toBe(false);
    const zipped = exportProjectLottie(p, dir, path.join(dir, 'out', 'a.zip'));
    const names = new AdmZip(zipped.outPath).getEntries().map((e) => e.entryName);
    expect(names).toContain('a.json');
    expect(names.some((n) => n.startsWith('fonts/'))).toBe(true);
    expect(zipped.warnings.join()).toMatch(/vão no \.zip/);
  });
});
