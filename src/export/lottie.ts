/**
 * Motionlabs project → Lottie (bodymovin 5.x JSON) — the inverse of src/node/lottieImport.ts. Pure (no I/O, browser-safe):
 * images are embedded through the optional `embedImage` callback.
 *
 * What maps exactly: vector layers (shapes, paths with morph keys, fills/strokes/gradients, trim, round corners, pucker,
 * twist, zig zag, repeater, groups), shape/null/image layers, precomps (comp layers, components) with time remap,
 * transforms with keyframes and bezier easing (linear, easeIn/Out/InOut, cubicBezier, hold), motion paths (spatial bezier,
 * auto-orient), parenting, masks, track mattes, blend modes, blur/drop shadow/tint effects and the camera (as a null
 * every layer hangs from). What is baked (sampled once per frame — exact on frames, linear in between): expressions,
 * spring easing and values that combine several animated properties. Text becomes a Lottie text layer (the player
 * needs the font; per-letter animators are not exported). Everything else is listed in `warnings`.
 */
import { componentTime, expandComponent, resolveComponent } from '../components/runtime';
import { easingFn } from '../model/easing';
import { baseValue, evaluatedLayer, expressionsFor, keyframesFor, valueAt, type EvalContext } from '../model/interpolate';
import { getPath } from '../model/props';
import { evaluateVector } from '../render/vector';
import { BLEND_MODES, type Asset, type BezierPathData, type Comp, type Easing, type Gradient, type Keyframe, type Layer, type Mask, type PathKey, type Project, type Scene, type VectorItem } from '../model/schema';
import { ellipse as ellipsePath, estimateTextWidth, morphAt, parseColor, pathFromCubics, prepareMorph, rect as rectPath, segments, splitCubic, TEXT_BASELINE_EM, type BezierPath } from '../vector';

/** easings Lottie's cubic tangents can't express (overshoot shapes, continuous speed): baked frame by frame */
const bakedEasing = (k: { easing?: { type: string }; continuous?: boolean }) =>
  k.continuous === true || ['spring', 'back', 'elastic', 'bounce'].includes(k.easing?.type ?? '');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

export interface LottieExportOptions {
  /** export only this scene (index); default: every scene, one after the other */
  scene?: number;
  /** add the project background as a solid at the bottom (default true) */
  background?: boolean;
  /** image asset → data URI, given the size it is drawn at (node: read and downscale the file; browser: fetch it) */
  embedImage?: (asset: Asset, drawn: { width: number; height: number }) => string | null;
  /** not embedded: the image's path relative to the JSON (node copies it there — reduced like embedImage — e.g. "images/logo.png") */
  linkImage?: (asset: Asset, drawn: { width: number; height: number }) => string | null;
  /**
   * font file as a data URI (or URL) for a family/weight; embedded so players draw the right font without it installed.
   * Without it the player needs the font.
   */
  fontFile?: (family: string, weight: number) => string | null;
  /** width of a text line in px (canvas measureText); without it left/right-aligned text is placed approximately */
  measureText?: (text: string, font: { family: string; size: number; weight: number; letterSpacing: number }) => number;
}

export interface LottieExport {
  json: J;
  /** what was approximated, baked or left out (one line each) */
  warnings: string[];
  /** counts for reports */
  stats: { layers: number; precomps: number; baked: number; skipped: number };
}

type Prop = { a: 0; k: number | number[] } | { a: 1; k: J[] };

/** One animatable scalar of a layer (local time). */
interface Track {
  base: number;
  keys?: Keyframe[];
  /** set when the value cannot be expressed as keyframes (expression, spring): sampled per frame */
  baked?: boolean;
  at: (t: number) => number;
}

const BEZIER: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
};
const MATTE_TT = { alpha: 1, alphaInverted: 2, luma: 3, lumaInverted: 4 } as const;
const MASK_MODE = { add: 'a', subtract: 's', intersect: 'i' } as const;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

function rgba(c: string): [number, number, number, number] {
  const p = parseColor(c) ?? { r: 0, g: 0, b: 0, a: 1 };
  return [r4(p.r / 255), r4(p.g / 255), r4(p.b / 255), r4(p.a)];
}

const shapeOf = (p: BezierPathData | BezierPath) => ({
  c: p.closed,
  v: p.vertices.map(([x, y]) => [r4(x), r4(y)]),
  i: p.inTangents.map(([x, y]) => [r4(x), r4(y)]),
  o: p.outTangents.map(([x, y]) => [r4(x), r4(y)]),
});
const shiftPath = (p: BezierPath, dx: number, dy: number): BezierPath => ({ ...p, vertices: p.vertices.map(([x, y]) => [x + dx, y + dy] as [number, number]) });

class Exporter {
  warnings = new Set<string>();
  assets: J[] = [];
  fonts = new Map<string, J>();
  compAssets = new Map<string, string>();
  stats = { layers: 0, precomps: 0, baked: 0, skipped: 0 };
  fps: number;

  constructor(
    public project: Project,
    public opts: LottieExportOptions,
  ) {
    this.fps = project.settings.fps;
  }

  warn(m: string) {
    this.warnings.add(m);
  }

  // ---------- tracks and properties ----------
  track(L: Layer, path: string, ctx: EvalContext, base?: number): Track {
    const keys = keyframesFor(L, path);
    const b = base ?? Number(baseValue(L, path));
    const at = (t: number) => Number(valueAt(L, path, t, ctx));
    if (expressionsFor(L, path).length || keys?.some((k) => bakedEasing(k))) return { base: b, baked: true, at };
    if (keys && keys.length > 1) return { base: b, keys, at };
    if (keys?.length === 1) return { base: Number(keys[0].value), at: () => Number(keys[0].value) };
    return { base: b, at: () => b };
  }

  /** A track that is not stored on the layer: a constant. */
  constTrack(v: number): Track {
    return { base: v, at: () => v };
  }

  /**
   * Lottie property from scalar tracks through `map` (each output dim must be affine in each track when the others are
   * fixed — true for every use here). `deps[d]` lists the tracks output dim d reads; with it, several animated tracks
   * sharing the same key times still map exactly (per-dimension easing). Anything else is baked.
   */
  prop(tracks: Track[], map: (v: number[]) => number[], o: { duration: number; where: string; deps?: number[][]; scalar?: boolean }): Prop {
    const out = (v: number[]) => map(v).map(r4);
    const animated = tracks.map((t, i) => (t.keys || t.baked ? i : -1)).filter((i) => i >= 0);
    if (!animated.length) {
      const v = out(tracks.map((t) => t.base));
      return { a: 0, k: o.scalar ? v[0] : v };
    }
    const exact = !tracks.some((t) => t.baked) && (animated.length === 1 || this.sameTimes(tracks, animated, o.deps));
    if (!exact) return this.bake(tracks, out, o);
    const ref = tracks[animated[0]].keys!;
    const dims = out(tracks.map((t) => t.base)).length;
    const keys: J[] = ref.map((k0, j) => {
      const vals = tracks.map((t) => (t.keys ? Number(t.keys[j].value) : t.base));
      const s = out(vals);
      if (j === ref.length - 1) return { t: r4(k0.time * this.fps), s };
      // easing of each output dim = easing of the (only) animated track it reads
      const ease = Array.from({ length: dims }, (_, d) => {
        const src = animated.length === 1 ? animated[0] : (o.deps![d].find((i) => tracks[i].keys) ?? -1);
        return src >= 0 ? tracks[src].keys![j].easing : ({ type: 'linear' } as Easing);
      });
      return { t: r4(k0.time * this.fps), s, ...this.easingOf(ease) };
    });
    return { a: 1, k: keys };
  }

  sameTimes(tracks: Track[], animated: number[], deps?: number[][]): boolean {
    if (!deps || deps.some((d) => d.filter((i) => animated.includes(i)).length > 1)) return false;
    const ref = tracks[animated[0]].keys!;
    return animated.every((i) => {
      const k = tracks[i].keys!;
      return k.length === ref.length && k.every((x, j) => Math.abs(x.time - ref[j].time) < 1e-6);
    });
  }

