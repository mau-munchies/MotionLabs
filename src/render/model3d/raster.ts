/**
 * CPU triangle rasterizer of `model` layers. Pure JS arithmetic on typed arrays — no WebGL, no canvas — so a frame
 * depends only on (mesh, matrices, lights) and is identical in the preview and the export.
 *
 * Deferred: pass 1 rasterizes every triangle into a G-buffer of S×S samples per pixel (1/d depth, triangle, perspective-
 * correct barycentrics; nearest wins, ties keep the first triangle); pass 2 shades each visible sample once, in linear
 * light (hemispheric ambient + directional lights with Lambert diffuse and Blinn specular + a Fresnel rim), with the base
 * color texture sampled bilinearly; pass 3 averages the samples of each pixel (antialiasing) and converts to sRGB bytes.
 * Triangles crossing the near plane (d < 1, like warpPlane) are clipped in camera space.
 */
import { LINEAR_TO_SRGB as L2S, SRGB_TO_LINEAR as LIN, type DecodedTexture, type MeshData, type Vec3 } from './mesh';
import { normalMatrix } from './glb';

export interface DirLight {
  /** unit vector from the surface toward the light, camera space */
  dir: Vec3;
  /** linear color × intensity */
  color: Vec3;
}

export interface ShadeParams {
  /** hemispheric ambient (linear × intensity): sky = from `up`, ground = from below */
  sky: Vec3;
  ground: Vec3;
  /** world up in camera space (unit) */
  up: Vec3;
  lights: DirLight[];
  /** Fresnel rim (linear × intensity) and its exponent */
  rim: Vec3;
  rimPower: number;
  /** specular multiplier (1 = physically plausible) */
  specular: number;
  exposure: number;
  /** facet normals instead of the interpolated ones */
  flat: boolean;
  /** drop triangles seen from behind (except double-sided materials) */
  cull: boolean;
}

export interface RasterParams {
  mesh: MeshData;
  /** decoded textures, by MeshData.textures index (null = not available: base color only) */
  textures: (DecodedTexture | null)[];
  /** model → camera space, column-major 4×4 (the eye is at (cx, cy, −f), looking toward +z) */
  modelView: ArrayLike<number>;
  f: number;
  cx: number;
  cy: number;
  /** projected point → device pixels (2D camera × canvas transform): [a, b, c, d, e, f] */
  screen: readonly [number, number, number, number, number, number];
  /** device pixel rect that may be painted (the canvas) */
  clip: { x0: number; y0: number; x1: number; y1: number };
  /** samples per pixel along each axis (2 → 4 samples) */
  ss: number;
  shade: ShadeParams;
}

export interface RasterResult {
  /** device pixel rect of the result */
  x: number;
  y: number;
  w: number;
  h: number;
  /** straight-alpha sRGB bytes (ImageData layout) */
  rgba: Uint8ClampedArray<ArrayBuffer>;
  /** triangles drawn after culling/clipping (stats) */
  triangles: number;
}

const NEAR = 1;

// reusable scratch buffers (cleared on every use: no state carries over between frames)
let zbuf = new Float32Array(0), tbuf = new Int32Array(0), b1buf = new Float32Array(0), b2buf = new Float32Array(0);

