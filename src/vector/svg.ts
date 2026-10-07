/**
 * SVG import: `d` attribute → BezierPath[], and a small dependency-free SVG reader
 * (path, rect, circle, ellipse, line, polyline, polygon, nested g/svg with transforms and
 * presentation styles) producing flat, style-resolved shapes ready to become shape layers.
 * Geometry is baked into the root SVG user space (viewBox units).
 */
import {
  applyPoint,
  compose,
  determinant,
  identity,
  multiply,
  rotation,
  scaling,
  skewing,
  translation,
  type Mat2D,
  type Vec2,
} from './matrix';
import {
  add,
  bbox,
  ellipse,
  emptyPath,
  fromPoints,
  roundedRect,
  sub,
  transformPaths,
  type BezierPath,
} from './path';

// ───────────────────────── path data ─────────────────────────

const NUM_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

class PathBuilder {
  paths: BezierPath[] = [];
  cur: BezierPath | null = null;
  pos: Vec2 = [0, 0];
  start: Vec2 = [0, 0];

  private finish() {
    const c = this.cur;
    if (c && (c.vertices.length > 1 || c.closed)) this.paths.push(c);
    this.cur = null;
  }

  private ensure() {
    if (!this.cur) {
      this.cur = emptyPath(false);
      this.cur.vertices.push([this.pos[0], this.pos[1]]);
      this.cur.inTangents.push([0, 0]);
      this.cur.outTangents.push([0, 0]);
      this.start = [this.pos[0], this.pos[1]];
    }
    return this.cur;
  }

  moveTo(p: Vec2) {
    this.finish();
    this.pos = p;
    this.ensure();
  }

  lineTo(p: Vec2) {
    const c = this.ensure();
    c.vertices.push(p);
    c.inTangents.push([0, 0]);
    c.outTangents.push([0, 0]);
    this.pos = p;
  }

  cubicTo(c1: Vec2, c2: Vec2, p: Vec2) {
    const c = this.ensure();
    const last = c.vertices.length - 1;
    c.outTangents[last] = sub(c1, c.vertices[last]);
    c.vertices.push(p);
    c.inTangents.push(sub(c2, p));
    c.outTangents.push([0, 0]);
    this.pos = p;
  }

  close() {
    const c = this.cur;
    if (!c) return;
    const n = c.vertices.length;
    const first = c.vertices[0];
    const last = c.vertices[n - 1];
    const scale = Math.max(1, Math.abs(first[0]), Math.abs(first[1]));
    if (n > 1 && Math.abs(first[0] - last[0]) < 1e-6 * scale && Math.abs(first[1] - last[1]) < 1e-6 * scale) {
      // closing segment is drawn explicitly: fold the duplicate end vertex into the start
      c.inTangents[0] = c.inTangents[n - 1];
      c.vertices.pop();
      c.inTangents.pop();
      c.outTangents.pop();
    }
    c.closed = true;
    this.finish();
    this.pos = [this.start[0], this.start[1]];
  }

  done(): BezierPath[] {
    this.finish();
    return this.paths;
  }
}

/** Arc (SVG endpoint parameterisation) → absolute cubics [c1, c2, end]. */
export function arcToCubics(
  from: Vec2,
  rx: number,
  ry: number,
  angleDeg: number,
  largeArc: boolean,
  sweep: boolean,
  to: Vec2,
): [Vec2, Vec2, Vec2][] {
  const [x1, y1] = from;
  const [x2, y2] = to;
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [[from, to, to]];
  const phi = (angleDeg * Math.PI) / 180;
  const cs = Math.cos(phi);
  const sn = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cs * dx2 + sn * dy2;
  const y1p = -sn * dx2 + cs * dy2;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, den > 0 ? num / den : 0));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cs * cxp - sn * cyp + (x1 + x2) / 2;
  const cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = ang(1, 0, ux, uy);
  let dtheta = ang(ux, uy, vx, vy);
  if (!sweep && dtheta > 0) dtheta -= Math.PI * 2;
  if (sweep && dtheta < 0) dtheta += Math.PI * 2;
  const count = Math.max(1, Math.ceil(Math.abs(dtheta) / (Math.PI / 2) - 1e-9));
  const delta = dtheta / count;
  const k = (4 / 3) * Math.tan(delta / 4);
  const map = (px: number, py: number): Vec2 => [cx + rx * px * cs - ry * py * sn, cy + rx * px * sn + ry * py * cs];
  const out: [Vec2, Vec2, Vec2][] = [];
  for (let i = 0; i < count; i++) {
    const a1 = theta1 + i * delta;
    const a2 = a1 + delta;
    const c1 = map(Math.cos(a1) - k * Math.sin(a1), Math.sin(a1) + k * Math.cos(a1));
    const c2 = map(Math.cos(a2) + k * Math.sin(a2), Math.sin(a2) - k * Math.cos(a2));
    const end = i === count - 1 ? to : map(Math.cos(a2), Math.sin(a2));
    out.push([c1, c2, end]);
  }
  return out;
}