  /** o/i (or hold) of one keyframe from per-dimension easings */
  easingOf(ease: Easing[]): J {
    if (ease.some((e) => e.type === 'hold')) return { h: 1 };
    const b = ease.map((e) => (e.type === 'cubicBezier' ? [e.x1, e.y1, e.x2, e.y2] : (BEZIER[e.type] ?? BEZIER.linear)));
    return { o: { x: b.map((x) => r4(x[0])), y: b.map((x) => r4(x[1])) }, i: { x: b.map((x) => r4(x[2])), y: b.map((x) => r4(x[3])) } };
  }

  /** Samples every frame of the layer and drops the keys a straight line already reproduces. */
  bake(tracks: Track[], out: (v: number[]) => number[], o: { duration: number; where: string; scalar?: boolean }): Prop {
    this.stats.baked++;
    this.warn(`${o.where}: assado quadro a quadro (expressão, spring ou valores combinados)`);
    const n = Math.max(1, Math.round(o.duration * this.fps));
    const frames = Array.from({ length: n + 1 }, (_, f) => out(tracks.map((t) => t.at(f / this.fps))));
    const keep = simplify(frames);
    if (keep.length === 1) return { a: 0, k: o.scalar ? frames[0][0] : frames[0] };
    return { a: 1, k: keep.map((f, j) => (j === keep.length - 1 ? { t: f, s: frames[f] } : { t: f, s: frames[f], ...this.easingOf(frames[f].map(() => ({ type: 'linear' }) as Easing)) })) };
  }

  /** Lottie color property (0–1 RGBA) from a color path. */
  colorProp(L: Layer, path: string, ctx: EvalContext, duration: number, where: string): Prop {
    const keys = keyframesFor(L, path);
    const base = String(baseValue(L, path));
    if (expressionsFor(L, path).length || keys?.some((k) => bakedEasing(k))) {
      this.stats.baked++;
      this.warn(`${where} · ${path}: assado quadro a quadro (expressão ou spring)`);
      return this.bakeColor(L, path, ctx, duration);
    }
    if (!keys || keys.length < 2) return { a: 0, k: rgba(keys?.length ? String(keys[0].value) : base) };
    return {
      a: 1,
      k: keys.map((k, j) => ({ t: r4(k.time * this.fps), s: rgba(String(k.value)), ...(j < keys.length - 1 ? this.easingOf([k.easing, k.easing, k.easing, k.easing]) : {}) })),
    };
  }

  bakeColor(L: Layer, path: string, ctx: EvalContext, duration: number): Prop {
    const n = Math.max(1, Math.round(duration * this.fps));
    const frames = Array.from({ length: n + 1 }, (_, f) => rgba(String(valueAt(L, path, f / this.fps, ctx))));
    const keep = simplify(frames);
    if (keep.length === 1) return { a: 0, k: frames[0] };
    return { a: 1, k: keep.map((f, j) => ({ t: f, s: frames[f], ...(j < keep.length - 1 ? this.easingOf([{ type: 'linear' }]) : {}) })) };
  }

  /** shorthand: one scalar path, optionally mapped (affine) */
  scalar(L: Layer, path: string, ctx: EvalContext, duration: number, where: string, f: (x: number) => number = (x) => x, base?: number): Prop {
    return this.prop([this.track(L, path, ctx, base)], (v) => [f(v[0])], { duration, where: `${where} · ${path}`, scalar: true });
  }