export function rasterize(p: RasterParams): RasterResult | null {
  const { mesh, f, cx, cy, ss: S } = p;
  const M = p.modelView;
  const [sa, sb, sc, sd, se, sf] = p.screen;
  const nV = mesh.positions.length / 3, nT = mesh.indices.length / 3;
  if (!nT) return null;

  // ---- vertices: camera space, normals, projection ----
  const cam = new Float64Array(nV * 3);
  const nor = new Float32Array(nV * 3);
  const dx = new Float64Array(nV), dy = new Float64Array(nV), iw = new Float64Array(nV);
  const nm = normalMatrix(M);
  const P = mesh.positions, N = mesh.normals;
  for (let v = 0; v < nV; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const X = M[0] * x + M[4] * y + M[8] * z + M[12];
    const Y = M[1] * x + M[5] * y + M[9] * z + M[13];
    const Z = M[2] * x + M[6] * y + M[10] * z + M[14];
    cam[v * 3] = X; cam[v * 3 + 1] = Y; cam[v * 3 + 2] = Z;
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    const ox = nm[0] * nx + nm[3] * ny + nm[6] * nz, oy = nm[1] * nx + nm[4] * ny + nm[7] * nz, oz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
    const l = Math.hypot(ox, oy, oz) || 1;
    nor[v * 3] = ox / l; nor[v * 3 + 1] = oy / l; nor[v * 3 + 2] = oz / l;
    const d = f + Z;
    if (d >= NEAR) {
      const k = f / d, px = cx + (X - cx) * k, py = cy + (Y - cy) * k;
      dx[v] = sa * px + sc * py + se;
      dy[v] = sb * px + sd * py + sf;
      iw[v] = 1 / d;
    } else iw[v] = 0;
  }
  // orientation of the model matrix: a mirror flips which side of a triangle is its front
  const handed = M[0] * (M[5] * M[10] - M[9] * M[6]) - M[4] * (M[1] * M[10] - M[9] * M[2]) + M[8] * (M[1] * M[6] - M[5] * M[2]) < 0 ? -1 : 1;
  const ex = cx, ey = cy, ez = -f;

  // ---- setup: screen triangles (after culling and near clipping) ----
  let cap = nT + 16, count = 0;
  let sx = new Float64Array(cap * 3), sy = new Float64Array(cap * 3), sw = new Float64Array(cap * 3);
  let triOf = new Int32Array(cap), clipped = new Uint8Array(cap), beta = new Float32Array(cap * 9);
  const back = new Uint8Array(nT);
  const grow = () => {
    cap *= 2;
    const g = <T extends Float64Array | Float32Array | Int32Array | Uint8Array>(a: T, n: number): T => {
      const o = new (a.constructor as { new (n: number): T })(cap * n);
      o.set(a);
      return o;
    };
    sx = g(sx, 3); sy = g(sy, 3); sw = g(sw, 3); triOf = g(triOf, 1); clipped = g(clipped, 1); beta = g(beta, 9);
  };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const push = (t: number, xs: number[], ys: number[], ws: number[], bs: number[] | null) => {
    if (count >= cap) grow();
    for (let k = 0; k < 3; k++) {
      sx[count * 3 + k] = xs[k]; sy[count * 3 + k] = ys[k]; sw[count * 3 + k] = ws[k];
      if (xs[k] < minX) minX = xs[k];
      if (xs[k] > maxX) maxX = xs[k];
      if (ys[k] < minY) minY = ys[k];
      if (ys[k] > maxY) maxY = ys[k];
    }
    triOf[count] = t;
    clipped[count] = bs ? 1 : 0;
    if (bs) for (let k = 0; k < 9; k++) beta[count * 9 + k] = bs[k];
    count++;
  };
  const I = mesh.indices;
  for (let t = 0; t < nT; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const ax = cam[a * 3], ay = cam[a * 3 + 1], az = cam[a * 3 + 2];
    const ux = cam[b * 3] - ax, uy = cam[b * 3 + 1] - ay, uz = cam[b * 3 + 2] - az;
    const vx = cam[c * 3] - ax, vy = cam[c * 3 + 1] - ay, vz = cam[c * 3 + 2] - az;
    const facing = ((uy * vz - uz * vy) * (ex - ax) + (uz * vx - ux * vz) * (ey - ay) + (ux * vy - uy * vx) * (ez - az)) * handed;
    const mat = mesh.materials[mesh.triMaterial[t]];
    if (facing <= 0) {
      if (p.shade.cull && !mat.doubleSided) continue;
      back[t] = 1;
    }
    const inA = iw[a] > 0, inB = iw[b] > 0, inC = iw[c] > 0;
    if (inA && inB && inC) {
      push(t, [dx[a], dx[b], dx[c]], [dy[a], dy[b], dy[c]], [iw[a], iw[b], iw[c]], null);
      continue;
    }
    if (!inA && !inB && !inC) continue;
    // clip against d = NEAR in camera space; each clipped vertex keeps its barycentrics in the original triangle
    const poly = clipNear([a, b, c], cam, f);
    for (let k = 1; k + 1 < poly.length; k++) {
      const tri = [poly[0], poly[k], poly[k + 1]];
      const xs: number[] = [], ys: number[] = [], ws: number[] = [], bs: number[] = [];
      for (const q of tri) {
        const d = f + q.z, kk = f / d, px = cx + (q.x - cx) * kk, py = cy + (q.y - cy) * kk;
        xs.push(sa * px + sc * py + se);
        ys.push(sb * px + sd * py + sf);
        ws.push(1 / d);
        bs.push(q.b0, q.b1, q.b2);
      }
      push(t, xs, ys, ws, bs);
    }
  }
  if (!count) return null;
  const bx0 = Math.max(p.clip.x0, Math.floor(minX) - 1), by0 = Math.max(p.clip.y0, Math.floor(minY) - 1);
  const bx1 = Math.min(p.clip.x1, Math.ceil(maxX) + 1), by1 = Math.min(p.clip.y1, Math.ceil(maxY) + 1);
  const W = bx1 - bx0, H = by1 - by0;
  if (!(W > 0 && H > 0)) return null;
  const GW = W * S, GH = H * S, n = GW * GH;
  if (zbuf.length < n) {
    zbuf = new Float32Array(n); tbuf = new Int32Array(n); b1buf = new Float32Array(n); b2buf = new Float32Array(n);
  }
  zbuf.fill(0, 0, n);
  tbuf.fill(-1, 0, n);

  // ---- pass 1: G-buffer ----
  fillGBuffer(count, sx, sy, sw, bx0, by0, S, GW, GH, zbuf, tbuf, b1buf, b2buf);

  // ---- pass 2 + 3: shade visible samples, accumulate per pixel ----
  const acc = new Float32Array(W * H * 4);
  const sh = p.shade;
  // materials and lights unpacked into flat numbers: the hot loop reads typed arrays only
  const nM = mesh.materials.length;
  const matF = new Float64Array(nM * MAT_STRIDE);
  const matTex: (DecodedTexture | null)[] = [];
  mesh.materials.forEach((m, k) => {
    const rough = Math.min(1, Math.max(0.03, m.roughness)), r4 = rough * rough * rough * rough;
    const shin = Math.min(2048, Math.max(1, 2 / r4 - 2));
    matF.set([m.color[0], m.color[1], m.color[2], m.color[3], m.metallic, shin, (shin + 8) / 25.132741228718345,
      m.emissive[0], m.emissive[1], m.emissive[2], m.alphaMode === 'OPAQUE' ? 0 : m.alphaMode === 'MASK' ? 1 : 2, m.alphaCutoff, m.unlit ? 1 : 0], k * MAT_STRIDE);
    matTex.push(m.texture !== null && mesh.uvs ? p.textures[m.texture] ?? null : null);
  });
  const nL = sh.lights.length;
  const lights = new Float64Array(nL * 6);
  sh.lights.forEach((L, k) => lights.set([L.dir[0], L.dir[1], L.dir[2], L.color[0], L.color[1], L.color[2]], k * 6));
  const env = Float64Array.from([...sh.sky, ...sh.ground, ...sh.up, ...sh.rim, sh.rimPower, sh.specular, sh.exposure, sh.flat ? 1 : 0, ex, ey, ez, handed]);
  const drawn = shadeSamples(GW, GH, S, W, tbuf, b1buf, b2buf, triOf, clipped, beta, count, I, mesh.triMaterial, matF, matTex, mesh.uvs,
    cam, nor, back, lights, nL, env, acc);
  const out = new Uint8ClampedArray(W * H * 4);
  const inv = 1 / (S * S);
  for (let k = 0; k < W * H * 4; k += 4) {
    const a = acc[k + 3];
    if (a <= 0) continue;
    // linear → sRGB through the 4096-step table (inlined: the same index linearToSrgbByte computes)
    const ia = 1 / a;
    const r = acc[k] * ia, g = acc[k + 1] * ia, b = acc[k + 2] * ia;
    out[k] = L2S[r <= 0 ? 0 : r >= 1 ? 4096 : (r * 4096 + 0.5) | 0];
    out[k + 1] = L2S[g <= 0 ? 0 : g >= 1 ? 4096 : (g * 4096 + 0.5) | 0];
    out[k + 2] = L2S[b <= 0 ? 0 : b >= 1 ? 4096 : (b * 4096 + 0.5) | 0];
    out[k + 3] = Math.round(a * inv * 255);
  }
  return { x: bx0, y: by0, w: W, h: H, rgba: out, triangles: drawn };
}