/** Parses an SVG path `d` attribute (all commands, absolute and relative). Stops at the first error, like browsers. */
export function parsePathData(d: string): BezierPath[] {
  const b = new PathBuilder();
  let i = 0;
  const n = d.length;
  const skip = () => {
    while (i < n && /[\s,]/.test(d[i])) i++;
  };
  const num = (): number | null => {
    skip();
    NUM_RE.lastIndex = i;
    const m = NUM_RE.exec(d);
    if (!m) return null;
    i = NUM_RE.lastIndex;
    return parseFloat(m[0]);
  };
  const flag = (): number | null => {
    skip();
    const ch = d[i];
    if (ch === '0' || ch === '1') {
      i++;
      return ch === '1' ? 1 : 0;
    }
    return null;
  };
  const startsNumber = () => {
    skip();
    return i < n && /[0-9+\-.]/.test(d[i]);
  };

  let prevCmd = '';
  let lastC2: Vec2 | null = null; // reflection source for S
  let lastQ: Vec2 | null = null; // reflection source for T

  outer: while (true) {
    skip();
    if (i >= n) break;
    const letter = d[i];
    if (!/[MmLlHhVvCcSsQqTtAaZz]/.test(letter)) break;
    i++;
    let cmd = letter;
    let first = true;
    do {
      const U = cmd.toUpperCase();
      const rel = cmd !== U;
      const args: number[] = [];
      for (let k = 0; k < ARGS[U]; k++) {
        const v = U === 'A' && (k === 3 || k === 4) ? flag() : num();
        if (v === null) break outer;
        args.push(v);
      }
      const [ox, oy] = b.pos;
      const P = (x: number, y: number): Vec2 => (rel ? [ox + x, oy + y] : [x, y]);
      let c2: Vec2 | null = null;
      let q: Vec2 | null = null;
      switch (U) {
        case 'M':
          if (first) b.moveTo(P(args[0], args[1]));
          else b.lineTo(P(args[0], args[1]));
          break;
        case 'L':
          b.lineTo(P(args[0], args[1]));
          break;
        case 'H':
          b.lineTo([rel ? ox + args[0] : args[0], oy]);
          break;
        case 'V':
          b.lineTo([ox, rel ? oy + args[0] : args[0]]);
          break;
        case 'C':
          c2 = P(args[2], args[3]);
          b.cubicTo(P(args[0], args[1]), c2, P(args[4], args[5]));
          break;
        case 'S': {
          const c1: Vec2 = lastC2 && /[CS]/i.test(prevCmd) ? [2 * ox - lastC2[0], 2 * oy - lastC2[1]] : [ox, oy];
          c2 = P(args[0], args[1]);
          b.cubicTo(c1, c2, P(args[2], args[3]));
          break;
        }
        case 'Q':
        case 'T': {
          q =
            U === 'Q'
              ? P(args[0], args[1])
              : lastQ && /[QT]/i.test(prevCmd)
                ? [2 * ox - lastQ[0], 2 * oy - lastQ[1]]
                : [ox, oy];
          const end = U === 'Q' ? P(args[2], args[3]) : P(args[0], args[1]);
          const p0: Vec2 = [ox, oy];
          b.cubicTo(add(p0, [((q[0] - ox) * 2) / 3, ((q[1] - oy) * 2) / 3]), add(end, [((q[0] - end[0]) * 2) / 3, ((q[1] - end[1]) * 2) / 3]), end);
          break;
        }
        case 'A': {
          const end = P(args[5], args[6]);
          for (const [c1, cc2, e] of arcToCubics([ox, oy], args[0], args[1], args[2], !!args[3], !!args[4], end)) b.cubicTo(c1, cc2, e);
          break;
        }
        case 'Z':
          b.close();
          break;
      }
      lastC2 = c2;
      lastQ = q;
      prevCmd = cmd;
      if (U === 'Z') break;
      if (U === 'M') cmd = rel ? 'l' : 'L';
      first = false;
    } while (startsNumber());
  }
  return b.done();
}

