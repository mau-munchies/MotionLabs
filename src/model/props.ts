/**
 * Property paths: one addressing scheme for everything animatable.
 *   "x", "opacity", "scaleX"           → layer transform fields
 *   "color"                            → alias of "props.color" (kept for v1 projects)
 *   "props.width", "props.fontSize"    → any numeric or color field of the layer's props
 * Array items can be addressed by index or by their `id`/`name` (e.g. "props.points.p1.x").
 */
import type { Layer } from './schema';

export const TRANSFORM_PATHS = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'opacity', 'anchorX', 'anchorY', 'rotationX', 'rotationY', 'z'] as const;
const ALIASES: Record<string, string> = { color: 'props.color' };

export type PropKind = 'number' | 'color';
/** #rgb, #rgba, #rrggbb or #rrggbbaa — the forms the renderer and color interpolation understand */
const COLOR_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function canonicalPath(path: string): string {
  return ALIASES[path] ?? path;
}

type Container = Record<string, unknown> | unknown[];

function step(obj: unknown, seg: string): { parent: Container; key: string | number } | null {
  if (Array.isArray(obj)) {
    if (/^\d+$/.test(seg)) {
      const i = Number(seg);
      return i < obj.length ? { parent: obj, key: i } : null;
    }
    const i = obj.findIndex((it) => it && typeof it === 'object' && ((it as { id?: string }).id === seg || (it as { name?: string }).name === seg));
    return i >= 0 ? { parent: obj, key: i } : null;
  }
  if (obj && typeof obj === 'object' && seg in (obj as object)) return { parent: obj as Record<string, unknown>, key: seg };
  return null;
}

/** Locates the field a path points to. Returns null if the path does not exist. */
export function locate(layer: Layer, path: string): { parent: Container; key: string | number } | null {
  const segs = canonicalPath(path).split('.');
  let cur: unknown = layer;
  let loc: { parent: Container; key: string | number } | null = null;
  for (const seg of segs) {
    loc = step(cur, seg);
    if (!loc) return null;
    cur = (loc.parent as Record<string | number, unknown>)[loc.key as never];
  }
  return loc;
}

export function getPath(layer: Layer, path: string): unknown {
  const loc = locate(layer, path);
  return loc ? (loc.parent as Record<string | number, unknown>)[loc.key as never] : undefined;
}

export function setPath(layer: Layer, path: string, value: unknown): boolean {
  const loc = locate(layer, path);
  if (!loc) {
    // Optional 3D transforms must be writable before their first static edit.
    if (path === 'rotationX' || path === 'rotationY' || path === 'z') {
      layer[path] = Number(value);
      return true;
    }
    return false;
  }
  (loc.parent as Record<string | number, unknown>)[loc.key as never] = value as never;
  return true;
}

/** What kind of value lives at the path, or null if it is not animatable. */
export function propKind(layer: Layer, path: string): PropKind | null {
  const canon = canonicalPath(path);
  // structural fields are not animatable even if numeric: timing, ids, and the `time` of list items
  // (keyframe/motion-point times). A plain prop called `time` — the comp time remap "props.time" — is animatable.
  if (/^(start|duration|lag)$/.test(canon) || /\.id$/.test(canon)) return null;
  if (/\.time$/.test(canon) && isListItemField(layer, canon)) return null;
  const v = getPath(layer, canon);
  if (typeof v === 'number') return 'number';
  // optional transform fields (rotationX/rotationY/z) are animatable before they are first set
  if (v === undefined && (TRANSFORM_PATHS as readonly string[]).includes(canon)) return 'number';
  if (typeof v === 'string' && COLOR_RE.test(v)) return 'color';
  return null;
}

/** True when the field's owner object is an item of an array (e.g. "props.points.p1.time"). */
function isListItemField(layer: Layer, path: string): boolean {
  const segs = path.split('.');
  if (segs.length < 2) return false;
  const owner = locate(layer, segs.slice(0, -1).join('.'));
  return !!owner && Array.isArray(owner.parent);
}

/** Numeric/color fields of a layer that can be animated (for pickers in the editor and docs). */
export function animatablePaths(layer: Layer): string[] {
  const out: string[] = [...TRANSFORM_PATHS];
  for (const [k, v] of Object.entries(layer.props)) {
    if (typeof v === 'number' || (typeof v === 'string' && COLOR_RE.test(v))) out.push(k === 'color' ? 'color' : `props.${k}`);
  }
  return out;
}