  // ---------- containers ----------
  /** Layers of a scene or composition, Lottie order (top first). `offset` = seconds of the container's time 0 in the timeline. */
  layers(container: { layers: Layer[]; duration: number }, offset: number, scene: Scene, until: number): J[] {
    const ctx: EvalContext = { scene };
    const list = container.layers;
    const ind = new Map<string, number>();
    list.forEach((l, i) => ind.set(l.id, i + 1));
    let next = list.length + 1;
    const shims = new Map<string, number>();
    const camera = this.camera(list, ctx, offset, until, () => next++);
    // layers that are parents and have an anchor offset get a null that undoes it for their children
    const parents = new Set(list.map((l) => l.parent).filter((p): p is string => !!p));
    const out: J[] = [];
    // parent references are resolved at the end: a parent may be converted after its children (and get a shim)
    const owners: { json: J; L: Layer }[] = [];
    for (const L of [...list].reverse()) {
      const where = `camada "${L.name}"`;
      if (L.parent && !ind.has(L.parent)) this.warn(`${where}: pai ${L.parent} não está na mesma cena — ignorado`);
      if (L.parent && (L.lag ?? 0) > 0) this.warn(`${where}: lag do pai não é exportado para Lottie; use vídeo para preservar o atraso`);
      const conv = this.layer(L, ind.get(L.id)!, offset, until, ctx, where);
      if (!conv) continue;
      const { json, shift } = conv;
      if (L.matte) {
        const src = list.find((x) => x.id === L.matte!.layer);
        const dup = src && this.layer({ ...src, visible: true, matte: null } as Layer, next++, offset, until, ctx, `matte de "${L.name}"`);
        if (dup) {
          // Lottie: the matte is the layer right above, flagged td (it is not drawn itself)
          dup.json.td = 1;
          delete dup.json.hd;
          json.tt = MATTE_TT[L.matte.mode];
          out.push(dup.json);
          owners.push({ json: dup.json, L: src });
        } else this.warn(`${where}: fonte do matte não exportável — matte ignorado`);
      }
      out.push(json);
      owners.push({ json, L });
      if (parents.has(L.id) && shift) {
        const shimInd = next++;
        shims.set(L.id, shimInd);
        out.push({ ddd: 0, ind: shimInd, ty: 3, nm: `${L.name} · âncora`, parent: json.ind, sr: 1, ks: { o: { a: 0, k: 0 }, r: { a: 0, k: 0 }, p: shift, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, ip: json.ip, op: json.op, st: json.st, bm: 0 });
      }
    }
    for (const { json, L } of owners) {
      const p = L.parent && ind.has(L.parent) && list.find((x) => x.id === L.parent)?.type !== 'camera' ? (shims.get(L.parent) ?? ind.get(L.parent)) : undefined;
      // layers without a parent follow the camera rig of their parallax (0 = fixed on screen)
      const parent = p ?? camera?.indFor(L.parallax ?? 1);
      if (parent !== undefined) json.parent = parent;
    }
    if (camera) out.push(...camera.layers);
    return out;
  }

  /**
   * The scene camera as nulls the layers hang from, one per parallax value p (as cameraView):
   * T(center)·R(−roll·p)·S(zoom^p)·T(−(center + (position − center)·p)).
   */
  camera(list: Layer[], ctx: EvalContext, offset: number, until: number, alloc: () => number): { indFor: (p: number) => number | undefined; layers: J[] } | null {
    const cams = list.filter((l) => l.type === 'camera' && l.visible);
    if (!cams.length) return null;
    if (cams.length > 1) this.warn('mais de uma câmera na cena: exportada só a primeira');
    const cam = cams[0] as Extract<Layer, { type: 'camera' }>;
    if (cam.props.mode === '3d') this.warn('câmera 3D: órbita, dolly e campo de visão não são exportados para Lottie; use vídeo para preservar a perspectiva');
    const d = cam.duration;
    const where = `câmera "${cam.name}"`;
    if (cam.motionPath?.points.length) this.warn(`${where}: trajetória curva da câmera ignorada (usado x/y)`);
    if (cam.start > 1e-6 || cam.start + cam.duration < until - offset - 1e-6) this.warn(`${where}: não cobre a cena inteira — fora dela a câmera fica parada no 1º/último valor`);
    const t = (p: string) => this.track(cam, p, ctx);
    // camera keys are in camera-layer time: st shifts them; the null itself lives for the whole container
    const st = (offset + cam.start) * this.fps;
    const { centerX: cx, centerY: cy } = cam.props;
    const layers: J[] = [];
    const rigs = new Map<number, number>();
    const indFor = (p: number): number | undefined => {
      if (p === 0) return undefined;
      const known = rigs.get(p);
      if (known !== undefined) return known;
      const ind = alloc();
      rigs.set(p, ind);
      const zoom = t('scale');
      layers.push({
        ddd: 0, ind, ty: 3, nm: p === 1 ? 'câmera' : `câmera · parallax ${p}`, sr: 1, ao: 0, bm: 0,
        ks: {
          o: { a: 0, k: 0 },
          p: { a: 0, k: [cx, cy, 0] },
          a: this.prop([t('x'), t('y')], (v) => [cx + (v[0] - cx) * p, cy + (v[1] - cy) * p, 0], { duration: d, where, deps: [[0], [1], []] }),
          // zoom^p is not affine in the zoom: keyframes only when p = 1
          s: this.prop([p === 1 ? zoom : { ...zoom, baked: !!(zoom.keys || zoom.baked) }], (v) => {
            const z = Math.pow(Math.max(1e-4, v[0]), p) * 100;
            return [z, z, 100];
          }, { duration: d, where: `${where} (parallax ${p})` }),
          r: this.prop([t('rotation')], (v) => [-v[0] * p], { duration: d, where, scalar: true }),
        },
        ip: 0, op: Math.round(until * this.fps) + 1, st,
      });
      return ind;
    };
    return { indFor, layers };
  }

  // ---------- one layer ----------
  layer(L: Layer, ind: number, offset: number, until: number, ctx: EvalContext, where: string): { json: J; shift: Prop | null } | null {
    const fps = this.fps;
    const st = (offset + L.start) * fps;
    const op = Math.min((offset + L.start + L.duration) * fps, until * fps);
    if (op - st <= 1e-6) return null;
    const d = L.duration;
    if (L.type === 'camera') return null; // exported once per container as the camera null
    // extra factors on the transform: drawn size / natural size (precomps), color alpha that Lottie cannot hold (text)
    const box = { kx: 1, ky: 1, ko: 1 };
    const base: J = { ddd: 0, ind, nm: L.name, sr: 1, ao: 0, ip: r4(st), op: r4(op), st: r4(st), bm: 0 };
    if (!L.visible) base.hd = true;
    if (L.blendMode && L.blendMode !== 'normal') base.bm = Math.max(0, BLEND_MODES.indexOf(L.blendMode));
    if (L.motionBlur) this.warn(`${where}: motion blur não existe no Lottie — ignorado`);

    let json: J;
    let shift: { x: Track; y: Track } | null = null;
    // anchor (normalized) × box size, for layers whose content box is anchored
    const anchored = (w: Track, h: Track) => ({
      x: this.mulTrack(this.track(L, 'anchorX', ctx), w),
      y: this.mulTrack(this.track(L, 'anchorY', ctx), h),
    });
    switch (L.type) {
      case 'vector':
        json = { ...base, ty: 4, shapes: this.items(L.props.items, 'props.items', L, ctx, d, where) };
        break;
      case 'null':
        json = { ...base, ty: 3 };
        break;
      case 'shape': {
        const w = this.track(L, 'props.width', ctx);
        const h = this.track(L, 'props.height', ctx);
        shift = anchored(w, h);
        json = { ...base, ty: 4, shapes: [this.shapeLayerContent(L, ctx, d, where)] };
        break;
      }
      case 'image': {
        const asset = this.project.assets.find((a) => a.id === L.props.assetId);
        if (!asset) {
          this.warn(`${where}: imagem sem asset — ignorada`);
          this.stats.skipped++;
          return null;
        }
        const id = this.imageAsset(asset, L.props.width, L.props.height, where);
        shift = anchored(this.constTrack(L.props.width), this.constTrack(L.props.height));
        json = { ...base, ty: 2, refId: id };
        if (keyframesFor(L, 'props.width') || keyframesFor(L, 'props.height')) this.warn(`${where}: tamanho de imagem animado — use scale (exportado o tamanho inicial)`);
        break;
      }
      case 'comp':
      case 'component': {
        const r = this.precomp(L, ctx, where);
        if (!r) {
          this.stats.skipped++;
          return null;
        }
        shift = anchored(this.constTrack(L.props.width), this.constTrack(L.props.height));
        json = { ...base, ty: 0, refId: r.id, w: r.width, h: r.height, ...r.time };
        box.kx = L.props.width / r.width;
        box.ky = L.props.height / r.height;
        if (keyframesFor(L, 'props.width') || keyframesFor(L, 'props.height')) this.warn(`${where}: tamanho de precomp animado — exportado o tamanho inicial`);
        break;
      }
      case 'text': {
        const t = this.text(L, ctx, where);
        shift = t.shift;
        json = { ...base, ty: 5, t: t.doc };
        box.ko = alphaOf(L.props.color);
        break;
      }
      default: {
        const kind = ({ procedural: 'procedural', video: 'vídeo', cursor: 'cursor', model: 'modelo 3D' } as Record<string, string>)[L.type] ?? L.type;
        this.warn(`${where}: camada de ${kind} não existe no Lottie — virou um null (filhos continuam funcionando)`);
        this.stats.skipped++;
        json = { ...base, ty: 3 };
      }
    }
    this.stats.layers++;
    const shiftProp = shift ? this.prop([shift.x, shift.y], (v) => [v[0], v[1], 0], { duration: d, where: `${where} · âncora`, deps: [[0], [1], []] }) : null;
    json.ks = this.transform(L, ctx, d, where, shiftProp, box);
    if (L.motionPath?.points.length && L.motionPath.autoOrient) json.ao = 1;
    if (L.masks?.some((m) => !m.hidden)) {
      if (shift && (shift.x.keys || shift.y.keys || shift.x.baked || shift.y.baked)) this.warn(`${where}: máscara com âncora animada — a máscara usa a âncora inicial`);
      json.masksProperties = this.masks(L, ctx, d, where, shift ? [shift.x.base, shift.y.base] : [0, 0]);
      json.hasMask = true;
    }
    const ef = this.effects(L, ctx, d, where);
    if (ef.length) json.ef = ef;
    return { json, shift: shiftProp };
  }

  /** product of two tracks (anchor × size); exact when at most one is animated */
  mulTrack(a: Track, b: Track): Track {
    const at = (t: number) => a.at(t) * b.at(t);
    if ((a.keys || a.baked) && (b.keys || b.baked)) return { base: a.base * b.base, baked: true, at };
    if (a.keys) return { base: a.base * b.base, keys: a.keys.map((k) => ({ ...k, value: Number(k.value) * b.base })), at };
    if (b.keys) return { base: a.base * b.base, keys: b.keys.map((k) => ({ ...k, value: Number(k.value) * a.base })), at };
    return { base: a.base * b.base, baked: a.baked || b.baked, at };
  }

  transform(L: Layer, ctx: EvalContext, d: number, where: string, shift: Prop | null, k: { kx: number; ky: number; ko: number }): J {
    const t = (p: string) => this.track(L, p, ctx);
    const ks: J = {};
    ks.o = this.prop([t('opacity')], (v) => [Math.max(0, Math.min(100, v[0] * 100 * k.ko))], { duration: d, where: `${where} · opacidade`, scalar: true });
    ks.r = this.prop([t('rotation')], (v) => [v[0]], { duration: d, where: `${where} · rotação`, scalar: true });
    ks.s = this.prop([t('scale'), t('scaleX'), t('scaleY')], (v) => [v[0] * v[1] * 100 * k.kx, v[0] * v[2] * 100 * k.ky, 100], {
      duration: d, where: `${where} · escala`, deps: [[0, 1], [0, 2], []],
    });
    ks.a = shift ?? { a: 0, k: [0, 0, 0] };
    const mp = L.motionPath;
    const xExpr = expressionsFor(L, 'x').length || expressionsFor(L, 'y').length;
    if (mp && mp.points.length > 1 && !xExpr && !mp.points.some((p) => bakedEasing(p))) {
      // spatial bezier keyframes: AE moves along the curve at a speed set by the temporal easing — same as ours
      ks.p = {
        a: 1,
        k: mp.points.map((p, i) => {
          const nx = mp.points[i + 1];
          const s = [r4(p.x), r4(p.y), 0];
          if (!nx) return { t: r4(p.time * this.fps), s };
          return { t: r4(p.time * this.fps), s, to: [r4(p.outX), r4(p.outY), 0], ti: [r4(nx.inX), r4(nx.inY), 0], ...this.easingOf([p.easing ?? { type: 'easeInOut' }]) };
        }),
      };
    } else if (mp && mp.points.length) {
      const px = this.track(L, 'x', ctx);
      const py = this.track(L, 'y', ctx);
      ks.p = this.prop([{ ...px, baked: true }, { ...py, baked: true }], (v) => [v[0], v[1], 0], { duration: d, where: `${where} · trajetória` });
    } else {
      const x = this.prop([t('x')], (v) => [v[0]], { duration: d, where: `${where} · x`, scalar: true });
      const y = this.prop([t('y')], (v) => [v[0]], { duration: d, where: `${where} · y`, scalar: true });
      ks.p = x.a || y.a ? { s: true, x, y } : { a: 0, k: [x.k as number, y.k as number, 0] };
    }
    return ks;
  }

  // ---------- content ----------
  shapeLayerContent(L: Extract<Layer, { type: 'shape' }>, ctx: EvalContext, d: number, where: string): J {
    const t = (p: string) => this.track(L, p, ctx);
    const w = t('props.width');
    const h = t('props.height');
    const p = L.props;
    const size = this.prop([w, h], (v) => [v[0], v[1]], { duration: d, where: `${where} · tamanho`, deps: [[0], [1]] });
    const center = this.prop([w, h], (v) => [v[0] / 2, v[1] / 2], { duration: d, where: `${where} · tamanho`, deps: [[0], [1]] });
    const geom = p.shape === 'ellipse' ? { ty: 'el', nm: 'elipse', p: center, s: size, d: 1 } : { ty: 'rc', nm: 'retângulo', p: center, s: size, r: this.scalar(L, 'props.cornerRadius', ctx, d, where), d: 1 };
    const items: J[] = [geom];
    // ours: fill, then stroke on top → Lottie lists the top paint first
    if (p.strokeWidth > 0 || keyframesFor(L, 'props.strokeWidth'))
      items.push({ ty: 'st', nm: 'contorno', c: this.colorProp(L, 'props.strokeColor', ctx, d, where), o: { a: 0, k: 100 }, w: this.scalar(L, 'props.strokeWidth', ctx, d, where), lc: 2, lj: 2, ml: 4 });
    items.push({ ty: 'fl', nm: 'preenchimento', c: this.colorProp(L, 'props.color', ctx, d, where), o: { a: 0, k: alphaOf(p.color) * 100 }, r: 1 });
    items.push(identityTr());
    return { ty: 'gr', nm: p.shape, it: items, np: items.length - 1 };
  }

  /** Vector items → Lottie shapes (paint order and repeater scope converted, see convertList). */
  items(items: VectorItem[], base: string, L: Layer, ctx: EvalContext, d: number, where: string): J[] {
    const r = findLastIndex(items, (it) => it.type === 'repeater' && !it.hidden);
    if (r >= 0) {
      const before = items.slice(0, r);
      const after = items.slice(r + 1);
      if (after.some((it) => it.type === 'fill' || it.type === 'stroke') && before.some((it) => !['fill', 'stroke'].includes(it.type)))
        this.warn(`${where}: pintura depois de um repeater também pinta as cópias aqui; no Lottie só pinta o que vem depois`);
      const inner = [...this.items(before, base, L, ctx, d, where), this.item(items[r], base, L, ctx, d, where), identityTr()].filter(Boolean);
      return [...this.segment(after, base, L, ctx, d, where), { ty: 'gr', nm: `${items[r].name} · cópias`, it: inner, np: inner.length - 1 }];
    }
    return this.segment(items, base, L, ctx, d, where);
  }

  /**
   * One repeater-free run. Ours: a paint paints every path before it and a later paint is on top. Lottie: a paint paints
   * the paths above it and items listed first are on top. Paints after all geometry → just reverse the paints;
   * interleaved → one sub-group per paint with the geometry it paints.
   */
  segment(seg: VectorItem[], base: string, L: Layer, ctx: EvalContext, d: number, where: string): J[] {
    const isPaint = (it: VectorItem) => it.type === 'fill' || it.type === 'stroke';
    // operators Lottie players lack (twist, our vertex wiggle): bake the geometry up to the last one into paths
    const k = findLastIndex(seg, (it) => (it.type === 'twist' || it.type === 'wiggle') && !it.hidden);
    if (k >= 0) {
      if (seg.slice(0, k).some(isPaint)) this.warn(`${where}: ${seg[k].type} depois de uma pintura — exportado sem o efeito (o Lottie não tem ${seg[k].type})`);
      else return this.segment([this.bakeGeometry(seg.slice(0, k + 1), base, L, ctx, d, `${where} › ${seg[k].name}`), ...seg.slice(k + 1)], base, L, ctx, d, where);
    }
    const conv = (it: VectorItem) => this.item(it, base, L, ctx, d, where);
    const paints = seg.map((it, i) => (isPaint(it) ? i : -1)).filter((i) => i >= 0);
    if (!paints.length) return seg.map(conv).filter(Boolean);
    const lastGeom = findLastIndex(seg, (it) => !isPaint(it));
    if (lastGeom < paints[0]) return [...seg.filter((it) => !isPaint(it)).map(conv), ...seg.filter(isPaint).reverse().map(conv)].filter(Boolean);
    const groups = [...paints].reverse().map((pi) => {
      const it = [...seg.slice(0, pi).filter((x) => !isPaint(x)).map(conv), conv(seg[pi]), identityTr()].filter(Boolean);
      return { ty: 'gr', nm: `${seg[pi].name} · grupo`, it, np: it.length - 1 };
    });
    const tail = seg.slice(paints[paints.length - 1] + 1).filter((x) => !isPaint(x)).map(conv);
    return [...groups, ...tail].filter(Boolean);
  }

  /** The paths a run of geometry + operators produces, sampled every frame → a path item (geometry only). */
  bakeGeometry(run: VectorItem[], base: string, L: Layer, ctx: EvalContext, d: number, where: string): VectorItem {
    this.stats.baked++;
    this.warn(`${where}: operador sem equivalente no Lottie — geometria assada quadro a quadro`);
    const names = new Set(run.map((it) => it.name));
    const n = Math.max(1, Math.round(d * this.fps));
    const frames = equalize(
      Array.from({ length: n + 1 }, (_, f) => {
        const t = f / this.fps;
        const items = (getPath(evaluatedLayer(L, t, ctx), base) as VectorItem[] | undefined) ?? run;
        const paths = evaluateVector(items.filter((it) => names.has(it.name)), t).paths;
        return paths.length ? paths : [{ vertices: [[0, 0]], inTangents: [[0, 0]], outTangents: [[0, 0]], closed: false } as BezierPath];
      }),
    );
    const json = frames[0].map((_, i) => ({
      ty: 'sh', nm: `${run[run.length - 1].name} ${i + 1}`,
      ks: { a: 1, k: frames.map((fr, j) => ({ t: j, s: [shapeOf(fr[i])], ...(j < frames.length - 1 ? this.easingOf([{ type: 'linear' }]) : {}) })) },
    }));
    return { type: '__baked', name: run[run.length - 1].name, json } as unknown as VectorItem;
  }

  item(it: VectorItem, base: string, L: Layer, ctx: EvalContext, d: number, where: string): J | null {
    if ((it as { type: string }).type === '__baked') {
      const sh = (it as unknown as { json: J[] }).json;
      return sh.length === 1 ? sh[0] : { ty: 'gr', nm: it.name, it: [...sh, identityTr()], np: sh.length };
    }
    const path = `${base}.${it.name}`;
    const w = `${where} › ${it.name}`;
    const t = (f: string) => this.track(L, `${path}.${f}`, ctx);
    const s = (f: string, fn: (x: number) => number = (x) => x) => this.scalar(L, `${path}.${f}`, ctx, d, w, fn);
    const xy = (fx: string, fy: string) => this.prop([t(fx), t(fy)], (v) => [v[0], v[1]], { duration: d, where: w, deps: [[0], [1]] });
    const hd = it.hidden ? { hd: true } : {};
    switch (it.type) {
      case 'group': {
        const inner = [...this.items(it.items, `${path}.items`, L, ctx, d, w), { ty: 'tr', nm: 'Transform', p: xy('x', 'y'), a: xy('anchorX', 'anchorY'),
          s: this.prop([t('scale'), t('scaleX'), t('scaleY')], (v) => [v[0] * v[1] * 100, v[0] * v[2] * 100], { duration: d, where: w, deps: [[0, 1], [0, 2]] }),
          r: s('rotation'), o: s('opacity', (x) => Math.max(0, Math.min(100, x * 100))), sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } }];
        return { ty: 'gr', nm: it.name, it: inner, np: inner.length - 1, ...hd };
      }
      case 'rect':
        return { ty: 'rc', nm: it.name, p: xy('x', 'y'), s: xy('width', 'height'), r: s('roundness'), d: 1, ...hd };
      case 'ellipse':
        return { ty: 'el', nm: it.name, p: xy('x', 'y'), s: xy('width', 'height'), d: 1, ...hd };
      case 'polystar':
        return {
          ty: 'sr', nm: it.name, sy: it.star ? 1 : 2, d: 1, p: xy('x', 'y'), pt: s('points'), r: s('rotation'), or: s('outerRadius'), os: s('outerRoundness'),
          ...(it.star ? { ir: s('innerRadius'), is: s('innerRoundness') } : {}), ...hd,
        };
      case 'path':
        return this.pathItem(it, w, d, hd);
      case 'fill':
      case 'stroke':
        return this.paint(it, path, L, ctx, d, w, hd);
      case 'trim':
        return { ty: 'tm', nm: it.name, s: s('start'), e: s('end'), o: s('offset'), m: it.mode === 'individual' ? 2 : 1, ...hd };
      case 'roundCorners':
        return { ty: 'rd', nm: it.name, r: s('radius'), ...hd };
      case 'puckerBloat':
        return { ty: 'pb', nm: it.name, a: s('amount'), ...hd };
      case 'twist':
        // only reached when the twist cannot be baked (a paint before it): lottie-web ignores 'tw'
        return { ty: 'tw', nm: it.name, a: s('angle'), c: xy('cx', 'cy'), ...hd };
      case 'zigZag':
        return { ty: 'zz', nm: it.name, s: s('size'), r: s('ridges'), pt: { a: 0, k: it.smooth ? 2 : 1 }, ...hd };
      case 'repeater': {
        // lottie-web: m 1 = original on top, opacity so → eo (our "below"); m 2 = last copy on top, ramp reversed
        const above = it.composite === 'above';
        return {
          ty: 'rp', nm: it.name, c: s('copies'), o: s('offset'), m: above ? 2 : 1, ...hd,
          tr: { ty: 'tr', p: xy('x', 'y'), a: xy('anchorX', 'anchorY'), s: this.prop([t('scale')], (v) => [v[0] * 100, v[0] * 100], { duration: d, where: w }), r: s('rotation'),
            so: s(above ? 'endOpacity' : 'startOpacity', (x) => x * 100), eo: s(above ? 'startOpacity' : 'endOpacity', (x) => x * 100) },
        };
      }
      case 'wiggle':
        return null; // baked with the geometry before it (see segment), or dropped with a warning
    }
  }