// ───────────────────────── transforms ─────────────────────────

/** Parses an SVG `transform` list into one matrix (applied left to right, as in SVG). */
export function parseTransform(s: string | undefined): Mat2D {
  if (!s) return identity();
  let m = identity();
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let hit: RegExpExecArray | null;
  while ((hit = re.exec(s))) {
    const v = (hit[2].match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
    let t: Mat2D = identity();
    switch (hit[1]) {
      case 'matrix':
        if (v.length >= 6) t = [v[0], v[1], v[2], v[3], v[4], v[5]];
        break;
      case 'translate':
        t = translation(v[0] ?? 0, v[1] ?? 0);
        break;
      case 'scale':
        t = scaling(v[0] ?? 1, v[1] ?? v[0] ?? 1);
        break;
      case 'rotate':
        t = v.length >= 3 ? compose(translation(v[1], v[2]), rotation(v[0]), translation(-v[1], -v[2])) : rotation(v[0] ?? 0);
        break;
      case 'skewX':
        t = skewing(v[0] ?? 0, 0);
        break;
      case 'skewY':
        t = skewing(0, v[0] ?? 0);
        break;
    }
    m = multiply(m, t);
  }
  return m;
}

// ───────────────────────── tiny XML reader ─────────────────────────

interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}

const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

