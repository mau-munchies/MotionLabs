// "Finishing" layers: grain, light leaks, glitch hits, paper / halftone textures and a dithered gradient background.
// They draw on their own (a procedural cannot read the layers below): put the overlays on top of everything and pick
// the blend mode on the layer (overlay / soft-light / screen). Defaults are subtle on purpose.
import type { ProceduralApi, ProceduralModule } from '../runtime';
import { bufferSize, hash01, hash32, memo, newPixels, paint, rgb, toImage, type Pixels } from './pixels';

/** Smooth 2D value noise in [-1, 1] from the stateless hash (cheap enough per pixel at texture resolution). */
function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash01(xi, yi, 0, seed);
  const b = hash01(xi + 1, yi, 0, seed);
  const c = hash01(xi, yi + 1, 0, seed);
  const d = hash01(xi + 1, yi + 1, 0, seed);
  return (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * 2 - 1;
}

function fbm2(x: number, y: number, seed: number, octaves: number): number {
  let v = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    v += vnoise(x, y, seed + o * 101) * amp;
    norm += amp;
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return v / norm;
}

const FINISH = 'use como camada de acabamento por cima de tudo';

// ---------- texture.grain ----------
export const grain: ProceduralModule = {
  description: `Grão de filme animado (troca no ritmo de "fps", determinístico). ${FINISH} — com blend overlay ou soft-light fica mais rico; em normal já funciona (pontos claros e escuros transparentes).`,
  tags: ['acabamento', 'textura', 'filme', 'overlay'],
  params: {
    amount: { type: 'number', default: 0.32, min: 0, max: 1, label: 'Intensidade' },
    size: { type: 'number', default: 1.6, min: 0.5, max: 8, label: 'Tamanho do grão (px)' },
    monochrome: { type: 'boolean', default: true, label: 'Monocromático (desligado = grão colorido)' },
    fps: { type: 'number', default: 24, min: 1, max: 60, label: 'Trocas por segundo (24 = filme)' },
    soft: { type: 'boolean', default: true, label: 'Grão suave (desligado = pixels nítidos)' },
  },
  draw(ctx, a) {
    const p = a.params;
    const { bw, bh } = bufferSize(a.w, a.h, p.size);
    const frame = Math.floor(a.t * Math.max(1, p.fps));
    const px = newPixels(bw, bh);
    const d = px.data;
    const k = Math.max(0, Math.min(1, p.amount)) * 255;
    for (let y = 0, i = 0; y < bh; y++)
      for (let x = 0; x < bw; x++, i += 4) {
        // one hash per grain: the two 16-bit halves make a triangular value (most grains faint, a few strong)
        const h = hash32(x, y, frame, a.seed);
        const n = ((h & 0xffff) + (h >>> 16)) / 65536 - 1;
        const on = n > 0 ? 255 : 0;
        if (p.monochrome) d[i] = d[i + 1] = d[i + 2] = on;
        else {
          // colored grain: three more bits of the same hash pick each channel
          d[i] = (h & 1) * 255;
          d[i + 1] = ((h >>> 7) & 1) * 255;
          d[i + 2] = ((h >>> 13) & 1) * 255;
        }
        d[i + 3] = Math.abs(n) * k;
      }
    paint(ctx, toImage(px, 'grain'), a.w, a.h, p.soft);
  },
};