  pathItem(it: Extract<VectorItem, { type: 'path' }>, where: string, d: number, hd: J): J | null {
    const keys = it.keys?.length ? [...it.keys].sort((a, b) => a.time - b.time) : null;
    const count = Math.max(it.paths.length, ...(keys ?? []).map((k) => k.paths.length));
    if (!count) return null;
    const shapes: Prop[] = [];
    if (!keys || keys.length < 2) {
      const src = keys?.[0]?.paths ?? it.paths;
      for (const p of src) shapes.push({ a: 0, k: shapeOf(p) as never });
    } else {
      const sameCounts = keys.every((k) => k.paths.length === keys[0].paths.length && k.paths.every((p, i) => p.vertices.length === keys[0].paths[i].vertices.length));
      const spring = keys.some((k) => bakedEasing(k));
      if (sameCounts && !spring && (it.morph === 'index' || keys.length >= 2)) {
        if (it.morph !== 'index') this.warn(`${where}: morph "auto" (por comprimento) exportado como vértice-a-vértice (o Lottie só faz assim)`);
        for (let i = 0; i < keys[0].paths.length; i++)
          shapes.push({ a: 1, k: keys.map((k, j) => ({ t: r4(k.time * this.fps), s: [shapeOf(k.paths[i])], ...(j < keys.length - 1 ? this.easingOf([k.easing ?? { type: 'easeInOut' }]) : {}) })) });
      } else {
        // different vertex counts (or spring): sample our morph every frame — consecutive frames share the structure
        this.stats.baked++;
        this.warn(`${where}: morph com números de vértices diferentes — assado quadro a quadro`);
        const n = Math.max(1, Math.round(d * this.fps));
        const frames = equalize(Array.from({ length: n + 1 }, (_, f) => morphFrame(keys, it.morph, f / this.fps)));
        for (let i = 0; i < frames[0].length; i++)
          shapes.push({ a: 1, k: frames.map((f, j) => ({ t: j, s: [shapeOf(f[i])], ...(j < frames.length - 1 ? this.easingOf([{ type: 'linear' }]) : {}) })) });
      }
    }
    const sh = shapes.map((ks, i) => ({ ty: 'sh', nm: shapes.length > 1 ? `${it.name} ${i + 1}` : it.name, ks, ...hd }));
    return sh.length === 1 ? sh[0] : { ty: 'gr', nm: it.name, it: [...sh, identityTr()], np: sh.length, ...hd };
  }

