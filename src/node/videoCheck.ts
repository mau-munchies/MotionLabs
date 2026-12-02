/**
 * video_check: o gate de TODOS os quadros do MP4 exportado, só com ffmpeg (nenhum modelo de visão). O lint e o review olham o
 * projeto; isto olha o que saiu: tela vazia, imagem congelada, trecho sem nada novo, saltos e tremidas entre quadros,
 * fundo que pisca, som fora de lugar e volume. Cada achado traz o instante, o motivo e o que fazer (ok | note | fix).
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { UNIFORM_SHARE, nearUniform } from '../render/uniform';
import { readProject, resolveProjectDir } from './io';

const run = promisify(execFile);

export type Tier = 'ok' | 'note' | 'fix';
export type VideoCheckName = 'vazio' | 'congelado' | 'nada-novo' | 'salto' | 'jitter' | 'flicker' | 'av-offset' | 'loudness' | 'cortes';

export interface VideoEvent {
  check: VideoCheckName;
  tier: Tier;
  /** segundos no vídeo: o 1º quadro do trecho */
  at: number;
  /** segundos: o fim do trecho ((último quadro + 1) / fps) */
  end?: number;
  message: string;
  fix: string;
}

export interface GrayFrames {
  fps: number;
  width: number;
  height: number;
  frames: Uint8Array[];
}

// ---------- continuidade (puro) ----------

const EPS = 1e-9;
/** zona de transição em volta do início de cada cena (s): ali a imagem muda de propósito */
const TRANSITION_RADIUS = 0.6;
/** um salto só vira `fix` com esta mudança média de brilho (0-255) entre os dois quadros: pops de um elemento pequeno (partícula, brilho num texto) ficam em nota */
const MIN_FIX_JUMP = 8;
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const secs = (x: number) => x.toFixed(1);

/** diferença média absoluta entre dois quadros em cinza (0-255) */
function d(a: Uint8Array, b: Uint8Array): number {
  const n = a.length;
  if (!n) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return s / n;
}

/** mediana; com quantidade par fica com a menor das duas do meio (um salto vizinho não esconde outro) */
function median(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)];
}

interface Run {
  a: number;
  b: number;
}

/** trechos seguidos de `mask` verdadeiro; os que ficam a até `gap` quadros um do outro se fundem */
function runsOf(mask: ArrayLike<boolean>, gap = 2): Run[] {
  const out: Run[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const last = out[out.length - 1];
    if (last && i - last.b - 1 <= gap) last.b = i;
    else out.push({ a: i, b: i });
  }
  return out;
}

const worse = (a: Tier, b: Tier): Tier => (a === 'fix' || b === 'fix' ? 'fix' : a === 'note' || b === 'note' ? 'note' : 'ok');

/** funde os eventos do mesmo tipo a até 2 quadros um do outro (o pior nível fica) */
function mergeEvents(events: (VideoEvent & { a: number; b: number })[], gap = 2): (VideoEvent & { a: number; b: number })[] {
  const out: (VideoEvent & { a: number; b: number })[] = [];
  for (const e of [...events].sort((x, y) => x.a - y.a)) {
    const last = out[out.length - 1];
    if (last && e.a - last.b - 1 <= gap) {
      last.b = Math.max(last.b, e.b);
      last.tier = worse(last.tier, e.tier);
    } else out.push({ ...e });
  }
  return out;
}

/** tem o campo `a`/`b` (quadros) para fundir; sai sem eles */
type Raw = VideoEvent & { a: number; b: number };

/**
 * Procura problemas de continuidade nos quadros (cinza, já reduzidos). `cuts`: instantes (s, do filme) dos cortes de cena —
 * um degrau ali é corte seco, não defeito. `start`: instante do 1º quadro (soma aos tempos dos eventos).
 * Com o projeto conhecido: `zones` (início de cada cena, s) abre uma zona de transição de ±`zoneRadius` (0,6 s) em que
 * jitter, salto e vazio (este só até 1,2 s) INTEIROS dentro da zona viram só nota "(transição)" — whip, glitch e cobertura mexem na imagem de propósito — e
 * `capHolds` limita congelado e nada-novo a nota (segurar um quadro é decisão de ritmo; o lint do projeto já cobre).
 */