const MAT_STRIDE = 13;

/**
 * Pass 1. Watertight: every edge function is evaluated from the edge's endpoints in a canonical order (the same
 * floating-point operations for the two triangles that share it, only the sign differs), and a sample exactly on an
 * edge belongs to exactly one of them (tie rule on the canonical direction) — no gaps, no double hits along seams.
 */
function fillGBuffer(count: number, sx: Float64Array, sy: Float64Array, sw: Float64Array, bx0: number, by0: number, S: number, GW: number, GH: number,
  zb: Float32Array, tb: Int32Array, b1: Float32Array, b2: Float32Array) {
  const X = new Float64Array(3), Y = new Float64Array(3);
  // per edge k (opposite vertex k): canonical start (ax, ay), delta (dx, dy), sign, tie flag
  const ax = new Float64Array(3), ay = new Float64Array(3), ddx = new Float64Array(3), ddy = new Float64Array(3), sg = new Float64Array(3);
  const tie = new Uint8Array(3);
  for (let r = 0; r < count; r++) {
    // sample (i, j) sits at device (bx0 + (i + .5)/S, by0 + (j + .5)/S) → sample coordinates with centers on integers
    for (let k = 0; k < 3; k++) {
      X[k] = (sx[r * 3 + k] - bx0) * S - 0.5;
      Y[k] = (sy[r * 3 + k] - by0) * S - 0.5;
    }
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]);
    if (!(area > 1e-12 || area < -1e-12)) continue;
    const orient = area > 0 ? 1 : -1;
    for (let k = 0; k < 3; k++) {
      // edge k goes from vertex k+1 to vertex k+2: E(p) = (b − a) × (p − a), = area(p, a, b)
      const a = (k + 1) % 3, b = (k + 2) % 3;
      const swap = X[a] > X[b] || (X[a] === X[b] && Y[a] > Y[b]);
      const p = swap ? b : a, q = swap ? a : b;
      ax[k] = X[p]; ay[k] = Y[p]; ddx[k] = X[q] - X[p]; ddy[k] = Y[q] - Y[p];
      sg[k] = (swap ? -1 : 1) * orient;
      tie[k] = sg[k] > 0 ? 1 : 0;
    }
    const i0 = Math.max(0, Math.ceil(Math.min(X[0], X[1], X[2]))), i1 = Math.min(GW - 1, Math.floor(Math.max(X[0], X[1], X[2])));
    const j0 = Math.max(0, Math.ceil(Math.min(Y[0], Y[1], Y[2]))), j1 = Math.min(GH - 1, Math.floor(Math.max(Y[0], Y[1], Y[2])));
    if (i0 > i1 || j0 > j1) continue;
    const w0 = sw[r * 3], w1 = sw[r * 3 + 1], w2 = sw[r * 3 + 2];
    const ax0 = ax[0], ax1 = ax[1], ax2 = ax[2], dy0 = ddy[0], dy1 = ddy[1], dy2 = ddy[2];
    const s0 = sg[0], s1 = sg[1], s2 = sg[2], t0 = tie[0], t1 = tie[1], t2 = tie[2];
    const invA = 1 / Math.abs(area);
    for (let j = j0; j <= j1; j++) {
      // E_k(i, j) = rk − dyk·(i − axk), rk = dxk·(j − ayk); inside: sk·E_k ≥ 0
      const r0 = ddx[0] * (j - ay[0]), r1 = ddx[1] * (j - ay[1]), r2 = ddx[2] * (j - ay[2]);
      // the row's span (one sample of margin: the exact test below decides)
      let lo = i0, hi = i1;
      if (s0 * dy0 < 0) lo = Math.max(lo, Math.ceil(r0 / dy0 + ax0) - 1); else if (s0 * dy0 > 0) hi = Math.min(hi, Math.floor(r0 / dy0 + ax0) + 1); else if (s0 * r0 < 0) continue;
      if (s1 * dy1 < 0) lo = Math.max(lo, Math.ceil(r1 / dy1 + ax1) - 1); else if (s1 * dy1 > 0) hi = Math.min(hi, Math.floor(r1 / dy1 + ax1) + 1); else if (s1 * r1 < 0) continue;
      if (s2 * dy2 < 0) lo = Math.max(lo, Math.ceil(r2 / dy2 + ax2) - 1); else if (s2 * dy2 > 0) hi = Math.min(hi, Math.floor(r2 / dy2 + ax2) + 1); else if (s2 * r2 < 0) continue;
      let o = j * GW + lo;
      for (let i = lo; i <= hi; i++, o++) {
        const e0 = s0 * (r0 - dy0 * (i - ax0));
        if (e0 < 0 || (e0 === 0 && !t0)) continue;
        const e1 = s1 * (r1 - dy1 * (i - ax1));
        if (e1 < 0 || (e1 === 0 && !t1)) continue;
        const e2 = s2 * (r2 - dy2 * (i - ax2));
        if (e2 < 0 || (e2 === 0 && !t2)) continue;
        // 1/d at the sample = Σ e·w / |area| (the edge values sum to the area); one division, only when it is nearer
        const num = e0 * w0 + e1 * w1 + e2 * w2;
        const z = num * invA;
        if (!(z > zb[o])) continue;
        zb[o] = z;
        tb[o] = r;
        const inv = 1 / num;
        b1[o] = e1 * w1 * inv;
        b2[o] = e2 * w2 * inv;
      }
    }
  }
}