function parseXml(text: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, children: [] };
  const stack: XmlNode[] = [root];
  const clean = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, '');
  const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  const attrRe = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(clean))) {
    const [, closing, name, rawAttrs, selfClosing] = m;
    if (closing) {
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    let a: RegExpExecArray | null;
    attrRe.lastIndex = 0;
    while ((a = attrRe.exec(rawAttrs))) attrs[a[1]] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
    const node: XmlNode = { name: name.replace(/^svg:/, ''), attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}

// ───────────────────────── SVG document ─────────────────────────

export interface SvgShape {
  /** Element id (Figma layer names end up here). */
  id?: string;
  /** Source element: path, rect, circle, ellipse, line, polyline, polygon. */
  tag: string;
  /** Geometry in root user space (all ancestor transforms baked). */
  paths: BezierPath[];
  /** CSS color string as written (#hex, rgb(), name, url(#id)…); null = none. */
  fill: string | null;
  fillOpacity: number;
  fillRule: 'nonzero' | 'evenodd';
  stroke: string | null;
  /** Already scaled by the baked transform. */
  strokeWidth: number;
  strokeOpacity: number;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
  miterLimit: number;
  dash: number[] | null;
  dashOffset: number;
  /** Element opacity multiplied by every ancestor's (approximation of group opacity). */
  opacity: number;
  /** Baked transform, for reference. */
  matrix: Mat2D;
  /** Resolved gradient when `fill` is url(#id) pointing at a linear/radial gradient. */
  fillGradient: SvgGradient | null;
  strokeGradient: SvgGradient | null;
}

export interface SvgGradientStop {
  offset: number;
  /** CSS color as written */
  color: string;
  opacity: number;
}

/**
 * A gradient resolved for one shape (gradientUnits, gradientTransform and href inheritance applied).
 * x1…r are "baked" into root user space (exact only when `matrix` is a similarity); `own` + `matrix` are the
 * exact form: the gradient in its own coordinates and the matrix taking them to root user space (needed for
 * elliptical radial gradients and non-square objectBoundingBox). The focal point (fx/fy) is not represented.
 */
export interface SvgGradient {
  id: string;
  kind: 'linear' | 'radial';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  r: number;
  stops: SvgGradientStop[];
  own: { x1: number; y1: number; x2: number; y2: number; r: number };
  matrix: Mat2D;
}

export interface SvgDocument {
  /** false when the text has no <svg> element (not an SVG file) */
  found: boolean;
  width: number | null;
  height: number | null;
  /** [minX, minY, width, height] */
  viewBox: [number, number, number, number] | null;
  shapes: SvgShape[];
  /** Elements that were ignored (text, image, use, …). */
  skipped: string[];
}

interface Style {
  fill: string | null;
  fillOpacity: number;
  fillRule: 'nonzero' | 'evenodd';
  stroke: string | null;
  strokeWidth: number;
  strokeOpacity: number;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
  miterLimit: number;
  dash: number[] | null;
  dashOffset: number;
  opacity: number;
}

const DEFAULT_STYLE: Style = {
  fill: '#000000',
  fillOpacity: 1,
  fillRule: 'nonzero',
  stroke: null,
  strokeWidth: 1,
  strokeOpacity: 1,
  lineCap: 'butt',
  lineJoin: 'miter',
  miterLimit: 4,
  dash: null,
  dashOffset: 0,
  opacity: 1,
};

const SKIP_SUBTREE = new Set([
  'defs', 'clipPath', 'mask', 'pattern', 'linearGradient', 'radialGradient', 'symbol', 'style', 'title', 'desc',
  'metadata', 'filter', 'marker', 'script', 'foreignObject',
]);
const CONTAINERS = new Set(['g', 'svg', 'a', 'switch']);

const len = (v: string | undefined, fallback = 0): number => {
  if (v === undefined) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};
const numList = (v: string | undefined): number[] =>
  (v?.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);

function readProps(node: XmlNode): Record<string, string> {
  const props: Record<string, string> = { ...node.attrs };
  for (const decl of (node.attrs.style ?? '').split(';')) {
    const k = decl.indexOf(':');
    if (k > 0) props[decl.slice(0, k).trim()] = decl.slice(k + 1).trim();
  }
  return props;
}

const paint = (v: string): string | null => (v.trim() === 'none' ? null : v.trim());
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function resolveStyle(parent: Style, props: Record<string, string>): Style {
  const s: Style = { ...parent, opacity: parent.opacity };
  if (props.fill !== undefined) s.fill = paint(props.fill);
  if (props['fill-opacity'] !== undefined) s.fillOpacity = clamp01(len(props['fill-opacity'], 1));
  if (props['fill-rule'] !== undefined) s.fillRule = props['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero';
  if (props.stroke !== undefined) s.stroke = paint(props.stroke);
  if (props['stroke-width'] !== undefined) s.strokeWidth = len(props['stroke-width'], 1);
  if (props['stroke-opacity'] !== undefined) s.strokeOpacity = clamp01(len(props['stroke-opacity'], 1));
  if (props['stroke-linecap'] !== undefined) {
    const c = props['stroke-linecap'];
    s.lineCap = c === 'round' || c === 'square' ? c : 'butt';
  }
  if (props['stroke-linejoin'] !== undefined) {
    const j = props['stroke-linejoin'];
    s.lineJoin = j === 'round' || j === 'bevel' ? j : 'miter';
  }
  if (props['stroke-miterlimit'] !== undefined) s.miterLimit = len(props['stroke-miterlimit'], 4);
  if (props['stroke-dasharray'] !== undefined) {
    const d = numList(props['stroke-dasharray']);
    s.dash = d.length && d.some((x) => x > 0) ? (d.length % 2 ? [...d, ...d] : d) : null;
  }
  if (props['stroke-dashoffset'] !== undefined) s.dashOffset = len(props['stroke-dashoffset']);
  if (props.opacity !== undefined) s.opacity = parent.opacity * clamp01(len(props.opacity, 1));
  return s;
}

function elementPaths(node: XmlNode): BezierPath[] | null {
  const a = node.attrs;
  switch (node.name) {
    case 'path':
      return parsePathData(a.d ?? '');
    case 'rect': {
      const w = len(a.width);
      const h = len(a.height);
      if (w <= 0 || h <= 0) return [];
      let rx = a.rx !== undefined ? len(a.rx) : undefined;
      let ry = a.ry !== undefined ? len(a.ry) : undefined;
      rx ??= ry ?? 0;
      ry ??= rx;
      return [roundedRect(len(a.x), len(a.y), w, h, rx, ry)];
    }
    case 'circle': {
      const r = len(a.r);
      return r > 0 ? [ellipse(2 * r, 2 * r, [len(a.cx), len(a.cy)])] : [];
    }
    case 'ellipse': {
      const rx = len(a.rx);
      const ry = len(a.ry);
      return rx > 0 && ry > 0 ? [ellipse(2 * rx, 2 * ry, [len(a.cx), len(a.cy)])] : [];
    }
    case 'line':
      return [fromPoints([[len(a.x1), len(a.y1)], [len(a.x2), len(a.y2)]])];
    case 'polyline':
    case 'polygon': {
      const v = numList(a.points);
      const pts: Vec2[] = [];
      for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k], v[k + 1]]);
      return pts.length >= 2 ? [fromPoints(pts, { closed: node.name === 'polygon' })] : [];
    }
    default:
      return null;
  }
}

