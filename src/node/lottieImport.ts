// Lottie (bodymovin JSON) → Motionlabs layers: shape layers become `vector` layers, null/solid/precomp are mapped,
// keyframes become keyframes by property path. Unsupported features are listed in `warnings`.
import { uid } from '../model/project';
import { readLottieFile } from './dotLottie';
import { BLEND_MODES, type Comp, type Easing, type Effect, type Keyframe, type Mask, type PathKey, type Scene, type VectorItem } from '../model/schema';
import { comp, kf, layer, path as motionPath, scene, v, type KeyMap, type LayerOptions, type LayerSpec, type PathPoint } from '../sdk';
import {
  lottieColor,
  lottieFirst,
  lottieGradientStops,
  lottieIsAnimated,
  lottieKeys,
  lottieShapeKeys,
  lottieShapeToPath,
  lottieShapeValue,
  estimateTextWidth,
  TEXT_BASELINE_EM,
  KAPPA,
  normalizeColor,
  type BezierPath,
  type LottieProp,
} from '../vector';

// Lottie JSON is loosely typed; we read it defensively.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

export interface LottieImportOptions {
  /** scale the composition uniformly to fit this box (px) */
  fit?: { width: number; height: number };
  /**
   * where the composition center goes: a point, or true = center of the `fit` box.
   * Without fit/center the composition maps 1:1 with its top-left at (0,0).
   */
  center?: boolean | [number, number];
  /** frame rate when the file has no `fr` (default 30) */
  fps?: number;
  /** prefix for generated layer ids (default "lt") */
  idPrefix?: string;
  /** old behaviour: precomps become a null + their layers inline (no clipping, no time remap) instead of `comp` layers */
  flattenPrecomps?: boolean;
}

export interface LottieImport {
  /** back to front, ready for `scene(name, duration, layers)` */
  layers: LayerSpec[];
  /** precompositions drawn by the `comp` layers — pass them to `project({ comps })` */
  comps: Comp[];
  /** what was ignored or approximated (one line each) */
  warnings: string[];
  /** seconds */
  duration: number;
  width: number;
  height: number;
  fps: number;
}

/** Time mapping of a (pre)composition into the root timeline, in frames. */
interface CompCtx {
  off: number;
  str: number;
  /** visible window, global frames */
  win: [number, number];
  prefix: string;
  /** global frame that is time 0 of the timeline these layers live in (root ip, or 0 inside a comp) */
  base: number;
  /** null layer standing for the precomp layer (its top-level layers parent to it) */
  parentId?: string;
}

const MATTE_MODES = { 1: 'alpha', 2: 'alphaInverted', 3: 'luma', 4: 'lumaInverted' } as const;
const MASK_MODES: Record<string, Mask['mode']> = { a: 'add', s: 'subtract', i: 'intersect' };
/** layer types that draw pixels (usable as matte sources, can carry masks/effects) */
const DRAWABLE = new Set([0, 1, 4, 5]);

const GEOMETRY = new Set(['rc', 'el', 'sr', 'sh', 'gr']);
const PAINTS = new Set(['fl', 'st', 'gf', 'gs']);
const MODIFIERS = new Set(['tm', 'rd', 'pb', 'tw', 'zz']);
const TYPE_NAMES: Record<string, string> = {
  rc: 'rect', el: 'ellipse', sr: 'polystar', sh: 'path', gr: 'group', fl: 'fill', st: 'stroke', gf: 'gradientFill', gs: 'gradientStroke',
  tm: 'trim', rd: 'roundCorners', pb: 'puckerBloat', tw: 'twist', zz: 'zigZag', rp: 'repeater',
};
const UNSUPPORTED_SHAPES: Record<string, string> = { mm: 'Merge Paths', op: 'Offset Paths', ms: 'Merge', no: 'no-op' };

function uniqueName(base: string | undefined, fallback: string, taken: Set<string>): string {
  const clean = (base ?? '').trim().replace(/[.\s]+/g, '_') || fallback;
  let n = clean;
  for (let k = 2; taken.has(n); k++) n = `${clean}_${k}`;
  taken.add(n);
  return n;
}

const hasPaintDeep = (items: J[]): boolean =>
  items.some((it) => PAINTS.has(it?.ty) || (it?.ty === 'gr' && Array.isArray(it.it) && hasPaintDeep(it.it)));

class Converter {
  warnings = new Set<string>();
  fr: number;
  rootIp: number;
  rootOp: number;
  assets = new Map<string, J>();
  prefix: string;
  comps: Comp[] = [];
  compIds = new Map<string, { id: string; width: number; height: number }>();

  constructor(
    public json: J,
    public opts: LottieImportOptions,
  ) {
    this.fr = Number(json.fr) || opts.fps || 30;
    this.rootIp = Number(json.ip) || 0;
    this.rootOp = Number(json.op) || this.rootIp + this.fr * 2;
    this.prefix = opts.idPrefix ?? 'lt';
    for (const a of json.assets ?? []) if (a?.id !== undefined) this.assets.set(String(a.id), a);
  }

  warn(msg: string) {
    this.warnings.add(msg);
  }

  // ---------- properties ----------
  /** static value of dimension d through f, plus keyframes when animated */
  scalar(p: LottieProp | undefined, d: number, f: (x: number) => number, toSec: (t: number) => number, fallback = 0) {
    const value = f(lottieFirst(p, [fallback])[d] ?? lottieFirst(p, [fallback])[0] ?? fallback);
    if (!p || !lottieIsAnimated(p)) return { value, keys: null as Keyframe[] | null };
    const keys = lottieKeys(p).map((k) => kf(toSec(k.t), f(k.v[d] ?? k.v[0] ?? fallback), k.ease(d)));
    return { value, keys };
  }

  colorKeys(p: LottieProp | undefined, toSec: (t: number) => number) {
    const value = lottieColor(lottieFirst(p, [1, 1, 1]));
    if (!p || !lottieIsAnimated(p)) return { value, keys: null as Keyframe[] | null };
    return { value, keys: lottieKeys(p).map((k) => kf(toSec(k.t), lottieColor(k.v), k.ease(0))) };
  }

  /** collects static values into `fields` and animations into `anim` (relative paths) */
  bind(
    fields: Record<string, unknown>,
    anim: Record<string, Keyframe[]>,
    target: string,
    p: LottieProp | undefined,
    d: number,
    f: (x: number) => number,
    toSec: (t: number) => number,
    fallback = 0,
  ) {
    const r = this.scalar(p, d, f, toSec, fallback);
    fields[target] = r.value;
    if (r.keys) anim[target] = r.keys;
  }