export function analyzeContinuity(
  g: GrayFrames,
  o: { cuts?: number[]; start?: number; zones?: number[]; zoneRadius?: number; capHolds?: boolean } = {},
): VideoEvent[] {
  const { fps, frames: f } = g;
  const n = f.length;
  if (!n || !(fps > 0)) return [];
  const t0 = o.start ?? 0;
  const T = (i: number) => round6(t0 + i / fps);
  const mk = (check: VideoCheckName, tier: Tier, a: number, b: number, message: string, fix: string): Raw => ({
    check, tier, at: T(a), end: T(b + 1), message, fix, a, b,
  });
  const events: Raw[] = [];

  // c[i] = quanto o quadro i difere do anterior
  const c = new Float64Array(n);
  for (let i = 1; i < n; i++) c[i] = d(f[i], f[i - 1]);
  const empty = f.map((x) => nearUniform(x).share >= UNIFORM_SHARE);
  const baseAt = (i: number) => {
    const v: number[] = [];
    for (const k of [i - 2, i - 1, i + 1, i + 2]) if (k >= 1 && k < n) v.push(c[k]);
    return median(v);
  };

  // vazio: a tela chapada
  for (const r of mergeEvents(runsOf(empty).map((x) => mk('vazio', 'note', x.a, x.b, '', '')))) {
    const dur = (r.b - r.a + 1) / fps;
    events.push({
      ...r,
      tier: dur >= 0.3 - EPS ? 'fix' : 'note',
      message: `quadro vazio (cor chapada) por ${dur.toFixed(2)} s`,
      fix: 'uma tela sem nada: confira se a cena começa tarde, se falta uma camada ou se a transição não cobre o quadro; preencha ou corte o trecho',
    });
  }

  // congelado: o quadro não muda em mais de 1,5 s
  {
    const frozen = f.map((_, i) => i > 0 && c[i] < 0.5 && !empty[i]);
    for (const r of runsOf(frozen)) {
      const first = r.a - 1;
      const dur = (r.b - first + 1) / fps;
      const touchesEnd = r.b === n - 1;
      if (dur <= 1.5 + EPS) continue;
      const tier: Tier = touchesEnd ? (dur > 3.5 + EPS ? 'fix' : 'note') : 'fix';
      events.push(mk('congelado', tier, first, r.b,
        `imagem parada por ${secs(dur)} s${touchesEnd ? ' até o fim do vídeo' : ''}`,
        touchesEnd ? 'um respiro no final é normal, mas parado por tanto tempo parece travado: mantenha algo se movendo ou encurte o filme' : 'ponha algo para se mover (um movimento lento, uma respiração) ou encurte o trecho'));
    }
  }

  // nada-novo: janelas de 2,5 s em que a imagem mal sai do lugar (mas mexe um pouco, senão seria congelado)
  {
    const W = Math.max(2, Math.round(2.5 * fps));
    const step = Math.max(1, Math.round(0.25 * fps));
    const wins: Run[] = [];
    for (let i = 0; i + W - 1 < n - 1; i += step) {
      if (empty[i]) continue;
      let still = true;
      let moves = false;
      for (let j = i + 1; j <= i + W - 1; j++) {
        if (c[j] >= 0.5) moves = true;
        if (d(f[j], f[i]) >= 3) {
          still = false;
          break;
        }
      }
      if (still && moves) wins.push({ a: i, b: i + W - 1 });
    }
    const merged: Run[] = [];
    for (const w of wins) {
      const last = merged[merged.length - 1];
      if (last && w.a <= last.b + 2) last.b = Math.max(last.b, w.b);
      else merged.push({ ...w });
    }
    for (const r of merged) {
      const dur = (r.b - r.a + 1) / fps;
      events.push(mk('nada-novo', dur >= 4 - EPS ? 'fix' : 'note', r.a, r.b,
        `${secs(dur)} s em que quase nada de novo acontece na imagem`,
        'entre um elemento novo ou um movimento claro a cada ~2 s (ou encurte o trecho)'));
    }
  }

  // salto: o quadro muda muito mais do que o ritmo ao redor
  const cutIdx = (o.cuts ?? []).map((t) => Math.round((t - t0) * fps)).filter((k) => k >= 1 && k < n);
  const nearCut = (i: number) => cutIdx.some((k) => Math.abs(i - k) <= 1);
  const jumps = new Set<number>();
  for (let i = 1; i < n; i++) {
    const base = baseAt(i);
    if (c[i] > Math.max(base + 3, 2 * base)) jumps.add(i);
  }
  const saltos: Raw[] = [];
  const loose: number[] = []; // saltos fora de corte (cada pop de 1 quadro conta um)
  const consumed = new Set<number>();
  for (let i = 1; i < n; i++) {
    if (!jumps.has(i) || consumed.has(i) || nearCut(i)) continue;
    const base = baseAt(i);
    const pop = i + 1 < n && d(f[i + 1], f[i - 1]) < base + 3;
    loose.push(i);
    if (pop) {
      consumed.add(i + 1);
      saltos.push(mk('salto', c[i] >= MIN_FIX_JUMP ? 'fix' : 'note', i, i, 'um quadro destoa dos vizinhos (pop de 1 quadro)',
        'uma camada que aparece e some em 1 quadro, ou um keyframe fora do lugar: confira opacidade e posição nesse instante'));
    } else {
      saltos.push(mk('salto', 'note', i, i, 'a imagem salta de um quadro para o outro sem ser um corte de cena',
        'se não é um corte de propósito, suavize com easing ou use uma transição'));
    }
  }

  // jitter: 3 ou mais saltos em 0,5 s
  const jitterSpan: Run[] = [];
  for (let k = 0; k + 2 < loose.length; k++) {
    if (loose[k + 2] - loose[k] <= 0.5 * fps + EPS) {
      const last = jitterSpan[jitterSpan.length - 1];
      if (last && loose[k] <= last.b) last.b = Math.max(last.b, loose[k + 2]);
      else jitterSpan.push({ a: loose[k], b: loose[k + 2] });
    }
  }
  for (const r of jitterSpan) {
    const inside = loose.filter((x) => x >= r.a && x <= r.b);
    const count = inside.length;
    events.push(mk('jitter', inside.filter((x) => c[x] >= MIN_FIX_JUMP).length >= 3 ? 'fix' : 'note', r.a, r.b, `${count} saltos em ${secs((r.b - r.a + 1) / fps)} s: a imagem treme`,
      'troque os keyframes soltos por um movimento contínuo com easing (ou tire o tremor que não é de propósito)'));
  }
  for (const s of mergeEvents(saltos)) if (!jitterSpan.some((r) => s.a >= r.a && s.b <= r.b)) events.push(s);

  // cortes: 3 ou mais e todos secos (um degrau no corte)
  {
    const inRange = [...new Set(cutIdx)].sort((x, y) => x - y);
    if (inRange.length >= 3 && inRange.every((k) => [k - 1, k, k + 1].some((i) => jumps.has(i)))) {
      events.push(mk('cortes', 'note', inRange[0], inRange[inRange.length - 1],
        `${inRange.length} cortes de cena e todos secos (sem transição)`,
        'dê movimento a pelo menos um deles: crossfade, cobertura, whip ou um elemento que atravessa o corte'));
    }
  }

  // flicker: o fundo parado pisca
  if (n >= 25) {
    const P = f[0].length;
    const stride = Math.max(1, Math.ceil(P / 3000));
    const px: number[] = [];
    for (let p = 0; p < P; p += stride) px.push(p);
    const nota = new Float64Array(n).fill(NaN);
    for (let i = 12; i <= n - 13; i++) {
      let stat = 0;
      let sum = 0;
      const fi = f[i];
      const fp = f[i - 1];
      const f3 = f[i - 3];
      const g3 = f[i + 3];
      for (const p of px) {
        const ref = f3[p];
        if (Math.abs(ref - g3[p]) >= 6) continue;
        let ok = true;
        for (let k = i - 12; k <= i + 12; k++) {
          if (k >= i - 2 && k <= i + 2) continue;
          if (Math.abs(f[k][p] - ref) >= 6) {
            ok = false;
            break;
          }
        }
        if (ok) {
          stat++;
          sum += Math.abs(fi[p] - fp[p]);
        }
      }
      if (stat >= 0.05 * px.length) nota[i] = sum / stat;
    }
    const flick: Raw[] = [];
    for (let i = 12; i <= n - 13; i++) {
      if (Number.isNaN(nota[i])) continue;
      const around: number[] = [];
      for (let k = i - 12; k <= i + 12; k++) if (!Number.isNaN(nota[k])) around.push(nota[k]);
      const med = median(around);
      if (!(nota[i] > Math.max(med + 2, 3 * med))) continue;
      let nearJump = false;
      for (let k = i - 2; k <= i + 2; k++) if (jumps.has(k)) nearJump = true;
      if (nearJump) continue;
      flick.push(mk('flicker', nota[i] < 5 * baseAt(i) ? 'note' : 'fix', i, i,
        `o fundo parado pisca (o brilho muda ${nota[i].toFixed(1)} níveis por um instante)`,
        'confira luz, grão ou overlay com opacidade variando nesse instante e deixe o fundo constante'));
    }
    events.push(...mergeEvents(flick));
  }

  const radius = o.zoneRadius ?? TRANSITION_RADIUS;
  // só o evento INTEIRO dentro da zona é transição (uma tela vazia que começa perto do corte e segue por segundos é defeito); vazio: até 1,2 s
  const inZone = (e: VideoEvent) => (o.zones ?? []).some((z) => e.at >= z - radius - EPS && (e.end ?? e.at) <= z + radius + EPS);
  for (const e of events) {
    if ((e.check === 'salto' || e.check === 'jitter' || (e.check === 'vazio' && (e.end ?? e.at) - e.at <= 1.2 + EPS)) && inZone(e)) {
      e.tier = 'note';
      e.message += ' (transição)';
    }
    if (o.capHolds && (e.check === 'congelado' || e.check === 'nada-novo') && e.tier === 'fix') e.tier = 'note';
  }

  return events
    .map(({ a: _a, b: _b, ...e }) => e)
    .sort((x, y) => x.at - y.at || x.check.localeCompare(y.check));
}