/** shades every covered sample once and accumulates premultiplied linear color per pixel; returns the triangles seen */
function shadeSamples(GW: number, GH: number, S: number, W: number, tb: Int32Array, b1: Float32Array, b2: Float32Array,
  triOf: Int32Array, clipped: Uint8Array, beta: Float32Array, count: number, I: Uint32Array, triMat: Uint16Array,
  matF: Float64Array, matTex: (DecodedTexture | null)[], UV: Float32Array | null, cam: Float64Array, nor: Float32Array, back: Uint8Array,
  lights: Float64Array, nL: number, env: Float64Array, acc: Float32Array): number {
  const skyR = env[0], skyG = env[1], skyB = env[2], grR = env[3], grG = env[4], grB = env[5];
  const upX = env[6], upY = env[7], upZ = env[8], rimR = env[9], rimG = env[10], rimB = env[11];
  const rimPow = env[12], spec = env[13], expo = env[14], flat = env[15] > 0, ex = env[16], ey = env[17], ez = env[18], handed = env[19];
  const seen = new Uint8Array(count);
  // the rim falloff (1 − n·v)^power from a table of 1025 steps, built once per frame: a pow per pixel was a large part
  // of the shading time on big models
  const rimOn = rimPow > 0 && (rimR > 0 || rimG > 0 || rimB > 0);
  const RIM = new Float64Array(1025);
  if (rimOn) for (let i = 0; i <= 1024; i++) RIM[i] = Math.pow(i / 1024, rimPow);
  let drawn = 0;
  // MSAA: the samples of a pixel are grouped by triangle; each triangle is shaded once (at the mean of its samples'
  // barycentrics) and weighted by how many samples it covers — 4× less shading inside surfaces, exact coverage at edges
  const SS = S * S, recs = new Int32Array(SS), cnt = new Int32Array(SS), sq1 = new Float64Array(SS), sq2 = new Float64Array(SS);
  const H = GH / S;
  for (let oy = 0; oy < H; oy++) {
    for (let ox = 0; ox < W; ox++) {
      let nu = 0;
      for (let sj = 0; sj < S; sj++) {
        let o = (oy * S + sj) * GW + ox * S;
        for (let si = 0; si < S; si++, o++) {
          const r = tb[o];
          if (r < 0) continue;
          let k = 0;
          while (k < nu && recs[k] !== r) k++;
          if (k === nu) { recs[k] = r; cnt[k] = 0; sq1[k] = 0; sq2[k] = 0; nu++; }
          cnt[k]++;
          sq1[k] += b1[o];
          sq2[k] += b2[o];
        }
      }
      const po = (oy * W + ox) * 4;
      for (let g = 0; g < nu; g++) {
      const r = recs[g], wgt = cnt[g];
      if (!seen[r]) { seen[r] = 1; drawn++; }
      const t = triOf[r];
      let q1 = sq1[g] / wgt, q2 = sq2[g] / wgt, q0 = 1 - q1 - q2;
      if (clipped[r]) {
        const B = r * 9;
        const g0 = q0 * beta[B] + q1 * beta[B + 3] + q2 * beta[B + 6];
        const g1 = q0 * beta[B + 1] + q1 * beta[B + 4] + q2 * beta[B + 7];
        const g2 = q0 * beta[B + 2] + q1 * beta[B + 5] + q2 * beta[B + 8];
        q0 = g0; q1 = g1; q2 = g2;
      }
      const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
      const mi = triMat[t], M = mi * MAT_STRIDE;
      // base color
      let br = matF[M], bg = matF[M + 1], bb = matF[M + 2], al = matF[M + 3];
      const tx = matTex[mi];
      if (tx !== null && UV !== null) {
        const u = q0 * UV[a * 2] + q1 * UV[b * 2] + q2 * UV[c * 2];
        const v = q0 * UV[a * 2 + 1] + q1 * UV[b * 2 + 1] + q2 * UV[c * 2 + 1];
        // bilinear, premultiplied weights (inlined: this runs for every textured pixel — a phone screen is ~1M of them)
        const tw = tx.width, th = tx.height, T8 = tx.rgba;
        const x = u * tw - 0.5, y = v * th - 0.5;
        const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        const ws = WRAP[tx.wrapS], wt = WRAP[tx.wrapT];
        const xa = wrapIndex(x0, tw, ws), xb = wrapIndex(x0 + 1, tw, ws), ya = wrapIndex(y0, th, wt), yb = wrapIndex(y0 + 1, th, wt);
        const o00 = (ya * tw + xa) * 4, o10 = (ya * tw + xb) * 4, o01 = (yb * tw + xa) * 4, o11 = (yb * tw + xb) * 4;
        // alpha weights in byte units; colors through the sRGB → linear table
        const a00 = T8[o00 + 3] * (1 - fx) * (1 - fy), a10 = T8[o10 + 3] * fx * (1 - fy), a01 = T8[o01 + 3] * (1 - fx) * fy, a11 = T8[o11 + 3] * fx * fy;
        const ta = a00 + a10 + a01 + a11;
        if (ta > 0) {
          br *= (LIN[T8[o00]] * a00 + LIN[T8[o10]] * a10 + LIN[T8[o01]] * a01 + LIN[T8[o11]] * a11) / ta;
          bg *= (LIN[T8[o00 + 1]] * a00 + LIN[T8[o10 + 1]] * a10 + LIN[T8[o01 + 1]] * a01 + LIN[T8[o11 + 1]] * a11) / ta;
          bb *= (LIN[T8[o00 + 2]] * a00 + LIN[T8[o10 + 2]] * a10 + LIN[T8[o01 + 2]] * a01 + LIN[T8[o11 + 2]] * a11) / ta;
        } else br = bg = bb = 0;
        al *= ta / 255;
      }
      const mode = matF[M + 10];
      if (mode === 0) al = 1;
      else if (mode === 1) al = al >= matF[M + 11] ? 1 : 0;
      if (al <= 0) continue;
      // position and normal (camera space)
      const a3 = a * 3, b3 = b * 3, c3 = c * 3;
      const px = q0 * cam[a3] + q1 * cam[b3] + q2 * cam[c3];
      const py = q0 * cam[a3 + 1] + q1 * cam[b3 + 1] + q2 * cam[c3 + 1];
      const pz = q0 * cam[a3 + 2] + q1 * cam[b3 + 2] + q2 * cam[c3 + 2];
      let nx: number, ny: number, nz: number;
      if (flat) {
        const ux = cam[b3] - cam[a3], uy = cam[b3 + 1] - cam[a3 + 1], uz = cam[b3 + 2] - cam[a3 + 2];
        const vx = cam[c3] - cam[a3], vy = cam[c3 + 1] - cam[a3 + 1], vz = cam[c3 + 2] - cam[a3 + 2];
        nx = (uy * vz - uz * vy) * handed; ny = (uz * vx - ux * vz) * handed; nz = (ux * vy - uy * vx) * handed;
      } else {
        nx = q0 * nor[a3] + q1 * nor[b3] + q2 * nor[c3];
        ny = q0 * nor[a3 + 1] + q1 * nor[b3 + 1] + q2 * nor[c3 + 1];
        nz = q0 * nor[a3 + 2] + q1 * nor[b3 + 2] + q2 * nor[c3 + 2];
      }
      let nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      if (back[t]) nl = -nl;
      nx /= nl; ny /= nl; nz /= nl;
      let vx = ex - px, vy = ey - py, vz = ez - pz;
      const vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
      vx /= vl; vy /= vl; vz /= vl;
      const ndv0 = nx * vx + ny * vy + nz * vz, ndv = ndv0 > 0 ? ndv0 : 0;
      if (matF[M + 12] > 0) {
        // unlit (a screen): its own pixels plus a faint highlight of the glass from the key light (a full 4% blew the
        // screen out); no ambient, diffuse or rim — the hot path of a live phone screen
        let glare = 0, gr = 0, gg = 0, gb = 0;
        if (nL > 0) {
          gr = lights[3]; gg = lights[4]; gb = lights[5];
          const lx = lights[0], ly = lights[1], lz = lights[2];
          const ndl = nx * lx + ny * ly + nz * lz;
          const hx = lx + vx, hy = ly + vy, hz = lz + vz;
          const hl = Math.sqrt(hx * hx + hy * hy + hz * hz);
          const ndh = hl > 0 ? (nx * hx + ny * hy + nz * hz) / hl : 0;
          const shin = matF[M + 5];
          if (ndl > 0 && ndh > 0 && shin * (1 - ndh) <= 16) glare = 0.012 * Math.pow(ndh, shin) * matF[M + 6] * ndl * spec;
        }
        let cr = (br + glare * gr) * expo, cg = (bg + glare * gg) * expo, cb = (bb + glare * gb) * expo;
        if (cr > 1) cr = 1;
        if (cg > 1) cg = 1;
        if (cb > 1) cb = 1;
        const aw = al * wgt;
        acc[po] += cr * aw;
        acc[po + 1] += cg * aw;
        acc[po + 2] += cb * aw;
        acc[po + 3] += aw;
        continue;
      }
      // ambient (hemisphere)
      const h = 0.5 + 0.5 * (nx * upX + ny * upY + nz * upZ);
      const ar = grR + (skyR - grR) * h, ag = grG + (skyG - grG) * h, ab = grB + (skyB - grB) * h;
      let dr = ar, dg = ag, db = ab, spr = 0, spg = 0, spb = 0;
      const shin = matF[M + 5], norm = matF[M + 6];
      for (let k = 0; k < nL; k++) {
        const L = k * 6, lx = lights[L], ly = lights[L + 1], lz = lights[L + 2];
        const ndl = nx * lx + ny * ly + nz * lz;
        if (ndl <= 0) continue;
        const lr = lights[L + 3], lg = lights[L + 4], lb = lights[L + 5];
        dr += lr * ndl; dg += lg * ndl; db += lb * ndl;
        const hx = lx + vx, hy = ly + vy, hz = lz + vz;
        const hl = Math.sqrt(hx * hx + hy * hy + hz * hz);
        if (!(hl > 0)) continue;
        const ndh = (nx * hx + ny * hy + nz * hz) / hl;
        // ndh^n ≤ e^(−n·(1 − ndh)): past 16 the highlight is < 1e-7 (below one 12-bit step) — skip the pow
        if (ndh <= 0 || shin * (1 - ndh) > 16) continue;
        const s = Math.pow(ndh, shin) * norm * ndl;
        spr += lr * s; spg += lg * s; spb += lb * s;
      }
      const met = matF[M + 4];
      // F0: 4% for dielectrics, the base color for metals
      const f0r = 0.04 + (br - 0.04) * met, f0g = 0.04 + (bg - 0.04) * met, f0b = 0.04 + (bb - 0.04) * met;
      const kd = 1 - met;
      const rimK = rimOn ? RIM[((1 - ndv) * 1024 + 0.5) | 0] : 0;
      // metals reflect the ambient in their own color (they have no diffuse); dielectrics keep their color pure
      let cr = (br * kd * dr + f0r * (spr * spec + ar * met) + rimR * rimK + matF[M + 7]) * expo;
      let cg = (bg * kd * dg + f0g * (spg * spec + ag * met) + rimG * rimK + matF[M + 8]) * expo;
      let cb = (bb * kd * db + f0b * (spb * spec + ab * met) + rimB * rimK + matF[M + 9]) * expo;
      if (cr > 1) cr = 1;
      if (cg > 1) cg = 1;
      if (cb > 1) cb = 1;
      const aw = al * wgt;
      acc[po] += cr * aw;
      acc[po + 1] += cg * aw;
      acc[po + 2] += cb * aw;
      acc[po + 3] += aw;
      }
    }
  }
  return drawn;
}

