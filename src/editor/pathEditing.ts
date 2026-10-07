// Helpers for editing vector paths on the canvas (pen tool, vertex/handle editing).
import type { BezierPathData, Layer, VectorItem } from '../model/schema';
import { groupMatrix } from '../render/vector';
import { mul, type Mat } from '../render/geometry';
import { ellipse as ellipsePath, polystar as polystarPath, rect as rectPath } from '../vector';

type Group = Extract<VectorItem, { type: 'group' }>;
type PathItem = Extract<VectorItem, { type: 'path' }>;

/** Finds an item by its group-name chain (…groups, item name). */
export function findItem(layer: Layer, chain: string[]): { item: VectorItem; groups: Group[]; list: VectorItem[] } | null {
  if (layer.type !== 'vector' || chain.length === 0) return null;
  let list = layer.props.items;
  const groups: Group[] = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const g = list.find((x) => x.name === chain[i]);
    if (!g || g.type !== 'group') return null;
    groups.push(g);
    list = g.items;
  }
  const item = list.find((x) => x.name === chain[chain.length - 1]);
  return item ? { item, groups, list } : null;
}

/** item-local → world: the layer's world matrix times every group transform on the way. */
export function itemMatrix(layerMatrix: Mat, groups: Group[]): Mat {
  let m = layerMatrix;
  for (const g of groups) m = mul(m, groupMatrix(g) as Mat);
  return m;
}

/**
 * The paths the user is editing at local time t: the item's own paths, or — when it morphs —
 * the key at the playhead (null if the playhead is between keys).
 */
export function editablePaths(item: VectorItem, t: number, fps: number): { paths: BezierPathData[]; keyId: string | null } | null {
  if (item.type !== 'path') return null;
  if (!item.keys?.length) return { paths: item.paths, keyId: null };
  const k = item.keys.find((x) => Math.abs(x.time - t) < 0.5 / fps);
  return k ? { paths: k.paths, keyId: k.id } : null;
}

/** Applies `fn` to the edited paths in a draft layer. */
export function mutateEditable(layer: Layer, chain: string[], t: number, fps: number, fn: (paths: BezierPathData[]) => void): boolean {
  const hit = findItem(layer, chain);
  if (!hit || hit.item.type !== 'path') return false;
  const e = editablePaths(hit.item, t, fps);
  if (!e) return false;
  fn(e.paths);
  return true;
}

const round = (v: number) => Math.round(v * 100) / 100;

function toData(p: { vertices: [number, number][]; inTangents: [number, number][]; outTangents: [number, number][]; closed: boolean }): BezierPathData {
  return {
    vertices: p.vertices.map(([x, y]) => [round(x), round(y)]),
    inTangents: p.inTangents.map(([x, y]) => [round(x), round(y)]),
    outTangents: p.outTangents.map(([x, y]) => [round(x), round(y)]),
    closed: p.closed,
  };
}

/** Bakes a primitive (rect/ellipse/polystar) into an editable path item with the same name. */
export function bakeToPath(item: VectorItem): PathItem | null {
  let p;
  if (item.type === 'rect') p = rectPath(item.width, item.height, item.roundness ?? 0, [item.x ?? 0, item.y ?? 0]);
  else if (item.type === 'ellipse') p = ellipsePath(item.width, item.height, [item.x ?? 0, item.y ?? 0]);
  else if (item.type === 'polystar')
    p = polystarPath({ type: item.star ? 'star' : 'polygon', points: item.points, outerRadius: item.outerRadius, innerRadius: item.innerRadius,
      outerRoundness: item.outerRoundness, innerRoundness: item.innerRoundness, rotation: item.rotation, center: [item.x ?? 0, item.y ?? 0] });
  else return null;
  return { type: 'path', name: item.name, hidden: item.hidden, paths: [toData(p)] };
}

/** Corner ↔ smooth: zero tangents become handles aligned with the neighbours, and vice-versa. */
export function toggleSmooth(path: BezierPathData, i: number) {
  const n = path.vertices.length;
  const hasHandles = Math.hypot(...path.inTangents[i]) > 0.01 || Math.hypot(...path.outTangents[i]) > 0.01;
  if (hasHandles) {
    path.inTangents[i] = [0, 0];
    path.outTangents[i] = [0, 0];
    return;
  }
  const prev = path.vertices[(i - 1 + n) % n];
  const next = path.vertices[(i + 1) % n];
  const isEnd = !path.closed && (i === 0 || i === n - 1);
  const a = isEnd && i === 0 ? path.vertices[i] : prev;
  const b = isEnd && i === n - 1 ? path.vertices[i] : next;
  const tx = (b[0] - a[0]) / 6;
  const ty = (b[1] - a[1]) / 6;
  path.inTangents[i] = [round(-tx), round(-ty)];
  path.outTangents[i] = [round(tx), round(ty)];
}

export function removeVertex(path: BezierPathData, i: number) {
  path.vertices.splice(i, 1);
  path.inTangents.splice(i, 1);
  path.outTangents.splice(i, 1);
  if (path.vertices.length < 3) path.closed = false;
}

/** A new pen path with one vertex. */
export function newPenPath(x: number, y: number): BezierPathData {
  return { vertices: [[round(x), round(y)]], inTangents: [[0, 0]], outTangents: [[0, 0]], closed: false };
}
