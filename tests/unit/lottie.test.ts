import { describe, expect, it } from 'vitest';
import { lottieToLayers, lottieToScene } from '../../src/node/lottieImport';
import { validateProject } from '../../src/node/io';
import { project } from '../../src/sdk';
import { evaluateVector } from '../../src/render/vector';
import type { Layer, VectorItem } from '../../src/model/schema';
import { lottieColor, lottieEasing, lottieGradientStops } from '../../src/vector';

// ---------- tiny hand-written Lottie builders ----------
const st = (k: unknown) => ({ a: 0, k });
const an = (...keys: object[]) => ({ a: 1, k: keys });
const EASE = { o: { x: [0.33], y: [0] }, i: { x: [0.67], y: [1] } };
const tr = (o: object = {}) => ({ ty: 'tr', p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), o: st(100), ...o });
const ks = (o: object = {}) => ({ p: st([0, 0, 0]), a: st([0, 0, 0]), s: st([100, 100, 100]), r: st(0), o: st(100), ...o });
const shapeLayer = (ind: number, nm: string, shapes: object[], o: object = {}) => ({ ty: 4, ind, nm, ip: 0, op: 60, st: 0, sr: 1, ks: ks(), shapes, ...o });
const comp = (layers: object[], o: object = {}) => ({ v: '5.7.0', fr: 30, ip: 0, op: 60, w: 400, h: 300, nm: 'test', layers, assets: [], ...o });
const rect = (nm = 'box') => ({ ty: 'rc', nm, p: st([0, 0]), s: st([100, 60]), r: st(8) });
const fill = (nm = 'paint', c = [1, 0, 0, 1]) => ({ ty: 'fl', nm, c: st(c), o: st(100), r: 1 });
const stroke = (nm = 'outline') => ({ ty: 'st', nm, c: st([0, 0, 1, 1]), o: st(50), w: st(4), lc: 2, lj: 1, ml: 4 });
const sq = (x: number) => ({ i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]], v: [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]], c: true });

type Group = Extract<VectorItem, { type: 'group' }>;
const itemsOf = (l: { props: unknown }) => (l.props as { items: VectorItem[] }).items;
const asLayer = (l: unknown) => l as Layer;
const validate = (layers: ReturnType<typeof lottieToLayers>['layers'], duration = 2, comps: ReturnType<typeof lottieToLayers>['comps'] = []) =>
  validateProject(project({ name: 'l', width: 400, height: 300, comps, scenes: [{ id: 's', name: 's', start: 0, duration, layers: layers.map((l) => ({ ...l, duration: l.duration ?? duration })) as Layer[] }] }));

describe('lottie helpers', () => {
  it('easing, colors and gradient stops', () => {
    expect(lottieEasing({ t: 0, ...EASE })).toEqual({ type: 'cubicBezier', x1: 0.33, y1: 0, x2: 0.67, y2: 1 });
    expect(lottieEasing({ t: 0, o: { x: 0.2, y: 0.2 }, i: { x: 0.8, y: 0.8 } })).toEqual({ type: 'linear' });
    expect(lottieEasing({ t: 0, h: 1 })).toEqual({ type: 'hold' });
    expect(lottieColor([1, 0.5, 0, 1])).toBe('#ff8000');
    expect(lottieColor([255, 0, 0])).toBe('#ff0000'); // legacy 0–255
    expect(lottieGradientStops([0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0.5], 2)).toEqual([
      { offset: 0, color: '#ff0000' },
      { offset: 1, color: '#0000ff80' },
    ]);
  });
});

