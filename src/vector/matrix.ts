/**
 * 2D affine matrices in the canvas/SVG convention: [a, b, c, d, e, f] maps
 * x' = a·x + c·y + e,  y' = b·x + d·y + f  (same order as ctx.setTransform / SVG matrix()).
 * Angles are in degrees; positive rotation is clockwise on screen (y points down).
 */
export type Vec2 = [number, number];
export type Mat2D = [number, number, number, number, number, number];

export const identity = (): Mat2D => [1, 0, 0, 1, 0, 0];

/** a·b — applies b first, then a. */
export function multiply(a: Mat2D, b: Mat2D): Mat2D {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

/** Composes left to right like an SVG transform list: compose(A, B, C) = A·B·C. */
export function compose(...ms: Mat2D[]): Mat2D {
  return ms.reduce((acc, m) => multiply(acc, m), identity());
}

export const translation = (x: number, y: number): Mat2D => [1, 0, 0, 1, x, y];
export const scaling = (sx: number, sy = sx): Mat2D => [sx, 0, 0, sy, 0, 0];

export function rotation(deg: number): Mat2D {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}

export function skewing(degX: number, degY: number): Mat2D {
  return [1, Math.tan((degY * Math.PI) / 180), Math.tan((degX * Math.PI) / 180), 1, 0, 0];
}

export function invert(m: Mat2D): Mat2D {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-15) return identity();
  const id = 1 / det;
  return [
    m[3] * id,
    -m[1] * id,
    -m[2] * id,
    m[0] * id,
    (m[2] * m[5] - m[3] * m[4]) * id,
    (m[1] * m[4] - m[0] * m[5]) * id,
  ];
}

export const determinant = (m: Mat2D): number => m[0] * m[3] - m[1] * m[2];

export function applyPoint(m: Mat2D, p: Vec2): Vec2 {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

/** Linear part only — for tangents/directions. */
export function applyVector(m: Mat2D, v: Vec2): Vec2 {
  return [m[0] * v[0] + m[2] * v[1], m[1] * v[0] + m[3] * v[1]];
}