  paint(it: Extract<VectorItem, { type: 'fill' | 'stroke' }>, path: string, L: Layer, ctx: EvalContext, d: number, where: string, hd: J): J {
    const s = (f: string, fn: (x: number) => number = (x) => x) => this.scalar(L, `${path}.${f}`, ctx, d, where, fn);
    const alpha = alphaOf(it.color);
    const o = this.scalar(L, `${path}.opacity`, ctx, d, where, (x) => x * 100 * (it.gradient ? 1 : alpha));
    const stroke = it.type === 'stroke'
      ? {
          w: s('width'), lc: { butt: 1, round: 2, square: 3 }[it.cap ?? 'round'], lj: { miter: 1, round: 2, bevel: 3 }[it.join ?? 'round'], ml: it.miterLimit ?? 4,
          ...(it.dash?.some((x) => x > 0)
            ? { d: [...it.dash.map((x, i) => ({ n: i % 2 ? 'g' : 'd', nm: i % 2 ? 'gap' : 'dash', v: { a: 0, k: x } })), { n: 'o', nm: 'offset', v: { a: 0, k: it.dashOffset ?? 0 } }] }
            : {}),
        }
      : { r: it.rule === 'evenodd' ? 2 : 1 };
    if (it.gradient) return { ty: it.type === 'stroke' ? 'gs' : 'gf', nm: it.name, o, ...this.gradient(it.gradient, `${path}.gradient`, L, ctx, d, where), ...stroke, ...hd };
    if (alpha < 1 && keyframesFor(L, `${path}.color`)) this.warn(`${where}: cor animada com transparência — a transparência usa a cor base`);
    return { ty: it.type === 'stroke' ? 'st' : 'fl', nm: it.name, c: this.colorProp(L, `${path}.color`, ctx, d, where), o, ...stroke, ...hd };
  }