// ---------- ffmpeg ----------

export interface StreamInfo {
  start: number;
  duration: number;
  fps: number;
  width: number;
  height: number;
}

const num = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const rate = (s: unknown): number => {
  const [a, b] = String(s ?? '').split('/').map(Number);
  const v = b ? a / b : a;
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** início, duração e fps dos fluxos de vídeo e de som do arquivo (ffprobe) */
export async function probeStreams(file: string): Promise<{ video?: StreamInfo; audio?: StreamInfo }> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { maxBuffer: 16 * 1024 * 1024, timeout: 30_000 });
  const j = JSON.parse(stdout) as { streams?: Record<string, unknown>[]; format?: { duration?: string } };
  const info = (s: Record<string, unknown>): StreamInfo => {
    const start = num(s.start_time);
    const duration = num(s.duration) || Math.max(0, num(j.format?.duration) - start);
    return { start, duration, fps: rate(s.avg_frame_rate) || rate(s.r_frame_rate), width: num(s.width), height: num(s.height) };
  };
  const video = j.streams?.find((s) => s.codec_type === 'video');
  const audio = j.streams?.find((s) => s.codec_type === 'audio');
  return { ...(video ? { video: info(video) } : {}), ...(audio ? { audio: info(audio) } : {}) };
}

const MAX_SECONDS = 120;
const MAX_FRAMES = 3600;

