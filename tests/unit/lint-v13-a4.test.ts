// v1.3 A4: classes still open after round 4 — a poor frame after a cover/dive, glued labels, and two false positives
// (an intentional close read as "background"; transition-gap on a frame filled by the dive's screen).
import { describe, expect, it } from 'vitest';
import { lintProject, type LintIssue, type LintRule } from '../../src/node/lint';
import { comp, ease, kf, layer, project, scene } from '../../src/sdk';

const W = 1080;
const H = 1920;
const only = (issues: LintIssue[], rule: LintRule) => issues.filter((i) => i.rule === rule);
const bg = (c = '#101317') => layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: c });

describe('thin-after-cover: a scene that comes out of a cover and stays poor', () => {
  const make = (w: number, h: number) =>
    project({ name: 't', aspect: '9:16', scenes: [
      scene('A', 2, [bg('#111318'), layer.ellipse({ name: 'Cobertura', x: 540, y: 960, width: 2400, height: 2400, color: '#1E2C66', start: 1.6, duration: 0.4, keys: { scale: [kf(0, 0, ease.in), kf(0.4, 1)] } })] as never[]),
      scene('B', 3, [bg('#1E2C66'), layer.rect({ name: 'Cartão', x: 540, y: 960, width: w, height: h, color: '#F5EFE2' })] as never[]),
    ] });
  it('content of ~9.5% of the frame for the whole scene after the cover is a warning', () => {
    expect(only(lintProject(make(700, 280)), 'thin-after-cover')).toEqual([expect.objectContaining({ severity: 'warn', path: 'scenes[1]', message: expect.stringMatching(/menos de 10%/) })]);
  });
  it('a card of ~29% of the frame is fine; so is a plain cut with no cover', () => {
    expect(only(lintProject(make(1000, 600)), 'thin-after-cover')).toEqual([]);
    const cut = make(700, 280);
    cut.scenes[0].layers.pop();
    expect(only(lintProject(cut), 'thin-after-cover')).toEqual([]);
  });
});

describe('text-touching: labels glued to each other', () => {
  const two = (y2: number) => project({ name: 'x', aspect: '9:16', scenes: [scene('a', 3, [bg(), layer.text('Pauta do dia', { name: 'Título', x: 540, y: 900, size: 60 }), layer.text('9 conflitos', { name: 'Rótulo', x: 540, y: y2, size: 40 })] as never[])] });
  it('two stacked texts with a gap under a quarter of the smaller line warn; half a line apart does not', () => {
    expect(only(lintProject(two(935)), 'text-touching')).toEqual([expect.objectContaining({ severity: 'warn', layer: 'Rótulo' })]);
    expect(only(lintProject(two(965)), 'text-touching')).toEqual([]);
  });
  it('overlapping texts stay with text-collision, side-by-side words are not stacked', () => {
    expect(only(lintProject(two(902)), 'text-touching')).toEqual([]);
    const side = project({ name: 's', aspect: '9:16', scenes: [scene('a', 3, [bg(), layer.text('R$', { name: 'Moeda', x: 400, y: 900, size: 60 }), layer.text('1.200', { name: 'Valor', x: 560, y: 900, size: 60 })] as never[])] });
    expect(only(lintProject(side), 'text-touching')).toEqual([]);
  });
});

describe('false positives of round 4', () => {
  it('empty-frame: an element framed up close for a moment is content, not the background of the whole scene', () => {
    const p = (close: boolean) => project({ name: 'c', aspect: '9:16', scenes: [scene('a', 6, [bg(), layer.rect({ name: 'Celular', x: 540, y: 960, width: 1100, height: 1960, color: '#F5EFE2', keys: { scale: close ? [kf(0, 1), kf(1.5, 1), kf(2.2, 0.6, ease.inOut)] : [kf(0, 0.6)] } })] as never[])] });
    expect(only(lintProject(p(true)), 'empty-frame')).toEqual([]);
    // a real background keeps being one: nothing else on screen is still an empty frame
    const real = project({ name: 'r', aspect: '9:16', scenes: [scene('a', 6, [bg()] as never[])] });
    expect(only(lintProject(real), 'empty-frame').length).toBeGreaterThan(0);
  });

  it('transition-gap (short window): the dive\'s screen filling the frame at the cut is content, a bare cover component is not', () => {
    const screen = comp('Tela', { width: 564, height: 1204, duration: 4 }, [layer.rect({ name: 'f', x: 282, y: 602, width: 564, height: 1204, color: '#FFFFFF' })] as never[]);
    const make = (withScreen: boolean) => project({ name: 'd', aspect: '9:16', comps: [screen], scenes: [
      scene('A', 3, [bg(), layer.component('phone-frame', { name: 'Celular', x: 540, y: 960, start: 2, duration: 1, params: withScreen ? { screenComp: screen.id } : {}, keys: { scale: [kf(0, 0.5), kf(1, 14, ease.in)] } })] as never[]),
      scene('B', 3, [bg('#FFFFFF'), layer.rect({ name: 'Cartão', x: 540, y: 960, width: 900, height: 900, color: '#F5EFE2' })] as never[]),
    ] });
    const gaps = (p: ReturnType<typeof make>) => only(lintProject(p), 'transition-gap').filter((i) => /quadros/.test(i.message));
    expect(gaps(make(true))).toEqual([]);
    expect(gaps(make(false)).length).toBeGreaterThan(0);
  });
});