  gradient(g: Gradient, path: string, L: Layer, ctx: EvalContext, d: number, where: string): J {
    if (g.transform) this.warn(`${where}: matriz do gradiente (elíptico/inclinado) não existe no Lottie — ignorada`);
    if (keyframesFor(L, `${path}.r`)) this.warn(`${where}: raio de gradiente radial animado — usado o inicial`);
    const t = (f: string) => this.track(L, `${path}.${f}`, ctx);
    const colors = g.stops.flatMap((st) => [r4(st.offset), ...rgba(st.color).slice(0, 3)]);
    const alphas = g.stops.some((st) => rgba(st.color)[3] < 1) ? g.stops.flatMap((st) => [r4(st.offset), rgba(st.color)[3]]) : [];
    const radial = g.kind === 'radial';
    return {
      t: radial ? 2 : 1,
      s: this.prop([t('x1'), t('y1')], (v) => [v[0], v[1]], { duration: d, where, deps: [[0], [1]] }),
      e: radial ? this.prop([t('x1'), t('y1')], (v) => [v[0] + g.r, v[1]], { duration: d, where, deps: [[0], [1]] }) : this.prop([t('x2'), t('y2')], (v) => [v[0], v[1]], { duration: d, where, deps: [[0], [1]] }),
      g: { p: g.stops.length, k: { a: 0, k: [...colors, ...alphas] } },
      ...(radial ? { h: { a: 0, k: 0 }, a: { a: 0, k: 0 } } : {}),
    };
  }

  // ---------- text ----------
  text(L: Extract<Layer, { type: 'text' }>, ctx: EvalContext, where: string): { doc: J; shift: { x: Track; y: Track } } {
    const p = L.props;
    if (p.animator) this.warn(`${where}: animação por letra/palavra não exportada (o texto aparece inteiro)`);
    if (p.onPath) this.warn(`${where}: texto no caminho não exportado (vira texto reto)`);
    for (const k of Object.keys(L.keyframes)) if (k.startsWith('props.') && k !== 'props.color') this.warn(`${where}: ${k} animado no texto — exportado o valor inicial`);
    if (keyframesFor(L, 'props.color')) this.warn(`${where}: cor de texto animada — exportada a cor inicial`);
    const weightName = p.fontWeight >= 800 ? 'Black' : p.fontWeight >= 700 ? 'Bold' : p.fontWeight >= 600 ? 'SemiBold' : p.fontWeight >= 500 ? 'Medium' : p.fontWeight <= 300 ? 'Light' : 'Regular';
    const fName = `${p.fontFamily.replace(/\s+/g, '')}-${weightName}`;
    if (!this.fonts.has(fName)) {
      const file = this.opts.fontFile?.(p.fontFamily, p.fontWeight) ?? null;
      if (!file) this.warn(`fonte ${p.fontFamily} ${p.fontWeight}: não embutida — o player precisa tê-la instalada/carregada (ou converta o texto em formas no After Effects)`);
      // lottie-web declares one @font-face per family, unquoted and without weight: each embedded weight gets its own
      // family name, a plain CSS identifier ("InterBold")
      // not embedded: a sans-serif fallback, or players fall back to a serif font when the family is missing
      this.fonts.set(fName, file
        ? { fName, fFamily: `${p.fontFamily.replace(/[^A-Za-z]/g, '') || 'Font'}${weightName}`, fStyle: weightName, fWeight: String(p.fontWeight), ascent: 75, origin: 3, fOrigin: 'p', fPath: file }
        : { fName, fFamily: `${p.fontFamily}, sans-serif`, fStyle: weightName, fWeight: String(p.fontWeight), ascent: 75 });
    }
    const lines = p.content.split('\n');
    const lh = p.fontSize * p.lineHeight;
    const font = { family: p.fontFamily, size: p.fontSize, weight: p.fontWeight, letterSpacing: p.letterSpacing };
    const measure = this.opts.measureText;
    if (!measure && p.align !== 'center') this.warn(`${where}: texto alinhado à ${p.align === 'left' ? 'esquerda' : 'direita'} posicionado por estimativa da largura (sem medir a fonte)`);
    const W = measure ? Math.max(1, ...lines.map((l) => measure(l, font))) : estimateTextWidth(lines, p.fontSize);
    const H = lines.length * lh;
    // ours: line i is drawn with its middle at box.y + (i + ½)·lh; Lottie: baseline of line 0 at y = 0 (≈ middle + 0.3 em)
    const alignX = p.align === 'center' ? 0.5 : p.align === 'left' ? 0 : 1;
    const ax = Number(baseValue(L, 'anchorX'));
    const ay = Number(baseValue(L, 'anchorY'));
    const dx = (alignX - ax) * W;
    const dy = -ay * H + lh / 2 + TEXT_BASELINE_EM * p.fontSize;
    if (keyframesFor(L, 'anchorX') || keyframesFor(L, 'anchorY')) this.warn(`${where}: âncora de texto animada — usada a inicial`);
    const color = rgba(p.color);
    const doc = {
      d: { k: [{ s: { s: p.fontSize, f: fName, t: lines.join('\r'), j: { left: 0, right: 1, center: 2 }[p.align], tr: r4((p.letterSpacing / p.fontSize) * 1000), lh: r4(lh), ls: 0, fc: color.slice(0, 3) }, t: 0 }] },
      p: {}, m: { g: 1, a: { a: 0, k: [0, 0] } }, a: [],
    };
    // Lottie anchor = −(where our line-0 alignment point sits), so T(p)·R·S·T(−a) lands it like ours
    return { doc, shift: { x: this.constTrack(-dx), y: this.constTrack(-dy) } };
  }

  // ---------- images and precomps ----------
  imageAsset(asset: Asset, w: number, h: number, where: string): string {
    const id = `image_${asset.id}`;
    if (!this.assets.some((a) => a.id === id)) {
      const data = this.opts.embedImage?.(asset, { width: w, height: h }) ?? null;
      const link = data ? null : (this.opts.linkImage?.(asset, { width: w, height: h }) ?? null);
      if (!data && !link) this.warn(`imagem ${asset.originalName}: referenciada como images/${asset.originalName} — copie o arquivo para a pasta images/ ao lado do JSON`);
      const rel = link ?? `images/${asset.originalName}`;
      const cut = rel.lastIndexOf('/') + 1;
      this.assets.push(data ? { id, w, h, u: '', p: data, e: 1 } : { id, w, h, u: rel.slice(0, cut), p: rel.slice(cut), e: 0 });
    } else {
      const a = this.assets.find((x) => x.id === id);
      if (a.w !== w || a.h !== h) this.warn(`${where}: a mesma imagem em tamanhos diferentes — o Lottie usa um tamanho por imagem (${a.w}×${a.h})`);
    }
    return id;
  }