/** os quadros do MP4 em cinza, reduzidos para caber em `maxSide` (padrão 160 px); `start`/`end` em segundos */
export async function readGrayFrames(file: string, o: { start?: number; end?: number; maxSide?: number } = {}): Promise<GrayFrames> {
  const { video } = await probeStreams(file);
  if (!video || !video.width || !video.height) throw new Error('o arquivo não tem vídeo');
  const fps = video.fps || 30;
  const from = Math.max(0, o.start ?? 0);
  const to = Math.min(o.end ?? Infinity, video.start + video.duration);
  const span = Math.max(0, to - from);
  if (span > MAX_SECONDS + EPS || Math.ceil(span * fps) > MAX_FRAMES) throw new Error('vídeo longo: passe start e end (até 120 s por chamada)');
  const side = o.maxSide ?? 160;
  const k = Math.min(1, side / Math.max(video.width, video.height));
  const width = Math.max(2, Math.round(video.width * k));
  const height = Math.max(2, Math.round(video.height * k));
  const args = ['-v', 'error'];
  if (from > 0) args.push('-ss', String(from));
  if (o.end !== undefined || o.start !== undefined) args.push('-t', String(span));
  args.push('-i', file, '-vf', `scale=${width}:${height}:flags=area,format=gray`, '-f', 'rawvideo', '-');
  const { stdout } = await run('ffmpeg', args, { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024, timeout: 120_000 });
  const size = width * height;
  const count = Math.floor(stdout.length / size);
  const frames: Uint8Array[] = [];
  for (let i = 0; i < count; i++) frames.push(new Uint8Array(stdout.buffer, stdout.byteOffset + i * size, size));
  return { fps, width, height, frames };
}

