import { describe, expect, it } from 'vitest';
import { layoutOnPath } from '../../src/render/textPath';
import { recordingCtx } from '../../src/procedural/testing';
import type { TextProps } from '../../src/model/schema';

// recordingCtx measures 10 px per character
const ctx = recordingCtx().ctx;
const line = (len: number, closed = false) => ({ vertices: [[0, 0], [len, 0]] as [number, number][], inTangents: [[0, 0], [0, 0]] as [number, number][], outTangents: [[0, 0], [0, 0]] as [number, number][], closed });
const props = (content: string, onPath: Partial<NonNullable<TextProps['onPath']>> & { path: NonNullable<TextProps['onPath']>['path'] }): TextProps => ({
  content, fontFamily: 'Inter', fontSize: 40, fontWeight: 700, lineHeight: 1, letterSpacing: 0, align: 'center', color: '#fff',
  onPath: { offset: 0, align: 'start', baselineShift: 0, ...onPath },
});

describe('text on a path', () => {
  it('start: letters from the path start + offset, centered on their advance', () => {
    const g = layoutOnPath(ctx, props('ABC', { path: line(1000), offset: 100 }));
    expect(g.map((x) => Math.round(x.x * 1000) / 1000)).toEqual([105, 115, 125]);
    expect(g.every((x) => x.y === 0 && x.angle === 0)).toBe(true);
  });
  it('center: centered on the middle of the path; end: ends at the end', () => {
    expect(layoutOnPath(ctx, props('ABCD', { path: line(1000), align: 'center' })).map((x) => Math.round(x.x * 1000) / 1000)).toEqual([485, 495, 505, 515]);
    expect(layoutOnPath(ctx, props('AB', { path: line(1000), align: 'end' })).map((x) => Math.round(x.x * 1000) / 1000)).toEqual([985, 995]);
  });
  it('open paths drop letters past the ends; closed paths wrap', () => {
    expect(layoutOnPath(ctx, props('ABCD', { path: line(1000), offset: -16 })).map((x) => x.ch)).toEqual(['C', 'D']);
    const wrapped = layoutOnPath(ctx, props('AB', { path: line(100, true), offset: 95 }));
    expect(wrapped).toHaveLength(2);
  });
  it('spaces advance but are not drawn; animator indices skip nothing', () => {
    const g = layoutOnPath(ctx, props('A B', { path: line(1000) }));
    expect(g.map((x) => [x.ch, x.index])).toEqual([['A', 0], ['B', 1]]);
    expect(g[1].x - g[0].x).toBeCloseTo(20);
  });
});

describe('text on a path keeps kerning', () => {
  it('advances come from prefix widths (a kerned pair stays tight)', () => {
    // "AV" kerns by −6 px: measuring letters alone would place V 6 px too far
    const kctx = { measureText: (s: string) => ({ width: s.length * 10 - (s.includes('AV') ? 6 : 0) }) } as unknown as CanvasRenderingContext2D;
    const g = layoutOnPath(kctx, props('AVA', { path: line(1000) }));
    const xs = g.map((x) => Math.round(x.x * 100) / 100);
    // A: [0,10] → 5; V: [10,14] (kerned) → 12; A: [14,24] → 19
    expect(xs).toEqual([5, 12, 19]);
  });
});
