import { describe, expect, it } from 'vitest';
import { projectToLottie } from '../../src/export/lottie';
import { lottieToScene } from '../../src/node/lottieImport';
import { comp, ease, kf, layer, project, scene, v, type LayerSpec, type ProjectOptions } from '../../src/sdk';
import type { Layer, Project } from '../../src/model/schema';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const one = (layers: LayerSpec[], o: Partial<ProjectOptions> = {}): Project =>
  project({ name: 't', width: 400, height: 300, fps: 30, ...o, scenes: [scene('s', 2, layers)] });
const exp = (p: Project) => projectToLottie(p, { background: false });
const byName = (json: J, nm: string) => json.layers.find((l: J) => l.nm === nm);

describe('lottie export · transforms and keyframes', () => {
  it('keyframes keep their bezier easing; frames = seconds × fps; x/y become split position', () => {
    const p = one([layer.null({ name: 'n', x: 10, y: 20, keys: { x: [kf(0, 10, { type: 'cubicBezier', x1: 0.2, y1: 0, x2: 0.1, y2: 1 }), kf(1, 110, ease.hold), kf(1.5, 50)], opacity: [kf(0, 0, ease.out), kf(0.5, 1)] } })]);
    const { json, warnings } = exp(p);
    const L = byName(json, 'n');
    expect(L.ks.p.s).toBe(true);
    expect(L.ks.p.x.k[0]).toEqual({ t: 0, s: [10], o: { x: [0.2], y: [0] }, i: { x: [0.1], y: [1] } });
    expect(L.ks.p.x.k[1]).toEqual({ t: 30, s: [110], h: 1 });
    expect(L.ks.p.x.k[2]).toEqual({ t: 45, s: [50] });
    expect(L.ks.p.y).toEqual({ a: 0, k: 20 });
    expect(L.ks.o.k.map((k: J) => k.s[0])).toEqual([0, 100]);
    expect(L.ks.o.k[0]).toMatchObject({ o: { x: [0], y: [0] }, i: { x: [0.58], y: [1] } }); // easeOut = (0, 0, 0.58, 1)
    expect(warnings).toEqual(['nada visível no resultado: só sobraram nulls (procedurais, vídeo e cursor não existem no Lottie)']); // only nulls here
  });

  it('timing: st/ip/op in frames, scenes one after the other', () => {
    const p = project({ name: 't', width: 400, height: 300, fps: 30, scenes: [scene('a', 1, [layer.null({ name: 'a' })]), scene('b', 2, [layer.null({ name: 'b', start: 0.5, duration: 1 })])] });
    const { json } = exp(p);
    expect(json.op).toBe(90);
    expect(byName(json, 'a')).toMatchObject({ ip: 0, op: 30, st: 0 });
    expect(byName(json, 'b')).toMatchObject({ ip: 45, op: 75, st: 45 });
    expect(new Set(json.layers.map((l: J) => l.ind)).size).toBe(json.layers.length);
  });

  it('expressions and spring easing are baked once per frame (and reported)', () => {
    const p = one([layer.null({ name: 'w', expressions: { rotation: { type: 'wiggle', freq: 2, amp: 20 } } as never, keys: { y: [kf(0, 0, { type: 'spring', stiffness: 100, damping: 10, mass: 1 }), kf(1, 100)] } })]);
    const { json, warnings, stats } = exp(p);
    const L = byName(json, 'w');
    expect(L.ks.r.a).toBe(1);
    expect(L.ks.r.k.length).toBeGreaterThan(10);
    expect(L.ks.p.y.k.length).toBeGreaterThan(5);
    expect(stats.baked).toBe(2);
    expect(warnings.join('\n')).toMatch(/assado quadro a quadro/);
  });

  it('a shape layer anchor becomes the Lottie anchor; its children get a shim that undoes it', () => {
    const p = one([layer.rect({ id: 'box', name: 'box', x: 200, y: 150, width: 100, height: 40, color: '#ff0000', anchorX: 0, anchorY: 1 }), layer.null({ name: 'kid', parent: 'box', x: 5 })]);
    const { json } = exp(p);
    const box = byName(json, 'box');
    expect(box.ks.a.k).toEqual([0, 40, 0]);
    const shim = json.layers.find((l: J) => l.nm === 'box · âncora');
    expect(shim).toMatchObject({ ty: 3, parent: box.ind, ks: { p: { a: 0, k: [0, 40, 0] } } });
    expect(byName(json, 'kid').parent).toBe(shim.ind);
    // rect drawn in the box: center (w/2, h/2), fill under the stroke-free item list
    expect(box.shapes[0].it.map((x: J) => x.ty)).toEqual(['rc', 'fl', 'tr']);
    expect(box.shapes[0].it[0].p.k).toEqual([50, 20]);
  });
});

