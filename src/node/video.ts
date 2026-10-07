/**
 * Video assets: metadata (ffprobe) and the frame cache the renderer draws from. Frames are extracted once per clip,
 * at the clip's native frame rate (capped at 60), into `<project>/.cache/video/<hash>/000000.jpg…` — written to a
 * temporary folder and renamed when complete, so a half-extracted cache is never used. Frame i shows source time
 * [i/fps, (i+1)/fps) (see src/render/video.ts).
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Asset } from '../model/schema';
import { videoFrameCount } from '../render/video';
import { assetFile } from './assetPath';
import { renameWithRetry } from './fsRetry';

export const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.m4v', '.webm'];
/** frames are scaled down to fit this box (bigger buys nothing in a 1080p/4K export of a 2D layer) */
const MAX_SIDE = 2048;
const MAX_FPS = 60;
const CACHE_VERSION = 1;

export interface VideoInfo {
  width: number;
  height: number;
  /** frame rate of the frame cache (native, capped at 60) */
  fps: number;
  duration: number;
  hasAudio: boolean;
}

const rate = (s: string | undefined) => {
  const [a, b] = String(s ?? '').split('/').map(Number);
  const v = b ? a / b : a;
  return Number.isFinite(v) && v > 0 ? v : 0;
};

type ProbeStream = Record<string, unknown> & { tags?: Record<string, string>; side_data_list?: { rotation?: number }[] };

function ffprobe(file: string): { streams?: ProbeStream[]; format?: { duration?: string } } {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,pix_fmt:stream_tags=rotate,alpha_mode:stream_side_data=rotation:format=duration', '-of', 'json', file], {
    encoding: 'utf8',
  });
  if (r.error) throw new Error('ffprobe não foi encontrado no PATH (vem com o ffmpeg): é preciso para importar vídeo.');
  if (r.status !== 0) throw new Error(`não foi possível ler o vídeo ${path.basename(file)}: ${String(r.stderr).trim().split('\n')[0]}`);
  return JSON.parse(r.stdout);
}

/**
 * Rotation (phone videos: display matrix or the old "rotate" tag) and transparency (VP9 WebM keeps alpha in a side
 * stream: tags.alpha_mode = 1; ProRes 4444 & co. report a yuva pix_fmt).
 */
export function videoStreamInfo(file: string): { rotation: number; alpha: boolean; vp9: boolean } {
  const v = ffprobe(file).streams?.find((s) => s.codec_type === 'video');
  const rotation = Number(v?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0) || 0;
  return { rotation, alpha: String(v?.pix_fmt ?? '').startsWith('yuva') || v?.tags?.alpha_mode === '1', vp9: v?.codec_name === 'vp9' };
}

/** Size, frame rate, length and audio presence of a video file (ffprobe). Throws a readable error. */
export function probeVideo(file: string): VideoInfo {
  const j = ffprobe(file);
  const v = j.streams?.find((s) => s.codec_type === 'video');
  if (!v) throw new Error(`${path.basename(file)} não tem trilha de vídeo`);
  const fps = rate(String(v.avg_frame_rate)) || rate(String(v.r_frame_rate));
  const duration = Number(j.format?.duration);
  if (!fps || !(duration > 0)) throw new Error(`${path.basename(file)}: não deu para ler a taxa de quadros/duração`);
  // ffmpeg applies the rotation when decoding (the cached frames are upright): the size must be the upright one
  const rot = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)) % 180;
  const [w, h] = rot === 90 ? [Number(v.height), Number(v.width)] : [Number(v.width), Number(v.height)];
  return {
    width: w,
    height: h,
    fps: Math.round(Math.min(fps, MAX_FPS) * 1000) / 1000,
    duration: Math.round(duration * 1000) / 1000,
    hasAudio: Boolean(j.streams?.some((s) => s.codec_type === 'audio')),
  };
}

/** `<project>/.cache/video/<hash>` — the hash is checked, so a crafted one cannot point outside the cache. */
export function frameCacheDir(projectDir: string, asset: Pick<Asset, 'hash'>): string {
  if (!/^[a-f0-9]{16,128}$/.test(asset.hash)) throw new Error(`hash de asset inválido: ${asset.hash}`);
  return path.join(path.resolve(projectDir), '.cache', 'video', asset.hash.slice(0, 24));
}

interface CacheInfo {
  version: number;
  fps: number;
  frames: number;
  /** jpg, or png for clips with transparency (absent in caches written before alpha support = jpg) */
  ext?: 'jpg' | 'png';
}

function readCache(dir: string): CacheInfo | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'cache.json'), 'utf8')) as CacheInfo;
  } catch {
    return null;
  }
}

