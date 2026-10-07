/**
 * Color grading, pure and deterministic (same input → same bytes): 3D LUTs in the `.cube` format (Adobe / Resolve) and
 * a basic correction (exposure, contrast, saturation, temperature). Works on RGBA bytes (ImageData), alpha untouched.
 * Used by `settings.grade` (the whole frame) and the `lut` effect (one layer).
 */

export interface Lut3D {
  title: string;
  /** entries per axis (2–65) */
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** size³ RGB triplets, red changing fastest (the .cube order) */
  data: Float32Array;
}

export class LutError extends Error {}

const MAX_SIZE = 65;

/** Parses a `.cube` 3D LUT; readable errors (pt-BR) for 1D LUTs, wrong counts, bad numbers. */
export function parseCube(text: string): Lut3D {
  let title = '';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];
  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].trim();
    if (!line || line.startsWith('#')) continue;
    const [key, ...rest] = line.split(/\s+/);
    const upper = key.toUpperCase();
    if (upper === 'TITLE') {
      title = line.slice(5).trim().replace(/^"|"$/g, '');
    } else if (upper === 'LUT_3D_SIZE') {
      size = Number(rest[0]);
      if (!Number.isInteger(size) || size < 2 || size > MAX_SIZE) throw new LutError(`LUT_3D_SIZE inválido (${rest[0]}): use de 2 a ${MAX_SIZE}`);
    } else if (upper === 'LUT_1D_SIZE') {
      throw new LutError('LUT 1D não é suportado: exporte o LUT como 3D (.cube com LUT_3D_SIZE)');
    } else if (upper === 'DOMAIN_MIN' || upper === 'DOMAIN_MAX') {
      const v = rest.slice(0, 3).map(Number) as [number, number, number];
      if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) throw new LutError(`linha ${n + 1}: ${upper} precisa de 3 números`);
      if (upper === 'DOMAIN_MIN') domainMin = v;
      else domainMax = v;
    } else if (/^[-+.\d]/.test(key)) {
      const v = [key, ...rest].slice(0, 3).map(Number);
      if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) throw new LutError(`linha ${n + 1}: esperava 3 números (R G B), veio "${line}"`);
      values.push(v[0], v[1], v[2]);
    }
    // other keywords (LUT_IN_VIDEO_RANGE…) are ignored
  }
  if (!size) throw new LutError('não é um LUT 3D: falta LUT_3D_SIZE');
  const expected = size ** 3 * 3;
  if (values.length !== expected) throw new LutError(`o LUT ${size}³ precisa de ${size ** 3} linhas de cor; tem ${values.length / 3}`);
  for (let i = 0; i < 3; i++)
    if (!(domainMax[i] > domainMin[i])) throw new LutError('DOMAIN_MAX precisa ser maior que DOMAIN_MIN em R, G e B');
  return { title, size, domainMin, domainMax, data: Float32Array.from(values) };
}

/** Basic correction; every field optional (neutral when absent). */
export interface GradeParams {
  /** stops (−4…4): ×2^exposure in linear light */
  exposure?: number;
  /** 1 = neutral; around mid-grey */
  contrast?: number;
  /** 1 = neutral, 0 = grey */
  saturation?: number;
  /** −1 (cool/blue) … 1 (warm/orange) */
  temperature?: number;
  /** the LUT applied after the correction, mixed by `lutAmount` (0–1) */
  lut?: Lut3D | null;
  lutAmount?: number;
}

const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const LIN_STEPS = 4096;
const LINEAR_TO_SRGB = new Float32Array(LIN_STEPS + 1);
for (let i = 0; i <= LIN_STEPS; i++) {
  const c = i / LIN_STEPS;
  LINEAR_TO_SRGB[i] = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}