describe('lottie export · shapes', () => {
  it('paint order: later paint on top here = earlier in Lottie; interleaved paints get one group each', () => {
    const simple = exp(one([layer.vector([v.rect(50, 50, { name: 'r' }), v.fill('#ff0000', { name: 'f' }), v.stroke('#0000ff', 4, { name: 's' })], { name: 'a' })])).json;
    expect(byName(simple, 'a').shapes.map((x: J) => x.ty)).toEqual(['rc', 'st', 'fl']);
    const inter = exp(one([layer.vector([v.rect(50, 50, { name: 'r1' }), v.fill('#f00', { name: 'f1' }), v.circle(20, { name: 'c' }), v.fill('#00f', { name: 'f2' })], { name: 'b' })])).json;
    const groups = byName(inter, 'b').shapes;
    expect(groups.map((g: J) => g.nm)).toEqual(['f2 · grupo', 'f1 · grupo']);
    expect(groups[0].it.map((x: J) => x.ty)).toEqual(['rc', 'el', 'fl', 'tr']);
    expect(groups[1].it.map((x: J) => x.ty)).toEqual(['rc', 'fl', 'tr']);
  });

  it('vector items round-trip through the importer with the same values and keys', () => {
    const p = one([
      layer.vector(
        [
          v.group('g', [v.star(6, 80, 40, { name: 'st' }), v.trim({ name: 'tm', end: 60 }), v.zigZag(6, 4, { name: 'zz', smooth: true }), v.stroke('#00ff00', 6, { name: 'line' })], { x: 10, rotation: 15 }),
          v.repeater(3, { name: 'rp', x: 30, rotation: 20 }),
        ],
        { name: 'vec', x: 200, y: 150, keys: { 'props.items.g.items.tm.end': [kf(0, 0, ease.inOut), kf(1, 100)] } },
      ),
    ]);
    const { json } = exp(p);
    const back = lottieToScene(json);
    const L = back.scene.layers.find((l) => l.name === 'vec') as Extract<Layer, { type: 'vector' }>;
    const orig = p.scenes[0].layers[0] as Extract<Layer, { type: 'vector' }>;
    expect(L.x).toBe(200);
    // structure and values survive (repeater scope wrapped in a group)
    const flat = (items: J[]): J[] => items.flatMap((i) => [i, ...(i.items ? flat(i.items) : [])]);
    const types = flat(L.props.items).map((i) => i.type);
    expect(types).toEqual(expect.arrayContaining(['polystar', 'trim', 'zigZag', 'stroke', 'repeater']));
    expect(flat(L.props.items).find((i) => i.type === 'zigZag').smooth).toBe(true);
    expect(flat(L.props.items).find((i) => i.type === 'polystar')).toMatchObject({ points: 6, outerRadius: 80, innerRadius: 40 });
    const endKeys = Object.entries(L.keyframes).find(([k]) => k.endsWith('.end'))![1];
    expect(endKeys.map((k) => [k.time, k.value])).toEqual([[0, 0], [1, 100]]);
    expect(endKeys[0].easing).toEqual({ type: 'cubicBezier', x1: 0.42, y1: 0, x2: 0.58, y2: 1 });
    expect(orig.props.items).toHaveLength(2);
  });

  it('path morph keys: same vertex counts map exactly, different counts are baked', () => {
    const a = v.shape.rect(100, 100);
    const b = v.shape.rect(160, 60);
    const same = exp(one([layer.vector([v.morph([{ time: 0, shape: a }, { time: 1, shape: b }], { name: 'm' }), v.fill('#fff')], { name: 'v' })])).json;
    const sh = byName(same, 'v').shapes.find((x: J) => x.ty === 'sh');
    expect(sh.ks.a).toBe(1);
    expect(sh.ks.k).toHaveLength(2);
    const tri: [number, number][] = [[0, 0], [50, 0], [25, 40]];
    const diff = exp(one([layer.vector([v.morph([{ time: 0, shape: a }, { time: 1, shape: tri }], { name: 'm', closed: true }), v.fill('#fff')], { name: 'v' })]));
    expect(diff.stats.baked).toBe(1);
    expect(diff.warnings.join()).toMatch(/morph/);
  });
});