  // ---------- shape items ----------
  convertList(src: J[], toSec: (t: number) => number, where: string): VectorItem[] {
    const list = src.filter((it) => it && it.ty !== 'tr');
    const taken = new Set<string>();
    const out: VectorItem[] = [];
    let seg: J[] = [];
    const flush = () => {
      out.push(...this.orderSegment(seg, toSec, taken, where));
      seg = [];
    };
    for (const it of list) {
      if (it.ty === 'rp') {
        flush();
        const rp = this.repeater(it, toSec, taken);
        if (rp) out.push(rp);
      } else seg.push(it);
    }
    flush();
    if (list.some((it, i) => it.ty === 'rp' && list.slice(i + 1).some((x) => PAINTS.has(x.ty))) && hasPaintDeep(list.slice(0, list.findIndex((x) => x.ty === 'rp'))))
      this.warn(`${where}: pintura abaixo de um repeater é desenhada por cima das cópias (no AE fica atrás)`);
    return out;
  }

  /** One repeater-free run of items, reordered to "later paint on top" (exact unless paints cross group levels). */
  orderSegment(seg: J[], toSec: (t: number) => number, taken: Set<string>, where: string): VectorItem[] {
    const kept = seg.filter((it) => {
      if (it.hd === true && !GEOMETRY.has(it.ty) && !PAINTS.has(it.ty)) return false;
      if (GEOMETRY.has(it.ty) || PAINTS.has(it.ty) || MODIFIERS.has(it.ty)) return true;
      this.warn(`${where}: forma "${UNSUPPORTED_SHAPES[it.ty] ?? it.ty}"${it.nm ? ` (${it.nm})` : ''} não suportada — ignorada`);
      return false;
    });
    const paintIdx = kept.map((it, i) => (PAINTS.has(it.ty) ? i : -1)).filter((i) => i >= 0);
    const conv = (it: J, names: Set<string>) => this.item(it, toSec, names, where);
    if (!paintIdx.length) return kept.map((it) => conv(it, taken)).filter(Boolean) as VectorItem[];

    const childGroupsPaint = kept.some((it) => it.ty === 'gr' && hasPaintDeep(it.it ?? []));
    if (childGroupsPaint)
      this.warn(`${where}: pintura de grupo pai sobre subgrupos que já têm pintura própria — aqui ela fica por cima (no AE, atrás)`);

    const lastGeom = Math.max(-1, ...kept.map((it, i) => (GEOMETRY.has(it.ty) ? i : -1)));
    const firstPaint = paintIdx[0];
    if (lastGeom < firstPaint) {
      // common case: every paint paints everything → geometry/operators in order, then paints bottom-first
      const nonPaints = kept.filter((it) => !PAINTS.has(it.ty)).map((it) => conv(it, taken));
      const paints = kept.filter((it) => PAINTS.has(it.ty)).reverse().map((it) => conv(it, taken));
      return [...nonPaints, ...paints].filter(Boolean) as VectorItem[];
    }
    // geometry interleaved with paints: one sub-group per paint (back to front) with the geometry it paints
    const out: VectorItem[] = [];
    for (const pi of [...paintIdx].reverse()) {
      const names = new Set<string>();
      const inner = kept
        .filter((it, i) => (GEOMETRY.has(it.ty) && i < pi) || MODIFIERS.has(it.ty))
        .map((it) => conv(it, names));
      inner.push(conv(kept[pi], names));
      const nm = kept[pi].nm;
      out.push(v.group(uniqueName(nm, TYPE_NAMES[kept[pi].ty], taken), inner.filter(Boolean) as VectorItem[]));
    }
    // geometry below every paint is unpainted here but still reaches the parent group
    const tail = kept.filter((it, i) => i > paintIdx[paintIdx.length - 1] && !PAINTS.has(it.ty)).map((it) => conv(it, taken));
    return [...out, ...(tail.filter(Boolean) as VectorItem[])];
  }

