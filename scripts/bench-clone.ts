/**
 * Clone benchmark ("a régua"): compares a cloned video with its original, scene by scene.
 *   node bin/motionlabs.mjs run scripts/bench-clone.ts <original.mp4> <clone.mp4> [--out relatorio.md]
 *        -- [--cuts auto|t1,t2..] [--mode motion|full] [--fps 30] [--width 640] [--cut-threshold 0.18] [--min-scene 0.4]
 *   (`motionlabs run` only accepts its own flags before `--`; the script's own flags go after it)
 *
 * Both videos are decoded by ffmpeg at the same size/fps (the original's aspect, `--width` px wide, at most 30 fps)
 * and streamed frame by frame. Per frame: a colour histogram (cut detection), the motion energy (mean absolute
 * luma difference to the previous frame), the bounding box of the "ink" (pixels that differ from the frame's
 * background colour, estimated from the border) and, for the pair, a block SSIM.
 *
 * Cuts are detected on the original (histogram jumps; `--cuts` overrides) and on the clone, then matched. Each scene
 * of the original gets a 0–10 score from: motion-curve correlation (best lag within ±0.3 s), amount of motion,
 * ink position/scale, timing of the cut that opens it and — in `--mode full` — SSIM. `--mode motion` (default) ignores
 * SSIM: clones such as the Orvo one change brand/copy/screens on purpose, so pixels are not expected to match.
 *
 * Writes a markdown report (worst scenes, cut table), an SVG of the motion curves and a side-by-side contact sheet
 * next to `--out` (default: `<clone>.bench.md`), plus the raw numbers as `.json`.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { parseArgs } from 'node:util';

// `motionlabs run` validates flags against its own list: flags it does not know go after `--` (dropped here)
const { values: opt, positionals } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  allowPositionals: true,
  options: {
    cuts: { type: 'string', default: 'auto' },
    mode: { type: 'string', default: 'motion' },
    out: { type: 'string' },
    fps: { type: 'string' },
    width: { type: 'string', default: '640' },
    'cut-threshold': { type: 'string', default: '0.18' },
    'min-scene': { type: 'string', default: '0.4' },
  },
});
const [origPath, clonePath] = positionals;
if (!origPath || !clonePath) {
  console.error('uso: motionlabs run scripts/bench-clone.ts <original.mp4> <clone.mp4> [--cuts auto|t1,t2..] [--mode motion|full] [--out relatorio.md]');
  process.exit(1);
}
for (const f of [origPath, clonePath]) if (!fs.existsSync(f)) { console.error(`arquivo não encontrado: ${f}`); process.exit(1); }
const MODE = opt.mode === 'full' ? 'full' : opt.mode === 'motion' ? 'motion' : null;
if (!MODE) { console.error(`--mode: use motion ou full (veio "${opt.mode}")`); process.exit(1); }

// ---------- probe + decode ----------
interface Info { width: number; height: number; fps: number; duration: number }
function probe(file: string): Info {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', file], { encoding: 'utf8' }));
  const s = j.streams?.[0];
  if (!s) throw new Error(`sem trilha de vídeo: ${file}`);
  const [n, d] = String(s.r_frame_rate).split('/').map(Number);
  return { width: s.width, height: s.height, fps: d ? n / d : n, duration: Number(j.format?.duration) || 0 };
}

/**
 * Raw RGB frames from ffmpeg, one at a time. Flowing mode with explicit back-pressure: a `'readable'` listener
 * re-armed while data is buffered fires again on the next tick and starves the I/O loop.
 */
