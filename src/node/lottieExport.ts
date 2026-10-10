// Project → Lottie JSON file (node side of src/export/lottie.ts): reads the project, embeds images and fonts as data URIs.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { projectToLottie, type LottieExportOptions } from '../export/lottie';
import { assetFile } from './assetPath';
import { readProject, resolveProjectDir } from './io';
import { dotLottieBytes } from './dotLottie';
import { bundledFont, effectiveWeight } from '../render/bundledFonts';
import AdmZip from 'adm-zip';
import type { Project } from '../model/schema';
import { resolveVariables } from '../model/variables';

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const FONT_MIME: Record<string, string> = { '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' };

const dataUri = (file: string, mime: string) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
/** JSON bigger than this gets a warning (players load the whole file before the first frame). */
const BIG_JSON = 5 * 1024 * 1024;

/**
 * A raster image at most 2× the size it is drawn at (retina), as PNG/JPEG bytes in a temp file — a 4000 px photo drawn
 * at 1000 px must not travel at full resolution. Needs ffmpeg; returns null when no downscale is needed or possible.
 */
function downscaled(file: string, asset: { width?: number }, drawn: { width: number }): { file: string; mime: string } | null {
  const ext = path.extname(file).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return null;
  const target = Math.max(1, Math.round(drawn.width * 2));
  if (!asset.width || asset.width <= target * 1.05) return null;
  const jpeg = ext === '.jpg' || ext === '.jpeg';
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-')), jpeg ? 'img.jpg' : 'img.png');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `scale=${target}:-1:flags=lanczos`, ...(jpeg ? ['-q:v', '2'] : []), '-frames:v', '1', out]);
  return r.status === 0 && fs.existsSync(out) ? { file: out, mime: jpeg ? 'image/jpeg' : 'image/png' } : null;
}

/**
 * The file of a font bundled with the engine (Inter, Anton, Bebas Neue… — src/render/bundledFonts.ts, via @fontsource),
 * at the weight actually drawn (the nearest one the family has). null for families that are not bundled.
 */
export function bundledFontFile(family: string, weight: number): string | null {
  const font = bundledFont(family);
  if (!font) return null;
  const pkg = font.family.toLowerCase().replace(/\s+/g, '-');
  try {
    const dir = path.join(path.dirname(createRequire(import.meta.url).resolve(`@fontsource/${pkg}/package.json`)), 'files');
    const f = path.join(dir, `${pkg}-latin-${effectiveWeight(font.family, weight)}-normal.woff2`);
    return fs.existsSync(f) ? f : null;
  } catch {
    return null;
  }
}

export interface LottieFileResult {
  outPath: string;
  bytes: number;
  warnings: string[];
  stats: { layers: number; precomps: number; baked: number; skipped: number };
}

export type LottieFileOptions = Omit<LottieExportOptions, 'embedImage' | 'linkImage' | 'fontFile'> & { embedImages?: boolean };

/**
 * Writes the Lottie of a project folder. The output extension picks the package: `.json` (images and fonts embedded
 * as data URIs, unless `embedImages: false` → copied to images/ and fonts/ next to it), `.lottie` (dotLottie: zip with
 * manifest + the embedded JSON) or `.zip` (the JSON + images/ + fonts/ as separate files). Default: exports/<name>.json.
 */
export function exportLottie(dirOrFile: string, outPath?: string, opts: LottieFileOptions = {}): LottieFileResult {
  const dir = resolveProjectDir(dirOrFile);
  const target = path.resolve(outPath ?? path.join(dir, 'exports', `${path.basename(dir).replace(/\.motion$/, '')}.json`));
  return exportProjectLottie(readProject(dir), dir, target, opts);
}

/** Same as exportLottie, for a project object (e.g. the editor's, not saved yet) whose assets live in `dir`. */
export function exportProjectLottie(raw: Project, dir: string, outPath: string, opts: LottieFileOptions = {}): LottieFileResult {
  // the exported animation shows the variables' current values, as the MP4 does
  const project = resolveVariables(raw);
  const final = path.resolve(outPath);
  const ext = path.extname(final).toLowerCase();
  if (ext === '.lottie') {
    // dotLottie: one self-contained animation inside the zip
    const r = writeLottieJson(project, dir, `${final}.partial.json`, { ...opts, embedImages: true });
    const bytes = dotLottieBytes(JSON.parse(fs.readFileSync(r.outPath, 'utf8')), path.basename(final, ext));
    fs.rmSync(r.outPath, { force: true });
    fs.writeFileSync(final, bytes);
    return { ...r, outPath: final, bytes: bytes.length };
  }
  if (ext === '.zip') {
    // JSON + images/ + fonts/ as files, zipped
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lottie-zip-'));
    const r = writeLottieJson(project, dir, path.join(stage, `${path.basename(final, ext)}.json`), { ...opts, embedImages: false });
    const zip = new AdmZip();
    zip.addLocalFolder(stage);
    fs.mkdirSync(path.dirname(final), { recursive: true });
    zip.writeZip(final);
    fs.rmSync(stage, { recursive: true, force: true });
    return { ...r, outPath: final, bytes: fs.statSync(final).size, warnings: r.warnings.map((w) => (w.startsWith('--no-embed: copiados') ? 'imagens e fontes vão no .zip, em images/ e fonts/ ao lado do JSON' : w)) };
  }
  return writeLottieJson(project, dir, final, opts);
}