// ---------- light.leaks ----------
export const lightLeaks: ProceduralModule = {
  description: `Vazamentos de luz quentes: manchas suaves que derivam devagar e pulsam de leve. ${FINISH} (blend screen ou add; opacidade 0.5–0.8).`,
  tags: ['acabamento', 'luz', 'filme', 'cor'],
  params: {
    colors: { type: 'colors', default: ['#FF7A45', '#FBC751', '#FF3D7F'], label: 'Cores das manchas' },
    count: { type: 'number', default: 3, min: 1, max: 8, step: 1, label: 'Manchas' },
    intensity: { type: 'number', default: 0.5, min: 0, max: 1, label: 'Intensidade' },
    size: { type: 'number', default: 0.75, min: 0.1, max: 2, label: 'Tamanho (fração do lado maior)' },
    speed: { type: 'number', default: 0.06, min: 0, max: 2, label: 'Velocidade da deriva' },
    flicker: { type: 'number', default: 0.25, min: 0, max: 1, label: 'Pulsação' },
  },
  draw(ctx, a) {
    const p = a.params;
    const colors: string[] = p.colors.length ? p.colors : ['#FF7A45'];
    const big = Math.max(a.w, a.h);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < Math.round(p.count); i++) {
      const t = a.t * p.speed;
      // anchored near the edges/corners (where real leaks sit), drifting on smooth noise
      const ex = hash01(i, 1, 0, a.seed) > 0.5 ? 0.85 : 0.15;
      const ey = hash01(i, 2, 0, a.seed);
      const cx = a.w * (ex + 0.3 * a.noise(i * 13.1 + 0.5, t));
      const cy = a.h * (ey + 0.3 * a.noise(i * 7.7 + 3.3, t * 0.8));
      const r = big * p.size * (0.55 + 0.25 * (1 + a.noise(i * 5.3 + 9.1, t * 0.6)) / 2);
      const pulse = 1 - p.flicker * 0.5 * (1 + a.noise(i * 9.1 + 1.7, a.t * 0.9));
      const alpha = Math.max(0, Math.min(1, p.intensity * pulse));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      const c = colors[i % colors.length];
      g.addColorStop(0, a.alpha(c, alpha));
      g.addColorStop(0.45, a.alpha(c, alpha * 0.45));
      g.addColorStop(1, a.alpha(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, a.w, a.h);
    }
    ctx.globalCompositeOperation = 'source-over';
  },
};

// ---------- fx.glitch ----------
/** Start times of the glitch hits: the explicit list, or one every `every` s from `start`. */
function glitchHits(p: Record<string, number | number[]>, duration: number): number[] {
  const list = (p.times as number[]).filter((x) => Number.isFinite(x));
  if (list.length) return list;
  const every = Number(p.every);
  if (!(every > 0)) return [];
  const out: number[] = [];
  for (let t = Number(p.start); t < duration && out.length < 500; t += every) out.push(t);
  return out;
}

export const glitch: ProceduralModule = {
  description: `Glitch digital nos momentos escolhidos (times, ou every segundos): fatias deslocadas em ciano/magenta, blocos e linhas de varredura — para batidas de tipografia e cortes. ${FINISH} (blend screen ou normal). Para dividir o RGB do próprio texto, use o efeito de camada.`,
  tags: ['acabamento', 'glitch', 'impacto', 'digital'],
  params: {
    times: { type: 'numbers', default: [], label: 'Momentos dos golpes (s; vazio = usa "a cada")' },
    every: { type: 'number', default: 1.6, min: 0, max: 30, label: 'A cada (s; 0 = só os momentos)' },
    start: { type: 'number', default: 0.4, min: 0, max: 60, label: 'Primeiro golpe (s, com "a cada")' },
    duration: { type: 'number', default: 0.2, min: 0.03, max: 2, label: 'Duração de cada golpe (s)' },
    intensity: { type: 'number', default: 0.8, min: 0, max: 1, label: 'Intensidade' },
    slices: { type: 'number', default: 9, min: 0, max: 60, step: 1, label: 'Fatias' },
    blocks: { type: 'number', default: 5, min: 0, max: 60, step: 1, label: 'Blocos' },
    colors: { type: 'colors', default: ['#00F0FF', '#FF2E88', '#FFFFFF'], label: 'Cores' },
    scanlines: { type: 'boolean', default: true, label: 'Linhas de varredura durante o golpe' },
  },
  draw(ctx, a) {
    const p = a.params;
    const hits = glitchHits(p, a.duration);
    const hit = hits.findIndex((h) => a.t >= h && a.t < h + p.duration);
    if (hit < 0) return;
    const u = (a.t - hits[hit]) / p.duration;
    const s = p.intensity * Math.sqrt(1 - u); // strongest at the hit, decays
    const f = a.frame; // a new pattern every frame (that is what glitches look like)
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    const r = (i: number, j: number) => hash01(i, j, f * 31 + hit, a.seed);
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < Math.round(p.slices); i++) {
      const y = r(i, 1) * a.h;
      const hh = a.h * (0.004 + 0.035 * r(i, 2));
      const off = (r(i, 3) - 0.5) * a.w * 0.25 * s;
      const x = r(i, 4) * a.w * 0.6;
      const len = a.w * (0.25 + 0.75 * r(i, 5));
      // the same bar twice, split in two colors (the RGB-split look)
      ctx.globalAlpha = 0.55 * s;
      ctx.fillStyle = colors[0];
      ctx.fillRect(x + off, y, len, hh);
      ctx.fillStyle = colors[1 % colors.length];
      ctx.fillRect(x - off, y + hh * 0.35, len, hh);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < Math.round(p.blocks); i++) {
      ctx.globalAlpha = (0.35 + 0.5 * r(i, 11)) * s;
      ctx.fillStyle = colors[Math.floor(r(i, 12) * colors.length)];
      ctx.fillRect(r(i, 13) * a.w, r(i, 14) * a.h, a.w * (0.02 + 0.12 * r(i, 15)), a.h * (0.005 + 0.03 * r(i, 16)));
    }
    if (p.scanlines) {
      ctx.globalAlpha = 0.12 * s;
      ctx.fillStyle = '#000000';
      for (let y = (f % 3); y < a.h; y += 3) ctx.fillRect(0, y, a.w, 1);
    }
    ctx.globalAlpha = 1;
  },
};

