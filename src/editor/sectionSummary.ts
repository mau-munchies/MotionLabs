/** The one-line summary a closed Inspector section shows in its header (the same line the open section would tell you in its fields). */
const whole = (n: number) => Math.round(n) || 0; // `|| 0` turns a rounded -0 into 0

/** "540, 1510 · 0°" */
export function transformSummary(l: { x: number; y: number; rotation: number }): string {
  return `${whole(l.x)}, ${whole(l.y)} · ${whole(l.rotation)}°`;
}

/** "Inter · 64" */
export function textSummary(family: string, size: number): string {
  return `${family} · ${whole(size)}`;
}