const URL_RE = /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/;

function collectById(node: XmlNode, out: Map<string, XmlNode>) {
  if (node.attrs.id && !out.has(node.attrs.id)) out.set(node.attrs.id, node);
  for (const ch of node.children) collectById(ch, out);
}

function resolveGradient(
  ref: string | null,
  byId: Map<string, XmlNode>,
  local: BezierPath[],
  matrix: Mat2D,
  viewport: [number, number],
): SvgGradient | null {
  const id = ref ? URL_RE.exec(ref)?.[1] : undefined;
  if (!id) return null;
  const node = byId.get(id);
  if (!node || (node.name !== 'linearGradient' && node.name !== 'radialGradient')) return null;
  // href chain: attributes and stops inherit from the referenced gradient
  const chain: XmlNode[] = [];
  for (let cur: XmlNode | undefined = node; cur && chain.length < 10 && !chain.includes(cur); ) {
    chain.push(cur);
    const href: string | undefined = cur.attrs.href ?? cur.attrs['xlink:href'];
    cur = href?.startsWith('#') ? byId.get(href.slice(1)) : undefined;
  }
  const attr = (k: string) => chain.find((n) => n.attrs[k] !== undefined)?.attrs[k];
  const stopNodes = chain.find((n) => n.children.some((c) => c.name === 'stop'))?.children.filter((c) => c.name === 'stop') ?? [];
  let last = 0;
  const stops: SvgGradientStop[] = stopNodes.map((st) => {
    const p = readProps(st);
    const raw = p.offset ?? '0';
    let off = raw.trim().endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
    off = Math.max(last, clamp01(Number.isFinite(off) ? off : 0));
    last = off;
    return { offset: off, color: (p['stop-color'] ?? '#000000').trim(), opacity: clamp01(len(p['stop-opacity'], 1)) };
  });
  if (!stops.length) return null;

  const user = attr('gradientUnits') === 'userSpaceOnUse';
  const [vw, vh] = viewport;
  const coord = (v: string | undefined, def: string, axis: 'x' | 'y' | 'r'): number => {
    const s = (v ?? def).trim();
    if (s.endsWith('%')) {
      const f = parseFloat(s) / 100;
      if (!user) return f;
      return f * (axis === 'x' ? vw : axis === 'y' ? vh : Math.hypot(vw, vh) / Math.SQRT2);
    }
    return len(s);
  };
  let m = multiply(matrix, parseTransform(attr('gradientTransform')));
  if (!user) {
    const b = bbox(local);
    if (!b) return null;
    m = multiply(matrix, multiply([b.width, 0, 0, b.height, b.x, b.y], parseTransform(attr('gradientTransform'))));
  }
  if (node.name === 'linearGradient') {
    const own = { x1: coord(attr('x1'), '0%', 'x'), y1: coord(attr('y1'), '0%', 'y'), x2: coord(attr('x2'), '100%', 'x'), y2: coord(attr('y2'), '0%', 'y'), r: 0 };
    const p1 = applyPoint(m, [own.x1, own.y1]);
    const p2 = applyPoint(m, [own.x2, own.y2]);
    return { id, kind: 'linear', x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], r: 0, stops, own, matrix: m };
  }
  const cx = coord(attr('cx'), '50%', 'x');
  const cy = coord(attr('cy'), '50%', 'y');
  const own = { x1: cx, y1: cy, x2: cx, y2: cy, r: coord(attr('r'), '50%', 'r') };
  const c = applyPoint(m, [cx, cy]);
  const r = own.r * Math.sqrt(Math.abs(determinant(m)));
  return { id, kind: 'radial', x1: c[0], y1: c[1], x2: c[0], y2: c[1], r, stops, own, matrix: m };
}

