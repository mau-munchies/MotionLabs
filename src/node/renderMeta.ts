/**
 * Impressão digital do render e o meta de cada render (`<projeto>/.motionlabs/renders/<id>.meta.json`).
 * O meta fica no projeto, não ao lado do vídeo: não suja `exports/` (que vai ao cliente), vale para `out` fora do
 * projeto e o Studio lê o mesmo arquivo. Não importa engine.ts nem Playwright (project_read usa).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeProject } from '../model/project';
import { parseProject } from '../model/schema';
import { GIF_DEFAULTS, type ExportFormat } from '../../server/formats';
import { renameWithRetry } from './fsRetry';
import { readProject, resolveProjectDir } from './io';
import { sourceHash } from './renderBundle';

export interface RenderOpts {
  format: ExportFormat;
  transparent?: boolean;
  gif?: { fps?: number; width?: number };
  draft?: boolean;
}

export interface RenderMeta {
  version: 1;
  id: string;
  out: string;
  status: 'rendering' | 'done' | 'error';
  fingerprint: string;
  opts: RenderOpts;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  frames: number;
  reused?: boolean;
  startedAt: number;
  finishedAt?: number;
  seconds?: number;
  bytes?: number | null;
  failure?: { code: string; phrase: string; action: string };
}

export type RenderState = 'none' | 'current' | 'stale' | 'gone' | 'failed' | 'rendering';

const KEEP = 20;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** JSON com as chaves em ordem alfabética em todo objeto e sem `undefined`. */
export function canonicalJson(v: unknown): string {
  const sort = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(sort);
    if (x && typeof x === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(x as object).sort()) {
        const val = (x as Record<string, unknown>)[k];
        if (val !== undefined) o[k] = sort(val);
      }
      return o;
    }
    return x;
  };
  return JSON.stringify(sort(v));
}

let engineId: string | null = null;
function engine(): string {
  if (!engineId) {
    const root = path.resolve(import.meta.dirname, '..', '..');
    let version = '0';
    try {
      version = String(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version ?? '0');
    } catch {
      /* sem package.json: só o hash das fontes */
    }
    engineId = `${version}+${sourceHash()}`;
  }
  return engineId;
}

function normalizedOpts(opts: RenderOpts) {
  return {
    format: opts.format,
    transparent: !!opts.transparent,
    gif: opts.format === 'gif' ? { fps: opts.gif?.fps ?? GIF_DEFAULTS.fps, width: opts.gif?.width ?? GIF_DEFAULTS.width } : null,
    draft: !!opts.draft,
  };
}

/** 16 hex que mudam quando muda qualquer coisa que muda o vídeo: projeto, assets no disco, opções, motor. */
export function renderFingerprint(dir: string, opts: RenderOpts): string {
  const d = resolveProjectDir(dir);
  const project = parseProject(readProject(d));
  normalizeProject(project);
  // todos os assets, não só os usados: fontes são achadas por nome
  const assets = project.assets.map((a) => {
    let size = -1;
    let mtime = -1;
    try {
      const st = fs.statSync(path.join(d, a.relativePath));
      size = st.size;
      mtime = Math.floor(st.mtimeMs);
    } catch {
      /* arquivo sumido */
    }
    return { id: a.id, hash: a.hash, size, mtime };
  });
  return sha256(canonicalJson({ project, assets, opts: normalizedOpts(opts), engine: engine() })).slice(0, 16);
}

/** 12 hex do caminho absoluto do vídeo (minúsculas no Windows). */
export function renderMetaId(out: string): string {
  const abs = path.resolve(out);
  return sha256(process.platform === 'win32' ? abs.toLowerCase() : abs).slice(0, 12);
}

const rendersDir = (dir: string) => path.join(resolveProjectDir(dir), '.motionlabs', 'renders');