function usable(info: CacheInfo | null, asset: Asset): info is CacheInfo {
  return Boolean(info && info.version === CACHE_VERSION && info.fps === asset.fps && info.frames > 0);
}

const frameName = (i: number, ext = 'jpg') => `${String(i).padStart(6, '0')}.${ext}`;
const inflight = new Map<string, Promise<CacheInfo>>();

function videoAsset(asset: Asset): asserts asset is Asset & { fps: number; duration: number } {
  if (asset.type !== 'video') throw new Error(`o asset ${asset.id} não é de vídeo (é ${asset.type})`);
  if (!asset.fps || !asset.duration) throw new Error(`o vídeo ${asset.originalName} não tem fps/duração (reimporte o arquivo)`);
}

/** Extracts the clip's frames (once; concurrent calls share the job). Resolves with the cache folder and frame count. */
export function ensureVideoFrames(projectDir: string, asset: Asset): Promise<{ dir: string; frames: number; ext: 'jpg' | 'png' }> {
  videoAsset(asset);
  const dir = frameCacheDir(projectDir, asset);
  const cached = readCache(dir);
  if (usable(cached, asset)) return Promise.resolve({ dir, frames: cached.frames, ext: cached.ext ?? 'jpg' });
  let job = inflight.get(dir);
  if (!job) {
    job = extract(projectDir, asset, dir).finally(() => inflight.delete(dir));
    inflight.set(dir, job);
  }
  return job.then((info) => ({ dir, frames: info.frames, ext: info.ext ?? 'jpg' }));
}

async function extract(projectDir: string, asset: Asset & { fps: number; duration: number }, dir: string): Promise<CacheInfo> {
  const src = assetFile(projectDir, asset.relativePath);
  const tmp = `${dir}.tmp-${process.pid}-${Date.now()}`;
  fs.mkdirSync(tmp, { recursive: true });
  const expected = videoFrameCount(asset.duration, asset.fps);
  // transparent clips: PNG frames (and libvpx for VP9, whose native decoder drops the alpha side stream)
  const { alpha, vp9 } = videoStreamInfo(src);
  const ext = alpha ? 'png' : 'jpg';
  const args = [
    '-v', 'error', ...(alpha && vp9 ? ['-c:v', 'libvpx-vp9'] : []), '-i', src, '-an', '-sn',
    '-vf', `fps=${asset.fps},scale=w='min(iw,${MAX_SIDE})':h='min(ih,${MAX_SIDE})':force_original_aspect_ratio=decrease:flags=lanczos`,
    ...(alpha ? ['-pix_fmt', 'rgba'] : ['-q:v', '3']), '-start_number', '0', '-frames:v', String(expected), path.join(tmp, `%06d.${ext}`),
  ];
  try {
    await new Promise<void>((resolve, reject) => {
      const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      p.stderr.on('data', (d) => (err += d));
      p.on('error', () => reject(new Error('ffmpeg não foi encontrado no PATH: é preciso para usar vídeo.')));
      p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg falhou ao extrair os frames de ${asset.originalName}: ${err.trim().split('\n')[0]}`))));
    });
    const frames = fs.readdirSync(tmp).filter((f) => f.endsWith(`.${ext}`)).length;
    if (!frames) throw new Error(`nenhum frame extraído de ${asset.originalName}`);
    const info: CacheInfo = { version: CACHE_VERSION, fps: asset.fps, frames, ext };
    fs.writeFileSync(path.join(tmp, 'cache.json'), JSON.stringify(info));
    fs.rmSync(dir, { recursive: true, force: true });
    renameWithRetry(tmp, dir);
    return info;
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** File of frame `index` (clamped to the clip), extracting the cache first when needed. */
export async function videoFrameFile(projectDir: string, asset: Asset, index: number): Promise<string> {
  const { dir, frames, ext } = await ensureVideoFrames(projectDir, asset);
  const i = Math.min(Math.max(0, Math.floor(index) || 0), frames - 1);
  return path.join(dir, frameName(i, ext));
}

/** Starts extracting every video of the project in the background (import, `motionlabs assets`); errors are returned, not thrown. */
export async function prepareVideoFrames(projectDir: string, assets: Asset[]): Promise<{ asset: Asset; frames?: number; error?: string }[]> {
  return Promise.all(
    assets
      .filter((a) => a.type === 'video')
      .map((a) =>
        ensureVideoFrames(projectDir, a).then(
          (r) => ({ asset: a, frames: r.frames }),
          (e: Error) => ({ asset: a, error: e.message }),
        ),
      ),
  );
}
