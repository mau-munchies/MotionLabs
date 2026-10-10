/**
 * Procedural geometry for 3D models (pure, no DOM): primitives, surfaces of revolution, tubes, transforms and
 * procedural textures. Used by the SDK (`mesh.*`, written to .glb) and by the built-in shapes of model layers.
 * Model space: +y up, +z toward the viewer, counter-clockwise front faces (glTF).
 */

export interface Geometry {
  positions: number[];
  /** per vertex; omitted → the renderer computes them (smooth under 60°, hard edges above) */
  normals?: number[];
  /** per vertex, v = 0 at the TOP of the texture */
  uvs?: number[];
  indices: number[];
}

export interface MeshTexture {
  width: number;
  height: number;
  /** RGBA bytes, row by row from the top */
  rgba: Uint8Array | Uint8ClampedArray | number[];
  /** default repeat */
  wrap?: 'repeat' | 'clamp' | 'mirror';
}

const TAU = Math.PI * 2;

export function box(w = 1, h = 1, d = 1): Geometry {
  const g: Geometry = { positions: [], normals: [], uvs: [], indices: [] };
  const faces: [number[], number[], number[]][] = [
    // normal, u axis, v axis (v grows downward on the face)
    [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
  ];
  const half = [w / 2, h / 2, d / 2];
  for (const [n, u, v] of faces) {
    const base = g.positions.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k++) g.positions.push((n[k] + u[k] * su + v[k] * sv) * half[k]);
      g.normals!.push(...n);
      g.uvs!.push((su + 1) / 2, (sv + 1) / 2);
    }
    // counter-clockwise seen from outside (u × v = −n with v pointing down → order 0, 3, 2 / 0, 2, 1)
    g.indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
  }
  return g;
}

/** a surface of revolution around +y: profile points [radius, y] from bottom to top */
export function lathe(profile: [number, number][], segments = 64): Geometry {
  const g: Geometry = { positions: [], uvs: [], indices: [] };
  // length along the profile (v of the texture)
  const len = [0];
  for (let i = 1; i < profile.length; i++) len.push(len[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  const total = len[len.length - 1] || 1;
  for (let i = 0; i < profile.length; i++)
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * TAU;
      const [r, y] = profile[i];
      g.positions.push(r * Math.sin(a), y, r * Math.cos(a));
      g.uvs!.push(s / segments, 1 - len[i] / total);
    }
  const row = segments + 1;
  for (let i = 0; i + 1 < profile.length; i++)
    for (let s = 0; s < segments; s++) {
      const a = i * row + s, b = a + 1, c = a + row, d = c + 1;
      g.indices.push(a, b, d, a, d, c);
    }
  return g;
}

export function sphere(r = 0.5, segments = 48, rings = 24): Geometry {
  const g: Geometry = { positions: [], normals: [], uvs: [], indices: [] };
  for (let i = 0; i <= rings; i++) {
    const phi = (i / rings) * Math.PI;
    for (let s = 0; s <= segments; s++) {
      const th = (s / segments) * TAU;
      const n = [Math.sin(phi) * Math.sin(th), Math.cos(phi), Math.sin(phi) * Math.cos(th)];
      g.positions.push(n[0] * r, n[1] * r, n[2] * r);
      g.normals!.push(...n);
      g.uvs!.push(s / segments, i / rings);
    }
  }
  const row = segments + 1;
  for (let i = 0; i < rings; i++)
    for (let s = 0; s < segments; s++) {
      const a = i * row + s, b = a + 1, c = a + row, d = c + 1;
      if (i > 0) g.indices.push(a, c, b);
      if (i < rings - 1) g.indices.push(b, c, d);
    }
  return g;
}

export function cylinder(rTop = 0.5, rBottom = 0.5, height = 1, segments = 48, caps = true): Geometry {
  const h = height / 2;
  const g = lathe([[rBottom, -h], [rTop, h]], segments);
  if (caps) {
    for (const [r, y, up] of [[rTop, h, 1], [rBottom, -h, -1]] as const) {
      if (r <= 0) continue;
      const c = g.positions.length / 3;
      g.positions.push(0, y, 0);
      g.uvs!.push(0.5, 0.5);
      for (let s = 0; s <= segments; s++) {
        const a = (s / segments) * TAU;
        g.positions.push(r * Math.sin(a), y, r * Math.cos(a));
        g.uvs!.push(0.5 + 0.5 * Math.sin(a), 0.5 - 0.5 * Math.cos(a));
      }
      for (let s = 0; s < segments; s++) g.indices.push(...(up > 0 ? [c, c + 1 + s, c + 2 + s] : [c, c + 2 + s, c + 1 + s]));
    }
  }
  return g;
}

/** tube of radius `tube` around a closed curve */
export function tubeAlong(curve: (t: number) => [number, number, number], tube: number, segments: number, sides: number): Geometry {
  const g: Geometry = { positions: [], normals: [], uvs: [], indices: [] };
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    // Frenet frame from central differences: smooth along curved paths (a fixed reference axis twisted the tube
    // where the tangent passed near it); closed curves get the same frame at both ends
    const e = 1e-4, p = curve(t), a = curve(t - e), b = curve(t + e);
    const T = unit(sub(b, a));
    const k = sub(add(a, b), [2 * p[0], 2 * p[1], 2 * p[2]]);
    const straight = Math.hypot(k[0], k[1], k[2]) < 1e-12;
    const ref = straight ? (Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]) : k;
    const B = unit(cross(T, ref)), Nn = cross(B, T);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * TAU;
      const n = [Nn[0] * Math.cos(a) + B[0] * Math.sin(a), Nn[1] * Math.cos(a) + B[1] * Math.sin(a), Nn[2] * Math.cos(a) + B[2] * Math.sin(a)];
      g.positions.push(p[0] + n[0] * tube, p[1] + n[1] * tube, p[2] + n[2] * tube);
      g.normals!.push(...n);
      g.uvs!.push(t, s / sides);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < segments; i++)
    for (let s = 0; s < sides; s++) {
      const a = i * row + s, b = a + 1, c = a + row, d = c + 1;
      g.indices.push(a, b, d, a, d, c);
    }
  return g;
}