const toSrgb = (lin: number) => LINEAR_TO_SRGB[Math.round(Math.min(1, Math.max(0, lin)) * LIN_STEPS)];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Whether the grade changes anything (skip the pixel pass when it doesn't). */
export function gradeIsNeutral(g: GradeParams): boolean {
  return (
    !(g.exposure ?? 0) && (g.contrast ?? 1) === 1 && (g.saturation ?? 1) === 1 && !(g.temperature ?? 0) &&
    !(g.lut && (g.lutAmount ?? 1) > 0)
  );
}

/** Trilinear lookup of (r, g, b) in 0–1 into out[0..2]. */
export function sampleLut(lut: Lut3D, r: number, g: number, b: number, out: Float32Array | number[]) {
  const n = lut.size - 1;
  const { domainMin: lo, domainMax: hi, data } = lut;
  const fr = clamp01((r - lo[0]) / (hi[0] - lo[0])) * n;
  const fg = clamp01((g - lo[1]) / (hi[1] - lo[1])) * n;
  const fb = clamp01((b - lo[2]) / (hi[2] - lo[2])) * n;
  const r0 = Math.min(n - 1, Math.floor(fr)), g0 = Math.min(n - 1, Math.floor(fg)), b0 = Math.min(n - 1, Math.floor(fb));
  const dr = fr - r0, dg = fg - g0, db = fb - b0;
  const s = lut.size;
  const at = (ri: number, gi: number, bi: number) => (ri + gi * s + bi * s * s) * 3;
  for (let c = 0; c < 3; c++) {
    const c000 = data[at(r0, g0, b0) + c], c100 = data[at(r0 + 1, g0, b0) + c];
    const c010 = data[at(r0, g0 + 1, b0) + c], c110 = data[at(r0 + 1, g0 + 1, b0) + c];
    const c001 = data[at(r0, g0, b0 + 1) + c], c101 = data[at(r0 + 1, g0, b0 + 1) + c];
    const c011 = data[at(r0, g0 + 1, b0 + 1) + c], c111 = data[at(r0 + 1, g0 + 1, b0 + 1) + c];
    const x00 = c000 + (c100 - c000) * dr, x10 = c010 + (c110 - c010) * dr;
    const x01 = c001 + (c101 - c001) * dr, x11 = c011 + (c111 - c011) * dr;
    const y0 = x00 + (x10 - x00) * dg, y1 = x01 + (x11 - x01) * dg;
    out[c] = y0 + (y1 - y0) * db;
  }
}

/**
 * Grades RGBA bytes in place (alpha kept). Order: exposure (linear light) → temperature → contrast → saturation → LUT
 * (mixed by lutAmount). Fully transparent pixels are skipped.
 */
export function applyGrade(px: Uint8ClampedArray, g: GradeParams): void {
  if (gradeIsNeutral(g)) return;
  const gain = 2 ** (g.exposure ?? 0);
  const contrast = g.contrast ?? 1;
  const sat = g.saturation ?? 1;
  const temp = g.temperature ?? 0;
  const lut = g.lut && (g.lutAmount ?? 1) > 0 ? g.lut : null;
  const mix = clamp01(g.lutAmount ?? 1);
  const warmR = 1 + 0.1 * temp, warmB = 1 - 0.1 * temp;
  const linearPass = gain !== 1 || temp !== 0;
  const o = new Float32Array(3);
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    let r: number, gg: number, b: number;
    if (linearPass) {
      r = toSrgb(SRGB_TO_LINEAR[px[i]] * gain * warmR);
      gg = toSrgb(SRGB_TO_LINEAR[px[i + 1]] * gain);
      b = toSrgb(SRGB_TO_LINEAR[px[i + 2]] * gain * warmB);
    } else {
      // no exposure/temperature: skip the linear round trip (an identity grade must return the same bytes)
      r = px[i] / 255;
      gg = px[i + 1] / 255;
      b = px[i + 2] / 255;
    }
    if (contrast !== 1) {
      r = clamp01((r - 0.5) * contrast + 0.5);
      gg = clamp01((gg - 0.5) * contrast + 0.5);
      b = clamp01((b - 0.5) * contrast + 0.5);
    }
    if (sat !== 1) {
      const y = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      r = clamp01(y + (r - y) * sat);
      gg = clamp01(y + (gg - y) * sat);
      b = clamp01(y + (b - y) * sat);
    }
    if (lut) {
      sampleLut(lut, r, gg, b, o);
      r += (o[0] - r) * mix;
      gg += (o[1] - gg) * mix;
      b += (o[2] - b) * mix;
    }
    px[i] = Math.round(clamp01(r) * 255);
    px[i + 1] = Math.round(clamp01(gg) * 255);
    px[i + 2] = Math.round(clamp01(b) * 255);
  }
}

/** A .cube text for a LUT built from a function (tests, examples, presets). */
export function cubeFromFn(size: number, fn: (r: number, g: number, b: number) => [number, number, number], title = ''): string {
  const lines = [title ? `TITLE "${title}"` : '', `LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const v = fn(r / (size - 1), g / (size - 1), b / (size - 1));
        lines.push(v.map((x) => x.toFixed(6)).join(' '));
      }
  return lines.filter(Boolean).join('\n') + '\n';
}