class FrameReader {
  private readonly stream: Readable;
  private readonly size: number;
  private chunks: Buffer[] = [];
  private length = 0;
  private ended = false;
  private err = '';
  private wake: (() => void) | null = null;
  constructor(file: string, readonly W: number, readonly H: number, fps: number) {
    this.size = W * H * 3;
    const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${W}:${H}:flags=area,setsar=1`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
    this.stream = p.stdout;
    this.stream.on('data', (c: Buffer) => {
      this.chunks.push(c);
      this.length += c.length;
      if (this.length > this.size * 4) this.stream.pause();
      this.notify();
    });
    this.stream.on('end', () => { this.ended = true; this.notify(); });
    p.stderr.on('data', (d) => { this.err += String(d); });
  }
  private notify() { const w = this.wake; this.wake = null; w?.(); }
  async next(): Promise<Buffer | null> {
    while (this.length < this.size && !this.ended) {
      if (this.stream.isPaused()) this.stream.resume();
      await new Promise<void>((resolve) => { this.wake = resolve; });
    }
    if (this.length < this.size) {
      if (this.err.trim()) throw new Error(`ffmpeg: ${this.err.trim().slice(0, 300)}`);
      return null;
    }
    const all = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks);
    const frame = all.subarray(0, this.size);
    const rest = all.subarray(this.size);
    this.chunks = rest.length ? [rest] : [];
    this.length = rest.length;
    if (this.length <= this.size * 4 && this.stream.isPaused() && !this.ended) this.stream.resume();
    return frame;
  }
}

// ---------- per-frame features ----------
interface Ink { cx: number; cy: number; w: number; h: number; area: number }
interface Feat { hist: Float32Array; energy: number; ink: Ink | null }
const BINS = 16;

/** luma at full size (SSIM) and at half size (everything else) */
function luma(rgb: Buffer, W: number, H: number) {
  const full = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < full.length; i++, j += 3) full[i] = (rgb[j] * 77 + rgb[j + 1] * 150 + rgb[j + 2] * 29) >> 8;
  return full;
}

function features(rgb: Buffer, gray: Uint8Array, prevSmall: Uint8Array | null, W: number, H: number): { f: Feat; small: Uint8Array } {
  const w = W >> 1, h = H >> 1;
  const small = new Uint8Array(w * h);
  const hist = new Float32Array(BINS * 3);
  // background colour: per-channel median of a border band
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  const bh = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let nb = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = ((y * 2) * W + x * 2) * 3;
    small[y * w + x] = gray[(y * 2) * W + x * 2];
    hist[(rgb[j] * BINS) >> 8]++; hist[BINS + ((rgb[j + 1] * BINS) >> 8)]++; hist[2 * BINS + ((rgb[j + 2] * BINS) >> 8)]++;
    if (x < band || y < band || x >= w - band || y >= h - band) { bh[0][rgb[j]]++; bh[1][rgb[j + 1]]++; bh[2][rgb[j + 2]]++; nb++; }
  }
  for (let i = 0; i < hist.length; i++) hist[i] /= w * h;
  const med = bh.map((hh) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hh[v]; if (acc * 2 >= nb) return v; } return 0; });
  // ink: pixels far from the background colour; robust box from the 2nd–98th percentile of their rows/columns
  const cols = new Uint32Array(w), rows = new Uint32Array(h);
  let n = 0, sx = 0, sy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = ((y * 2) * W + x * 2) * 3;
    if (Math.abs(rgb[j] - med[0]) + Math.abs(rgb[j + 1] - med[1]) + Math.abs(rgb[j + 2] - med[2]) > 90) { cols[x]++; rows[y]++; n++; sx += x; sy += y; }
  }
  let ink: Ink | null = null;
  if (n / (w * h) > 0.002) {
    const pct = (arr: Uint32Array, q: number) => { let acc = 0; for (let i = 0; i < arr.length; i++) { acc += arr[i]; if (acc >= q * n) return i; } return arr.length - 1; };
    const x0 = pct(cols, 0.02), x1 = pct(cols, 0.98), y0 = pct(rows, 0.02), y1 = pct(rows, 0.98);
    ink = { cx: sx / n / w, cy: sy / n / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h, area: n / (w * h) };
  }
  let energy = 0;
  if (prevSmall) { let s = 0; for (let i = 0; i < small.length; i++) s += Math.abs(small[i] - prevSmall[i]); energy = s / small.length / 255; }
  return { f: { hist, energy, ink }, small };
}

/** mean SSIM over non-overlapping 8×8 blocks of two luma images */
function ssim(a: Uint8Array, b: Uint8Array, W: number, H: number): number {
  const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2;
  let total = 0, blocks = 0;
  for (let by = 0; by + 8 <= H; by += 8) for (let bx = 0; bx + 8 <= W; bx += 8) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) { const i = y * W + x; const va = a[i], vb = b[i]; sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb; }
    const ma = sa / 64, mb = sb / 64;
    const va = saa / 64 - ma * ma, vb = sbb / 64 - mb * mb, cov = sab / 64 - ma * mb;
    total += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
    blocks++;
  }
  return blocks ? total / blocks : 0;
}

// ---------- analysis helpers ----------
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const smooth = (a: number[]) => a.map((_, i) => mean(a.slice(Math.max(0, i - 1), i + 2)));

/** histogram distance in 0–1 (3 channels, each L1 ≤ 2) */
function histDist(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]);
  return s / 6;
}
const histJumps = (feats: Feat[]) => feats.map((f, i) => (i ? histDist(f.hist, feats[i - 1].hist) : 0));

/** frame indices where a scene starts (histogram jump that is a local peak well above its neighbourhood) */
function detectCuts(feats: Feat[], fps: number, thr: number, minScene: number): number[] {
  const d = histJumps(feats);
  const gap = Math.max(1, Math.round(minScene * fps));
  const win = Math.round(fps);
  const cuts: number[] = [];
  for (let i = 1; i < d.length; i++) {
    const neigh = d.slice(Math.max(1, i - win), Math.min(d.length, i + win + 1));
    const isPeak = d[i] >= Math.max(...d.slice(Math.max(1, i - gap), Math.min(d.length, i + gap + 1)));
    // no scene shorter than minScene, including the first and the last one
    if (i < gap || i > d.length - gap) continue;
    if (d[i] > thr && isPeak && d[i] > 3 * median(neigh) + 0.02 && (!cuts.length || i - cuts[cuts.length - 1] >= gap)) cuts.push(i);
  }
  return cuts;
}

function pearson(x: number[], y: number[]): number {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** best correlation of y against x within ±maxLag frames (positive lag = clone late) */
function bestCorr(x: number[], y: number[], maxLag: number): { r: number; lag: number } {
  let best = { r: NaN, lag: 0 };
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < x.length; i++) { const j = i + lag; if (j >= 0 && j < y.length) { xs.push(x[i]); ys.push(y[j]); } }
    if (xs.length < 6) continue;
    const r = pearson(xs, ys);
    if (!Number.isNaN(r) && (Number.isNaN(best.r) || r > best.r + 1e-9 || (Math.abs(r - best.r) < 1e-9 && Math.abs(lag) < Math.abs(best.lag)))) best = { r, lag };
  }
  return best;
}

// ---------- main ----------
const io = probe(origPath), ic = probe(clonePath);
const FPS = opt.fps ? Number(opt.fps) : Math.min(30, Math.round(io.fps));
const W = Math.round(Number(opt.width) / 8) * 8;
const H = Math.round((W * io.height) / io.width / 8) * 8;
const t0 = Date.now();
console.log(`original: ${io.width}×${io.height} ${io.fps.toFixed(2)} fps ${io.duration.toFixed(2)} s · clone: ${ic.width}×${ic.height} ${ic.fps.toFixed(2)} fps ${ic.duration.toFixed(2)} s · análise ${W}×${H} @ ${FPS} fps · modo ${MODE}`);
if (Math.abs(io.width / io.height - ic.width / ic.height) > 0.01) console.log('aviso: proporções diferentes — o clone é esticado para a proporção do original');

const ra = new FrameReader(origPath, W, H, FPS), rb = new FrameReader(clonePath, W, H, FPS);
const fo: Feat[] = [], fc: Feat[] = [], ss: number[] = [];
let po: Uint8Array | null = null, pc: Uint8Array | null = null;
for (;;) {
  const [a, b] = await Promise.all([ra.next(), rb.next()]);
  if (!a && !b) break;
  const ga = a ? luma(a, W, H) : null, gb = b ? luma(b, W, H) : null;
  if (a && ga) { const r = features(a, ga, po, W, H); fo.push(r.f); po = r.small; }
  if (b && gb) { const r = features(b, gb, pc, W, H); fc.push(r.f); pc = r.small; }
  if (ga && gb) ss.push(ssim(ga, gb, W, H));
}
const N = fo.length;
const thr = Number(opt['cut-threshold']), minScene = Number(opt['min-scene']);
const cutsO = opt.cuts === 'auto'
  ? detectCuts(fo, FPS, thr, minScene)
  : opt.cuts!.split(',').map((s) => Math.round(Number(s) * FPS)).filter((i) => i > 0 && i < N).sort((x, y) => x - y);
const cutsC = detectCuts(fc, FPS, thr, minScene);

// match original cuts to clone cuts (nearest unused within 1 s)
const MAXDT = Math.round(FPS);
const used = new Set<number>();
const match = new Map<number, number | null>();
// soft matches: the clone has an event there (small text on black barely moves the histogram, so no detected cut)
const soft = new Set<number>();
const jumpC = histJumps(fc);
for (const c of cutsO) {
  let best: number | null = null;
  for (const k of cutsC) if (!used.has(k) && Math.abs(k - c) <= MAXDT && (best === null || Math.abs(k - c) < Math.abs(best - c))) best = k;
  if (best !== null) used.add(best);
  else {
    // strongest clone event within ±0.5 s: energy peak ≥ half the original's at its cut, or a jump ≥ half the threshold
    const ref = Math.max(0.01, fo[c].energy);
    let top = 0;
    for (let i = Math.max(1, c - Math.round(FPS / 2)); i <= Math.min(fc.length - 1, c + Math.round(FPS / 2)); i++) {
      const s = Math.max(jumpC[i] / thr, fc[i].energy / ref);
      if (s > top) { top = s; best = i; }
    }
    if (top >= 0.5 && best !== null) soft.add(c); else best = null;
  }
  match.set(c, best);
}

const W8 = MODE === 'full'
  ? { ssim: 0.3, corr: 0.25, amount: 0.1, ink: 0.2, cut: 0.15 }
  : { ssim: 0, corr: 0.35, amount: 0.15, ink: 0.3, cut: 0.2 };
const FLOOR = 0.004; // added to both sides of the motion-amount ratio (compression noise level)
const STILL = 0.0015; // a scene whose 95th-percentile energy stays below this is still (text on black moves few pixels)
const p95 = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)] : 0);
const bounds = [0, ...cutsO, N];
interface SceneScore {
  i: number; start: number; end: number; score: number; ssim: number; r: number; lag: number; amount: number;
  inkPos: number; inkSize: number; inkMismatch: number; cutDt: number | null; softCut: boolean; gradual: boolean; extraCuts: number; coverage: number;
  parts: { ssim: number; corr: number; amount: number; ink: number; cut: number };
}
const scenes: SceneScore[] = [];
for (let k = 0; k < bounds.length - 1; k++) {
  const a = bounds[k], b = bounds[k + 1];
  const eo = smooth(fo.slice(a + 1, b).map((f) => f.energy));
  const ec = smooth(fc.slice(a + 1, Math.min(b, fc.length)).map((f) => f.energy));
  const coverage = clamp01((Math.min(b, fc.length) - a) / (b - a));
  // motion curves
  const stillO = p95(eo) < STILL, stillC = p95(ec) < STILL;
  let r: number, lag = 0;
  if (stillO && stillC) r = 1;
  else if (stillO || stillC || eo.length < 6) r = 0;
  else ({ r, lag } = bestCorr(eo, ec, Math.round(0.3 * FPS)));
  if (Number.isNaN(r)) r = 0;
  const amount = (mean(ec) + FLOOR) / (mean(eo) + FLOOR);
  // ink masses
  const dpos: number[] = [], dsize: number[] = [];
  let mism = 0, both = 0;
  for (let i = a; i < Math.min(b, fc.length); i++) {
    const x = fo[i].ink, y = fc[i].ink;
    if (x && y) { both++; dpos.push(Math.hypot(x.cx - y.cx, x.cy - y.cy)); dsize.push(Math.abs(Math.log((y.w * y.h + 1e-4) / (x.w * x.h + 1e-4)))); }
    else if (x || y) mism++;
  }
  const inkMismatch = both + mism ? mism / (both + mism) : 0;
  const inkPos = mean(dpos), inkSize = mean(dsize);
  // cut opening the scene
  const cut = k === 0 ? 0 : match.get(a) ?? null;
  const cutDt = k === 0 ? 0 : cut === null ? null : (cut - a) / FPS;
  const extraCuts = cutsC.filter((c) => c > a + MAXDT && c < b - MAXDT && !used.has(c)).length;
  // no clone cut nearby, but its picture changes a lot across ±0.5 s: the cut became a dissolve/fade (partial credit)
  const half = Math.round(FPS / 2);
  const gradual = cutDt === null && a - half >= 0 && a + half < fc.length && histDist(fc[a - half].hist, fc[a + half].hist) > 1.5 * thr;
  const parts = {
    ssim: clamp01((mean(ss.slice(a, b)) - 0.3) / 0.65),
    corr: clamp01(r) * (1 - 0.3 * Math.abs(lag) / Math.max(1, Math.round(0.3 * FPS))),
    amount: Math.sqrt(Math.min(amount, 1 / amount)),
    ink: both + mism ? Math.exp(-inkPos / 0.15) * Math.exp(-inkSize / 1.0) * (1 - inkMismatch) : 1,
    cut: (cutDt === null ? (gradual ? 0.5 : 0) : Math.exp(-Math.abs(cutDt) / 0.25) * (soft.has(a) ? 0.85 : 1)) * 0.85 ** extraCuts,
  };
  const score = 10 * coverage * (W8.ssim * parts.ssim + W8.corr * parts.corr + W8.amount * parts.amount + W8.ink * parts.ink + W8.cut * parts.cut);
  scenes.push({ i: k + 1, start: a / FPS, end: b / FPS, score, ssim: mean(ss.slice(a, b)), r, lag: lag / FPS, amount, inkPos, inkSize, inkMismatch, cutDt, softCut: soft.has(a), gradual, extraCuts, coverage, parts });
}
const total = scenes.reduce((s, c) => s + c.score * (c.end - c.start), 0) / (N / FPS);
const glob = bestCorr(smooth(fo.map((f) => f.energy)), smooth(fc.map((f) => f.energy)), Math.round(0.3 * FPS));
const matched = [...match.values()].filter((v) => v !== null) as number[];
const dts = cutsO.filter((c) => match.get(c) != null).map((c) => (match.get(c)! - c) / FPS);

// ---------- report ----------
const fmt = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
const sec = (v: number) => `${fmt(v, 2)} s`;
function why(s: SceneScore): string {
  const lost = (Object.keys(W8) as (keyof typeof W8)[]).map((k) => ({ k, loss: W8[k] * (1 - s.parts[k]) })).filter((x) => x.loss > 0.02).sort((x, y) => y.loss - x.loss);
  const say: Record<keyof typeof W8, string> = {
    corr: s.r < 0.05 ? 'curva de movimento sem relação com a do original' : `movimento fora de fase (r = ${fmt(s.r)}${s.lag ? `, melhor com ${s.lag > 0 ? 'atraso' : 'adianto'} de ${sec(Math.abs(s.lag))}` : ''})`,
    amount: s.amount < 1 ? `movimento ${fmt(s.amount, 1)}× o do original (parado demais)` : `movimento ${fmt(s.amount, 1)}× o do original (agitado demais)`,
    ink: s.inkMismatch > 0.3 ? `tinta aparece/some em momentos diferentes (${Math.round(s.inkMismatch * 100)}% dos quadros)` : `massas de tinta deslocadas ${Math.round(s.inkPos * 100)}% do quadro, escala ${fmt(Math.exp(s.inkSize), 1)}×`,
    cut: s.cutDt === null ? (s.gradual ? 'o corte virou transição gradual no clone' : 'corte de entrada ausente no clone') : s.extraCuts ? `${s.extraCuts} corte(s) a mais no clone` : `corte ${s.softCut ? 'sem salto de cor (só movimento) e ' : ''}${s.cutDt > 0 ? 'atrasado' : 'adiantado'} ${sec(Math.abs(s.cutDt))}`,
    ssim: `pixels diferentes (SSIM ${fmt(s.ssim)})`,
  };
  return lost.length ? lost.slice(0, 2).map((x) => say[x.k]).join('; ') : 'sem perda relevante';
}

const out = path.resolve(opt.out ?? clonePath.replace(/\.[^.\\/]+$/, '') + '.bench.md');
const base = out.replace(/\.md$/i, '');
fs.mkdirSync(path.dirname(out), { recursive: true });

// motion curves (SVG)
{
  const PW = 1000, PH = 220, pad = 24;
  const eo = smooth(fo.map((f) => f.energy)), ec = smooth(fc.map((f) => f.energy));
  const top = Math.max(0.01, ...eo, ...ec);
  const X = (i: number) => pad + (i / Math.max(1, N - 1)) * (PW - 2 * pad);
  const Y = (v: number) => PH - pad - (v / top) * (PH - 2 * pad - 18);
  const line = (a: number[], color: string) => `<polyline fill="none" stroke="${color}" stroke-width="1.6" points="${a.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
  const bands = scenes.map((s) => {
    const x0 = X(s.start * FPS), x1 = X(s.end * FPS);
    const hue = Math.round(s.score * 12);
    return `<rect x="${x0.toFixed(1)}" y="${pad}" width="${(x1 - x0).toFixed(1)}" height="14" fill="hsl(${hue},55%,45%)"/><text x="${((x0 + x1) / 2).toFixed(1)}" y="${pad + 11}" font-size="10" text-anchor="middle" fill="#fff" font-family="sans-serif">${fmt(s.score, 1)}</text>`;
  }).join('');
  const marks = cutsO.map((c) => `<line x1="${X(c)}" x2="${X(c)}" y1="${pad + 16}" y2="${PH - pad}" stroke="#888" stroke-width="1"/>`).join('')
    + cutsC.map((c) => `<line x1="${X(c)}" x2="${X(c)}" y1="${pad + 16}" y2="${PH - pad}" stroke="#E8643A" stroke-width="1" stroke-dasharray="3 3"/>`).join('');
  fs.writeFileSync(`${base}-movimento.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}" width="${PW}" height="${PH}"><rect width="100%" height="100%" fill="#14161a"/>${bands}${marks}${line(eo, '#6F93E0')}${line(ec, '#E8643A')}<text x="${pad}" y="${PH - 6}" font-size="11" fill="#bbb" font-family="sans-serif">energia de movimento por quadro — azul: original · laranja: clone · traço cinza: corte do original · tracejado: corte do clone · faixa: nota da cena</text></svg>`);
}

// contact sheet: original | clone at the middle of each scene (all scenes up to 12, else the 12 worst)
let sheetOk = false;
{
  const pick = (scenes.length <= 12 ? scenes : [...scenes].sort((x, y) => x.score - y.score).slice(0, 12)).sort((x, y) => x.start - y.start);
  const TW = 360, TH = Math.round((TW * io.height) / io.width / 2) * 2;
  const font = ['C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find((f) => fs.existsSync(f));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-bench-'));
  try {
    const rows: string[] = [];
    for (const [n, s] of pick.entries()) {
      const t = ((s.start + s.end) / 2).toFixed(3);
      const label = (txt: string, x: string) => (font ? `,drawtext=fontfile='${font.replace(/:/g, '\\:')}':text='${txt}':x=${x}:y=8:fontsize=15:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4` : '');
      const f = path.join(tmp, `row${n}.png`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', t, '-i', origPath, '-ss', t, '-i', clonePath, '-filter_complex',
        `[0:v]scale=${TW}:${TH},setsar=1${label(`original  cena ${s.i}  ${t}s`, '8')}[a];[1:v]scale=${TW}:${TH},setsar=1${label(`clone  nota ${s.score.toFixed(1)}`, '8')}[b];[a][b]hstack=inputs=2`,
        '-frames:v', '1', f]);
      rows.push(f);
    }
    const sheet = `${base}-folha.png`;
    if (rows.length === 1) fs.copyFileSync(rows[0], sheet);
    else if (rows.length) execFileSync('ffmpeg', ['-v', 'error', '-y', ...rows.flatMap((r) => ['-i', r]), '-filter_complex', `vstack=inputs=${rows.length}`, sheet]);
    sheetOk = rows.length > 0;
  } catch (e) {
    console.log(`aviso: folha de contato não gerada (${(e as Error).message.split('\n')[0].slice(0, 160)})`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const worst = [...scenes].sort((x, y) => x.score - y.score).slice(0, Math.min(3, scenes.length));
const md = [
  `# Régua de clone — ${path.basename(clonePath)}`,
  '',
  `- Original: \`${origPath}\` (${io.width}×${io.height}, ${fmt(io.fps, 2)} fps, ${sec(io.duration)})`,
  `- Clone: \`${clonePath}\` (${ic.width}×${ic.height}, ${fmt(ic.fps, 2)} fps, ${sec(ic.duration)})`,
  `- Análise: ${W}×${H} a ${FPS} fps · modo **${MODE}** (pesos: movimento ${W8.corr}, quantidade ${W8.amount}, tinta ${W8.ink}, cortes ${W8.cut}, SSIM ${W8.ssim}) · cortes ${opt.cuts === 'auto' ? `automáticos (limiar ${thr})` : 'informados'}`,
  '',
  `## Nota total: ${fmt(total, 1)} / 10`,
  '',
  `- Curva de movimento do vídeo inteiro: r = ${fmt(glob.r)}${glob.lag ? ` (melhor com o clone ${glob.lag > 0 ? 'atrasado' : 'adiantado'} ${sec(Math.abs(glob.lag) / FPS)})` : ''}`,
  `- Cortes: ${matched.length} de ${cutsO.length} do original achados no clone (±1 s${soft.size ? `; ${soft.size} só pelo movimento, sem salto de cor` : ''}), desvio médio ${dts.length ? sec(mean(dts.map(Math.abs))) : '—'}; ${cutsC.length - used.size} corte(s) a mais no clone`,
  `- SSIM médio: ${fmt(mean(ss))}${MODE === 'motion' ? ' (só informativo no modo motion)' : ''}`,
  '',
  '## Piores cenas',
  '',
  ...worst.map((s, n) => `${n + 1}. **Cena ${s.i}** (${sec(s.start)}–${sec(s.end)}): ${fmt(s.score, 1)} — ${why(s)}`),
  '',
  '## Cenas',
  '',
  '| # | início–fim | nota | movimento r (defasagem) | quantidade | tinta: posição / escala / desencontro | corte Δ | SSIM |',
  '|---|---|---|---|---|---|---|---|',
  ...scenes.map((s) => `| ${s.i} | ${sec(s.start)}–${sec(s.end)} | **${fmt(s.score, 1)}** | ${fmt(s.r)}${s.lag ? ` (${s.lag > 0 ? '+' : '−'}${sec(Math.abs(s.lag))})` : ''} | ${fmt(s.amount, 2)}× | ${Math.round(s.inkPos * 100)}% / ${fmt(Math.exp(s.inkSize), 2)}× / ${Math.round(s.inkMismatch * 100)}% | ${s.cutDt === null ? (s.gradual ? 'gradual' : 'ausente') : s.i === 1 ? '—' : `${s.cutDt > 0 ? '+' : s.cutDt < 0 ? '−' : ''}${sec(Math.abs(s.cutDt))}`}${s.extraCuts ? ` (+${s.extraCuts} extra)` : ''} | ${fmt(s.ssim)} |`),
  '',
  '## Cortes',
  '',
  `- Original: ${cutsO.map((c) => sec(c / FPS)).join(', ') || 'nenhum'}`,
  `- Clone: ${cutsC.map((c) => sec(c / FPS)).join(', ') || 'nenhum'}`,
  '',
  '## Arquivos',
  '',
  `![curvas de movimento](${path.basename(base)}-movimento.svg)`,
  '',
  sheetOk ? `![folha lado a lado: original | clone](${path.basename(base)}-folha.png)` : '_(folha de contato não gerada)_',
  '',
].join('\n');
fs.writeFileSync(out, md);
fs.writeFileSync(`${base}.json`, JSON.stringify({ original: origPath, clone: clonePath, mode: MODE, fps: FPS, size: [W, H], total, global: { r: glob.r, lag: glob.lag / FPS, ssim: mean(ss) }, cuts: { original: cutsO.map((c) => c / FPS), clone: cutsC.map((c) => c / FPS) }, scenes,
  // per-frame curves (for calibrating thresholds and plotting elsewhere)
  frames: {
    energy: { original: fo.map((f) => +f.energy.toFixed(5)), clone: fc.map((f) => +f.energy.toFixed(5)) },
    histJump: { original: histJumps(fo).map((v) => +v.toFixed(4)), clone: histJumps(fc).map((v) => +v.toFixed(4)) },
    ink: { original: fo.map((f) => f.ink && [+f.ink.cx.toFixed(3), +f.ink.cy.toFixed(3), +f.ink.w.toFixed(3), +f.ink.h.toFixed(3)]), clone: fc.map((f) => f.ink && [+f.ink.cx.toFixed(3), +f.ink.cy.toFixed(3), +f.ink.w.toFixed(3), +f.ink.h.toFixed(3)]) },
    ssim: ss.map((v) => +v.toFixed(4)),
  } }, null, 1));

console.log(`nota total ${fmt(total, 1)} / 10 · ${scenes.length} cenas · cortes ${matched.length}/${cutsO.length} · movimento r ${fmt(glob.r)} · SSIM ${fmt(mean(ss))} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const s of worst) console.log(`  pior: cena ${s.i} (${sec(s.start)}–${sec(s.end)}) ${fmt(s.score, 1)} — ${why(s)}`);
console.log(`relatório: ${out}`);