export function torus(radius = 0.5, tube = 0.18, segments = 96, sides = 32): Geometry {
  return tubeAlong((t) => [radius * Math.cos(t * TAU), 0, -radius * Math.sin(t * TAU)], tube, segments, sides);
}

/** (p, q) torus knot — `segments × sides × 2` triangles (1000 × 25 → 50k) */
export function torusKnot(radius = 0.5, tube = 0.12, p = 2, q = 3, segments = 512, sides = 24): Geometry {
  return tubeAlong((t) => {
    const u = t * TAU * p, r = radius * (0.5 * (2 + Math.cos((q / p) * u)));
    return [r * Math.cos(u), r * Math.sin(u), radius * 0.5 * Math.sin((q / p) * u)];
  }, tube, segments, sides);
}

/** a copy scaled, rotated (degrees, x then y then z) and translated */
export function transform(g: Geometry, o: { translate?: [number, number, number]; rotate?: [number, number, number]; scale?: number | [number, number, number] }): Geometry {
  const [sx, sy, sz] = typeof o.scale === 'number' ? [o.scale, o.scale, o.scale] : (o.scale ?? [1, 1, 1]);
  const [rx, ry, rz] = (o.rotate ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  const [tx, ty, tz] = o.translate ?? [0, 0, 0];
  const rot = (x: number, y: number, z: number): [number, number, number] => {
    let a = y * Math.cos(rx) - z * Math.sin(rx), b = y * Math.sin(rx) + z * Math.cos(rx);
    y = a; z = b;
    a = x * Math.cos(ry) + z * Math.sin(ry); b = -x * Math.sin(ry) + z * Math.cos(ry);
    x = a; z = b;
    a = x * Math.cos(rz) - y * Math.sin(rz); b = x * Math.sin(rz) + y * Math.cos(rz);
    return [a, b, z];
  };
  const positions: number[] = [], normals: number[] | undefined = g.normals ? [] : undefined;
  for (let i = 0; i < g.positions.length; i += 3) {
    const [x, y, z] = rot(g.positions[i] * sx, g.positions[i + 1] * sy, g.positions[i + 2] * sz);
    positions.push(x + tx, y + ty, z + tz);
    if (normals && g.normals) {
      const [nx, ny, nz] = rot(g.normals[i] / sx, g.normals[i + 1] / sy, g.normals[i + 2] / sz);
      const l = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / l, ny / l, nz / l);
    }
  }
  const mirror = sx * sy * sz < 0;
  const indices = mirror ? g.indices.map((_, i, a) => a[i - (i % 3) + [0, 2, 1][i % 3]]) : g.indices.slice();
  return { positions, normals, uvs: g.uvs?.slice(), indices };
}

/** several geometries as one (same material) */
export function merge(...parts: Geometry[]): Geometry {
  const out: Geometry = { positions: [], indices: [] };
  const withN = parts.every((p) => p.normals), withUV = parts.some((p) => p.uvs);
  if (withN) out.normals = [];
  if (withUV) out.uvs = [];
  for (const p of parts) {
    const base = out.positions.length / 3;
    out.positions.push(...p.positions);
    if (withN) out.normals!.push(...p.normals!);
    if (withUV) out.uvs!.push(...(p.uvs ?? new Array((p.positions.length / 3) * 2).fill(0)));
    for (const i of p.indices) out.indices.push(i + base);
  }
  return out;
}