describe('lottieToLayers', () => {
  it('shape layer: group transform, items and paint order (Lottie top paint = our last)', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'card', [{ ty: 'gr', nm: 'Card', it: [rect(), stroke(), fill(), tr({ p: st([50, 40]), s: st([200, 100]), r: st(15), o: st(80) })] }]),
    ]));
    expect(r.warnings).toEqual([]);
    expect(r).toMatchObject({ duration: 2, width: 400, height: 300, fps: 30 });
    const [l] = r.layers;
    expect(l).toMatchObject({ type: 'vector', id: 'lt1', name: 'card', start: 0, duration: 2 });
    const g = itemsOf(l)[0] as Group;
    expect(g).toMatchObject({ type: 'group', name: 'Card', x: 50, y: 40, scaleX: 2, scaleY: 1, rotation: 15, opacity: 0.8 });
    expect(g.items.map((i) => i.name)).toEqual(['box', 'paint', 'outline']);
    expect(g.items[0]).toMatchObject({ type: 'rect', width: 100, height: 60, roundness: 8 });
    expect(g.items[2]).toMatchObject({ type: 'stroke', color: '#0000ff', opacity: 0.5, width: 4, cap: 'round', join: 'miter' });
    // the renderer draws the stroke on top, as After Effects does
    expect(evaluateVector(itemsOf(l), 0).draws.map((d) => d.paint.name)).toEqual(['paint', 'outline']);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('layer transform keyframes: frames → seconds, bezier easing per segment, hold', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'ball', [rect(), fill()], {
        ks: ks({
          p: an({ t: 0, s: [0, 0, 0], ...EASE }, { t: 30, s: [100, 50, 0], h: 1 }, { t: 45, s: [100, 200, 0] }),
          s: an({ t: 0, s: [0, 0, 100], o: { x: [0.1, 0.2], y: [0, 0] }, i: { x: [0.9, 0.8], y: [1, 1] } }, { t: 15, s: [100, 50, 100] }),
          o: an({ t: 0, s: [0] }, { t: 60, s: [100] }),
          r: st(45),
        }),
      }),
    ]));
    const l = asLayer(r.layers[0]);
    expect(l.keyframes.x.map((k) => [k.time, k.value])).toEqual([[0, 0], [1, 100], [1.5, 100]]);
    expect(l.keyframes.y.map((k) => k.value)).toEqual([0, 50, 200]);
    expect(l.keyframes.x[0].easing).toEqual({ type: 'cubicBezier', x1: 0.33, y1: 0, x2: 0.67, y2: 1 });
    expect(l.keyframes.x[1].easing).toEqual({ type: 'hold' });
    expect(l.keyframes.scaleY.map((k) => k.value)).toEqual([0, 0.5]);
    expect(l.keyframes.scaleY[0].easing).toEqual({ type: 'cubicBezier', x1: 0.2, y1: 0, x2: 0.8, y2: 1 }); // per-dimension
    expect(l.keyframes.opacity.map((k) => [k.time, k.value])).toEqual([[0, 0], [2, 1]]);
    expect(l.rotation).toBe(45);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('ip/op/st and time stretch place the layer and shift its keys', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'late', [rect(), fill()], { ip: 15, op: 45, st: 10, ks: ks({ o: an({ t: 5, s: [0] }, { t: 20, s: [100] }) }) }),
      shapeLayer(2, 'slow', [rect(), fill()], { ip: 0, op: 60, st: 0, sr: 2, ks: ks({ o: an({ t: 0, s: [0] }, { t: 15, s: [100] }) }) }),
    ]));
    const [slow, late] = r.layers.map(asLayer); // back to front
    expect(late).toMatchObject({ start: 0.5, duration: 1 });
    expect(late.keyframes.opacity.map((k) => k.time)).toEqual([0, 0.5]);
    expect(slow.keyframes.opacity.map((k) => k.time)).toEqual([0, 1]);
  });

  it('anchor: own anchor goes into a content group; children of an anchored parent go through a shim null', () => {
    const r = lottieToLayers(comp([
      shapeLayer(2, 'child', [rect(), fill()], { parent: 1, ks: ks({ p: st([30, 0, 0]) }) }),
      { ty: 3, ind: 1, nm: 'ctrl', ip: 0, op: 60, st: 0, ks: ks({ p: st([200, 150, 0]), a: st([10, 20, 0]), r: an({ t: 0, s: [0] }, { t: 60, s: [90] }) }) },
      shapeLayer(3, 'pivot', [rect(), fill()], { ks: ks({ a: an({ t: 0, s: [50, 0, 0] }, { t: 30, s: [0, 0, 0] }) }) }),
    ]));
    const byId = Object.fromEntries(r.layers.map((l) => [l.id, asLayer(l)]));
    expect(byId.lt1).toMatchObject({ type: 'null', x: 200, y: 150 });
    expect(byId.lt1_a).toMatchObject({ type: 'null', parent: 'lt1', x: -10, y: -20 });
    expect(byId.lt2).toMatchObject({ parent: 'lt1_a', x: 30 });
    const content = itemsOf(byId.lt3)[0] as Group;
    expect(content).toMatchObject({ type: 'group', name: 'content', anchorX: 50, anchorY: 0 });
    expect(byId.lt3.keyframes['props.items.content.anchorX'].map((k) => k.value)).toEqual([50, 0]);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('curved position (to/ti) becomes a motionPath; auto-orient kept', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'fly', [rect(), fill()], {
        ao: 1,
        ks: ks({ p: an({ t: 0, s: [0, 0, 0], to: [50, 0, 0], ti: [0, -50, 0], ...EASE }, { t: 30, s: [100, 100, 0] }) }),
      }),
    ]));
    const l = asLayer(r.layers[0]);
    expect(l.motionPath?.autoOrient).toBe(true);
    expect(l.motionPath?.points.map((p) => [p.time, p.x, p.y, p.outX, p.inY])).toEqual([[0, 0, 0, 50, 0], [1, 100, 100, 0, -50]]);
    expect(l.keyframes.x).toBeUndefined();
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('animated path → path item with morph keys; item props → keyframes by name', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'shapes', [
        { ty: 'sh', nm: 'Path 1', ks: an({ t: 0, s: [sq(0)], ...EASE }, { t: 30, s: [sq(50)] }) },
        { ty: 'el', nm: 'dot', p: st([0, 0]), s: an({ t: 0, s: [10, 10] }, { t: 30, s: [40, 40] }) },
        { ty: 'tm', nm: 'Trim', s: st(0), e: an({ t: 0, s: [0] }, { t: 30, s: [100] }), o: st(90), m: 2 },
        { ty: 'fl', nm: 'Fill', c: an({ t: 0, s: [1, 0, 0, 1] }, { t: 30, s: [0, 0, 1, 1] }), o: st(100), r: 2 },
      ]),
    ]));
    const l = asLayer(r.layers[0]);
    const items = itemsOf(l);
    expect(items.map((i) => i.name)).toEqual(['Path_1', 'dot', 'Trim', 'Fill']);
    const p = items[0] as Extract<VectorItem, { type: 'path' }>;
    expect(p.paths[0].vertices[0]).toEqual([0, 0]);
    expect(p.keys?.map((k) => [k.time, k.paths[0].vertices[0][0]])).toEqual([[0, 0], [1, 50]]);
    expect(p.keys?.[0].easing).toEqual({ type: 'cubicBezier', x1: 0.33, y1: 0, x2: 0.67, y2: 1 });
    expect(items[2]).toMatchObject({ type: 'trim', offset: 90, mode: 'individual' });
    expect(items[3]).toMatchObject({ type: 'fill', rule: 'evenodd' });
    expect(Object.keys(l.keyframes).sort()).toEqual(['props.items.Fill.color', 'props.items.Trim.end', 'props.items.dot.height', 'props.items.dot.width']);
    expect(l.keyframes['props.items.Fill.color'].map((k) => k.value)).toEqual(['#ff0000', '#0000ff']);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('gradients, polystar, repeater and the path operators', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'ops', [
        { ty: 'sr', nm: 'star', sy: 1, p: st([0, 0]), pt: st(6), or: st(50), ir: st(20), os: st(10), is: st(0), r: st(30) },
        { ty: 'sr', nm: 'hex', sy: 2, p: st([0, 0]), pt: st(6), or: st(40), os: st(0), r: st(0) },
        { ty: 'rd', nm: 'rd', r: st(5) },
        { ty: 'pb', nm: 'pb', a: st(-20) },
        { ty: 'tw', nm: 'tw', a: st(45), c: st([5, 6]) },
        { ty: 'zz', nm: 'zz', s: st(4), r: st(3), pt: 2 },
        { ty: 'gf', nm: 'grad', t: 1, s: st([-50, 0]), e: an({ t: 0, s: [50, 0] }, { t: 30, s: [80, 0] }), o: st(100), r: 1,
          g: { p: 2, k: st([0, 1, 0, 0, 1, 0, 0, 1]) } },
        { ty: 'gs', nm: 'ring', t: 2, s: st([0, 0]), e: st([0, 30]), o: st(100), w: st(3), lc: 1, lj: 3, ml: 4,
          g: { p: 2, k: st([0, 1, 1, 1, 1, 0, 0, 0]) }, d: [{ n: 'd', v: st(6) }, { n: 'g', v: st(3) }, { n: 'o', v: st(2) }] },
        { ty: 'rp', nm: 'rep', c: st(5), o: st(0), m: 1, tr: { ty: 'tr', p: st([10, 0]), a: st([0, 0]), s: st([90, 90]), r: st(72), so: st(100), eo: st(20) } },
      ]),
    ]));
    expect(r.warnings).toEqual([]);
    const l = asLayer(r.layers[0]);
    const items = itemsOf(l);
    // paints reversed (ring above grad in Lottie → grad first here), repeater stays last
    expect(items.map((i) => i.name)).toEqual(['star', 'hex', 'rd', 'pb', 'tw', 'zz', 'ring', 'grad', 'rep']);
    expect(items[0]).toMatchObject({ type: 'polystar', star: true, points: 6, outerRadius: 50, innerRadius: 20, outerRoundness: 10, rotation: 30 });
    expect(items[1]).toMatchObject({ type: 'polystar', star: false, innerRadius: 0 });
    expect(items[4]).toMatchObject({ type: 'twist', angle: 45, cx: 5, cy: 6 });
    expect(items[5]).toMatchObject({ type: 'zigZag', size: 4, ridges: 3, smooth: true });
    expect(items[7]).toMatchObject({ type: 'fill', gradient: { kind: 'linear', x1: -50, x2: 50, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] } });
    expect(items[6]).toMatchObject({ type: 'stroke', cap: 'butt', join: 'bevel', dash: [6, 3], dashOffset: 2, gradient: { kind: 'radial', r: 30 } });
    expect(items[8]).toMatchObject({ type: 'repeater', copies: 5, x: 10, scale: 0.9, rotation: 72, startOpacity: 1, endOpacity: 0.2, composite: 'below' }); // lottie-web: m 1 = original on top
    // m 2: last copy on top and lottie-web runs the opacity ramp the other way → swapped
    const m2 = lottieToLayers(comp([shapeLayer(1, 's', [rect(), fill(), { ty: 'rp', nm: 'r', c: st(3), o: st(0), m: 2, tr: tr({ so: st(100), eo: st(20) }) }])]));
    expect(itemsOf(m2.layers[0]).find((i) => i.type === 'repeater')).toMatchObject({ composite: 'above', startOpacity: 0.2, endOpacity: 1 });
    expect(l.keyframes['props.items.grad.gradient.x2'].map((k) => k.value)).toEqual([50, 80]);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('interleaved geometry and paints: one sub-group per paint with exactly what it paints', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'mix', [
        { ty: 'sh', nm: 'A', ks: st(sq(0)) },
        fill('fA', [1, 0, 0, 1]),
        { ty: 'sh', nm: 'B', ks: st(sq(20)) },
        fill('fB', [0, 0, 1, 1]),
      ]),
    ]));
    const items = itemsOf(r.layers[0]);
    // back to front: fB paints A and B, then fA (in front) paints only A
    expect(items.map((i) => i.name)).toEqual(['fB', 'fA']);
    expect((items[0] as Group).items.map((i) => i.name)).toEqual(['A', 'B', 'fB']);
    expect((items[1] as Group).items.map((i) => i.name)).toEqual(['A', 'fA']);
    const draws = evaluateVector(items, 0).draws;
    expect(draws.map((d) => [d.paint.name, d.paths.length])).toEqual([['fB', 2], ['fA', 1]]);
  });

  it('solids, flattenPrecomps (inline with time offset) and layer order', () => {
    const r = lottieToLayers(comp(
      [
        { ty: 0, ind: 1, nm: 'pre', refId: 'comp_0', ip: 0, op: 60, st: 15, sr: 1, ks: ks({ p: st([100, 0, 0]) }), w: 100, h: 100 },
        { ty: 1, ind: 2, nm: 'bg', sc: '#336699', sw: 400, sh: 300, ip: 0, op: 60, st: 0, ks: ks() },
      ],
      { assets: [{ id: 'comp_0', layers: [shapeLayer(1, 'inner', [rect(), fill()], { ip: 0, op: 30, ks: ks({ o: an({ t: 0, s: [0] }, { t: 15, s: [100] }) }) })] }] },
    ), { flattenPrecomps: true });
    expect(r.layers.map((l) => l.id)).toEqual(['lt2', 'lt1', 'lt1_1']);
    const [bg, pre, inner] = r.layers.map(asLayer);
    expect(bg.type).toBe('vector');
    expect(itemsOf(bg).map((i) => i.type)).toEqual(['rect', 'fill']);
    expect(itemsOf(bg)[0]).toMatchObject({ x: 200, y: 150, width: 400, height: 300 });
    expect(itemsOf(bg)[1]).toMatchObject({ color: '#336699' });
    expect(pre).toMatchObject({ type: 'null', x: 100 });
    // inner layer lives 0–30 in precomp time = 15–45 in the root
    expect(inner).toMatchObject({ parent: 'lt1', start: 0.5, duration: 1 });
    expect(inner.keyframes.opacity.map((k) => k.time)).toEqual([0, 0.5]);
    expect(r.warnings.some((w) => w.includes('achatadas'))).toBe(true);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('warns about what it cannot import and keeps going', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'masked', [rect(), { ty: 'mm', nm: 'merge', mm: 1 }, fill()], { ef: [{ nm: 'Glitch', mn: 'ADBE Glitch', ef: [] }], tt: 1 }),
      { ty: 2, ind: 2, nm: 'pic', ip: 0, op: 60, st: 0, ks: ks(), refId: 'img' },
      shapeLayer(3, 'expr', [rect(), fill()], { ks: ks({ r: { a: 0, k: 0, x: 'time*90' } }) }),
    ]));
    const w = r.warnings.join('\n');
    expect(w).toMatch(/efeito "Glitch" não suportado/);
    expect(w).toMatch(/track matte sem fonte/);
    expect(w).toMatch(/Merge Paths/);
    expect(w).toMatch(/imagem não suportada/);
    expect(w).toMatch(/expressões ignoradas/);
    expect(r.layers.map((l) => l.name)).toEqual(['expr', 'masked']);
  });

  it('masks: modes, inverted, opacity keys; rect/ellipse recognized; shifted by the layer anchor', () => {
    const K = 0.5522847498307936 * 20;
    const circle = { i: [[-K, 0], [0, -K], [K, 0], [0, K]], o: [[K, 0], [0, K], [-K, 0], [0, -K]], v: [[50, 30], [70, 50], [50, 70], [30, 50]], c: true };
    const r = lottieToLayers(comp([
      shapeLayer(1, 'masked', [rect(), fill()], {
        ks: ks({ a: st([50, 50, 0]) }),
        hasMask: true,
        masksProperties: [
          { nm: 'Mask 1', mode: 'a', inv: false, pt: st({ i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]], v: [[10, 10], [90, 10], [90, 60], [10, 60]], c: true }), o: st(80), x: st(0) },
          { nm: 'Mask 2', mode: 's', inv: true, pt: st(circle), o: an({ t: 0, s: [100] }, { t: 30, s: [0] }), x: st(0) },
          { nm: 'Mask 3', mode: 'i', inv: false, pt: st({ i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]], v: [[0, 0], [100, 0], [50, 80]], c: true }), o: st(100), x: st(4) },
          { nm: 'off', mode: 'n', pt: st(circle), o: st(100) },
        ],
      }),
    ]));
    const l = asLayer(r.layers[0]);
    expect(l.masks?.map((m) => [m.name, m.mode, m.inverted, m.shape])).toEqual([
      ['Mask_1', 'add', false, 'rect'],
      ['Mask_2', 'subtract', true, 'ellipse'],
      ['Mask_3', 'intersect', false, 'path'],
    ]);
    expect(l.masks?.[0]).toMatchObject({ x: 0, y: -15, width: 80, height: 50, opacity: 0.8 }); // center (50,35) − anchor (50,50)
    expect(l.masks?.[1]).toMatchObject({ x: 0, y: 0, width: 40, height: 40 });
    expect(l.masks?.[2].path?.vertices[2]).toEqual([0, 30]);
    expect(l.keyframes['masks.Mask_2.opacity'].map((k) => k.value)).toEqual([1, 0]);
    expect(r.warnings.join()).toMatch(/expansão de máscara/);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('animated mask shape → path mask with morph keys (index), shifted by the anchor', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'wipe', [rect(), fill()], {
        ks: ks({ a: st([10, 0, 0]) }),
        masksProperties: [{ nm: 'Wipe', mode: 'a', inv: false, o: st(100), x: st(0),
          pt: an({ t: 0, s: [sq(0)], ...EASE }, { t: 30, s: [sq(50)] }) }],
      }),
    ]));
    const m = asLayer(r.layers[0]).masks?.[0];
    expect(m).toMatchObject({ name: 'Wipe', shape: 'path', morph: 'index' });
    expect(m?.keys?.map((k) => [k.time, k.paths[0].vertices[0][0]])).toEqual([[0, -10], [1, 40]]);
    expect(m?.keys?.[0].easing).toEqual({ type: 'cubicBezier', x1: 0.33, y1: 0, x2: 0.67, y2: 1 });
    expect(m?.path?.vertices[0]).toEqual([-10, 0]);
    expect(r.warnings).toEqual([]);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('track mattes: td source (hidden) above tt layer, or explicit tp; luma modes', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'matte src', [rect(), fill()], { td: 1 }),
      shapeLayer(2, 'content', [rect(), fill()], { tt: 1 }),
      shapeLayer(5, 'luma src', [rect(), fill()], { td: 1 }),
      shapeLayer(3, 'other', [rect(), fill()], { tt: 4, tp: 5 }),
    ]));
    const byId = Object.fromEntries(r.layers.map((l) => [l.id, asLayer(l)]));
    expect(byId.lt1.visible).toBe(false);
    expect(byId.lt2.matte).toEqual({ layer: 'lt1', mode: 'alpha' });
    expect(byId.lt3.matte).toEqual({ layer: 'lt5', mode: 'lumaInverted' });
    expect(r.warnings).toEqual([]);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('precomps become comp layers: comp converted once, anchor normalized, start offset and time remap', () => {
    const inner = shapeLayer(1, 'inner', [rect(), fill()], { ip: 0, op: 45, ks: ks({ o: an({ t: 0, s: [0] }, { t: 15, s: [100] }) }) });
    const r = lottieToLayers(comp(
      [
        { ty: 0, ind: 1, nm: 'aligned', refId: 'cmp', ip: 15, op: 60, st: 15, sr: 1, w: 100, h: 80, ks: ks({ p: st([200, 150, 0]), a: st([50, 40, 0]) }) },
        { ty: 0, ind: 2, nm: 'late', refId: 'cmp', ip: 30, op: 60, st: 15, sr: 1, w: 100, h: 80, ks: ks() },
        { ty: 0, ind: 3, nm: 'remap', refId: 'cmp', ip: 0, op: 60, st: 0, sr: 1, w: 100, h: 80, ks: ks(),
          tm: an({ t: 0, s: [1.5], ...EASE }, { t: 60, s: [0] }) },
      ],
      { assets: [{ id: 'cmp', nm: 'Badge', layers: [inner] }] }, // Lottie keeps the precomp size on the layers (w/h)
    ));
    expect(r.comps).toHaveLength(1);
    const c = r.comps[0];
    expect(c).toMatchObject({ id: 'lt_cmp', name: 'Badge', width: 100, height: 80, duration: 1.5 });
    expect(c.layers.map((l) => [l.id, l.start, l.duration])).toEqual([['lt_cmp_1', 0, 1.5]]);
    const byName = Object.fromEntries(r.layers.map((l) => [l.name, asLayer(l)]));
    expect(byName.aligned).toMatchObject({ type: 'comp', start: 0.5, anchorX: 0.5, anchorY: 0.5, x: 200 });
    expect(byName.aligned.props).toMatchObject({ compId: 'lt_cmp', width: 100, height: 80, speed: 1, loop: false });
    expect(byName.aligned.keyframes['props.time']).toBeUndefined();
    // starts 15 frames after its st → the comp must show 0.5 s at the layer start
    expect(byName.late.keyframes['props.time'].map((k) => [k.time, k.value])).toEqual([[0, 0.5], [1, 1.5]]);
    expect(byName.remap.keyframes['props.time'].map((k) => [k.time, k.value])).toEqual([[0, 1.5], [2, 0]]);
    expect(byName.remap.keyframes['props.time'][0].easing).toEqual({ type: 'cubicBezier', x1: 0.33, y1: 0, x2: 0.67, y2: 1 });
    expect(validate(r.layers, 2, r.comps)).toMatchObject({ ok: true });
  });

  it('effects: Gaussian Blur, Drop Shadow, Fill, Tint (animated params → effects.<name>.<field>)', () => {
    const r = lottieToLayers(comp([
      shapeLayer(1, 'fx', [rect(), fill()], {
        ef: [
          { ty: 29, nm: 'Gaussian Blur', mn: 'ADBE Gaussian Blur 2', en: 1, ef: [{ v: an({ t: 0, s: [0] }, { t: 30, s: [20] }) }, { v: st(1) }, { v: st(0) }] },
          { ty: 25, nm: 'Drop Shadow', mn: 'ADBE Drop Shadow', en: 1, ef: [{ v: st([0, 0, 0, 1]) }, { v: st(127.5) }, { v: st(135) }, { v: st(10) }, { v: st(20) }, { v: st(0) }] },
          { ty: 21, nm: 'Fill', mn: 'ADBE Fill', en: 1, ef: [{ v: st(0) }, { v: st(0) }, { v: st([1, 0, 0, 1]) }, { v: st(0) }, { v: st(0) }, { v: st(0) }, { v: st(0.75) }] },
          { ty: 20, nm: 'Tint', mn: 'ADBE Tint', en: 1, ef: [{ v: st([0, 0, 0, 1]) }, { v: st([1, 1, 1, 1]) }, { v: st(40) }] },
          { ty: 29, nm: 'off', mn: 'ADBE Gaussian Blur 2', en: 0, ef: [{ v: st(50) }] },
        ],
      }),
    ]));
    const l = asLayer(r.layers[0]);
    expect(l.effects).toEqual([
      { type: 'blur', name: 'Gaussian_Blur', radius: 0 },
      { type: 'dropShadow', name: 'Drop_Shadow', color: '#000000', opacity: 0.5, angle: 135, distance: 10, softness: 20 },
      { type: 'tint', name: 'Fill', color: '#ff0000', amount: 0.75 },
      { type: 'colorAdjust', name: 'Tint', brightness: 1, contrast: 1, saturation: 0.6, hue: 0 },
    ]);
    expect(l.keyframes['effects.Gaussian_Blur.radius'].map((k) => k.value)).toEqual([0, 12]);
    expect(r.warnings).toEqual([]);
    expect(validate(r.layers)).toMatchObject({ ok: true });
  });

  it('fit/center wraps everything in a root null; lottieToScene builds a valid project', () => {
    const json = comp([shapeLayer(1, 'a', [rect(), fill()]), shapeLayer(2, 'b', [rect(), fill()], { parent: 1 })]);
    const r = lottieToLayers(json, { fit: { width: 1080, height: 1920 } });
    const root = asLayer(r.layers[0]);
    expect(root).toMatchObject({ id: 'ltroot', type: 'null', scale: 2.7, x: 0, y: 960 - 2.7 * 150 });
    expect(r.layers.find((l) => l.id === 'lt1')?.parent).toBe('ltroot');
    expect(r.layers.find((l) => l.id === 'lt2')?.parent).toBe('lt1');
    const { scene, warnings } = lottieToScene(JSON.stringify(json), { center: [540, 960] });
    expect(warnings).toEqual([]);
    expect(scene).toMatchObject({ name: 'test', duration: 2 });
    expect(validateProject(project({ name: 'x', aspect: '9:16', scenes: [scene] }))).toMatchObject({ ok: true });
  });
});