// ---------- texture.paper ----------
const paperCache = memo<ReturnType<typeof toImage>>();

function paperPixels(a: ProceduralApi): Pixels {
  const p = a.params;
  const { bw, bh } = bufferSize(a.w, a.h, 2, 600_000);
  const px = newPixels(bw, bh);
  const d = px.data;
  const light = rgb(p.tint);
  const dark = rgb(p.shade);
  const k = Math.max(0, Math.min(1, p.amount)) * 255;
  const sc = Math.max(0.1, p.scale) * (a.w / bw);
  for (let y = 0, i = 0; y < bh; y++)
    for (let x = 0; x < bw; x++, i += 4) {
      // soft blotches + fibers (noise stretched along a slant) + a fine tooth
      const X = (x * sc) / 140;
      const Y = (y * sc) / 140;
      const blot = fbm2(X, Y, a.seed, 4);
      const fiber = vnoise((x + y * 0.3) * sc / 6, (y - x * 0.3) * sc / 60, a.seed + 9) * p.fibers;
      const tooth = (hash01(x, y, 0, a.seed + 3) - 0.5) * 0.6;
      const v = Math.max(-1, Math.min(1, blot * 0.9 + fiber * 0.5 + tooth * 0.5));
      const c = v > 0 ? light : dark;
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = Math.abs(v) * k;
    }
  return px;
}

export const paper: ProceduralModule = {
  description: `Textura de papel parada (manchas suaves, fibras e "dente"). ${FINISH} (blend multiply ou soft-light; opacidade 0.6–1).`,
  tags: ['acabamento', 'textura', 'papel', 'estático'],
  params: {
    amount: { type: 'number', default: 0.28, min: 0, max: 1, label: 'Intensidade' },
    scale: { type: 'number', default: 1, min: 0.2, max: 5, label: 'Escala das manchas' },
    fibers: { type: 'number', default: 0.6, min: 0, max: 1, label: 'Fibras' },
    tint: { type: 'color', default: '#FFF8EC', label: 'Cor dos claros' },
    shade: { type: 'color', default: '#3B2F22', label: 'Cor dos escuros' },
  },
  draw(ctx, a) {
    const key = `${Math.round(a.w)}x${Math.round(a.h)}:${a.seed}:${JSON.stringify(a.params)}`;
    paint(ctx, paperCache(key, () => toImage(paperPixels(a))), a.w, a.h, true);
  },
};

// ---------- texture.halftone-overlay ----------
const halftoneCache = memo<ReturnType<typeof toImage>>();

