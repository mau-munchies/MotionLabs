/**
 * Falhas de render com motivo e ação: o agente lê "Render falhou (<code>): <motivo>\n→ <o que fazer>" em vez do
 * stderr cru do ffmpeg ou de um errno. Também a checagem de disco antes de renderizar e o vigia de travamento.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DOCTOR_POINTER, installHint } from './doctor';

export type RenderFailCode =
  | 'disk_full' | 'file_locked' | 'no_permission' | 'ffmpeg_missing' | 'encoder_missing' | 'bad_audio' | 'missing_file'
  | 'browser_missing' | 'page_error' | 'stalled' | 'cancelled' | 'invalid_project' | 'unknown';

export interface RenderFailure {
  code: RenderFailCode;
  phrase: string;
  action: string;
  /** últimos 400 caracteres de `message + log` */
  detail: string;
}

export class RenderError extends Error {
  constructor(public failure: RenderFailure) {
    const extra = failure.code === 'unknown' || failure.code === 'encoder_missing' ? `\n${failure.detail}` : '';
    super(`Render falhou (${failure.code}): ${failure.phrase}\n→ ${failure.action}${extra}`);
    this.name = 'RenderError';
  }
}

const firstLine = (s: string) => s.split(/\r?\n/, 1)[0] ?? '';

export function classifyRenderFailure(e: { message: string; code?: string; log?: string }): RenderFailure {
  const text = e.log ? `${e.message}\n${e.log}` : e.message;
  const detail = text.slice(-400);
  const has = (re: RegExp) => re.test(text);
  const code = e.code;
  const msg = e.message.trim();
  const make = (c: RenderFailCode, phrase: string, action: string): RenderFailure => ({ code: c, phrase, action, detail });

  if (code === 'ENOSPC' || has(/\bENOSPC\b|No space left on device|not enough space on the disk/i)) {
    return make(
      'disk_full',
      msg.startsWith('espaço insuficiente') ? firstLine(msg) : 'o disco encheu durante o render',
      'libere espaço nesse disco ou passe out numa pasta de outro disco (o arquivo parcial foi apagado)',
    );
  }
  if (code === 'EBUSY' || has(/\bEBUSY\b|resource busy or locked|being used by another process/i) || ((code === 'EPERM' || has(/\bEPERM\b/)) && /rename/.test(msg))) {
    return make('file_locked', 'o arquivo de saída está aberto em outro programa (player, editor, antivírus)', 'feche o arquivo e renderize de novo, ou passe outro out');
  }
  if (code === 'EACCES' || code === 'EPERM' || has(/\bEACCES\b|\bEPERM\b|Permission denied|operation not permitted/i)) {
    return make('no_permission', 'sem permissão para gravar na pasta de saída', 'passe out numa pasta sua (p.ex. <projeto>/exports)');
  }
  if (has(/ffmpeg não foi encontrado/)) return make('ffmpeg_missing', firstLine(msg), `${installHint('ffmpeg')}. ${DOCTOR_POINTER}`);
  if (has(/Unknown encoder|Encoder .* not found/i)) {
    return make('encoder_missing', 'o ffmpeg instalado não tem o codificador deste formato', `instale o ffmpeg completo: ${installHint('ffmpeg')}; ou exporte em mp4`);
  }
  if (has(/não conseguiu ler o áudio/)) {
    return make('bad_audio', firstLine(msg), 'reimporte esse áudio (asset_import) ou tire o clipe de project.audio');
  }
  if (code === 'ENOENT' || has(/\bENOENT\b|No such file or directory/)) {
    return make('missing_file', 'um arquivo que o render usa sumiu', 'project_validate lista os assets faltando; reimporte com asset_import');
  }
  if (has(/Chromium headless/)) return make('browser_missing', 'o navegador do render não abriu', `${installHint('browser')}. ${DOCTOR_POINTER}`);
  if (has(/Erro na página de render|recarregou no meio/)) {
    return make('page_error', firstLine(msg), 'render_stills no trecho mostra a camada com problema; project_lint também');
  }
  if (/^travou:/.test(msg)) {
    return make('stalled', msg, 'feche outros renders e programas pesados e tente de novo; se repetir, render_stills perto do quadro onde parou');
  }
  if (/^cancelled$/.test(msg)) return make('cancelled', 'o render foi cancelado', 'renderize de novo se ainda precisar');
  if (has(/precisam ser números pares|formato desconhecido|draft só/)) {
    return make('invalid_project', msg, 'corrija settings (largura/altura pares) ou o formato e renderize de novo');
  }
  return make('unknown', `o render falhou: ${firstLine(msg)}`, 'tente de novo; se repetir, project_validate e render_stills no trecho');
}

const mb = (b: number) => Math.round(b / 2 ** 20);

/** Bytes livres no disco de `dir` (o ancestral mais próximo que existe), ou null se não der para saber. */
export function freeBytes(dir: string): number | null {
  try {
    let p = path.resolve(dir);
    while (!fs.existsSync(p)) {
      const up = path.dirname(p);
      if (up === p) break;
      p = up;
    }
    const s = fs.statfsSync(p);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

/** O que o render precisa livre: a estimativa com folga de 50% e mais 64 MB. */
export const renderNeedBytes = (estimate: number): number => Math.ceil(estimate * 1.5) + 64 * 2 ** 20;

/** Recusa antes de gastar o render se o disco da saída não tem o espaço necessário (sem saber o livre, deixa passar). */
export function diskPreflight(outPath: string, needBytes: number, free: (dir: string) => number | null = freeBytes): void {
  const dir = path.dirname(outPath);
  const livre = free(dir);
  if (livre === null || livre >= needBytes) return;
  throw Object.assign(
    new Error(`espaço insuficiente em ${dir}: o render precisa de ~${mb(needBytes)} MB e há ${mb(livre)} MB livres`),
    { code: 'ENOSPC' },
  );
}

/** Segundos sem quadro novo até o render ser dado como travado: MOTIONLABS_STALL_SEC (inteiro ≥ 10) ou 180. */
export function stallSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.MOTIONLABS_STALL_SEC);
  return Number.isFinite(n) && n >= 10 ? Math.round(n) : 180;
}

/** Chama `onStall` uma vez se `read()` não mudar por `ms`. Devolve a função que para o vigia. */
export function watchStall(read: () => number, ms: number, onStall: () => void, every = Math.min(5000, ms / 4)): () => void {
  let last = read();
  let since = Date.now();
  const timer = setInterval(() => {
    const v = read();
    if (v !== last) {
      last = v;
      since = Date.now();
    } else if (Date.now() - since >= ms) {
      clearInterval(timer);
      onStall();
    }
  }, every);
  timer.unref?.();
  return () => clearInterval(timer);
}