/** volume integrado (LUFS) e pico real (dBTP) da trilha do arquivo; null quando não mede */
export async function measureLoudness(file: string): Promise<{ lufs: number; truePeak: number } | null> {
  let log: string;
  try {
    const r = await run('ffmpeg', ['-nostats', '-hide_banner', '-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
    log = r.stderr;
  } catch {
    return null;
  }
  const summary = log.slice(Math.max(0, log.lastIndexOf('Summary:')));
  const i = /\bI:\s+(-?inf|-?[\d.]+)\s+LUFS/.exec(summary);
  const p = /\bPeak:\s+(-?inf|-?[\d.]+)\s+dBFS/.exec(summary);
  if (!i) return null;
  const v = (s: string) => (/inf/.test(s) ? (s.startsWith('-') ? -Infinity : Infinity) : Number(s));
  return { lufs: v(i[1]), truePeak: p ? v(p[1]) : -Infinity };
}

// ---------- o gate ----------

export interface VideoCheckResult {
  file: string;
  /** segundos analisados */
  duration: number;
  frames: number;
  /** quanto levou a análise */
  seconds: number;
  tier: Tier;
  events: VideoEvent[];
  ran: VideoCheckName[];
  skipped: { check: VideoCheckName | 'atual'; why: string }[];
  loudness?: { lufs: number | null; truePeak: number | null };
}

/** confere o MP4 quadro a quadro; com `dir` (a pasta do projeto) sabe onde ficam os cortes e se o MP4 ainda vale */
export async function checkVideo(file: string, o: { dir?: string; start?: number; end?: number } = {}): Promise<VideoCheckResult> {
  const abs = path.resolve(file);
  const dir = o.dir ? resolveProjectDir(o.dir) : undefined;
  // server/exporter puxa o Playwright: só quando a checagem roda
  const { ffmpegAvailable, ffmpegMissingMessage } = await import('../../server/exporter');
  if (!ffmpegAvailable().ok) throw new Error(ffmpegMissingMessage(dir ?? path.dirname(abs)));
  const started = Date.now();
  const project = dir ? readProject(dir) : undefined;
  const streams = await probeStreams(abs);
  const gray = await readGrayFrames(abs, { start: o.start, end: o.end });
  const start = o.start ?? 0;

  const ran: VideoCheckName[] = ['vazio', 'congelado', 'nada-novo', 'salto', 'jitter', 'flicker'];
  const skipped: VideoCheckResult['skipped'] = [];
  const cuts = project ? project.scenes.slice(1).map((s) => s.start) : undefined;
  // projeto conhecido: transições (±0,6 s do início de cada cena) e pausas só viram nota; MP4 solto mantém o rigor
  const events = analyzeContinuity(gray, { cuts, start, ...(project ? { zones: project.scenes.map((s) => s.start), capHolds: true } : {}) });
  if (cuts) ran.push('cortes');
  else skipped.push({ check: 'cortes', why: 'sem o projeto não sei onde ficam os cortes' });

  let loudness: VideoCheckResult['loudness'];
  if (streams.audio) {
    const v = streams.video!;
    const a = streams.audio;
    const frame = 1 / (gray.fps || 30);
    const startOff = Math.abs(v.start - a.start);
    const endOff = Math.abs(a.start + a.duration - (v.start + v.duration));
    ran.push('av-offset');
    if (startOff >= frame - EPS || endOff >= frame - EPS) {
      const off = startOff >= frame - EPS ? startOff : endOff;
      events.push({
        check: 'av-offset', tier: 'note', at: 0,
        message: `o som e a imagem ${startOff >= frame - EPS ? 'não começam' : 'não terminam'} juntos (${off.toFixed(3)} s de diferença)`,
        fix: 'exporte de novo com render_video; se persistir, confira o início e a duração da trilha em project.audio',
      });
    }
    ran.push('loudness');
    const m = await measureLoudness(abs);
    loudness = { lufs: m ? m.lufs : null, truePeak: m ? m.truePeak : null };
    if (m) {
      const target = project?.settings.loudness;
      const at = start;
      if (m.truePeak > -1) {
        events.push({
          check: 'loudness', tier: 'fix', at,
          message: `o pico real do som passa de -1 dBTP (${m.truePeak.toFixed(1)} dBTP): pode estourar na plataforma`,
          fix: 'baixe o volume das trilhas (clipe.volume) ou use settings.loudness para o motor normalizar o som',
        });
      }
      if (m.lufs < -20 || m.lufs > -9) {
        events.push({
          check: 'loudness', tier: 'note', at,
          message: `volume integrado de ${m.lufs.toFixed(1)} LUFS: ${m.lufs < -20 ? 'baixo demais' : 'alto demais'} (feeds pedem de -16 a -12)`,
          fix: 'ajuste o volume das trilhas ou ponha settings.loudness (ex.: -14)',
        });
      } else if (typeof target === 'number' && Math.abs(m.lufs - target) > 1.5) {
        events.push({
          check: 'loudness', tier: 'note', at,
          message: `volume integrado de ${m.lufs.toFixed(1)} LUFS, longe do alvo de settings.loudness (${target} LUFS)`,
          fix: 'rode render_video de novo (o MP4 pode ser de antes do alvo) ou confira se há trilha suficiente para a normalização',
        });
      }
    }
  } else {
    skipped.push({ check: 'loudness', why: 'o arquivo não tem som' }, { check: 'av-offset', why: 'o arquivo não tem som' });
  }

  let tier: Tier = events.reduce<Tier>((t, e) => worse(t, e.tier), 'ok');
  if (dir) {
    const proj = path.join(dir, 'project.json');
    try {
      if (fs.statSync(abs).mtimeMs < fs.statSync(proj).mtimeMs) {
        skipped.push({ check: 'atual', why: 'o MP4 é mais velho que o project.json: rode render_video' });
        tier = worse(tier, 'note');
      }
    } catch {
      /* sem project.json legível: já falharia acima */
    }
  }
  events.sort((x, y) => x.at - y.at || x.check.localeCompare(y.check));
  return {
    file: abs,
    duration: gray.frames.length / (gray.fps || 1),
    frames: gray.frames.length,
    seconds: (Date.now() - started) / 1000,
    tier,
    events,
    ran,
    skipped,
    ...(loudness ? { loudness } : {}),
  };
}

// ---------- texto ----------

const TIER_LABEL: Record<Tier, string> = { ok: 'OK', note: 'NOTE', fix: 'FIX' };

/**
 * As checagens que NÃO rodaram por falta de meios (a loudness que o ffmpeg não mediu, o MP4 mais velho que o projeto, os
 * cortes sem o projeto). "O arquivo não tem som" não conta: não há o que medir.
 */
export function notRanChecks(r: Pick<VideoCheckResult, 'skipped' | 'loudness'>): string[] {
  const out = r.skipped.filter((s) => s.why !== 'o arquivo não tem som').map((s) => String(s.check));
  if (r.loudness && r.loudness.lufs === null && !out.includes('loudness')) out.push('loudness');
  return out;
}

/** a primeira linha: veredito, contagem por severidade, duração */
function verdictLine(r: VideoCheckResult): string {
  const fixes = r.events.filter((e) => e.tier === 'fix').length;
  const notes = r.events.filter((e) => e.tier === 'note').length;
  const counts: string[] = [];
  if (fixes) counts.push(`${fixes} a corrigir`);
  if (notes) counts.push(`${notes} ${notes === 1 ? 'nota' : 'notas'}`);
  if (!counts.length && r.tier !== 'ok') counts.push('MP4 desatualizado');
  return `video_check: ${[TIER_LABEL[r.tier], counts.join(', '), `${r.duration.toFixed(1)} s, ${r.frames} quadros em ${r.seconds.toFixed(1)} s`].filter(Boolean).join(' · ')}`;
}

function eventLines(events: VideoEvent[]): string[] {
  const times = events.map((e) => `${e.at.toFixed(2)}${e.end !== undefined ? `–${e.end.toFixed(2)}` : ''}s`);
  const tw = Math.max(0, ...times.map((t) => t.length));
  const nw = Math.max(0, ...events.map((e) => e.check.length));
  return events.map((e, i) => `${e.tier.padEnd(5)} ${times[i].padEnd(tw)}  ${e.check.padEnd(nw)}  ${e.message} → ${e.fix}`);
}

/**
 * A linha que `render_video` e `render` acrescentam: o veredito, a contagem e só os `fix` (até 3). Vídeos bons dão 6–14
 * notas e listá-las sempre enche a resposta: as notas ficam em número, e `video_check` lista tudo.
 */
export function formatVideoCheckBrief(r: VideoCheckResult): string {
  const fixes = r.events.filter((e) => e.tier === 'fix');
  const notes = r.events.filter((e) => e.tier === 'note').length;
  const lines = [verdictLine(r), ...eventLines(fixes.slice(0, 3))];
  if (fixes.length > 3) lines.push(`+${fixes.length - 3} a corrigir: rode video_check para ver`);
  if (notes) lines.push(`${notes} ${notes === 1 ? 'nota' : 'notas'}: rode video_check para ver`);
  const skipped = notRanChecks(r).length;
  if (skipped) lines.push(`${skipped} ${skipped === 1 ? 'checagem não rodou' : 'checagens não rodaram'}: rode video_check para ver`);
  return lines.join('\n');
}

/** o relatório que o agente (ou a pessoa) lê */
export function formatVideoCheck(r: VideoCheckResult): string {
  const lines = [verdictLine(r), ...eventLines(r.events)];
  const withEvents = new Set(r.events.map((e) => e.check));
  const ok = r.ran.filter((c) => !withEvents.has(c)).map((c) => (c === 'loudness' && r.loudness?.lufs != null
    ? `loudness (${r.loudness.lufs.toFixed(1)} LUFS · pico ${r.loudness.truePeak === null ? '?' : r.loudness.truePeak.toFixed(1)} dBTP)`
    : c));
  if (ok.length) lines.push(`ok: ${ok.join(', ')}`);
  if (r.skipped.length) lines.push(`não rodaram: ${r.skipped.map((s) => `${s.check} (${s.why})`).join('; ')}`);
  return lines.join('\n');
}