  item(it: J, toSec: (t: number) => number, taken: Set<string>, where: string): VectorItem | null {
    const name = uniqueName(it.nm, TYPE_NAMES[it.ty] ?? it.ty, taken);
    const f: Record<string, unknown> = {};
    const anim: Record<string, Keyframe[]> = {};
    const id = (x: number) => x;
    const pct = (x: number) => x / 100;
    const hidden = it.hd === true ? { hidden: true } : {};
    let out: VectorItem;
    switch (it.ty) {
      case 'rc':
        this.bind(f, anim, 'x', it.p, 0, id, toSec);
        this.bind(f, anim, 'y', it.p, 1, id, toSec);
        this.bind(f, anim, 'width', it.s, 0, id, toSec, 100);
        this.bind(f, anim, 'height', it.s, 1, id, toSec, 100);
        this.bind(f, anim, 'roundness', it.r, 0, id, toSec);
        out = { type: 'rect', name, ...f, ...hidden } as VectorItem;
        break;
      case 'el':
        this.bind(f, anim, 'x', it.p, 0, id, toSec);
        this.bind(f, anim, 'y', it.p, 1, id, toSec);
        this.bind(f, anim, 'width', it.s, 0, id, toSec, 100);
        this.bind(f, anim, 'height', it.s, 1, id, toSec, 100);
        out = { type: 'ellipse', name, ...f, ...hidden } as VectorItem;
        break;
      case 'sr': {
        const star = it.sy !== 2;
        this.bind(f, anim, 'x', it.p, 0, id, toSec);
        this.bind(f, anim, 'y', it.p, 1, id, toSec);
        this.bind(f, anim, 'points', it.pt, 0, (x) => Math.max(3, x), toSec, 5);
        this.bind(f, anim, 'outerRadius', it.or, 0, id, toSec, 100);
        this.bind(f, anim, 'outerRoundness', it.os, 0, id, toSec);
        this.bind(f, anim, 'rotation', it.r, 0, id, toSec);
        if (star) {
          this.bind(f, anim, 'innerRadius', it.ir, 0, id, toSec, 50);
          this.bind(f, anim, 'innerRoundness', it.is, 0, id, toSec);
        } else Object.assign(f, { innerRadius: 0, innerRoundness: 0 });
        out = { type: 'polystar', name, star, ...f, ...hidden } as VectorItem;
        break;
      }
      case 'sh': {
        const p: LottieProp | undefined = it.ks;
        const first = lottieShapeValue(p && lottieIsAnimated(p) ? (p.k as J[])[0].s : p?.k);
        const paths: BezierPath[] = first ? [lottieShapeToPath(first)] : [];
        let keys: PathKey[] | undefined;
        if (p && lottieIsAnimated(p))
          keys = lottieShapeKeys(p).map((k) => ({ id: uid('pk'), time: toSec(k.t), paths: [k.v], easing: k.ease(0) as Easing }));
        // After Effects morphs vertex k → vertex k when the counts match
        out = { type: 'path', name, paths, ...(keys?.length ? { keys, morph: 'index' } : {}), ...hidden } as VectorItem;
        break;
      }
      case 'fl':
      case 'st':
      case 'gf':
      case 'gs': {
        const stroke = it.ty === 'st' || it.ty === 'gs';
        this.bind(f, anim, 'opacity', it.o, 0, pct, toSec, 100);
        if (it.ty === 'fl' || it.ty === 'st') {
          const c = this.colorKeys(it.c, toSec);
          f.color = c.value;
          if (c.keys) anim.color = c.keys;
        } else {
          const g = this.gradient(it, toSec, anim, where);
          f.gradient = g;
          f.color = g.stops[0]?.color ?? '#ffffff';
        }
        if (stroke) {
          this.bind(f, anim, 'width', it.w, 0, id, toSec, 2);
          f.cap = ['butt', 'butt', 'round', 'square'][it.lc ?? 2] ?? 'round';
          f.join = ['miter', 'miter', 'round', 'bevel'][it.lj ?? 2] ?? 'round';
          f.miterLimit = Number(it.ml) || 4;
          const dash: number[] = [];
          let dashOffset = 0;
          for (const d of it.d ?? []) {
            if (lottieIsAnimated(d.v)) this.warn(`${where}: tracejado animado — usado o 1º quadro`);
            const val = lottieFirst(d.v)[0] ?? 0;
            if (d.n === 'o') dashOffset = val;
            else dash.push(Math.max(0, val));
          }
          f.dash = dash.length && dash.some((x) => x > 0) ? (dash.length % 2 ? [...dash, ...dash] : dash) : [];
          f.dashOffset = dashOffset;
          out = { type: 'stroke', name, ...f, ...hidden } as VectorItem;
        } else out = { type: 'fill', name, rule: it.r === 2 ? 'evenodd' : 'nonzero', ...f, ...hidden } as VectorItem;
        break;
      }
      case 'tm':
        this.bind(f, anim, 'start', it.s, 0, id, toSec);
        this.bind(f, anim, 'end', it.e, 0, id, toSec, 100);
        this.bind(f, anim, 'offset', it.o, 0, id, toSec);
        out = { type: 'trim', name, mode: it.m === 2 ? 'individual' : 'simultaneous', ...f, ...hidden } as VectorItem;
        break;
      case 'rd':
        this.bind(f, anim, 'radius', it.r, 0, id, toSec);
        out = { type: 'roundCorners', name, ...f, ...hidden } as VectorItem;
        break;
      case 'pb':
        this.bind(f, anim, 'amount', it.a, 0, id, toSec);
        out = { type: 'puckerBloat', name, ...f, ...hidden } as VectorItem;
        break;
      case 'tw':
        this.bind(f, anim, 'angle', it.a, 0, id, toSec);
        this.bind(f, anim, 'cx', it.c, 0, id, toSec);
        this.bind(f, anim, 'cy', it.c, 1, id, toSec);
        out = { type: 'twist', name, ...f, ...hidden } as VectorItem;
        break;
      case 'zz':
        this.bind(f, anim, 'size', it.s, 0, id, toSec);
        this.bind(f, anim, 'ridges', it.r, 0, (x) => Math.max(0, x), toSec);
        out = { type: 'zigZag', name, smooth: (typeof it.pt === 'number' ? it.pt : lottieFirst(it.pt, [1])[0]) === 2, ...f, ...hidden } as VectorItem;
        break;
      case 'gr': {
        const tr = (it.it ?? []).find((x: J) => x?.ty === 'tr') ?? {};
        this.groupTransform(tr, f, anim, toSec, `${where} › ${it.nm ?? name}`);
        const items = this.convertList(it.it ?? [], toSec, `${where} › ${it.nm ?? name}`);
        out = { type: 'group', name, scale: 1, ...f, items, ...hidden } as VectorItem;
        break;
      }
      default:
        return null;
    }
    return Object.keys(anim).length ? v.animate(out, anim) : out;
  }

  groupTransform(tr: J, f: Record<string, unknown>, anim: Record<string, Keyframe[]>, toSec: (t: number) => number, where: string) {
    const id = (x: number) => x;
    const pct = (x: number) => x / 100;
    if (tr.p?.s) {
      this.bind(f, anim, 'x', tr.p.x, 0, id, toSec);
      this.bind(f, anim, 'y', tr.p.y, 0, id, toSec);
    } else {
      this.bind(f, anim, 'x', tr.p, 0, id, toSec);
      this.bind(f, anim, 'y', tr.p, 1, id, toSec);
      if (tr.p && lottieIsAnimated(tr.p) && lottieKeys(tr.p).some((k) => [...(k.to ?? []), ...(k.ti ?? [])].some((x) => Math.abs(x) > 1e-6)))
        this.warn(`${where}: trajetória curva de grupo virou linha reta (só camadas têm motionPath)`);
    }
    this.bind(f, anim, 'anchorX', tr.a, 0, id, toSec);
    this.bind(f, anim, 'anchorY', tr.a, 1, id, toSec);
    this.bind(f, anim, 'scaleX', tr.s, 0, pct, toSec, 100);
    this.bind(f, anim, 'scaleY', tr.s, 1, pct, toSec, 100);
    this.bind(f, anim, 'rotation', tr.r, 0, id, toSec);
    this.bind(f, anim, 'opacity', tr.o, 0, (x) => Math.max(0, Math.min(1, x / 100)), toSec, 100);
    if (Math.abs(lottieFirst(tr.sk)[0] ?? 0) > 1e-6 || lottieIsAnimated(tr.sk)) this.warn(`${where}: skew de grupo não suportado — ignorado`);
  }