interface ClipVert { x: number; y: number; z: number; b0: number; b1: number; b2: number }

/** Sutherland–Hodgman of one triangle against f + z ≥ NEAR (camera space) */
function clipNear(ids: number[], cam: Float64Array, f: number): ClipVert[] {
  const src: ClipVert[] = ids.map((v, k) => ({ x: cam[v * 3], y: cam[v * 3 + 1], z: cam[v * 3 + 2], b0: k === 0 ? 1 : 0, b1: k === 1 ? 1 : 0, b2: k === 2 ? 1 : 0 }));
  const out: ClipVert[] = [];
  const dist = (q: ClipVert) => f + q.z - NEAR;
  for (let k = 0; k < 3; k++) {
    const p = src[k], q = src[(k + 1) % 3];
    const dp = dist(p), dq = dist(q);
    if (dp >= 0) out.push(p);
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq);
      const lerp = (u: number, w: number) => u + (w - u) * t;
      out.push({ x: lerp(p.x, q.x), y: lerp(p.y, q.y), z: lerp(p.z, q.z), b0: lerp(p.b0, q.b0), b1: lerp(p.b1, q.b1), b2: lerp(p.b2, q.b2) });
    }
  }
  return out;
}

const WRAP = { repeat: 0, clamp: 1, mirror: 2 } as const;
/** texel index for a wrap mode (0 repeat, 1 clamp, 2 mirror) */
function wrapIndex(i: number, n: number, mode: number): number {
  if (mode === 1) return i < 0 ? 0 : i >= n ? n - 1 : i;
  if (mode === 2) {
    const p = ((i % (2 * n)) + 2 * n) % (2 * n);
    return p < n ? p : 2 * n - 1 - p;
  }
  return i >= 0 && i < n ? i : ((i % n) + n) % n;
}

