import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { AssetSchema, type Asset } from '../src/model/schema';
import { readOrBuildWaveform } from '../src/node/waveform';
import { HttpError } from './files';

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];

/**
 * Mídia da linha do tempo, pelo id do asset (nunca por caminho):
 *   GET /api/waveform?dir=&asset=&h= → { version, duration, peaks } (≤ 2000 pontos; o cache fica em .motionlabs/cache/)
 * `h` (o hash do asset) acha o áudio de um projeto novo, ainda sem project.json.
 */
export function registerMediaRoutes(app: Express) {
  app.get('/api/waveform', (req: Request, res: Response, next: NextFunction) => {
    try {
      const dir = path.resolve(param(req.query.dir, 'dir'));
      const id = param(req.query.asset, 'asset');
      const asset = projectAudio(dir, id) ?? unsavedAudio(dir, String(req.query.h ?? ''));
      if (!asset || !fs.existsSync(path.join(dir, asset.relativePath))) throw new HttpError(404, `áudio inexistente: ${id}`);
      let wave;
      try {
        wave = readOrBuildWaveform(dir, asset);
      } catch (e) {
        throw new HttpError(400, e instanceof Error ? e.message : String(e));
      }
      // the URL carries the asset hash: the peaks of a file never change
      res.set('Cache-Control', 'private, max-age=31536000, immutable').json(wave);
    } catch (e) {
      next(e);
    }
  });
}

function param(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v) throw new HttpError(400, `Parâmetro ausente: ${name}`);
  return v;
}

/** The audio asset `id` of the folder's project.json (validated one by one: a broken asset elsewhere does not matter). */
function projectAudio(dir: string, id: string): Asset | undefined {
  const file = path.join(dir, 'project.json');
  if (!fs.existsSync(file)) return undefined;
  let list: unknown[] = [];
  try {
    list = (JSON.parse(fs.readFileSync(file, 'utf8')) as { assets?: unknown[] }).assets ?? [];
  } catch {
    return undefined;
  }
  for (const raw of list) {
    const r = AssetSchema.safeParse(raw);
    if (r.success && r.data.type === 'audio' && r.data.id === id) return r.data;
  }
  return undefined;
}

/** A soundtrack uploaded by the editor but not saved yet: found by its hash among the files storeAsset wrote. */
function unsavedAudio(dir: string, hash: string): Asset | undefined {
  if (!/^[a-f0-9]{16,128}$/.test(hash)) return undefined;
  const assetsDir = path.join(dir, 'assets');
  const name = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir).find((f) => f.startsWith(`${hash.slice(0, 12)}-`) && AUDIO_EXTENSIONS.includes(path.extname(f).toLowerCase()))
    : undefined;
  if (!name) return undefined;
  return { id: `as_${hash.slice(0, 10)}`, originalName: name, relativePath: `assets/${name}`, type: 'audio', hash } as Asset;
}