  gradient(it: J, toSec: (t: number) => number, anim: Record<string, Keyframe[]>, where: string) {
    const count = Number(it.g?.p) || 2;
    const gk: LottieProp | undefined = it.g?.k;
    if (lottieIsAnimated(gk)) this.warn(`${where}: cores de gradiente animadas — usado o 1º quadro`);
    const stops = lottieGradientStops(lottieFirst(gk, []), count);
    while (stops.length < 2) stops.push({ offset: 1, color: stops[0]?.color ?? '#ffffff' });
    const s = lottieFirst(it.s, [0, 0]);
    const e = lottieFirst(it.e, [100, 0]);
    const radial = it.t === 2;
    const g = { kind: radial ? 'radial' : 'linear', x1: s[0] ?? 0, y1: s[1] ?? 0, x2: e[0] ?? 0, y2: e[1] ?? 0, r: Math.hypot((e[0] ?? 0) - (s[0] ?? 0), (e[1] ?? 0) - (s[1] ?? 0)), stops } as const;
    const id = (x: number) => x;
    const bindG = (target: string, p: LottieProp | undefined, d: number) => {
      const r = this.scalar(p, d, id, toSec);
      if (r.keys) anim[`gradient.${target}`] = r.keys;
    };
    bindG('x1', it.s, 0);
    bindG('y1', it.s, 1);
    if (!radial) {
      bindG('x2', it.e, 0);
      bindG('y2', it.e, 1);
    } else if (lottieIsAnimated(it.e)) this.warn(`${where}: raio de gradiente radial animado — usado o 1º quadro`);
    if ((it.h && Math.abs(lottieFirst(it.h)[0] ?? 0) > 1e-6)) this.warn(`${where}: destaque (highlight) de gradiente radial ignorado`);
    return { ...g, stops };
  }

  repeater(it: J, toSec: (t: number) => number, taken: Set<string>): VectorItem | null {
    const name = uniqueName(it.nm, 'repeater', taken);
    const f: Record<string, unknown> = {};
    const anim: Record<string, Keyframe[]> = {};
    const id = (x: number) => x;
    const pct = (x: number) => x / 100;
    const tr = it.tr ?? {};
    this.bind(f, anim, 'copies', it.c, 0, (x) => Math.max(0, x), toSec, 3);
    this.bind(f, anim, 'offset', it.o, 0, id, toSec);
    this.bind(f, anim, 'x', tr.p, 0, id, toSec);
    this.bind(f, anim, 'y', tr.p, 1, id, toSec);
    this.bind(f, anim, 'anchorX', tr.a, 0, id, toSec);
    this.bind(f, anim, 'anchorY', tr.a, 1, id, toSec);
    this.bind(f, anim, 'scale', tr.s, 0, pct, toSec, 100);
    const s = lottieFirst(tr.s, [100, 100]);
    if (Math.abs((s[0] ?? 100) - (s[1] ?? s[0] ?? 100)) > 1e-6) this.warn(`repeater ${it.nm ?? ''}: escala não uniforme — usada a horizontal`);
    this.bind(f, anim, 'rotation', tr.r, 0, id, toSec);
    // lottie-web (checked against the player): m 1 = original copy on top, opacity so → eo along the copies (our
    // "below"); m 2 = last copy on top and the opacity ramp runs the other way (our "above" with so/eo swapped)
    const above = it.m === 2;
    this.bind(f, anim, 'startOpacity', above ? tr.eo : tr.so, 0, (x) => Math.max(0, Math.min(1, x / 100)), toSec, 100);
    this.bind(f, anim, 'endOpacity', above ? tr.so : tr.eo, 0, (x) => Math.max(0, Math.min(1, x / 100)), toSec, 100);
    const out = { type: 'repeater', name, composite: above ? 'above' : 'below', ...f, ...(it.hd ? { hidden: true } : {}) } as VectorItem;
    return Object.keys(anim).length ? v.animate(out, anim) : out;
  }

  // ---------- layers ----------
  layerTransform(L: J, toSec: (t: number) => number, where: string) {
    const ks = L.ks ?? {};
    const opts: Partial<LayerOptions> = {};
    const keys: KeyMap = {};
    const set = (target: 'x' | 'y' | 'scaleX' | 'scaleY' | 'rotation' | 'opacity', p: LottieProp | undefined, d: number, f: (x: number) => number, fallback = 0) => {
      const r = this.scalar(p, d, f, toSec, fallback);
      opts[target] = r.value;
      if (r.keys) keys[target] = r.keys;
    };
    const id = (x: number) => x;
    if (ks.p?.s) {
      set('x', ks.p.x, 0, id);
      set('y', ks.p.y, 0, id);
    } else if (ks.p && lottieIsAnimated(ks.p) && lottieKeys(ks.p).some((k) => [...(k.to ?? []), ...(k.ti ?? [])].some((x) => Math.abs(x) > 1e-6))) {
      // spatial bezier → curved motion path
      const ks0 = lottieKeys(ks.p);
      const pts: PathPoint[] = ks0.map((k, i) => ({
        time: toSec(k.t), x: k.v[0] ?? 0, y: k.v[1] ?? 0,
        outX: k.to?.[0] ?? 0, outY: k.to?.[1] ?? 0,
        inX: ks0[i - 1]?.ti?.[0] ?? 0, inY: ks0[i - 1]?.ti?.[1] ?? 0,
        easing: k.ease(0),
      }));
      opts.motionPath = motionPath(pts, { autoOrient: L.ao === 1 });
      opts.x = pts[0].x;
      opts.y = pts[0].y;
    } else {
      set('x', ks.p, 0, id);
      set('y', ks.p, 1, id);
    }
    if (L.ao === 1 && !opts.motionPath) this.warn(`${where}: auto-orient só funciona com trajetória curva — ignorado`);
    set('scaleX', ks.s, 0, (x) => x / 100, 100);
    set('scaleY', ks.s, 1, (x) => x / 100, 100);
    set('rotation', ks.r ?? ks.rz, 0, id);
    set('opacity', ks.o, 0, (x) => Math.max(0, Math.min(1, x / 100)), 100);
    if (ks.rx || ks.ry || L.ddd === 1) this.warn(`${where}: 3D ignorado (só rotação Z)`);
    if (Math.abs(lottieFirst(ks.sk)[0] ?? 0) > 1e-6) this.warn(`${where}: skew de camada não suportado — ignorado`);
    return { opts, keys, anchor: ks.a as LottieProp | undefined };
  }

