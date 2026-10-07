import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ease, kf, layer, project, scene, v } from '../../src/sdk';
import { validateProject } from '../../src/node/io';
import { svgToVectorItems, vectorLayerFromSvg } from '../../src/node/svgImport';
import { parseProject, type VectorItem } from '../../src/model/schema';
import { bbox, normalizeColor, type BezierPath } from '../../src/vector';

const build = (layers: ReturnType<typeof layer.vector>[]) =>
  project({ name: 'v', width: 1080, height: 1080, scenes: [scene('a', 2, layers)] });

type Group = Extract<VectorItem, { type: 'group' }>;
const groups = (items: VectorItem[]) => items.filter((i): i is Group => i.type === 'group');
const child = <T extends VectorItem['type']>(g: Group, type: T) => g.items.find((i) => i.type === type) as Extract<VectorItem, { type: T }> | undefined;
const pathsOf = (items: VectorItem[]): BezierPath[] =>
  items.flatMap((i) => (i.type === 'path' ? i.paths : i.type === 'group' ? pathsOf(i.items) : []));

describe('vector SDK', () => {
  it('builds layers that pass parseProject and validateProject, with attached animations as layer keys', () => {
    const vec = layer.vector(
      [
        v.ring(120, { width: 14, color: '#FBC751', draw: { at: 0.2, duration: 0.8 } }),
        v.group('badge', [
          v.star(5, 60, 26, { name: 'star' }),
          v.roundCorners(6),
          v.fill(v.linearGradient(['#2F4C34', '#5E7C31'], { y1: -60, y2: 60, x1: 0, x2: 0 })),
          v.stroke('#ffffff', 3, { dash: [8, 4] }),
        ], { y: -10, rotation: 12 }),
        v.group('fx', [
          v.rect(200, 80, { roundness: 20 }),
          v.ellipse(40),
          v.polygon(6, 30, { roundness: 20 }),
          v.puckerBloat(20),
          v.twist(45, { cx: 10 }),
          v.zigZag(4, 3, { smooth: true }),
          v.wiggle(3, { seed: 7 }),
          v.trim({ start: 10, end: 90, offset: 30, mode: 'individual' }),
          v.fill('#C28A0A', { rule: 'evenodd' }),
          v.repeater(6, { rotation: 60, scale: 0.9, startOpacity: 1, endOpacity: 0.2 }),
        ]),
        v.burst({ rays: 10, draw: { at: 1 } }),
        v.check(100, { draw: true }),
        v.arrow([-200, 0], [200, 50], { bend: 0.2, draw: { at: 0.5 } }),
        v.morph([
          { time: 0, shape: [[0, 0], [100, 0], [100, 100]], easing: ease.expoOut },
          { time: 1, shape: [[0, 0], [50, -50], [100, 0], [100, 100]] },
        ], { name: 'blob', closed: true }),
      ],
      { x: 540, y: 540, keys: { 'props.items.badge.items.star.outerRadius': [kf(0, 40), kf(1, 60)] } },
    );
    const p = build([vec]);
    expect(validateProject(p)).toMatchObject({ ok: true });
    expect(() => parseProject(JSON.parse(JSON.stringify(p)))).not.toThrow();
    const l = p.scenes[0].layers[0];
    expect(l.type).toBe('vector');
    expect(Object.keys(l.keyframes).sort()).toEqual([
      'props.items.arrow.items.trim.end',
      'props.items.badge.items.star.outerRadius',
      'props.items.burst.items.trim.end',
      'props.items.burst.items.trim.start',
      'props.items.check.items.trim.end',
      'props.items.ring.items.trim.end',
    ]);
    expect(l.keyframes['props.items.ring.items.trim.end'].map((k) => [k.time, k.value])).toEqual([[0.2, 0], [1, 100]]);
  });

  it('fills in unique automatic names per group and rejects duplicate explicit ones', () => {
    const vec = layer.vector([v.rect(10, 10), v.rect(20, 20), v.rect(5, 5, { name: 'rect' }), v.group(undefined, [v.fill(), v.fill()])]);
    const items = (vec.props as { items: VectorItem[] }).items;
    expect(items.map((i) => i.name)).toEqual(['rect2', 'rect3', 'rect', 'group']);
    expect((items[3] as Group).items.map((i) => i.name)).toEqual(['fill', 'fill2']);
    expect(() => layer.vector([v.fill('#fff', { name: 'a' }), v.stroke('#fff', 2, { name: 'a' })])).toThrow(/duplicado "a"/);
    expect(() => layer.vector([v.fill('#fff', { name: 'a.b' })])).toThrow(/inválido/);
    // reusing one builder result twice is fine (copies are made)
    const dot = v.circle(5);
    expect((layer.vector([dot, dot]).props as { items: VectorItem[] }).items.map((i) => i.name)).toEqual(['circle', 'circle2']);
  });

  it('nested helpers get the full key path; v.animate attaches any property', () => {
    const items = [
      v.group('outer', [v.lineDraw([[0, 0], [100, 0]], { name: 'line', at: 0.5, duration: 1, to: 80 })]),
      v.animate(v.fill('#ffffff', { name: 'paint' }), { color: [kf(0, '#ffffff'), kf(1, '#2f4c34')] }),
    ];
    const keys = v.keysOf(items);
    expect(Object.keys(keys).sort()).toEqual(['props.items.outer.items.line.items.trim.end', 'props.items.paint.color']);
    expect(keys['props.items.outer.items.line.items.trim.end'].map((k) => [k.time, k.value])).toEqual([[0.5, 0], [1.5, 80]]);
    const p = build([layer.vector(items)]);
    expect(validateProject(p)).toMatchObject({ ok: true });
  });

  it('helpers produce the expected geometry', () => {
    const arrow = v.arrow([0, 0], [100, 0], { width: 4 }) as Group;
    const head = arrow.items.find((i) => i.name === 'head') as Extract<VectorItem, { type: 'path' }>;
    expect(head.paths[0].vertices[1]).toEqual([100, 0]); // tip
    expect(head.paths[0].vertices[0][0]).toBeLessThan(100);
    const burst = v.burst({ rays: 8 }) as Group;
    expect(child(burst, 'repeater')).toMatchObject({ copies: 8, rotation: 45 });
    const ring = v.ring(50, { progress: 75 }) as Group;
    expect(child(ring, 'trim')).toMatchObject({ end: 75 });
    expect(child(ring, 'ellipse')).toMatchObject({ width: 100, height: 100 });
    const rg = v.radialGradient([[0, '#fff'], [1, '#000']], { r: 40 });
    expect(rg).toMatchObject({ kind: 'radial', r: 40, stops: [{ offset: 0 }, { offset: 1 }] });
    expect(v.fill(rg)).toMatchObject({ color: '#fff', gradient: rg });
  });
});