/** Reads an SVG document into flat, style-resolved shapes (document order = paint order). */
export function parseSvg(svg: string): SvgDocument {
  const root = parseXml(svg);
  const top = root.children.find((c) => c.name === 'svg');
  const doc: SvgDocument = { found: !!top, width: null, height: null, viewBox: null, shapes: [], skipped: [] };
  if (!top) return doc;
  const vb = numList(top.attrs.viewBox);
  if (vb.length === 4) doc.viewBox = [vb[0], vb[1], vb[2], vb[3]];
  if (top.attrs.width !== undefined && !top.attrs.width.endsWith('%')) doc.width = len(top.attrs.width);
  if (top.attrs.height !== undefined && !top.attrs.height.endsWith('%')) doc.height = len(top.attrs.height);
  const byId = new Map<string, XmlNode>();
  collectById(top, byId);
  const viewport: [number, number] = doc.viewBox ? [doc.viewBox[2], doc.viewBox[3]] : [doc.width ?? 100, doc.height ?? 100];

  const walk = (node: XmlNode, parentMatrix: Mat2D, parentStyle: Style, isTop: boolean) => {
    if (SKIP_SUBTREE.has(node.name)) return;
    const props = readProps(node);
    if (props.display === 'none') return;
    const style = resolveStyle(parentStyle, props);
    let matrix = multiply(parentMatrix, parseTransform(node.attrs.transform));
    if (node.name === 'svg' && !isTop) matrix = multiply(matrix, translation(len(node.attrs.x), len(node.attrs.y)));
    if (CONTAINERS.has(node.name)) {
      for (const ch of node.children) walk(ch, matrix, style, false);
      return;
    }
    const local = elementPaths(node);
    if (local === null) {
      doc.skipped.push(node.attrs.id ? `${node.name}#${node.attrs.id}` : node.name);
      return;
    }
    if (local.length === 0 || props.visibility === 'hidden') return;
    const k = Math.sqrt(Math.abs(determinant(matrix)));
    doc.shapes.push({
      id: node.attrs.id,
      tag: node.name,
      paths: transformPaths(local, matrix),
      fill: style.fill,
      fillOpacity: style.fillOpacity,
      fillRule: style.fillRule,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth * k,
      strokeOpacity: style.strokeOpacity,
      lineCap: style.lineCap,
      lineJoin: style.lineJoin,
      miterLimit: style.miterLimit,
      dash: style.dash ? style.dash.map((d) => d * k) : null,
      dashOffset: style.dashOffset * k,
      opacity: style.opacity,
      matrix,
      fillGradient: style.fill?.startsWith('url(') ? resolveGradient(style.fill, byId, local, matrix, viewport) : null,
      strokeGradient: style.stroke?.startsWith('url(') ? resolveGradient(style.stroke, byId, local, matrix, viewport) : null,
    });
  };
  walk(top, identity(), DEFAULT_STYLE, true);
  return doc;
}

/** Matrix mapping viewBox units to the SVG's width/height (for placing imported shapes at their pixel size). */
export function viewBoxMatrix(doc: SvgDocument): Mat2D {
  if (!doc.viewBox) return identity();
  const [x, y, w, h] = doc.viewBox;
  const sx = doc.width && w ? doc.width / w : 1;
  const sy = doc.height && h ? doc.height / h : 1;
  return compose(scaling(sx, sy), translation(-x, -y));
}