  anchorInfo(L: J) {
    const a: LottieProp | undefined = L.ks?.a;
    const [ax = 0, ay = 0] = lottieFirst(a, [0, 0]);
    return { prop: a, needed: lottieIsAnimated(a) || Math.abs(ax) > 1e-9 || Math.abs(ay) > 1e-9 };
  }

  convertComp(layers: J[], ctx: CompCtx, out: LayerSpec[]) {
    const byInd = new Map<number, J>();
    for (const L of layers) if (typeof L?.ind === 'number') byInd.set(L.ind, L);
    const referenced = new Set<number>(layers.map((L) => L?.parent).filter((p): p is number => typeof p === 'number'));
    const idOf = (ind: number) => `${ctx.prefix}${ind}`;
    // children attach to the parent's anchor shim when it has one
    const parentRef = (ind: number) => (this.anchorInfo(byInd.get(ind)).needed ? `${idOf(ind)}_a` : idOf(ind));

    const emitted = new Set<string>();
    const mattes: { spec: LayerSpec; source: string; where: string }[] = [];
    for (const [index, L] of [...layers.entries()].reverse()) {
      if (!L) continue;
      const nm = String(L.nm ?? `layer ${L.ind ?? ''}`).trim();
      const where = `camada "${nm}"`;
      if (JSON.stringify(L.ks ?? {}).includes('"x":"') || JSON.stringify(L.shapes ?? []).includes('"x":"')) this.warn(`${where}: expressões ignoradas (valores estáticos/keyframes usados)`);

      const sr = Number(L.sr) || 1;
      const st = Number(L.st) || 0;
      const ipG = ctx.off + (Number(L.ip) || 0) * ctx.str;
      const opG = ctx.off + (Number(L.op) || this.rootOp) * ctx.str;
      const startG = Math.max(ipG, ctx.win[0]);
      const endG = Math.min(opG, ctx.win[1]);
      if (endG - startG <= 1e-9) continue;
      const toSec = (t: number) => (ctx.off + (st + t * sr) * ctx.str - startG) / this.fr;
      const timing = { start: (startG - ctx.base) / this.fr, duration: (endG - startG) / this.fr };

      const tf = this.layerTransform(L, toSec, where);
      const parent = typeof L.parent === 'number' && byInd.has(L.parent) ? parentRef(L.parent) : ctx.parentId;
      if (typeof L.parent === 'number' && !byInd.has(L.parent)) this.warn(`${where}: pai ${L.parent} não encontrado`);
      const bm = typeof L.bm === 'number' && L.bm > 0 ? BLEND_MODES[L.bm] : undefined;
      if (typeof L.bm === 'number' && L.bm > 0 && !bm) this.warn(`${where}: blend mode ${L.bm} não suportado`);
      const anchor = this.anchorInfo(L);
      const [ax = 0, ay = 0] = lottieFirst(anchor.prop, [0, 0]);
      const keys: KeyMap = { ...tf.keys };
      const drawable = DRAWABLE.has(L.ty);
      const masks = drawable ? this.masks(L, [ax, ay], lottieIsAnimated(anchor.prop), toSec, where, keys) : [];
      const effects = drawable ? this.effects(L, toSec, where, keys) : [];
      if (!drawable && (L.masksProperties?.length || L.ef?.length)) this.warn(`${where}: máscaras/efeitos em camada sem pixels — ignorados`);
      let matte: LayerOptions['matte'];
      if (L.tt) {
        const src = typeof L.tp === 'number' ? byInd.get(L.tp) : layers[index - 1];
        const mode = MATTE_MODES[L.tt as 1 | 2 | 3 | 4];
        if (!src || !mode || !DRAWABLE.has(src.ty)) this.warn(`${where}: track matte sem fonte utilizável — ignorado`);
        else matte = { layer: idOf(src.ind), mode };
      }
      const base: LayerOptions = {
        id: idOf(L.ind ?? uid('i')), name: nm, ...timing, ...tf.opts, keys,
        ...(parent ? { parent } : {}), ...(bm ? { blend: bm } : {}), ...(L.hd === true || L.td === 1 ? { visible: false } : {}),
        ...(masks.length ? { masks } : {}), ...(effects.length ? { effects } : {}), ...(matte ? { matte } : {}),
      };
      const plain: LayerOptions = { ...base, masks: undefined, effects: undefined, matte: undefined };
      const wrap = (items: VectorItem[]): VectorItem[] => {
        if (!anchor.needed) return items;
        const f: Record<string, unknown> = {};
        const anim: Record<string, Keyframe[]> = {};
        this.bind(f, anim, 'anchorX', anchor.prop, 0, (x) => x, toSec);
        this.bind(f, anim, 'anchorY', anchor.prop, 1, (x) => x, toSec);
        const g = v.group('content', items, { anchorX: f.anchorX as number, anchorY: f.anchorY as number });
        return [Object.keys(anim).length ? v.animate(g, anim) : g];
      };

      let spec: LayerSpec;
      if (L.ty === 4) spec = layer.vector(wrap(this.convertList(L.shapes ?? [], toSec, where)), base);
      else if (L.ty === 1) {
        const w = Number(L.sw) || 100;
        const h = Number(L.sh) || 100;
        spec = layer.vector(wrap([v.rect(w, h, { name: 'solid', x: w / 2, y: h / 2 }), v.fill(normalizeColor(String(L.sc ?? '#000000')) ?? '#000000', { name: 'fill' })]), base);
      } else if (L.ty === 3) spec = layer.null({ ...plain, size: 40 });
      else if (L.ty === 5) spec = this.textLayer(L, base, where);
      else if (L.ty === 0) {
        const asset = this.assets.get(String(L.refId));
        if (!asset?.layers) {
          this.warn(`${where}: precomp "${L.refId}" não encontrada`);
          spec = layer.null({ ...plain, size: 40 });
        } else if (this.opts.flattenPrecomps) {
          if (L.tm) this.warn(`${where}: time remap de precomp ignorado (flattenPrecomps)`);
          if (masks.length || effects.length || matte) this.warn(`${where}: máscaras/efeitos/matte de precomp achatada ignorados`);
          this.warn('precomps foram achatadas (sem recorte pelo tamanho da precomp)');
          spec = layer.null({ ...plain, size: 40 });
          out.push(spec);
          emitted.add(spec.id);
          if (anchor.needed) out.push(this.anchorShim(L, base, anchor.prop, toSec));
          this.convertComp(asset.layers, {
            off: ctx.off + st * ctx.str,
            str: sr * ctx.str,
            win: [startG, endG],
            prefix: `${base.id}_`,
            base: ctx.base,
            parentId: anchor.needed ? `${base.id}_a` : base.id,
          }, out);
          continue;
        } else spec = this.compLayer(L, asset, base, anchor.prop, toSec, ctx, startG, endG);
      } else {
        const kind = ({ 2: 'imagem', 6: 'áudio', 13: 'câmera' } as Record<number, string>)[L.ty] ?? `tipo ${L.ty}`;
        if (!referenced.has(L.ind)) {
          this.warn(`${where}: camada de ${kind} não suportada — ignorada`);
          continue;
        }
        this.warn(`${where}: camada de ${kind} não suportada — virou null (é pai de outras)`);
        spec = layer.null({ ...plain, size: 40 });
      }
      out.push(spec);
      emitted.add(spec.id);
      if (matte) mattes.push({ spec, source: matte.layer as string, where });
      if (anchor.needed && referenced.has(L.ind)) out.push(this.anchorShim(L, base, anchor.prop, toSec));
    }
    // a matte source outside this layer's time window (or skipped) is not in the timeline: drop the matte
    for (const m of mattes)
      if (!emitted.has(m.source)) {
        delete (m.spec as { matte?: unknown }).matte;
        this.warn(`${m.where}: fonte do matte não está na timeline — matte ignorado`);
      }
  }