function wrap(i: number, n: number, mode: DecodedTexture['wrapS']): number {
  if (mode === 'clamp') return i < 0 ? 0 : i >= n ? n - 1 : i;
  if (mode === 'mirror') {
    const p = ((i % (2 * n)) + 2 * n) % (2 * n);
    return p < n ? p : 2 * n - 1 - p;
  }
  return ((i % n) + n) % n;
}

/** bilinear, premultiplied weights (transparent texels do not bleed their color); out = linear rgb + alpha */
export function sampleBilinear(t: DecodedTexture, u: number, v: number, out: Float32Array) {
  const x = u * t.width - 0.5, y = v * t.height - 0.5;
  const fx0 = Math.floor(x), fy0 = Math.floor(y);
  const fx = x - fx0, fy = y - fy0;
  const xa = wrap(fx0, t.width, t.wrapS), xb = wrap(fx0 + 1, t.width, t.wrapS);
  const ya = wrap(fy0, t.height, t.wrapT), yb = wrap(fy0 + 1, t.height, t.wrapT);
  const T8 = t.rgba, tw = t.width;
  const o = [(ya * tw + xa) * 4, (ya * tw + xb) * 4, (yb * tw + xa) * 4, (yb * tw + xb) * 4];
  const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy].map((k, i) => k * T8[o[i] + 3]);
  const a = w[0] + w[1] + w[2] + w[3];
  for (let c = 0; c < 3; c++) out[c] = a > 0 ? (LIN[T8[o[0] + c]] * w[0] + LIN[T8[o[1] + c]] * w[1] + LIN[T8[o[2] + c]] * w[2] + LIN[T8[o[3] + c]] * w[3]) / a : 0;
  out[3] = a / 255;
}
