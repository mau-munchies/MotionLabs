import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportProjectLottie } from '../../src/node/lottieExport';
import { layer, project, scene } from '../../src/sdk';

// The Lottie export embeds every bundled family (src/render/bundledFonts.ts), not only Inter.

const fontsourceFile = (pkg: string, weight: number) =>
  path.join(path.dirname(createRequire(import.meta.url).resolve(`@fontsource/${pkg}/package.json`)), 'files', `${pkg}-latin-${weight}-normal.woff2`);

describe('Lottie export embeds the bundled display fonts', () => {
  it('Anton and Playfair Display 700 are embedded (origin 3, one family per weight), only the weights used', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-fonts-'));
    const p = project({
      name: 'fontes', aspect: '9:16',
      scenes: [scene('s', 1, [
        layer.text('IMPACTO', { x: 540, y: 600, font: 'Anton', size: 160 }),
        layer.text('Elegante', { x: 540, y: 900, font: 'Playfair Display', weight: 700, size: 90 }),
        layer.text('apoio', { x: 540, y: 1200, font: 'Inter', weight: 500, size: 40 }),
      ])],
    });
    const r = exportProjectLottie(p, dir, path.join(dir, 'out.json'));
    const json = JSON.parse(fs.readFileSync(r.outPath, 'utf8'));
    const list: { fFamily: string; fPath?: string; origin?: number; fWeight: string }[] = json.fonts.list;
    expect(list).toHaveLength(3);
    for (const f of list) {
      expect(f.origin, f.fFamily).toBe(3);
      expect(f.fPath, f.fFamily).toMatch(/^data:font\/woff2;base64,/);
      expect(f.fFamily).toMatch(/^[A-Za-z]+$/); // a plain CSS identifier (lottie-web writes it unquoted)
    }
    const anton = list.find((f) => f.fFamily.startsWith('Anton'))!;
    expect(Buffer.from(anton.fPath!.split(',')[1], 'base64').equals(fs.readFileSync(fontsourceFile('anton', 400)))).toBe(true);
    const playfair = list.find((f) => f.fFamily.startsWith('PlayfairDisplay'))!;
    expect(Buffer.from(playfair.fPath!.split(',')[1], 'base64').equals(fs.readFileSync(fontsourceFile('playfair-display', 700)))).toBe(true);
    expect(r.warnings.join()).not.toMatch(/não embutida/);
  });

  it('a weight the family does not have embeds the nearest one it has (Anton 800 → 400)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-fonts-'));
    const p = project({ name: 'f', aspect: '9:16', scenes: [scene('s', 1, [layer.text('X', { font: 'Anton', weight: 800 })])] });
    const json = JSON.parse(fs.readFileSync(exportProjectLottie(p, dir, path.join(dir, 'o.json')).outPath, 'utf8'));
    expect(Buffer.from(json.fonts.list[0].fPath.split(',')[1], 'base64').equals(fs.readFileSync(fontsourceFile('anton', 400)))).toBe(true);
  });

  it('--no-embed copies the bundled font file next to the JSON', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-fonts-'));
    const p = project({ name: 'f', aspect: '9:16', scenes: [scene('s', 1, [layer.text('X', { font: 'Bebas Neue' })])] });
    exportProjectLottie(p, dir, path.join(dir, 'out', 'o.json'), { embedImages: false });
    expect(fs.existsSync(path.join(dir, 'out', 'fonts', 'bebas-neue-latin-400-normal.woff2'))).toBe(true);
  });
});