/** Grava o meta (atômico) e poda para os 20 mais recentes. Nunca lança. */
export function writeRenderMeta(dir: string, meta: Omit<RenderMeta, 'id' | 'version'>): void {
  try {
    const folder = rendersDir(dir);
    fs.mkdirSync(folder, { recursive: true });
    const id = renderMetaId(meta.out);
    const full: RenderMeta = { ...meta, version: 1, id };
    const file = path.join(folder, `${id}.meta.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(full, null, 2) + '\n');
    renameWithRetry(tmp, file);
    const files = fs
      .readdirSync(folder)
      .filter((f) => f.endsWith('.meta.json') && f !== `${id}.meta.json`)
      .map((f) => ({ f, t: fs.statSync(path.join(folder, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t || a.f.localeCompare(b.f));
    // o recém-gravado sempre fica; sobram KEEP - 1 dos outros
    for (const old of files.slice(KEEP - 1)) fs.rmSync(path.join(folder, old.f), { force: true });
  } catch {
    /* o meta é informativo: nunca derruba um render */
  }
}

function parseMeta(file: string): RenderMeta | null {
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8')) as RenderMeta;
    return m && m.version === 1 ? m : null;
  } catch {
    return null;
  }
}

export function readRenderMeta(dir: string, out: string): RenderMeta | null {
  return parseMeta(path.join(rendersDir(dir), `${renderMetaId(out)}.meta.json`));
}

/** O meta de maior `startedAt` do projeto. */
export function lastRenderMeta(dir: string): RenderMeta | null {
  const folder = rendersDir(dir);
  let names: string[];
  try {
    names = fs.readdirSync(folder).filter((f) => f.endsWith('.meta.json'));
  } catch {
    return null;
  }
  let best: RenderMeta | null = null;
  for (const n of names) {
    const m = parseMeta(path.join(folder, n));
    if (m && (!best || m.startedAt > best.startedAt)) best = m;
  }
  return best;
}

export function renderStatus(
  dir: string,
  out: string,
  opts: RenderOpts,
): { state: RenderState; fingerprint: string; meta: RenderMeta | null } {
  const meta = readRenderMeta(dir, out);
  const fingerprint = renderFingerprint(dir, opts);
  const done = (state: RenderState) => ({ state, fingerprint, meta });
  if (!meta) return done('none');
  if (meta.status === 'rendering') return done('rendering');
  if (meta.status === 'error') return done('failed');
  let size: number | null = null;
  try {
    size = fs.statSync(out).size;
  } catch {
    /* ausente */
  }
  if (size === null || (meta.bytes != null && meta.bytes !== size)) return done('gone');
  if (meta.fingerprint !== fingerprint) return done('stale');
  return done('current');
}

/**
 * O critério único de "o export está em dia": a impressão digital (renderStatus) quando há meta do render;
 * só sem meta cai na data do arquivo (MP4 mais novo que o project.json). render_video, project_review e
 * video_check usam este, para que "rode render_video" só apareça quando o render_video de fato refaz.
 * Arquivo ausente nunca está em dia.
 */
export function isExportCurrent(dir: string, out: string, opts?: RenderOpts): boolean {
  try {
    if (!fs.statSync(out).isFile()) return false;
  } catch {
    return false;
  }
  const meta = readRenderMeta(dir, out);
  if (meta) {
    try {
      return renderStatus(dir, out, opts ?? meta.opts).state === 'current';
    } catch {
      /* project.json ilegível: cai na data */
    }
  }
  try {
    return fs.statSync(out).mtimeMs >= fs.statSync(path.join(resolveProjectDir(dir), 'project.json')).mtimeMs;
  } catch {
    return true; // sem project.json legível: o review/check já falham por outro lado
  }
}

export function formatRenderLine(meta: RenderMeta, state: RenderState, where: (p: string) => string): string {
  const txt: Record<RenderState, string> = {
    none: 'nenhum',
    current: 'atualizado',
    stale: 'desatualizado (o projeto mudou depois; render_video refaz)',
    gone: 'o arquivo sumiu ou foi trocado',
    failed: `falhou: ${meta.failure?.code ?? 'erro'}`,
    rendering: 'renderizando ou interrompido',
  };
  return `último export: ${where(meta.out)} · ${meta.opts.format} · ${txt[state]}`;
}