export const halftoneOverlay: ProceduralModule = {
  description: `Retícula de impressão parada e sutil (pontos que variam devagar de tamanho). ${FINISH} (blend multiply ou overlay). Para retícula animada e protagonista, use texture.halftone.`,
  tags: ['acabamento', 'textura', 'impressão', 'estático'],
  params: {
    cell: { type: 'number', default: 7, min: 2, max: 60, label: 'Tamanho da célula (px)' },
    angle: { type: 'number', default: 45, min: -90, max: 90, label: 'Ângulo da grade (°)' },
    amount: { type: 'number', default: 0.16, min: 0, max: 1, label: 'Intensidade' },
    variation: { type: 'number', default: 0.6, min: 0, max: 1, label: 'Variação do tamanho' },
    color: { type: 'color', default: '#000000', label: 'Cor dos pontos' },
  },
  draw(ctx, a) {
    const p = a.params;
    const key = `${Math.round(a.w)}x${Math.round(a.h)}:${a.seed}:${JSON.stringify(p)}`;
    const img = halftoneCache(key, () => {
      const { bw, bh } = bufferSize(a.w, a.h, 1);
      const scale = a.w / bw;
      const px = newPixels(bw, bh);
      const d = px.data;
      const [cr, cg, cb] = rgb(p.color);
      const k = Math.max(0, Math.min(1, p.amount)) * 255;
      const cell = Math.max(2, p.cell);
      const rad = (p.angle * Math.PI) / 180;
      const cs = Math.cos(rad);
      const sn = Math.sin(rad);
      for (let y = 0, i = 0; y < bh; y++)
        for (let x = 0; x < bw; x++, i += 4) {
          const X = x * scale;
          const Y = y * scale;
          const u = (X * cs + Y * sn) / cell;
          const w = (-X * sn + Y * cs) / cell;
          const du = u - Math.round(u);
          const dw = w - Math.round(w);
          const dist = Math.hypot(du, dw) * cell;
          const r = cell * 0.5 * (0.35 + p.variation * 0.45 * (1 + vnoise(X / 260, Y / 260, a.seed)));
          const cover = Math.max(0, Math.min(1, r - dist + 0.5)); // 1 px antialiased edge
          d[i] = cr;
          d[i + 1] = cg;
          d[i + 2] = cb;
          d[i + 3] = cover * k;
        }
      return toImage(px);
    });
    paint(ctx, img, a.w, a.h, true);
  },
};

// ---------- bg.gradient-noise ----------
const gradientCache = memo<ReturnType<typeof toImage>>();

export const gradientNoise: ProceduralModule = {
  description: 'Fundo em degradê (linear ou radial, 2–4 cores) com ruído fino e dithering — sem faixas (banding) nem em degradês escuros. Use como a PRIMEIRA camada (fundo), não por cima.',
  tags: ['fundo', 'degradê', 'acabamento'],
  params: {
    colors: { type: 'colors', default: ['#0B1026', '#2A1446', '#0E3B43'], label: 'Cores (2–4)' },
    type: { type: 'enum', default: 'linear', options: ['linear', 'radial'], label: 'Tipo' },
    angle: { type: 'number', default: 135, min: -360, max: 360, label: 'Ângulo (linear, °)' },
    noise: { type: 'number', default: 0.035, min: 0, max: 0.3, label: 'Ruído' },
    drift: { type: 'number', default: 0, min: -90, max: 90, label: 'Giro lento (°/s; 0 = parado)' },
  },
  draw(ctx, a) {
    const p = a.params;
    const angle = p.angle + p.drift * a.t;
    const make = () => {
      const { bw, bh } = bufferSize(a.w, a.h, 1);
      const px = newPixels(bw, bh);
      const d = px.data;
      const cols = (p.colors.length >= 2 ? p.colors : [p.colors[0] ?? '#000000', p.colors[0] ?? '#000000']).slice(0, 4).map(rgb);
      const rad = (angle * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const half = (Math.abs(dx) * bw + Math.abs(dy) * bh) / 2;
      const maxR = Math.hypot(bw, bh) / 2;
      const nk = p.noise * 255;
      for (let y = 0, i = 0; y < bh; y++)
        for (let x = 0; x < bw; x++, i += 4) {
          const ox = x - bw / 2;
          const oy = y - bh / 2;
          let g = p.type === 'radial' ? Math.hypot(ox, oy) / maxR : (ox * dx + oy * dy) / (2 * half) + 0.5;
          g = Math.max(0, Math.min(1, g)) * (cols.length - 1);
          const s = Math.min(cols.length - 2, Math.floor(g));
          const f = g - s;
          const c0 = cols[s];
          const c1 = cols[s + 1];
          // noise (same for the 3 channels, so it stays neutral) + ±0.5 LSB dither per channel → no banding
          const n = (hash01(x, y, 0, a.seed) - 0.5) * nk;
          for (let c = 0; c < 3; c++) d[i + c] = c0[c] + (c1[c] - c0[c]) * f + n + (hash01(x, y, c + 1, a.seed) - 0.5);
          d[i + 3] = 255;
        }
      return px;
    };
    // static unless it drifts: computed once per size/params/seed
    const img = p.drift ? toImage(make(), 'gradient-noise') : gradientCache(`${Math.round(a.w)}x${Math.round(a.h)}:${a.seed}:${JSON.stringify(p)}`, () => toImage(make()));
    paint(ctx, img, a.w, a.h, true);
  },
};
