import { describe, expect, it } from 'vitest';
import { icon, layer, project, scene } from '../../src/sdk';
import { ProjectSchema, type VectorItem } from '../../src/model/schema';
import { parseSvg } from '../../src/vector/svg';
import { iconSvg } from '../../src/vector/icons';

const ICON_NAMES = icon.names;

/** every vertex of every path in the items (nested groups included) */
function vertices(items: VectorItem[]): [number, number][] {
  const out: [number, number][] = [];
  for (const it of items) {
    if (it.type === 'group') out.push(...vertices(it.items));
    if (it.type === 'path') for (const p of it.paths) out.push(...(p.vertices as [number, number][]));
  }
  return out;
}
const paints = (items: VectorItem[]): string[] => items.flatMap((it) => (it.type === 'group' ? paints(it.items) : it.type === 'fill' || it.type === 'stroke' ? [it.type] : []));

describe('icon.*', () => {
  it('has the agreed set (≥ 24) with a camelCase shortcut for each', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(24);
    for (const n of ['bolt', 'check', 'star', 'heart', 'arrow-right', 'arrow-up', 'play', 'bell', 'lock', 'clock', 'chart-up', 'sparkle', 'plus', 'x', 'wifi', 'battery'])
      expect(ICON_NAMES).toContain(n);
    for (const n of ICON_NAMES) {
      const key = n.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()) as keyof typeof icon;
      expect(typeof icon[key]).toBe('function');
    }
  });

  it('every icon is a valid vector layer, centered and inside the grid (2–22 of 24)', () => {
    const size = 120;
    const layers = ICON_NAMES.map((n) => icon.layer(n, { x: 540, y: 960, size, color: '#FBC751' }));
    const p = project({ name: 'icons', aspect: '9:16', scenes: [scene('a', 1, [layer.rect({ x: 540, y: 960, width: 1080, height: 1920, color: '#111' }), ...layers])] });
    expect(ProjectSchema.safeParse(p).success).toBe(true);
    for (const [i, n] of ICON_NAMES.entries()) {
      const l = layers[i] as { type: string; props: { items: VectorItem[] } };
      expect(l.type).toBe('vector');
      const vs = vertices(l.props.items);
      expect(vs.length, n).toBeGreaterThan(1);
      for (const [x, y] of vs) {
        expect(Math.abs(x), n).toBeLessThanOrEqual((10.2 / 24) * size);
        expect(Math.abs(y), n).toBeLessThanOrEqual((10.2 / 24) * size);
      }
    }
  });

  it('line style strokes; solid fills only the parts that read filled; dots are always filled', () => {
    expect(paints(icon.items('check'))).toEqual(['stroke']);
    expect(paints(icon.items('heart'))).toEqual(['stroke']);
    expect(paints(icon.items('heart', { style: 'solid' }))).toEqual(['fill', 'stroke']);
    expect(paints(icon.items('clock', { style: 'solid' }))).toEqual(['stroke', 'stroke']); // a filled clock hides its hands
    expect(paints(icon.items('wifi'))).toEqual(['stroke', 'fill']);
  });

  it('size, color and stroke are honored; the geometry is deterministic', () => {
    const a = icon.items('bolt', { size: 48, color: '#ff0000', stroke: 3 });
    const stroke = (a[0] as { items: VectorItem[] }).items.find((i) => i.type === 'stroke') as { color: string; width: number };
    expect(stroke.color.toLowerCase()).toBe('#ff0000');
    expect(stroke.width).toBeCloseTo(3 * (48 / 24), 6);
    expect(vertices(icon.items('star', { size: 48 }))).toEqual(vertices(icon.items('star', { size: 48 })));
  });

  it('svg(): a 24-grid <svg> string the engine reads back with one shape per part', () => {
    for (const n of ICON_NAMES) {
      const s = icon.svg(n, { size: 32, color: '#ffffff' });
      expect(s.startsWith('<svg') && s.includes('viewBox="0 0 24 24"')).toBe(true);
      const doc = parseSvg(s);
      expect(doc.found).toBe(true);
      expect(doc.shapes.length, n).toBe(s.split('<path ').length - 1);
    }
  });

  it('html layers: {{icon:…}} becomes a 1em currentColor <svg> in the markup, before the vars', async () => {
    const { substitute } = await import('../../src/render/htmlLayer');
    const asset = async (id: string) => `data:x/${id}`;
    const out = await substitute('<b>{{icon:check}} {{ icon:bolt:solid }} {{icon:rocket}} {{label}} <img src="{{asset:logo}}"></b>', { label: 'a<b', icon: 'v' }, asset, true);
    const svgs = out.match(/<svg [^]*?<\/svg>/g) ?? [];
    expect(svgs.length).toBe(2);
    expect(svgs[0]).toContain('width="1em"');
    expect(svgs[0]).toContain('stroke="currentColor"');
    expect(svgs[0]).not.toContain('fill="currentColor"');
    expect(svgs[1]).toContain('fill="currentColor"');
    expect(svgs[0]).toBe(iconSvg('check', { size: '1em' }).replace('<svg ', '<svg style="vertical-align:-0.125em" '));
    expect(out).toContain('{{icon:rocket}}'); // unknown: stays as written
    expect(out).toContain('a&lt;b');
    expect(out).toContain('src="data:x/logo"');
    // css is not markup: no expansion there
    expect(await substitute('content:"{{icon:check}}"', {}, asset, false)).toBe('content:"{{icon:check}}"');
  });

  it('refuses unknown names and bad sizes with readable errors', () => {
    expect(() => icon.layer('rocket' as 'bolt')).toThrow(/ícone desconhecido: rocket/);
    expect(() => icon.bolt({ size: 0 })).toThrow(/size/);
    expect(() => icon.bolt({ stroke: 9 })).toThrow(/stroke/);
  });
});
