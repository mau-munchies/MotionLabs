import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { exportProjectLottie } from '../../src/node/lottieExport';
import { createProject, importAssets } from '../../src/node';
import { layer, project, scene } from '../../src/sdk';

// P3-55: --no-embed and .zip copy the image reduced to 2× its drawn size, like the embedded JSON (not the original).

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
/** PNG width from the IHDR chunk */
const pngWidth = (b: Buffer) => b.readUInt32BE(16);

describe.skipIf(!hasFfmpeg)('Lottie export reduces linked images too', () => {
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-img-'));
    const src = path.join(dir, 'grande.png');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x3A5FA8:s=2400x1200', '-frames:v', '1', src]);
    const proj = path.join(dir, 'p.motion');
    createProject(proj, { name: 'img', aspect: '16:9' });
    const [asset] = importAssets(proj, [src]);
    const p = project({ name: 'img', aspect: '16:9', assets: [asset], scenes: [scene('s', 1, [layer.image(asset, { x: 960, y: 540, width: 400 })])] });
    return { proj, p };
  };

  it('--no-embed: images/<asset>.png is 2× the drawn width (800 px), with the warning', { timeout: 30_000 }, () => {
    const { proj, p } = setup();
    const r = exportProjectLottie(p, proj, path.join(proj, 'out', 'a.json'), { embedImages: false });
    const json = JSON.parse(fs.readFileSync(r.outPath, 'utf8'));
    const img = json.assets.find((a: { e?: number; p?: string }) => a.e === 0 && a.p?.endsWith('.png'));
    // same file name as the project asset (importAssets prefixes a hash), not a temp name
    const name = path.basename(p.assets[0].relativePath);
    expect(img.u + img.p).toBe(`images/${name}`);
    expect(pngWidth(fs.readFileSync(path.join(proj, 'out', 'images', name)))).toBe(800);
    expect(r.warnings.join('\n')).toMatch(/reduzida de 2400px para 800px/);
  });

  it('.zip: the image inside is the reduced one', { timeout: 30_000 }, () => {
    const { proj, p } = setup();
    const r = exportProjectLottie(p, proj, path.join(proj, 'out', 'a.zip'));
    const zip = new AdmZip(r.outPath);
    const entry = zip.getEntries().find((e) => e.entryName.endsWith(`images/${path.basename(p.assets[0].relativePath)}`));
    expect(entry).toBeTruthy();
    expect(pngWidth(entry!.getData())).toBe(800);
  });
});