  precomp(L: Extract<Layer, { type: 'comp' | 'component' }>, ctx: EvalContext, where: string): { id: string; width: number; height: number; time: J } | null {
    let comp: Comp;
    let timeOf: (t: number) => number;
    let plain = false;
    if (L.type === 'component') {
      const mod = resolveComponent(this.project, L.props.ref);
      if (!mod) {
        this.warn(`${where}: componente desconhecido ${L.props.ref} — ignorado`);
        return null;
      }
      try {
        comp = expandComponent(mod, L.props.ref, L.props.params, { duration: L.duration });
      } catch (e) {
        this.warn(`${where}: ${(e as Error).message} — ignorado`);
        return null;
      }
      comp = { ...comp, id: `component_${L.id}` };
      timeOf = (t) => Math.max(0, Math.min(componentTime(mod, L.duration, t), comp.duration - 1 / this.fps));
      plain = Math.abs(L.duration - mod.duration) < 1e-6;
    } else {
      const c = this.project.comps.find((x) => x.id === L.props.compId);
      if (!c) {
        this.warn(`${where}: composição ${L.props.compId} não encontrada — ignorada`);
        return null;
      }
      comp = c;
      const D = c.duration;
      const remapped = !!keyframesFor(L, 'props.time') || expressionsFor(L, 'props.time').length > 0;
      const wrap = (ct: number) => (L.props.loop ? ((ct % D) + D) % D : Math.min(Math.max(0, ct), D - 1 / this.fps));
      timeOf = (t) => wrap(remapped ? Number(valueAt(L, 'props.time', t, ctx)) : t * L.props.speed);
      if (remapped) {
        const keys = keyframesFor(L, 'props.time');
        const inRange = keys?.every((k) => Number(k.value) >= 0 && Number(k.value) <= D - 1 / this.fps);
        if (keys && inRange && !expressionsFor(L, 'props.time').length) {
          this.ensureComp(comp);
          return { id: this.compAssets.get(comp.id)!, width: comp.width, height: comp.height, time: { tm: this.scalar(L, 'props.time', ctx, L.duration, where) } };
        }
      } else if (L.duration * L.props.speed <= D + 1e-6) {
        this.ensureComp(comp);
        // plain playback at a speed: Lottie stretch (layer time = comp time / sr)
        return { id: this.compAssets.get(comp.id)!, width: comp.width, height: comp.height, time: L.props.speed !== 1 ? { sr: r4(1 / L.props.speed) } : {} };
      }
    }
    this.ensureComp(comp);
    const id = this.compAssets.get(comp.id)!;
    if (plain) return { id, width: comp.width, height: comp.height, time: {} };
    // loop / clamp / component protect: time remap sampled per frame (straight runs collapse to two keys)
    const n = Math.max(1, Math.round(L.duration * this.fps));
    const frames = Array.from({ length: n + 1 }, (_, f) => [r4(timeOf(f / this.fps))]);
    const keep = simplify(frames);
    const tm: Prop = keep.length === 1 ? { a: 0, k: frames[0][0] } : { a: 1, k: keep.map((f, j) => ({ t: f, s: frames[f], ...(j < keep.length - 1 ? this.easingOf([{ type: 'linear' }]) : {}) })) };
    return { id, width: comp.width, height: comp.height, time: { tm } };
  }

  ensureComp(comp: Comp) {
    if (this.compAssets.has(comp.id)) return;
    const id = `comp_${comp.id.replace(/[^\w-]/g, '_')}`;
    this.compAssets.set(comp.id, id);
    this.stats.precomps++;
    const asScene: Scene = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers };
    this.assets.push({ id, nm: comp.name, fr: this.fps, layers: this.layers(asScene, 0, asScene, comp.duration) });
  }

  // ---------- masks and effects ----------
  masks(L: Layer, ctx: EvalContext, d: number, where: string, shift: [number, number]): J[] {
    const out: J[] = [];
    for (const m of L.masks ?? []) {
      if (m.hidden) continue;
      const path = `masks.${m.name}`;
      const w = `${where} › máscara ${m.name}`;
      const geomAnimated = ['x', 'y', 'width', 'height', 'roundness'].some((f) => keyframesFor(L, `${path}.${f}`) || expressionsFor(L, `${path}.${f}`).length);
      let pt: Prop;
      if (m.shape === 'path' && m.keys && m.keys.length > 1) {
        const keys = [...m.keys].sort((a, b) => a.time - b.time);
        const same = keys.every((k) => k.paths[0]?.vertices.length === keys[0].paths[0]?.vertices.length) && !keys.some((k) => bakedEasing(k));
        if (keys.some((k) => k.paths.length > 1)) this.warn(`${w}: máscara com vários contornos — exportado o primeiro`);
        if (same)
          pt = { a: 1, k: keys.map((k, j) => ({ t: r4(k.time * this.fps), s: [shapeOf(shiftPath(k.paths[0] as BezierPath, shift[0], shift[1]))], ...(j < keys.length - 1 ? this.easingOf([k.easing ?? { type: 'easeInOut' }]) : {}) })) };
        else {
          this.stats.baked++;
          this.warn(`${w}: morph de máscara assado quadro a quadro`);
          const n = Math.max(1, Math.round(d * this.fps));
          const frames = equalize(Array.from({ length: n + 1 }, (_, f) => [morphFrame(keys, m.morph, f / this.fps)[0]]));
          pt = { a: 1, k: frames.map((fr, f) => ({ t: f, s: [shapeOf(shiftPath(fr[0], shift[0], shift[1]))], ...(f < n ? this.easingOf([{ type: 'linear' }]) : {}) })) };
        }
      } else if (geomAnimated && m.shape !== 'path') {
        this.stats.baked++;
        this.warn(`${w}: forma animada assada quadro a quadro`);
        const n = Math.max(1, Math.round(d * this.fps));
        const at = (f: number) => {
          const g = (k: string) => Number(valueAt(L, `${path}.${k}`, f / this.fps, ctx));
          return shiftPath(maskPath({ ...m, x: g('x'), y: g('y'), width: g('width'), height: g('height'), roundness: g('roundness') }), shift[0], shift[1]);
        };
        pt = { a: 1, k: Array.from({ length: n + 1 }, (_, f) => ({ t: f, s: [shapeOf(at(f))], ...(f < n ? this.easingOf([{ type: 'linear' }]) : {}) })) };
      } else pt = { a: 0, k: shapeOf(shiftPath(maskPath(m), shift[0], shift[1])) as never };
      if (m.feather > 0) this.warn(`${w}: desfoque da borda (feather) — a maioria dos players Lottie ignora`);
      out.push({
        nm: m.name, mode: MASK_MODE[m.mode], inv: m.inverted, pt,
        o: this.scalar(L, `${path}.opacity`, ctx, d, w, (x) => x * 100), x: { a: 0, k: 0 },
        ...(m.feather > 0 ? { f: { a: 0, k: [m.feather, m.feather] } } : {}),
      });
    }
    return out;
  }

  effects(L: Layer, ctx: EvalContext, d: number, where: string): J[] {
    const out: J[] = [];
    const slider = (nm: string, v: Prop, ix: number) => ({ ty: 0, nm, mn: `ADBE Slider ${ix}`, ix, v });
    const fixed = (ty: number, nm: string, k: number | number[], ix: number) => ({ ty, nm, ix, v: { a: 0, k } });
    for (const e of L.effects ?? []) {
      if (e.hidden) continue;
      const p = `effects.${e.name}`;
      const w = `${where} › efeito ${e.name}`;
      const s = (f: string, fn: (x: number) => number = (x) => x) => this.scalar(L, `${p}.${f}`, ctx, d, w, fn);
      switch (e.type) {
        case 'blur':
          // lottie-web: σ = 0.3 × blurriness; our radius is 2σ
          out.push({ ty: 29, nm: e.name, mn: 'ADBE Gaussian Blur 2', en: 1, ef: [slider('Blurriness', s('radius', (x) => x / 0.6), 1), fixed(7, 'Blur Dimensions', 1, 2), fixed(4, 'Repeat Edge Pixels', 0, 3)] });
          break;
        case 'dropShadow':
          out.push({
            ty: 25, nm: e.name, mn: 'ADBE Drop Shadow', en: 1,
            ef: [{ ty: 2, nm: 'Shadow Color', ix: 1, v: this.colorProp(L, `${p}.color`, ctx, d, w) }, slider('Opacity', s('opacity', (x) => x * 255), 2),
              { ty: 1, nm: 'Direction', ix: 3, v: s('angle') }, slider('Distance', s('distance'), 4), slider('Softness', s('softness'), 5), fixed(4, 'Shadow Only', 0, 6)],
          });
          break;
        case 'tint':
          out.push({
            ty: 21, nm: e.name, mn: 'ADBE Fill', en: 1,
            ef: [fixed(10, 'Fill Mask', 0, 1), fixed(7, 'All Masks', 0, 2), { ty: 2, nm: 'Color', ix: 3, v: this.colorProp(L, `${p}.color`, ctx, d, w) }, fixed(7, 'Invert', 0, 4),
              fixed(0, 'Horizontal Feather', 0, 5), fixed(0, 'Vertical Feather', 0, 6), slider('Opacity', s('amount'), 7)],
          });
          break;
        default:
          this.warn(`${w}: efeito ${e.type} não existe no Lottie — ignorado`);
      }
    }
    if (out.length) this.warn('efeitos (blur, sombra, preenchimento) só aparecem no renderer SVG do lottie-web; o canvas e players nativos costumam ignorar');
    return out;
  }
}