describe('lottie export · compositing', () => {
  it('track matte: a td copy of the source right above the target', () => {
    const p = one([layer.ellipse({ id: 'm', name: 'mask', x: 200, y: 150, width: 80, height: 80, color: '#fff', visible: false }), layer.rect({ name: 'target', x: 200, y: 150, width: 300, height: 200, color: '#f00', matte: { layer: 'm', mode: 'alphaInverted' } })]);
    const { json } = exp(p);
    const i = json.layers.findIndex((l: J) => l.nm === 'target');
    expect(json.layers[i].tt).toBe(2);
    expect(json.layers[i - 1]).toMatchObject({ nm: 'mask', td: 1 });
    expect(json.layers[i - 1].hd).toBeUndefined();
  });

  it('masks: shape in Lottie layer space (shifted by the anchor), mode and opacity', () => {
    const p = one([layer.rect({ name: 'r', x: 200, y: 150, width: 100, height: 100, color: '#fff', masks: [{ name: 'win', mode: 'subtract', shape: 'rect', x: 0, y: 0, width: 50, height: 50, opacity: 0.5 }] } as never)]);
    const m = byName(exp(p).json, 'r').masksProperties[0];
    expect(m).toMatchObject({ nm: 'win', mode: 's', inv: false, o: { a: 0, k: 50 } });
    const xs = m.pt.k.v.map((q: number[]) => q[0]);
    expect(Math.min(...xs)).toBe(25); // −25 + anchor 50
  });

  it('precomps: speed → stretch, loop past the end → time remap keys', () => {
    const c = comp('inner', { id: 'c1', width: 200, height: 100, duration: 1 }, [layer.null({ name: 'x' })]);
    const p = one([layer.comp(c, { name: 'slow', speed: 0.5, loop: false, duration: 2 }), layer.comp(c, { name: 'loop', duration: 2, width: 400, height: 100 })], { comps: [c] });
    const { json, stats } = exp(p);
    expect(stats.precomps).toBe(1);
    expect(json.assets[0]).toMatchObject({ id: 'comp_c1', layers: [expect.objectContaining({ nm: 'x' })] });
    expect(byName(json, 'slow')).toMatchObject({ ty: 0, refId: 'comp_c1', sr: 2, w: 200, h: 100 });
    const loop = byName(json, 'loop');
    expect(loop.tm.a).toBe(1);
    expect(loop.ks.s.k).toEqual([200, 100, 100]); // drawn at 400 wide = 2× the comp
  });

  it('camera: one null per parallax; parallax 0 stays on screen', () => {
    const p = one([layer.null({ name: 'bg' }), layer.null({ name: 'fg' }), layer.null({ name: 'hud' }), layer.null({ name: 'cam', x: 200, y: 150, keys: { x: [kf(0, 200), kf(1, 300)] } })]);
    const ls = p.scenes[0].layers;
    ls[0].parallax = 0.5;
    ls[2].parallax = 0;
    Object.assign(ls[3], { type: 'camera', props: { centerX: 200, centerY: 150 } });
    const { json } = exp(p);
    const rigs = json.layers.filter((l: J) => String(l.nm).startsWith('câmera'));
    expect(rigs).toHaveLength(2);
    const r1 = rigs.find((r: J) => r.nm === 'câmera');
    const rHalf = rigs.find((r: J) => r.nm === 'câmera · parallax 0.5');
    expect(byName(json, 'fg').parent).toBe(r1.ind);
    expect(byName(json, 'bg').parent).toBe(rHalf.ind);
    expect(byName(json, 'hud').parent).toBeUndefined();
    expect(rHalf.ks.a.k.map((k: J) => k.s[0])).toEqual([200, 250]); // center + (x − center)·0.5
  });
});

describe('lottie export · text and reporting', () => {
  it('text becomes a Lottie text layer and comes back at the same place', () => {
    const p = one([layer.text('Olá\nmundo', { name: 'title', x: 200, y: 150, size: 40, weight: 700, font: 'Inter', color: '#ff8000', align: 'center', lineHeight: 1.25 })]);
    const { json, warnings } = exp(p);
    const t = byName(json, 'title');
    expect(t.ty).toBe(5);
    expect(t.t.d.k[0].s).toMatchObject({ s: 40, t: 'Olá\rmundo', j: 2, lh: 50, fc: [1, 0.502, 0] });
    expect(json.fonts.list[0]).toMatchObject({ fFamily: 'Inter, sans-serif', fStyle: 'Bold' }); // not embedded: never a serif fallback
    expect(warnings.join()).toMatch(/fonte/);
    const back = lottieToScene(json).scene.layers.find((l) => l.name === 'title') as Extract<Layer, { type: 'text' }>;
    expect(back.props).toMatchObject({ content: 'Olá\nmundo', fontSize: 40, fontWeight: 700, fontFamily: 'Inter', align: 'center', color: '#ff8000' });
    expect(back.anchorX).toBeCloseTo(0.5, 9);
    expect(back.anchorY).toBeCloseTo(0.5, 9);
  });

  it('layers without a Lottie equivalent become nulls; repeated warnings are grouped', () => {
    const p = one([layer.procedural('particles.burst', { name: 'p1', width: 100, height: 100 }), layer.procedural('particles.burst', { name: 'p2', width: 100, height: 100 })]);
    const { json, warnings, stats } = exp(p);
    expect(byName(json, 'p1').ty).toBe(3);
    expect(stats.skipped).toBe(2);
    expect(warnings).toEqual([
      '2 camadas ("p2", "p1"): camada de procedural não existe no Lottie — virou um null (filhos continuam funcionando)',
      'nada visível no resultado: só sobraram nulls (procedurais, vídeo e cursor não existem no Lottie)',
    ]);
  });

  it('background solid and markers', () => {
    const p = project({ name: 't', width: 400, height: 300, background: '#123456', markers: [{ time: 1, label: 'drop' }], scenes: [scene('s', 2, [layer.null({ name: 'n' })])] });
    const { json } = projectToLottie(p);
    expect(json.layers.at(-1)).toMatchObject({ ty: 1, sc: '#123456', sw: 400, sh: 300 });
    expect(json.markers).toEqual([{ tm: 30, cm: 'drop', dr: 0 }]);
  });
});