/** a procedural texture: fn(u, v) → [r, g, b] or [r, g, b, a] bytes */
export function texture(width: number, height: number, fn: (u: number, v: number) => number[]): MeshTexture {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const c = fn((x + 0.5) / width, (y + 0.5) / height);
      rgba.set([c[0], c[1], c[2], c[3] ?? 255].map((v) => Math.max(0, Math.min(255, Math.round(v)))), (y * width + x) * 4);
    }
  return { width, height, rgba };
}

/** closed rounded-rectangle outline in the xy plane, counter-clockwise seen from +z, `n` points per corner */
export function roundedRectOutline(w: number, h: number, r: number, n = 10): [number, number][] {
  const out: [number, number][] = [];
  const rr = Math.max(1e-4, Math.min(r, w / 2, h / 2));
  const corners: [number, number, number][] = [[w / 2 - rr, -h / 2 + rr, -Math.PI / 2], [w / 2 - rr, h / 2 - rr, 0], [-w / 2 + rr, h / 2 - rr, Math.PI / 2], [-w / 2 + rr, -h / 2 + rr, Math.PI]];
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= n; i++) {
      const a = a0 + (Math.PI / 2) * (i / n);
      out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
  return out;
}

/**
 * The side wall of a rounded-rectangle slab (a phone body): w × h × depth, corner radius r, the edge rounded by a
 * half-round of `k` steps whose inward reach is `bevel` × depth/2 (1 = a full pill edge, 0 = square). Open at the
 * faces: close them with roundedPanel(slabFace(...)). uvs: x/y over the slab (v = 0 at the top).
 */
export function roundedSlab(w: number, h: number, depth: number, r: number, bevel = 0.6, k = 6, n = 10): Geometry {
  const g: Geometry = { positions: [], uvs: [], indices: [] };
  const half = depth / 2;
  const rings = Array.from({ length: k + 1 }, (_, i) => {
    const phi = -Math.PI / 2 + (Math.PI * i) / k;
    const inset = bevel * half * (1 - Math.cos(phi));
    return roundedRectOutline(w - 2 * inset, h - 2 * inset, r - inset, n).map(([x, y]) => [x, y, half * Math.sin(phi)] as [number, number, number]);
  });
  const m = rings[0].length;
  for (const ring of rings) for (const [x, y, z] of ring) { g.positions.push(x, y, z); g.uvs!.push(x / w + 0.5, 0.5 - y / h); }
  // rings go from the back (−z) to the front (+z); the outline is counter-clockwise: the wall faces out
  for (let i = 0; i < k; i++)
    for (let j = 0; j < m; j++) {
      const a = i * m + j, b = i * m + ((j + 1) % m), c = (i + 1) * m + j, d = (i + 1) * m + ((j + 1) % m);
      g.indices.push(a, b, d, a, d, c);
    }
  return g;
}

/** size and corner radius of a roundedSlab's flat faces */
export function slabFace(w: number, h: number, depth: number, r: number, bevel = 0.6): { w: number; h: number; r: number } {
  const inset = bevel * (depth / 2);
  return { w: w - 2 * inset, h: h - 2 * inset, r: r - inset };
}

/** a flat rounded rectangle facing +z (−z with `back`) at depth z — a screen, a face — uv 0..1 over its own box */
export function roundedPanel(w: number, h: number, r: number, z: number, back = false, n = 10): Geometry {
  const pts = roundedRectOutline(w, h, r, n);
  const g: Geometry = { positions: [0, 0, z], normals: [0, 0, back ? -1 : 1], uvs: [0.5, 0.5], indices: [] };
  for (const [x, y] of pts) { g.positions.push(x, y, z); g.normals!.push(0, 0, back ? -1 : 1); g.uvs!.push(x / w + 0.5, 0.5 - y / h); }
  for (let j = 0; j < pts.length; j++) {
    const a = 1 + j, b = 1 + ((j + 1) % pts.length);
    g.indices.push(...(back ? [0, b, a] : [0, a, b]));
  }
  return g;
}

/** the flat band between two rounded rectangles facing +z at depth z (a bezel around a screen) */
export function roundedRing(outer: { w: number; h: number; r: number }, inner: { w: number; h: number; r: number }, z: number, n = 10): Geometry {
  const a = roundedRectOutline(outer.w, outer.h, outer.r, n), b = roundedRectOutline(inner.w, inner.h, inner.r, n);
  const g: Geometry = { positions: [], normals: [], uvs: [], indices: [] };
  for (const [x, y] of [...a, ...b]) { g.positions.push(x, y, z); g.normals!.push(0, 0, 1); g.uvs!.push(x / outer.w + 0.5, 0.5 - y / outer.h); }
  const m = a.length;
  // both outlines have the same point count at the same corner angles: a strip, counter-clockwise from +z
  for (let j = 0; j < m; j++) {
    const o0 = j, o1 = (j + 1) % m, i0 = m + j, i1 = m + ((j + 1) % m);
    g.indices.push(o0, o1, i1, o0, i1, i0);
  }
  return g;
}