  /** precomp layer → `comp` layer (the composition itself is converted once per asset) */
  compLayer(L: J, asset: J, base: LayerOptions, a: LottieProp | undefined, toSec: (t: number) => number, ctx: CompCtx, startG: number, endG: number): LayerSpec {
    // Lottie keeps the precomp size on the layer (w/h); our comp layer scales its comp to the drawn size, so they must match
    const c = this.compFor(asset, Number(L.w) || Number(asset.w) || Number(this.json.w) || 512, Number(L.h) || Number(asset.h) || Number(this.json.h) || 512);
    const w = c.width;
    const h = c.height;
    // the comp's top-left sits at −anchor·size, so a normalized anchor = Lottie anchor / size reproduces T(−a)
    const keys: KeyMap = { ...(base.keys ?? {}) };
    const ax = this.scalar(a, 0, (x) => x / w, toSec);
    const ay = this.scalar(a, 1, (x) => x / h, toSec);
    if (ax.keys) keys.anchorX = ax.keys;
    if (ay.keys) keys.anchorY = ay.keys;
    const sr = Number(L.sr) || 1;
    const st = Number(L.st) || 0;
    const dur = (endG - startG) / this.fr;
    let timeRemap: Keyframe[] | undefined;
    let speed = 1 / (sr * ctx.str);
    if (L.tm) {
      // Lottie time remap: precomp time in seconds, keyed in layer time
      const tm: LottieProp = L.tm;
      timeRemap = lottieIsAnimated(tm)
        ? lottieKeys(tm).map((k) => kf(toSec(k.t), k.v[0] ?? 0, k.ease(0)))
        : [kf(0, lottieFirst(tm)[0] ?? 0, { type: 'hold' })];
      speed = 1;
    } else {
      // precomp time when the layer starts: the comp layer otherwise plays from 0
      const tau0 = ((startG - ctx.off) / ctx.str - st) / sr / this.fr;
      if (Math.abs(tau0) > 1e-6) timeRemap = [kf(0, tau0, { type: 'linear' }), kf(dur, tau0 + dur * speed)];
    }
    return layer.comp(c.id, { ...base, keys, width: w, height: h, anchorX: ax.value, anchorY: ay.value, speed, loop: false, timeRemap });
  }

  /** one composition per (asset, size); the first size keeps the plain id */
  compFor(asset: J, w: number, h: number): { id: string; width: number; height: number } {
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    const key = `${asset.id}|${width}x${height}`;
    const known = this.compIds.get(key);
    if (known) return known;
    const base = `${this.prefix}_${String(asset.id).replace(/[^\w-]/g, '_')}`;
    const taken = new Set([...this.compIds.values()].map((c) => c.id));
    const id = taken.has(base) ? `${base}_${width}x${height}` : base;
    const info = { id, width, height };
    this.compIds.set(key, info); // registered before recursing, so a self-reference cannot loop
    const durF = Math.max(1, ...(asset.layers as J[]).map((l) => Number(l?.op) || 0));
    const out: LayerSpec[] = [];
    this.convertComp(asset.layers, { off: 0, str: 1, win: [0, durF], prefix: `${id}_`, base: 0 }, out);
    this.comps.push(comp(String(asset.nm ?? key), { id, width, height, duration: durF / this.fr }, out));
    return info;
  }

  /** Lottie masks → layer masks (our local space = Lottie layer space shifted by −anchor) */
  masks(L: J, anchor: [number, number], anchorAnimated: boolean, toSec: (t: number) => number, where: string, keys: KeyMap): Mask[] {
    const list: J[] = L.masksProperties ?? [];
    if (!list.length) return [];
    if (anchorAnimated) this.warn(`${where}: máscara com âncora animada — a máscara usa a âncora inicial`);
    const taken = new Set<string>();
    const out: Mask[] = [];
    for (const m of list) {
      if (m.mode === 'n') continue;
      const mode = MASK_MODES[m.mode] ?? 'add';
      if (!MASK_MODES[m.mode]) this.warn(`${where}: modo de máscara "${m.mode}" aproximado como add`);
      const name = uniqueName(m.nm, 'mask', taken);
      const animated = lottieIsAnimated(m.pt);
      const shp = lottieShapeValue(animated ? (m.pt.k as J[])[0].s : m.pt?.k);
      if (!shp) continue;
      const shift = (p: BezierPath): BezierPath => ({ ...p, vertices: p.vertices.map(([x, y]) => [x - anchor[0], y - anchor[1]]) });
      const path = shift(lottieShapeToPath(shp));
      // animated mask shape → morph keys (vertex k → k, as in After Effects)
      const morphKeys: PathKey[] = animated
        ? lottieShapeKeys(m.pt).map((k) => ({ id: uid('mk'), time: toSec(k.t), paths: [shift(k.v)], easing: k.ease(0) }))
        : [];
      if (Math.abs(lottieFirst(m.x)[0] ?? 0) > 1e-6 || lottieIsAnimated(m.x)) this.warn(`${where}: expansão de máscara ignorada`);
      const op = this.scalar(m.o, 0, (x) => Math.max(0, Math.min(1, x / 100)), toSec, 100);
      if (op.keys) keys[`masks.${name}.opacity`] = op.keys;
      const feather = Math.max(0, ...lottieFirst(m.f, [0, 0]).map((x) => Math.abs(x)));
      if (morphKeys.length)
        out.push({ name, mode, inverted: !!m.inv, feather, opacity: op.value, shape: 'path', x: 0, y: 0, width: 0, height: 0, roundness: 0, path, keys: morphKeys, morph: 'index' });
      else out.push({ name, mode, inverted: !!m.inv, feather, opacity: op.value, ...recognizeMaskShape(path) });
    }
    return out;
  }

