import { analyzeAsset, audioFileProblem, probeDuration } from '../src/audio/decode';
import { parseCube } from '../src/model/lut';
import { checkModelFile } from '../src/render/model3d/check';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type { Project } from '../src/model/schema';
import { formatIssues, validateProject } from '../src/node/io';
import { ensureVideoFrames, probeVideo, VIDEO_EXTENSIONS } from '../src/node/video';
import { FileLockedError, readTextWithRetry, writeFileAtomic } from '../src/node/fsRetry';
import { markOwnWrite } from './watch';

export const ROOT_DIR = path.resolve(import.meta.dirname, '..');
/** size limit of an uploaded file body (assets, brand kit files, zips) */
export const UPLOAD_LIMIT = '1gb';
/** Read at call time so CLIs can set MOTION_PROJECTS_DIR / MOTION_EXPORTS_DIR after importing this module. */
export function projectsDir(): string {
  const dir = path.resolve(process.env.MOTION_PROJECTS_DIR ?? path.join(ROOT_DIR, 'projects'));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
export function exportsDir(): string {
  const dir = path.resolve(process.env.MOTION_EXPORTS_DIR ?? path.join(ROOT_DIR, 'exports'));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
export const STAGING_DIR = path.join(os.tmpdir(), 'motionlabs-staging');


export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function safeName(name: string): string {
  const cleaned = name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '-');
  return cleaned.slice(0, 80) || 'arquivo';
}

/** Resolves `rel` inside `dir`, refusing paths that escape it. */
export function resolveInside(dir: string, rel: string): string {
  const base = path.resolve(dir);
  const full = path.resolve(base, rel);
  if (full !== base && !full.startsWith(base + path.sep)) throw new HttpError(400, 'Caminho inválido');
  return full;
}

/** Removes staging dirs (unsaved working copies) older than `days` — they pile up, one per template opened (QA P3-81). */
export function cleanStaging(days = 3): number {
  if (!fs.existsSync(STAGING_DIR)) return 0;
  const limit = Date.now() - days * 86_400_000;
  let n = 0;
  for (const name of fs.readdirSync(STAGING_DIR)) {
    const p = path.join(STAGING_DIR, name);
    try {
      if (fs.statSync(p).mtimeMs < limit) {
        fs.rmSync(p, { recursive: true, force: true });
        n++;
      }
    } catch {
      /* in use / locked: next time */
    }
  }
  return n;
}

/** A read-only ready-made project: a template (examples/projects) or a feature demo (projects/*-demo.motion). */
export function isReadOnlyTemplate(dir: string): boolean {
  const abs = path.resolve(dir);
  const inside = (root: string) => {
    const rel = path.relative(root, abs);
    return !rel.startsWith('..') && !path.isAbsolute(rel);
  };
  if (inside(path.join(ROOT_DIR, 'examples', 'projects'))) return true;
  return inside(projectsDir()) && /-demo\.motion$/i.test(abs.split(/[\\/]/).find((seg) => /\.motion$/i.test(seg)) ?? '');
}

export function newStagingDir(): string {
  const dir = path.join(STAGING_DIR, `${randomUUID()}.motion`);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  return dir;
}

export function assetTypeOf(name: string): 'image' | 'svg' | 'font' | 'audio' | 'video' | 'lut' | 'model' | 'material' | null {
  const ext = path.extname(name).toLowerCase();
  if (VIDEO_EXTENSIONS.includes(ext)) return 'video';
  if (['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'].includes(ext)) return 'audio';
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return 'image';
  if (ext === '.svg') return 'svg';
  if (['.ttf', '.otf', '.woff2', '.woff'].includes(ext)) return 'font';
  if (ext === '.cube') return 'lut';
  if (ext === '.glb' || ext === '.obj') return 'model';
  if (ext === '.mtl') return 'material';
  return null;
}

/** Stores the uploaded bytes unchanged under assets/. Same content → same file. */
export function storeAsset(dir: string, originalName: string, data: Buffer) {
  const type = assetTypeOf(originalName);
  if (!type) throw new HttpError(400, `Formato não suportado: ${originalName}. Use PNG, JPG, WebP, SVG, TTF, OTF, WOFF2, áudio (MP3, WAV, M4A, AAC, OGG, FLAC) vídeo (MP4, MOV, M4V, WebM) LUT 3D (.cube) ou modelo 3D (.glb, .obj + .mtl e texturas).`);
  if (type === 'lut') {
    try {
      parseCube(data.toString('utf8'));
    } catch (e) {
      throw new HttpError(400, `LUT inválido (${originalName}): ${(e as Error).message}`);
    }
  }
  let triangles: number | undefined;
  if (type === 'model' || type === 'material') {
    try {
      triangles = checkModelFile(new Uint8Array(data), path.extname(originalName)).triangles || undefined;
    } catch (e) {
      throw new HttpError(400, `${type === 'model' ? 'Modelo 3D' : 'Material'} inválido (${originalName}): ${(e as Error).message}`);
    }
  }
  const hash = createHash('sha256').update(data).digest('hex');
  const ext = path.extname(originalName).toLowerCase();
  const stem = safeName(path.basename(originalName, path.extname(originalName)));
  const relativePath = `assets/${hash.slice(0, 12)}-${stem}${ext}`;
  const full = resolveInside(dir, relativePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const isNew = !fs.existsSync(full);
  if (isNew) fs.writeFileSync(full, data);
  if (type === 'video') {
    let info;
    try {
      info = probeVideo(full);
    } catch (e) {
      if (isNew) fs.rmSync(full, { force: true });
      throw new HttpError(400, (e as Error).message);
    }
    const asset = { originalName, relativePath, type, hash, ...info };
    // start extracting the frame cache now; /api/video-frame waits for it if the editor asks first
    ensureVideoFrames(dir, { id: '', ...asset }).catch(() => undefined);
    return asset;
  }
  if (type === 'audio') {
    const problem = audioFileProblem(full);
    if (problem) {
      if (isNew) fs.rmSync(full, { force: true });
      throw new HttpError(400, `Áudio inválido: ${problem}`);
    }
    // duration + analysis (beat grid, loudness envelope) written next to the file; best effort without ffmpeg
    const duration = probeDuration(full) ?? undefined;
    try {
      if (!fs.existsSync(`${full}.analysis.json`)) analyzeAsset(dir, { id: '', originalName, relativePath, type, hash });
    } catch {
      /* ignore: the editor works without the analysis */
    }
    return { originalName, relativePath, type, hash, ...(duration ? { duration } : {}) };
  }
  // models: the .mtl / textures an .obj names are found by file name among the project's assets (upload them too)
  return { originalName, relativePath, type, hash, ...(type === 'model' && triangles ? { triangles } : {}) };
}

export function readProject(dir: string): Project {
  const file = path.join(dir, 'project.json');
  if (!fs.existsSync(file)) throw new HttpError(404, `project.json não encontrado em ${dir}`);
  let text: string;
  try {
    text = readTextWithRetry(file);
  } catch (e) {
    // locked by another program (antivirus, editor): a 409 with what to do, not "JSON inválido"
    throw new HttpError(e instanceof FileLockedError ? 409 : 500, (e as Error).message);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new HttpError(400, `project.json inválido (JSON): ${(e as Error).message}`);
  }
  // the same validation and message list as `motionlabs validate`, never a raw schema dump
  const r = validateProject(data);
  if (!r.ok) throw new HttpError(400, `project.json não passou na validação (${file}):\n${formatIssues(r.issues)}`);
  return r.project;
}

/**
 * Saves only what `motionlabs validate` accepts: the full validation (references, paths, procedurals, components),
 * not just the schema — so the editor can never write a project the CLI/MCP would refuse.
 */
export function writeProject(dir: string, project: Project) {
  const r = validateProject(project);
  if (!r.ok) throw new HttpError(400, `Projeto inválido — nada foi gravado:\n${formatIssues(r.issues)}`);
  const valid = r.project;
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  try {
    writeFileAtomic(path.join(dir, 'project.json'), JSON.stringify(valid, null, 2));
  } catch (e) {
    if (e instanceof FileLockedError) throw new HttpError(409, e.message);
    throw e;
  }
  markOwnWrite(dir); // gravação do próprio Studio: o vigia de project.json não a trata como mudança de fora
}

export function listProjects() {
  const root = projectsDir();
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.endsWith('.motion') && fs.existsSync(path.join(root, d.name, 'project.json')))
    .map((d) => {
      const dir = path.join(root, d.name);
      return { name: d.name.replace(/\.motion$/, ''), dir, modified: fs.statSync(path.join(dir, 'project.json')).mtimeMs };
    })
    .sort((a, b) => b.modified - a.modified);
}

export function projectDirFor(name: string): string {
  return path.join(projectsDir(), `${safeName(name)}.motion`);
}

/** Copies assets referenced by the project from one folder to another. */
export function copyAssets(fromDir: string, toDir: string, project: Project) {
  for (const a of project.assets) {
    const src = resolveInside(fromDir, a.relativePath);
    const dst = resolveInside(toDir, a.relativePath);
    if (src === dst || !fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

export function zipProject(dir: string): Buffer {
  const project = readProject(dir);
  const zip = new AdmZip();
  zip.addLocalFile(path.join(dir, 'project.json'));
  for (const a of project.assets) {
    const full = resolveInside(dir, a.relativePath);
    if (fs.existsSync(full)) zip.addLocalFile(full, path.posix.dirname(a.relativePath));
  }
  return zip.toBuffer();
}

export function unzipProject(data: Buffer, name: string): string {
  const zip = new AdmZip(data);
  const entries = zip.getEntries();
  // accept zips with project.json at the root or inside a single folder
  const pj = entries.find((e) => !e.isDirectory && path.posix.basename(e.entryName) === 'project.json' && e.entryName.split('/').length <= 2);
  if (!pj) throw new HttpError(400, 'O .zip não contém project.json');
  const prefix = pj.entryName.slice(0, -'project.json'.length);
  let dir = projectDirFor(name);
  let n = 2;
  while (fs.existsSync(dir)) dir = projectDirFor(`${name}-${n++}`);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const e of entries) {
    if (e.isDirectory || !e.entryName.startsWith(prefix)) continue;
    const rel = e.entryName.slice(prefix.length);
    if (/^\.motionlabs\//.test(rel)) continue; // histórico/pedidos do Studio não viajam no .zip
    const out = resolveInside(dir, rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, e.getData());
  }
  readProject(dir); // validate
  return dir;
}

/**
 * Ready-made projects the "Novo projeto" dialog offers: examples/projects/*.motion, plus the demos in the default
 * projects folder (*-demo.motion). Read loosely (name, format, length) — the editor opens them as unsaved copies.
 */
export function listTemplates(): { name: string; dir: string; aspect: string; width: number; height: number; durationSec: number; scenes: number }[] {
  const roots = [path.join(ROOT_DIR, 'examples', 'projects'), path.join(ROOT_DIR, 'projects')];
  const out: ReturnType<typeof listTemplates> = [];
  for (const [i, root] of roots.entries()) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root)) {
      if (!entry.endsWith('.motion') || (i === 1 && !entry.endsWith('-demo.motion'))) continue;
      const dir = path.join(root, entry);
      try {
        const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')) as Project;
        out.push({ name: p.name, dir, aspect: p.settings.aspect, width: p.settings.width, height: p.settings.height, durationSec: p.settings.durationSec, scenes: p.scenes.length });
      } catch {
        /* not a readable project: not offered */
      }
    }
  }
  return out;
}