describe('colors', () => {
  it('normalizes CSS colors to #rrggbb / #rrggbbaa', () => {
    expect(normalizeColor('#2F4C34')).toBe('#2f4c34');
    expect(normalizeColor('#abc')).toBe('#aabbcc');
    expect(normalizeColor('#abcd')).toBe('#aabbccdd');
    expect(normalizeColor('rebeccapurple')).toBe('#663399');
    expect(normalizeColor('rgb(255, 0, 128)')).toBe('#ff0080');
    expect(normalizeColor('rgba(255,0,0,0.5)')).toBe('#ff000080');
    expect(normalizeColor('rgb(100% 0% 0% / 25%)')).toBe('#ff000040');
    expect(normalizeColor('hsl(120, 100%, 25%)')).toBe('#008000');
    expect(normalizeColor('white', 0.5)).toBe('#ffffff80');
    expect(normalizeColor('transparent')).toBe('#00000000');
    expect(normalizeColor('url(#g)')).toBeNull();
    expect(normalizeColor('nonsense')).toBeNull();
  });
});

describe('svg import', () => {
  const SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="100" viewBox="0 0 100 50">
    <defs>
      <linearGradient id="lin"><stop offset="0" stop-color="red"/><stop offset="100%" style="stop-color:#00f;stop-opacity:.5"/></linearGradient>
      <linearGradient id="user" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="10" y2="0" gradientTransform="translate(5 0)" xlink:href="#lin"/>
      <radialGradient id="rad" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="rgb(0,0,0)"/></radialGradient>
      <linearGradient id="one"><stop offset="0" stop-color="gold"/></linearGradient>
    </defs>
    <rect id="bg" x="0" y="0" width="100" height="50" fill="url(#lin)"/>
    <rect id="u" x="0" y="0" width="20" height="10" fill="url(#user)"/>
    <circle cx="50" cy="25" r="10" fill="url(#rad)" stroke="navy" stroke-width="2" stroke-opacity="0.5"/>
    <ellipse cx="80" cy="25" rx="5" ry="5" fill="url(#one)"/>
    <path d="M0 0 L10 10" fill="none"/>
    <polygon points="0,0 10,0 10,10" fill="#abc" fill-opacity="0.5" opacity="0.8"/>
  </svg>`;

  it('one group per visible shape, viewBox applied and centered on (0,0)', () => {
    const items = svgToVectorItems(SVG);
    const gs = groups(items);
    expect(gs.map((g) => g.name)).toEqual(['bg', 'u', 'circle3', 'ellipse4', 'polygon6']); // the unpainted path is dropped
    const b = bbox(pathsOf([gs[0]]))!;
    expect([b.x, b.y, b.width, b.height]).toEqual([-100, -50, 200, 100]); // 100×50 viewBox shown at 200×100
    const poly = gs[4];
    expect(poly.opacity).toBe(0.8);
    expect(child(poly, 'fill')).toMatchObject({ color: '#aabbcc', opacity: 0.5 });
    const circle = gs[2];
    expect(child(circle, 'stroke')).toMatchObject({ color: '#000080', opacity: 0.5, width: 4, cap: 'butt', join: 'miter' });
  });

  it('resolves gradients (bounding box and user space, href inheritance, radial, single stop)', () => {
    const gs = groups(svgToVectorItems(SVG));
    const lin = child(gs[0], 'fill')!.gradient!;
    expect(lin).toMatchObject({ kind: 'linear', x1: -100, y1: -50, x2: 100, y2: -50 });
    expect(lin.stops).toEqual([{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff80' }]);
    const user = child(gs[1], 'fill')!.gradient!;
    expect(user).toMatchObject({ x1: -90, x2: -70 }); // (5 → 15) in viewBox units, ×2, −100
    expect(user.stops).toHaveLength(2); // inherited through xlink:href
    const rad = child(gs[2], 'fill')!.gradient!;
    expect(rad).toMatchObject({ kind: 'radial', x1: 0, y1: 0, r: 20 });
    expect(rad.stops.map((s) => s.color)).toEqual(['#ffffff', '#000000']);
    expect(child(gs[3], 'fill')).toMatchObject({ color: '#ffd700' });
    expect(child(gs[3], 'fill')!.gradient).toBeUndefined();
  });

  it('elliptical / skewed gradients keep their own coordinates + transform (QA P2-3); exact cases stay baked', () => {
    const qa = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f00"/><stop offset="100%" stop-color="blue" stop-opacity=".5"/></linearGradient><linearGradient id="g2" xlink:href="#g1" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"/><radialGradient id="g3" cx="50%" cy="50%" r="50%" gradientTransform="scale(1 0.5)"><stop offset="0" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient></defs><rect id="a" width="50" height="50" fill="url(#g1)"/><rect id="b" x="50" width="50" height="50" fill="url(#g2)"/><ellipse id="e" cx="50" cy="75" rx="40" ry="20" fill="url(#g3)" stroke="url(#g1)" stroke-width="3"/></svg>`;
    const [a, b, e] = groups(svgToVectorItems(qa));
    // square bbox → similarity → baked into local coordinates
    expect(child(a, 'fill')!.gradient).toMatchObject({ kind: 'linear', x1: -50, y1: -50, x2: 0, y2: 0 });
    expect(child(a, 'fill')!.gradient!.transform).toBeUndefined();
    expect(child(b, 'fill')!.gradient).toMatchObject({ x1: -50, x2: 50 });
    // radial in an 80×40 bbox squashed by scale(1 0.5) → ellipse centered (0,15) with radii 40×10
    const g3 = child(e, 'fill')!.gradient!;
    expect(g3).toMatchObject({ kind: 'radial', x1: 0.5, y1: 0.5, r: 0.5 });
    expect(g3.transform).toEqual([80, 0, 0, 20, -40, 5]);
    // diagonal linear on a non-square bbox → isolines are sheared in SVG → transform form too
    expect(child(e, 'stroke')!.gradient!.transform).toEqual([80, 0, 0, 40, -40, 5]);
    expect(validateProject(build([layer.vector(svgToVectorItems(qa))]))).toMatchObject({ ok: true });
  });

  it('rejects text that is not an SVG (QA P3-6), accepts an empty SVG', () => {
    expect(() => svgToVectorItems('not an svg at all')).toThrow(/não é um SVG válido/);
    expect(() => vectorLayerFromSvg('<html><body>oi</body></html>')).toThrow(/não é um SVG válido/);
    expect(svgToVectorItems('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>')).toEqual([]);
  });

  it('fit scales the frame into a box; center: false keeps the SVG origin', () => {
    const fitted = bbox(pathsOf(svgToVectorItems(SVG, { fit: { width: 100, height: 100 } }).slice(0, 1)))!;
    expect([fitted.width, fitted.height]).toEqual([100, 50]);
    const raw = bbox(pathsOf(svgToVectorItems(SVG, { center: false }).slice(0, 1)))!;
    expect([raw.x, raw.y]).toEqual([0, 0]);
  });

  it('vectorLayerFromSvg gives a valid layer', () => {
    const l = vectorLayerFromSvg(SVG, { x: 540, y: 540, fit: { width: 400, height: 400 } });
    expect(l.name).toBe('SVG');
    expect(validateProject(build([l]))).toMatchObject({ ok: true });
  });

  const LOGO = 'C:/Users/desen/AppData/Local/Temp/claude/d--Motionlabs/e3a88c54-d3e4-4801-8bed-fea0fe6af172/scratchpad/figma2/logo-full.svg';
  it.skipIf(!existsSync(LOGO))('imports the Miss Coco logo with coherent bounds and brand color', () => {
    const items = svgToVectorItems(readFileSync(LOGO, 'utf8'), { fit: { width: 600, height: 600 } });
    const gs = groups(items);
    expect(gs).toHaveLength(12);
    expect(new Set(gs.map((g) => g.name)).size).toBe(12);
    expect(gs[0].name).toBe('Vector');
    for (const g of gs) expect(child(g, 'fill')!.color.toLowerCase()).toBe('#2f4c34');
    const b = bbox(pathsOf(items))!;
    expect(Math.max(b.width, b.height)).toBeGreaterThan(590);
    expect(Math.max(b.width, b.height)).toBeLessThanOrEqual(600.01);
    expect(Math.abs(b.x + b.width / 2)).toBeLessThan(5);
    expect(Math.abs(b.y + b.height / 2)).toBeLessThan(5);
    const l = vectorLayerFromSvg(LOGO, { x: 540, y: 540 });
    expect(l.name).toBe('logo-full');
    expect(validateProject(build([l]))).toMatchObject({ ok: true });
  });
});
