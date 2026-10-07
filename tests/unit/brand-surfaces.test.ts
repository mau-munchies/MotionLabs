// Brand kits (PLANO-V2 P8) — dev2's surfaces: the kit folder, applying it to a project, the lint against the brand.
// A FICTIONAL brand generated here (no client material in the repo); the Miss Coco case runs only where its local
// assets exist (outside the repo) and is skipped elsewhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyBrand, brandsRoot, createBrand, formatBrand, listBrands, readBrand, updateBrand } from '../../src/node/brand';
import { createProject, readProject, writeProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { fx, layer, project, scene } from '../../src/sdk';

const tmp: string[] = [];
const mk = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-brand-'));
  tmp.push(d);
  return d;
};
afterEach(() => {
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** a fictional brand "Lumen Café" with a logo SVG generated on the spot */
function fictional(src: string) {
  fs.writeFileSync(path.join(src, 'lumen-logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#1F3A5F"/></svg>');
  return {
    id: 'lumen-cafe', name: 'Lumen Café', base: 'premium-suave' as const,
    fonts: { display: { family: 'Playfair Display', weight: 700, caps: false, tracking: 0 } },
    palette: { background: '#FBF6EE', ink: '#2A2118', signature: '#1F3A5F', accent: '#D98E3A' },
    files: { logo: 'lumen-logo.svg' },
    tone: 'Acolhedor, sem pressa.',
    never: { text: 'Logo nunca laranja.', rules: [{ kind: 'logo-color' as const, forbidden: ['#D98E3A'] }] },
  };
}

describe('brand kits: folder, list, update', () => {
  it('create copies the files into _brands/<id>/ and writes brand.json; list/read/format see it', () => {
    const root = mk();
    const src = mk();
    const { dir, brand } = createBrand(fictional(src), { root, from: src });
    expect(dir).toBe(path.join(root, 'lumen-cafe'));
    expect(fs.existsSync(path.join(dir, 'lumen-logo.svg'))).toBe(true);
    expect(brand.base).toBe('premium-suave');
    expect(listBrands(root).map((b) => b.id)).toEqual(['lumen-cafe']);
    expect(readBrand('lumen-cafe', root).brand.name).toBe('Lumen Café');
    expect(formatBrand(brand)).toMatch(/Lumen Café \(lumen-cafe\) — sobre o estilo premium-suave[\s\S]*título: Playfair Display 700[\s\S]*Nunca: Logo nunca laranja/);
    expect(() => createBrand(fictional(src), { root, from: src })).toThrow(/já existe/);
    expect(() => createBrand({ id: 'Sem Nome' } as never, { root })).toThrow();
  });

  it('update merges fonts and palette by role and keeps the rest', () => {
    const root = mk();
    const src = mk();
    createBrand(fictional(src), { root, from: src });
    const { brand } = updateBrand('lumen-cafe', { palette: { accent: '#7A9E7E' } }, { root });
    expect(brand.palette).toMatchObject({ signature: '#1F3A5F', accent: '#7A9E7E' });
    expect(brand.fonts?.display?.family).toBe('Playfair Display');
  });

  it('the default root is MOTION_BRANDS_DIR when set', () => {
    const prev = process.env.MOTION_BRANDS_DIR;
    process.env.MOTION_BRANDS_DIR = '/tmp/kits-x';
    try {
      expect(brandsRoot()).toBe(path.resolve('/tmp/kits-x'));
    } finally {
      if (prev === undefined) delete process.env.MOTION_BRANDS_DIR;
      else process.env.MOTION_BRANDS_DIR = prev;
    }
  });
});

describe('applying a kit to a project', () => {
  it('copies the files into assets/, embeds project.brand with the asset ids and sets settings.brand', () => {
    const root = mk();
    const src = mk();
    createBrand(fictional(src), { root, from: src });
    const dir = path.join(mk(), 'video.motion');
    createProject(dir, { aspect: '9:16' });
    const r = applyBrand(dir, 'lumen-cafe', { root, background: true });
    const p = readProject(dir);
    expect(p.settings.brand).toBe('lumen-cafe');
    expect(p.settings.background).toBe('#FBF6EE');
    expect(p.brand?.assets?.logo).toBe(r.assets.logo);
    expect(p.assets.some((a) => a.id === r.assets.logo)).toBe(true);
    expect((p.brand as { files?: unknown }).files).toBeUndefined(); // kit paths stay in the kit
  });
});

describe('lint against the brand', () => {
  const branded = (layers: unknown[]) => {
    const root = mk();
    const src = mk();
    createBrand(fictional(src), { root, from: src });
    const dir = path.join(mk(), 'v.motion');
    createProject(dir, { aspect: '9:16' });
    const { assets } = applyBrand(dir, 'lumen-cafe', { root });
    const base = readProject(dir);
    const p = project({ name: 'b', aspect: '9:16', assets: base.assets, scenes: [scene('a', 3, (typeof layers === 'function' ? (layers as (l: string) => unknown[])(assets.logo!) : layers) as never[])] });
    writeProject(dir, { ...p, brand: base.brand, settings: { ...p.settings, brand: 'lumen-cafe' } });
    return lintProject(readProject(dir));
  };
  it('off-style speaks of the brand; a forbidden logo color is a style-never', () => {
    const issues = branded(((logo: string) => [
      layer.text('Café', { x: 540, y: 700, size: 140, font: 'Playfair Display', color: '#FF00AA' }),
      layer.image(logo, { name: 'Logo', x: 540, y: 1300, width: 400, height: 160, effects: [fx.tint('#D98E3A')] }),
    ]) as never);
    expect(issues.filter((i) => i.rule === 'off-style').some((i) => /cor #FF00AA fora da paleta da marca Lumen Café/.test(i.message))).toBe(true);
    expect(issues.filter((i) => i.rule === 'style-never').some((i) => /logo em #D98E3A/.test(i.message))).toBe(true);
  });
});

const MISSCOCO = 'D:/Motionlabs-bench/assets/misscoco';
describe.skipIf(!fs.existsSync(MISSCOCO))('Miss Coco (local assets only, outside the repo)', () => {
  it('kit from the official files: logo, bottle and Fredoka land in the project', () => {
    const root = mk();
    createBrand({
      id: 'misscoco', name: 'Miss Coco', base: 'premium-suave',
      fonts: { display: { family: 'Fredoka', weight: 700, caps: false, tracking: 0 } },
      palette: { background: '#F3EBD5', ink: '#2F4C34', signature: '#2F4C34', onSignature: '#F3EBD5', accent: '#FBC751', accent2: '#B7C26A', neutral: '#E6D9B8' },
      files: { logo: 'logo-verde.svg', product: ['garrafa-oficial.png'], fonts: [{ file: 'fredoka-700.woff2', family: 'Fredoka', weight: 700 }] },
      tone: 'Natural, leve e simpático.',
      never: { text: 'CAIXA ALTA na Fredoka; folhagem escura pesada.', rules: [{ kind: 'caps-font', fonts: ['Fredoka'] }] },
    }, { root, from: MISSCOCO });
    const dir = path.join(mk(), 'mc.motion');
    createProject(dir, { aspect: '9:16' });
    const r = applyBrand(dir, 'misscoco', { root, background: true });
    const p = readProject(dir);
    expect(r.assets.logo && r.assets.product?.length).toBeTruthy();
    expect(p.assets.find((a) => a.type === 'font')?.fontFamily).toBe('Fredoka');
  });
});

describe('logo-color reads the logo FILE (node side, with the project folder)', () => {
  it('an SVG that already comes golden is a style-never; without dir or with the file gone, no error and no file check', () => {
    const root = mk();
    const src = mk();
    fs.writeFileSync(path.join(src, 'ouro.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><path d="M0 0h200v80H0z" style="fill:#FFC629"/><circle cx="20" cy="20" r="10" fill="gold"/></svg>');
    createBrand({ id: 'ouro-teste', name: 'Ouro Teste', files: { logo: 'ouro.svg' }, never: { text: 'Logo nunca dourado.', rules: [{ kind: 'logo-color', forbidden: ['#FFC629'] }] } }, { root, from: src });
    const dir = path.join(mk(), 'o.motion');
    createProject(dir, { aspect: '9:16' });
    applyBrand(dir, 'ouro-teste', { root });
    const fileIssue = (o: { dir?: string }) => lintProject(readProject(dir), o).filter((i) => i.rule === 'style-never' && /o arquivo do logo/.test(i.message));
    expect(fileIssue({ dir })).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/o arquivo do logo \(ouro\.svg\) já vem em #ffc629/) })]);
    expect(fileIssue({})).toEqual([]);
    for (const f of fs.readdirSync(path.join(dir, 'assets'))) fs.rmSync(path.join(dir, 'assets', f));
    expect(() => fileIssue({ dir })).not.toThrow();
    expect(fileIssue({ dir })).toEqual([]);
  });
});
