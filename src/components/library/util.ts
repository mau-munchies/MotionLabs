// Shared bits for built-in components: palette, asset slots with a placeholder, simple text wrapping.
import { ease, kf, layer, mask, v, type KeyMap, type LayerSpec } from '../../sdk';
import { parseColor } from '../../vector/color';

export const C = {
  ink: '#14213D',
  night: '#0B0F19',
  cream: '#FFF4E0',
  white: '#ffffff',
  yellow: '#FBC751',
  orange: '#FF7A45',
  mint: '#7BDCB5',
  blue: '#3A5FA8',
  grey: '#8A93A6',
};

/** Ink or white, whichever reads better on `bg` (WCAG relative luminance). */
export function readableOn(bg: string, dark = '#14213D', light = '#ffffff'): string {
  const c = parseColor(bg);
  if (!c) return dark;
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  // contrast with white vs with ink (ink luminance ≈ 0.015)
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.065) ? light : dark;
}

/** `value` when it is a valid CSS color, else `fallback` (string params that hold a color). */
export const colorOr = (value: unknown, fallback: string): string => (typeof value === 'string' && value.trim() && parseColor(value) ? value.trim() : fallback);

/**
 * exit off: the layers that start with the component hold their state from `out` on — keyframes after it (the exit:
 * fade, shrink, drop) are dropped, so the last frame still shows the piece. Layers starting later keep theirs.
 */
export function holdAtEnd(layers: LayerSpec[], out: number): LayerSpec[] {
  return layers.map((l) => {
    if ((l.start ?? 0) > 1e-6 || !l.keyframes) return l;
    const keyframes = Object.fromEntries(Object.entries(l.keyframes).map(([k, list]) => [k, list.filter((f) => f.time <= out + 1e-6)]).filter(([, list]) => list.length));
    return { ...l, keyframes };
  });
}

/** Clamp helper that also survives NaN. */
export const clampN = (v: unknown, lo: number, hi: number, fallback = lo) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(hi, Math.max(lo, n));
};

/** "a|b|c" → ['a','b','c'] (trimmed, empty dropped), capped. */
export const splitList = (s: unknown, max = 12): string[] =>
  String(s ?? '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, max);

/** Inserts line breaks so a line has about `maxChars` characters (text layers only break on \n). */
export function wrap(text: string, maxChars: number, maxLines = 6): string {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, '') + '…';
    return kept.join('\n');
  }
  return lines.join('\n');
}

/** Standard exit: shrink a little and fade over [out, end]. */
export const exitKeys = (out: number, end: number, scaleTo = 0.9): KeyMap => ({
  opacity: [kf(out, 1, ease.expoIn), kf(end, 0)],
  scale: [kf(out, 1, ease.expoIn), kf(end, scaleTo)],
});

/**
 * Image slot: the asset (cut to a rounded rect / circle) or, when empty, a soft placeholder with a hint.
 * Note: an asset id that does not exist in the project simply draws nothing (validation reports it).
 */
export function assetSlot(
  asset: string,
  o: { name: string; x: number; y: number; width: number; height: number; radius?: number; circle?: boolean; hint?: string; tint?: string; keys?: KeyMap },
): LayerSpec[] {
  const w = Math.max(1, o.width);
  const h = Math.max(1, o.height);
  const r = o.circle ? Math.min(w, h) / 2 : Math.max(0, o.radius ?? 0);
  if (asset) {
    const cut = o.circle ? mask.ellipse({ name: 'recorte', width: w, height: h }) : mask.rect({ name: 'recorte', width: w, height: h, roundness: r });
    return [layer.image(asset, { name: o.name, x: o.x, y: o.y, width: w, height: h, masks: [cut], keys: o.keys })];
  }
  const tint = o.tint ?? '#2A3550';
  return [
    layer.vector(
      [
        o.circle ? v.ellipse(w, h, { name: 'forma' }) : v.rect(w, h, { name: 'forma', roundness: r }),
        v.fill(v.linearGradient([tint, '#3B4A6B'], { x1: -w / 2, y1: -h / 2, x2: w / 2, y2: h / 2 }), { name: 'fundo' }),
        v.stroke('#ffffff', 3, { name: 'borda', opacity: 0.25, dash: [14, 10] }),
      ],
      { name: o.name, x: o.x, y: o.y, keys: o.keys },
    ),
    ...(o.hint ? [layer.text(o.hint, { name: `${o.name} · dica`, x: o.x, y: o.y, size: Math.max(14, Math.min(w, h) * 0.08), weight: 600, color: '#ffffff', opacity: 0.55, keys: o.keys })] : []),
  ];
}
