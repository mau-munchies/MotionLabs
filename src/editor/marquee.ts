/** Marquee ("laço") selection geometry: does a layer's outline (a convex quad) touch the dragged rectangle? Pure. */
export interface MRect { x: number; y: number; w: number; h: number }

export function normRect(a: [number, number], b: [number, number]): MRect {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}

/** separating-axis test between a convex polygon and an axis-aligned rectangle (touching counts) */
export function polyTouchesRect(poly: [number, number][], r: MRect): boolean {
  if (poly.length < 3) return false;
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  if (Math.max(...xs) < r.x || Math.min(...xs) > r.x + r.w || Math.max(...ys) < r.y || Math.min(...ys) > r.y + r.h) return false;
  const rc: [number, number][] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const nx = a[1] - b[1], ny = b[0] - a[0];
    if (!nx && !ny) continue;
    const proj = (pts: [number, number][]) => { const v = pts.map((p) => p[0] * nx + p[1] * ny); return [Math.min(...v), Math.max(...v)]; };
    const [p0, p1] = proj(poly), [q0, q1] = proj(rc);
    if (p1 < q0 || q1 < p0) return false;
  }
  return true;
}