  /** the After Effects effects we can express; the rest is reported */
  effects(L: J, toSec: (t: number) => number, where: string, keys: KeyMap): Effect[] {
    const list: J[] = L.ef ?? [];
    const taken = new Set<string>();
    const out: Effect[] = [];
    for (const e of list) {
      if (e.en === 0) continue;
      const params: J[] = e.ef ?? [];
      const p = (i: number): LottieProp | undefined => params[i]?.v;
      const mn = String(e.mn ?? '');
      const num = (name: string, field: string, prop: LottieProp | undefined, f: (x: number) => number, fallback = 0) => {
        const r = this.scalar(prop, 0, f, toSec, fallback);
        if (r.keys) keys[`effects.${name}.${field}`] = r.keys;
        return r.value;
      };
      const col = (name: string, field: string, prop: LottieProp | undefined) => {
        const r = this.colorKeys(prop, toSec);
        if (r.keys) keys[`effects.${name}.${field}`] = r.keys;
        return r.value;
      };
      if (mn === 'ADBE Gaussian Blur 2' || e.ty === 29) {
        const name = uniqueName(e.nm, 'blur', taken);
        // lottie-web: σ = 0.3 × blurriness; our blur radius is 2σ
        out.push({ type: 'blur', name, radius: num(name, 'radius', p(0), (x) => Math.max(0, x * 0.6)) });
        if ((lottieFirst(p(1), [1])[0] ?? 1) !== 1) this.warn(`${where}: blur só horizontal/vertical virou blur nas duas direções`);
      } else if (mn === 'ADBE Drop Shadow' || e.ty === 25) {
        const name = uniqueName(e.nm, 'dropShadow', taken);
        out.push({
          type: 'dropShadow', name,
          color: col(name, 'color', p(0)),
          // opacity is 0–255 in Lottie; angle uses the same convention (0° = up, clockwise)
          opacity: num(name, 'opacity', p(1), (x) => Math.max(0, Math.min(1, x / 255)), 127.5),
          angle: num(name, 'angle', p(2), (x) => x, 135),
          distance: num(name, 'distance', p(3), (x) => x, 5),
          softness: num(name, 'softness', p(4), (x) => Math.max(0, x)),
        });
        if ((lottieFirst(p(5))[0] ?? 0) === 1) this.warn(`${where}: drop shadow "só sombra" desenhada junto com a camada`);
      } else if (mn === 'ADBE Fill' || e.ty === 21) {
        const name = uniqueName(e.nm, 'fill', taken);
        out.push({ type: 'tint', name, color: col(name, 'color', p(2)), amount: num(name, 'amount', p(6), (x) => Math.max(0, Math.min(1, x)), 1) });
        if ((lottieFirst(p(3))[0] ?? 0) === 1) this.warn(`${where}: efeito Fill invertido não suportado`);
      } else if (mn === 'ADBE Tint' || e.ty === 20) {
        const name = uniqueName(e.nm, 'tint', taken);
        const black = lottieFirst(p(0), [0, 0, 0]);
        const white = lottieFirst(p(1), [1, 1, 1]);
        const amount = (lottieFirst(p(2), [100])[0] ?? 100) / 100;
        if (lottieIsAnimated(p(2))) this.warn(`${where}: Tint animado — usado o 1º quadro`);
        out.push({ type: 'colorAdjust', name, brightness: 1, contrast: 1, saturation: Math.max(0, 1 - amount), hue: 0 });
        const neutral = black.slice(0, 3).every((x) => x < 0.02) && white.slice(0, 3).every((x) => x > 0.98);
        if (!neutral) {
          this.warn(`${where}: Tint colorido aproximado (dessatura + recolore com a cor do branco)`);
          out.push({ type: 'tint', name: uniqueName(`${name}_cor`, 'tint', taken), color: lottieColor(white), amount: amount * 0.5 });
        }
      } else this.warn(`${where}: efeito "${e.nm ?? mn}" não suportado — ignorado`);
    }
    return out;
  }