function writeLottieJson(project: Project, dir: string, target: string, opts: LottieFileOptions): LottieFileResult {
  const embed = opts.embedImages !== false;
  const extra: string[] = [];
  /** --no-embed: copy a file next to the JSON (images/…, fonts/…) and return its relative path */
  const copied = new Set<string>();
  const copyNext = (file: string, sub: string, name = path.basename(file)): string => {
    const rel = `${sub}/${name}`;
    if (!copied.has(rel)) {
      fs.mkdirSync(path.join(path.dirname(target), sub), { recursive: true });
      fs.copyFileSync(file, path.join(path.dirname(target), rel));
      copied.add(rel);
    }
    return rel;
  };
  const fontAssetFor = (family: string, weight: number): string | null => {
    // a font imported into the project (same family, nearest weight), else a bundled family (Inter, Anton, …)
    const fonts = project.assets.filter((a) => a.type === 'font' && (a.fontFamily ?? '').toLowerCase() === family.toLowerCase());
    fonts.sort((a, b) => Math.abs((a.fontWeight ?? 400) - weight) - Math.abs((b.fontWeight ?? 400) - weight));
    for (const a of fonts) {
      try {
        const file = assetFile(dir, a.relativePath);
        if (FONT_MIME[path.extname(file).toLowerCase()] && fs.existsSync(file)) return file;
      } catch {
        /* outside the project: skip */
      }
    }
    return bundledFontFile(family, weight);
  };
  /** an image reduced to 2× its drawn width (null = use the original), noted in the warnings */
  const reduce = (file: string, asset: Project['assets'][number], drawn: { width: number }) => {
    const small = downscaled(file, asset, drawn);
    if (small) extra.push(`imagem ${asset.originalName}: reduzida de ${asset.width}px para ${Math.round(drawn.width * 2)}px de largura (2× o tamanho desenhado)`);
    return small;
  };
  const r = projectToLottie(project, {
    ...opts,
    embedImage: embed
      ? (asset, drawn) => {
          try {
            const file = assetFile(dir, asset.relativePath);
            const mime = MIME[path.extname(file).toLowerCase()];
            if (!mime || !fs.existsSync(file)) return null;
            const small = reduce(file, asset, drawn);
            return small ? dataUri(small.file, small.mime) : dataUri(file, mime);
          } catch {
            return null; // path outside the project: never read it
          }
        }
      : undefined,
    linkImage: embed
      ? undefined
      : (asset, drawn) => {
          try {
            const file = assetFile(dir, asset.relativePath);
            if (!fs.existsSync(file)) return null;
            // the same 2× reduction as the embedded JSON (a 40 MB original must not travel next to it either)
            const small = reduce(file, asset, drawn);
            if (!small) return copyNext(file, 'images');
            const base = path.basename(file, path.extname(file));
            return copyNext(small.file, 'images', `${base}${path.extname(small.file)}`);
          } catch {
            return null;
          }
        },
    fontFile: !embed
      ? (family, weight) => {
          const file = fontAssetFor(family, weight);
          return file ? copyNext(file, 'fonts') : null;
        }
      : (family, weight) => {
          const file = fontAssetFor(family, weight);
          return file ? dataUri(file, FONT_MIME[path.extname(file).toLowerCase()] ?? 'font/woff2') : null;
        },
  });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const text = JSON.stringify(r.json);
  fs.writeFileSync(target, text);
  const bytes = Buffer.byteLength(text);
  if (bytes > BIG_JSON)
    extra.push(`arquivo grande: ${(bytes / 1024 / 1024).toFixed(1)} MB — o player baixa tudo antes do 1º quadro; use --no-embed (imagens e fontes em arquivos ao lado) ou imagens menores`);
  if (copied.size) extra.push(`--no-embed: copiados para ${path.dirname(target)} → ${[...copied].join(', ')} — publique essas pastas junto com o JSON`);
  return { outPath: target, bytes, warnings: [...r.warnings, ...extra], stats: r.stats };
}