function identityTr(): J {
  return { ty: 'tr', nm: 'Transform', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } };
}

function alphaOf(c: string): number {
  return parseColor(c)?.a ?? 1;
}

function findLastIndex<T>(a: T[], f: (x: T) => boolean): number {
  for (let i = a.length - 1; i >= 0; i--) if (f(a[i])) return i;
  return -1;
}

function maskPath(m: Pick<Mask, 'shape' | 'x' | 'y' | 'width' | 'height' | 'roundness' | 'path'>): BezierPath {
  if (m.shape === 'path' && m.path) return m.path as BezierPath;
  if (m.shape === 'ellipse') return ellipsePath(m.width, m.height, [m.x, m.y]);
  return rectPath(m.width, m.height, m.roundness, [m.x, m.y]);
}

/** Our morph between path keys at local time t (same as the renderer). */
function morphFrame(keys: PathKey[], morph: 'auto' | 'index' | undefined, t: number): BezierPath[] {
  if (t <= keys[0].time) return keys[0].paths as BezierPath[];
  const last = keys[keys.length - 1];
  if (t >= last.time) return last.paths as BezierPath[];
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1].time) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const span = b.time - a.time;
  const e = easingFn(a.easing ?? { type: 'easeInOut' })(span <= 0 ? 1 : (t - a.time) / span);
  return morphAt(prepareMorph(a.paths as BezierPath[], b.paths as BezierPath[], { mode: morph ?? 'auto' }), e);
}

/**
 * Same number of paths and of vertices per path in every frame (Lottie interpolates vertex k → k between keys):
 * missing paths repeat the last one, short paths get their longest segments split in half (same shape).
 */
function equalize(frames: BezierPath[][]): BezierPath[][] {
  const count = Math.max(1, ...frames.map((f) => f.length));
  const padded = frames.map((f) => Array.from({ length: count }, (_, i) => f[i] ?? f[f.length - 1] ?? { vertices: [[0, 0]], inTangents: [[0, 0]], outTangents: [[0, 0]], closed: false }));
  return padded.map((f) =>
    f.map((p, i) => {
      const target = Math.max(...padded.map((g) => g[i].vertices.length));
      return p.vertices.length >= target ? p : subdivide(p, target);
    }),
  );
}

function subdivide(p: BezierPath, vertices: number): BezierPath {
  if (p.vertices.length < 2) return { ...p, vertices: Array.from({ length: vertices }, () => p.vertices[0] ?? [0, 0]), inTangents: Array.from({ length: vertices }, () => [0, 0] as [number, number]), outTangents: Array.from({ length: vertices }, () => [0, 0] as [number, number]) };
  const cubics = segments(p);
  const want = p.closed ? vertices : vertices - 1;
  while (cubics.length < want) {
    let k = 0;
    let best = -1;
    cubics.forEach((c, i) => {
      const len = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]) + Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1]);
      if (len > best) {
        best = len;
        k = i;
      }
    });
    cubics.splice(k, 1, ...splitCubic(cubics[k], 0.5));
  }
  return pathFromCubics(cubics, p.closed);
}

/** Frames to keep so that linear interpolation between kept frames reproduces every frame (per dim, 1e-3). */
function simplify(frames: number[][]): number[] {
  const keep = [0];
  for (let f = 1; f < frames.length - 1; f++) {
    const a = keep[keep.length - 1];
    // is every frame between a and f+1 on the line a → f+1?
    let straight = true;
    for (let g = a + 1; g <= f && straight; g++) {
      const u = (g - a) / (f + 1 - a);
      straight = frames[g].every((v, d) => Math.abs(frames[a][d] + (frames[f + 1][d] - frames[a][d]) * u - v) <= 1e-3 * Math.max(1, Math.abs(v)));
    }
    if (!straight) keep.push(f);
  }
  if (frames.length > 1) keep.push(frames.length - 1);
  return keep;
}

/** Converts a project (all scenes in sequence, or one) into a Lottie animation. */
export function projectToLottie(project: Project, opts: LottieExportOptions = {}): LottieExport {
  const x = new Exporter(project, opts);
  const { fps, width, height, background } = project.settings;
  const scenes = opts.scene !== undefined ? [project.scenes[opts.scene]].filter(Boolean) : project.scenes;
  if (opts.scene !== undefined && !scenes.length) throw new Error(`cena ${opts.scene} não existe (o projeto tem ${project.scenes.length})`);
  const t0 = scenes[0]?.start ?? 0;
  const end = scenes.reduce((m, s) => Math.max(m, s.start + s.duration), 0) - t0;
  const layers: J[] = [];
  let indBase = 0;
  for (const sc of scenes) {
    const ls = x.layers(sc, sc.start - t0, sc, sc.start - t0 + sc.duration);
    const map = new Map<number, number>();
    for (const l of ls) map.set(l.ind, l.ind + indBase);
    for (const l of ls) {
      l.ind = map.get(l.ind);
      if (l.parent !== undefined) l.parent = map.get(l.parent);
    }
    indBase += Math.max(0, ...ls.map((l) => l.ind - indBase)) + 1;
    layers.push(...ls);
  }
  // only nulls (procedural/video/cursor have no Lottie equivalent): say it plainly instead of a file of nothing
  const drawsSomething = (list: J[]): boolean => list.some((l) => l.ty === 1 || l.ty === 2 || l.ty === 4 || l.ty === 5 || (l.ty === 0 && !l.td));
  if (!drawsSomething(layers)) x.warn('nada visível no resultado: só sobraram nulls (procedurais, vídeo e cursor não existem no Lottie)');
  if (opts.background !== false) {
    layers.push({ ddd: 0, ind: indBase + 1, ty: 1, nm: 'fundo', sc: toSolid(background), sw: width, sh: height, sr: 1, ao: 0, bm: 0, ip: 0, op: Math.round(end * fps), st: 0,
      ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [width / 2, height / 2, 0] }, a: { a: 0, k: [width / 2, height / 2, 0] }, s: { a: 0, k: [100, 100, 100] } } });
  }
  const json: J = {
    v: '5.7.4', fr: fps, ip: 0, op: Math.round(end * fps), w: width, h: height, nm: project.name, ddd: 0,
    assets: x.assets, layers,
    markers: (project.markers ?? []).filter((m) => m.time >= t0 && m.time <= t0 + end).map((m) => ({ tm: r4((m.time - t0) * fps), cm: m.label, dr: 0 })),
    ...(x.fonts.size ? { fonts: { list: [...x.fonts.values()] } } : {}),
  };
  if (project.audio?.length) x.warn('trilha sonora não vai no Lottie (exporte o áudio à parte)');
  return { json, warnings: groupWarnings([...x.warnings]), stats: x.stats };
}

/** `camada "a": msg` + `camada "b": msg` → `camadas "a", "b": msg` (long lists are cut). */
function groupWarnings(list: string[]): string[] {
  const out: string[] = [];
  const byRest = new Map<string, string[]>();
  for (const w of list) {
    const m = /^camada "([^"]*)"(.*)$/.exec(w);
    if (!m) {
      out.push(w);
      continue;
    }
    if (!byRest.has(m[2])) {
      byRest.set(m[2], []);
      out.push(`\u0000${m[2]}`);
    }
    byRest.get(m[2])!.push(m[1]);
  }
  return out.map((w) => {
    if (!w.startsWith('\u0000')) return w;
    const rest = w.slice(1);
    const names = byRest.get(rest)!;
    if (names.length === 1) return `camada "${names[0]}"${rest}`;
    const shown = names.slice(0, 4).map((n) => `"${n}"`).join(', ');
    return `${names.length} camadas (${shown}${names.length > 4 ? ', …' : ''})${rest}`;
  });
}

function toSolid(c: string): string {
  const p = parseColor(c) ?? { r: 0, g: 0, b: 0, a: 1 };
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${h(p.r)}${h(p.g)}${h(p.b)}`;
}