  /**
   * Text layer (first text document): font from `fonts.list`, the Lottie anchor turned into our normalized anchor so
   * the baseline/justification point lands where Lottie puts it (see TEXT_BASELINE_EM).
   */
  textLayer(L: J, base: LayerOptions, where: string): LayerSpec {
    const docs: J[] = L.t?.d?.k ?? [];
    if (docs.length > 1) this.warn(`${where}: texto que muda com o tempo — usado o 1º`);
    if ((L.t?.a ?? []).length) this.warn(`${where}: animadores de texto do Lottie não importados`);
    if (L.t?.p?.m !== undefined) this.warn(`${where}: texto em caminho não importado`);
    const d: J = docs[0]?.s ?? {};
    const font: J = (this.json.fonts?.list ?? []).find((f: J) => f.fName === d.f) ?? {};
    const size = Number(d.s) || 48;
    const content = String(d.t ?? '').replace(/\r\n?|\u0003/g, '\n');
    const lines = content.split('\n');
    const lh = Number(d.lh) || size * 1.2;
    const align = (['left', 'right', 'center'] as const)[Number(d.j) || 0] ?? 'left';
    const weight = Number(font.fWeight) || ({ thin: 100, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 } as Record<string, number>)[String(font.fStyle ?? '').toLowerCase().replace(/[\s-]/g, '')] || 400;
    const [axL = 0, ayL = 0] = lottieFirst(L.ks?.a, [0, 0]);
    if (lottieIsAnimated(L.ks?.a)) this.warn(`${where}: âncora de texto animada — usada a inicial`);
    if (align !== 'center' && Math.abs(axL) > 1e-6) this.warn(`${where}: texto alinhado à ${align === 'left' ? 'esquerda' : 'direita'} com âncora — posição horizontal estimada (sem medir a fonte)`);
    const W = estimateTextWidth(lines, size);
    const H = lines.length * lh;
    const alignX = align === 'center' ? 0.5 : align === 'left' ? 0 : 1;
    return layer.text(content, {
      ...base,
      // "Inter, sans-serif" (a family with its fallback) → "Inter"
      size, font: String(font.fFamily ?? d.f ?? 'Inter').split(',')[0].trim().replace(/^["']|["']$/g, '') || 'Inter', weight, align, lineHeight: lh / size,
      letterSpacing: ((Number(d.tr) || 0) / 1000) * size,
      color: lottieColor(Array.isArray(d.fc) ? d.fc : [1, 1, 1]),
      anchorX: alignX + axL / W,
      anchorY: (lh / 2 + TEXT_BASELINE_EM * size + ayL) / H,
    });
  }

  /** null between a parent and its children that applies the parent's −anchor (AE: T(p)·R·S·T(−a)) */
  anchorShim(L: J, base: LayerOptions, a: LottieProp | undefined, toSec: (t: number) => number): LayerSpec {
    const keys: KeyMap = {};
    const sx = this.scalar(a, 0, (x) => -x, toSec);
    const sy = this.scalar(a, 1, (x) => -x, toSec);
    if (sx.keys) keys.x = sx.keys;
    if (sy.keys) keys.y = sy.keys;
    return layer.null({
      id: `${base.id}_a`, name: `${base.name} · âncora`, start: base.start, duration: base.duration,
      parent: base.id, x: sx.value, y: sy.value, keys, size: 20,
    });
  }
}

/** rect / ellipse when the mask path is exactly one (axis-aligned), so it stays editable as a shape */
function recognizeMaskShape(p: BezierPath): Pick<Mask, 'shape' | 'x' | 'y' | 'width' | 'height' | 'roundness' | 'path'> {
  const fallback = { shape: 'path' as const, x: 0, y: 0, width: 0, height: 0, roundness: 0, path: p };
  if (!p.closed || p.vertices.length !== 4) return fallback;
  const xs = p.vertices.map((q) => q[0]);
  const ys = p.vertices.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const w = x1 - x0;
  const h = y1 - y0;
  const tol = 1e-3 * Math.max(1, w, h);
  const near = (a: number, b: number) => Math.abs(a - b) <= tol;
  const sharp = [...p.inTangents, ...p.outTangents].every((t) => near(t[0], 0) && near(t[1], 0));
  const corners = new Set(p.vertices.map(([x, y]) => `${near(x, x0) ? 'l' : near(x, x1) ? 'r' : '?'}${near(y, y0) ? 't' : near(y, y1) ? 'b' : '?'}`));
  if (sharp && corners.size === 4 && ![...corners].some((c) => c.includes('?')))
    return { shape: 'rect', x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: w, height: h, roundness: 0, path: null };
  // ellipse: vertices on the 4 axis extremes, handles of length KAPPA·radius
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const onAxis = p.vertices.every(([x, y]) => (near(x, cx) && (near(y, y0) || near(y, y1))) || (near(y, cy) && (near(x, x0) || near(x, x1))));
  const handles = p.vertices.every(([x], i) => {
    const t = p.outTangents[i];
    const expect = near(x, cx) ? (w / 2) * KAPPA : (h / 2) * KAPPA;
    return Math.abs(Math.hypot(t[0], t[1]) - expect) <= 0.03 * Math.max(1, expect);
  });
  if (onAxis && handles) return { shape: 'ellipse', x: cx, y: cy, width: w, height: h, roundness: 0, path: null };
  return fallback;
}

/** A Lottie object, JSON text, a Buffer or a file path — .json or .lottie (dotLottie). */
function readInput(input: unknown): J {
  if (Buffer.isBuffer(input)) return readLottieFile(input).json;
  if (typeof input !== 'string') return input;
  const s = input.trimStart();
  return s.startsWith('{') ? JSON.parse(s) : readLottieFile(input).json;
}

/**
 * Converts a Lottie animation (object, JSON text or file path) into layers + compositions.
 * Shape layers → `vector` (paint order converted: in Lottie the paint listed first is in front,
 * here a later paint is on top), solids → vector rect, nulls → `null`, precomps → `comp` layers
 * (with time remap; `flattenPrecomps` inlines them instead), masks, track mattes and simple effects
 * (Gaussian Blur, Drop Shadow, Fill, Tint), parenting kept, keyframes → keyframes by path with
 * per-segment cubicBezier/hold easing, frames → seconds.
 */
export function lottieToLayers(input: unknown, opts: LottieImportOptions = {}): LottieImport {
  const json = readInput(input);
  const c = new Converter(json, opts);
  const width = Number(json.w) || 512;
  const height = Number(json.h) || 512;
  const duration = (c.rootOp - c.rootIp) / c.fr;
  const k = opts.fit ? Math.min(opts.fit.width / width, opts.fit.height / height) : 1;
  const center: [number, number] | null = Array.isArray(opts.center)
    ? opts.center
    : opts.center === true || (opts.fit && opts.center !== false)
      ? [(opts.fit?.width ?? width) / 2, (opts.fit?.height ?? height) / 2]
      : null;
  const ox = center ? center[0] - (k * width) / 2 : 0;
  const oy = center ? center[1] - (k * height) / 2 : 0;
  const rootId = `${c.prefix}root`;
  const needRoot = k !== 1 || ox !== 0 || oy !== 0;

  const out: LayerSpec[] = [];
  c.convertComp(json.layers ?? [], { off: 0, str: 1, win: [c.rootIp, c.rootOp], prefix: `${c.prefix}`, base: c.rootIp, parentId: needRoot ? rootId : undefined }, out);
  if (needRoot) out.unshift(layer.null({ id: rootId, name: 'Lottie', x: ox, y: oy, scale: k, start: 0, duration, size: 40 }));
  return { layers: out, comps: c.comps, warnings: [...c.warnings], duration, width, height, fps: c.fr };
}

/** A whole scene from a Lottie file (same options; `name` defaults to the file's `nm`). */
export function lottieToScene(input: unknown, opts: LottieImportOptions & { name?: string } = {}): { scene: Scene; comps: Comp[]; warnings: string[] } {
  const json = readInput(input);
  const r = lottieToLayers(json, opts);
  return { scene: scene(opts.name ?? String(json.nm ?? 'Lottie'), r.duration, r.layers), comps: r.comps, warnings: r.warnings };
}
