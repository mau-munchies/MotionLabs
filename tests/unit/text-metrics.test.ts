// P2-27: text width measured from the bundled fonts (lint + catalog fitting) instead of a fixed em per character.
import { describe, expect, it } from 'vitest';
import { fitSize } from '../../src/catalog/helpers';
import { lintProject } from '../../src/node/lint';
import { validateProject } from '../../src/node/io';
import { cleanFontFamily } from '../../src/model/project';
import { fontFamilyCss } from '../../src/render/assets';
import { BUNDLED_FONTS } from '../../src/render/bundledFonts';
import { ADVANCES } from '../../src/render/fontMetrics';
import { textWidthEm } from '../../src/render/textMetrics';
import { fittedFontSize } from '../../src/model/textFit';
import { evaluatedLayer } from '../../src/model/interpolate';
import { ease, kf, layer, project, scene } from '../../src/sdk';

const outOfFrame = (layers: unknown[]) =>
  lintProject(project({ name: 'm', aspect: '9:16', scenes: [scene('Título', 4, layers as never[])] })).filter((i) => i.rule === 'text-out-of-frame');

describe('textWidthEm', () => {
  it('has every bundled family and weight (regenerate with node scripts/font-metrics.mjs)', () => {
    for (const f of BUNDLED_FONTS) expect(Object.keys(ADVANCES[f.family] ?? {}).map(Number)).toEqual(f.weights);
  });

  it('display fonts really differ: Unbounded is ~2× Bebas Neue, Anton narrower than Inter', () => {
    const w = (family: string, weight = 400) => textWidthEm('LANÇAMENTO', family, weight)!;
    expect(w('Unbounded') / w('Bebas Neue')).toBeGreaterThan(1.8);
    expect(w('Anton')).toBeLessThan(w('Inter', 700) * 0.75);
    // monospace: every character is 0.6 em
    expect(textWidthEm('abc 123', 'JetBrains Mono', 400)).toBeCloseTo(7 * 0.6, 2);
  });

  it('reads CSS-style family names; an unknown family is not measured (null → the estimate)', () => {
    const plain = textWidthEm('Olá', 'Anton', 400);
    expect(textWidthEm('Olá', '"Anton", sans-serif', 400)).toBe(plain);
    expect(textWidthEm('Olá', "'anton'", 400)).toBe(plain);
    expect(textWidthEm('Olá', 'Montserrat', 400)).toBeNull();
  });

  it('weights snap to the nearest bundled one; characters outside the table count as an average letter', () => {
    expect(textWidthEm('Marca', 'Inter', 900)).toBe(textWidthEm('Marca', 'Inter', 800));
    const star = textWidthEm('a😀b', 'Inter', 400)!;
    expect(star).toBeGreaterThan(textWidthEm('ab', 'Inter', 400)! + 0.3);
  });
});

describe('lint measures the font', () => {
  it('a headline that grazes the edges is a warning, not "decorative" (QA wave 4: SUA MARCA at 170 px)', () => {
    const t = layer.text('SUA MARCA', { name: 'Título final', x: 540, y: 800, size: 170, weight: 900, color: '#FFB020' });
    expect(outOfFrame([t])).toEqual([expect.objectContaining({ severity: 'warn' })]);
  });

  it('a condensed title that fits is not flagged (the old 0.58 em estimate called it out of frame)', () => {
    // 15 characters × 0.58 × 120 = 1044 px estimated; Bebas Neue measures ~640 px
    const t = layer.text('PROMOÇÃO HOJE!!', { name: 't', x: 540, y: 800, size: 120, font: 'Bebas Neue', color: '#FFFFFF' });
    expect(outOfFrame([t])).toEqual([]);
  });

  it('a wide display font is caught where the estimate would pass it', () => {
    // 10 × 0.58 × 130 = 754 px estimated; Unbounded 900 measures ~1048 px, over the 972 px safe width
    const t = layer.text('IMPERDÍVEL', { name: 't', x: 540, y: 800, size: 130, font: 'Unbounded', weight: 900, color: '#FFFFFF' });
    expect(outOfFrame([t])).toEqual([expect.objectContaining({ severity: 'warn' })]);
  });

  it('a marquee (bigger than the frame and scrolling) stays decorative; the same text standing still is a warning (P2-28)', () => {
    const scrolling = layer.text('MARQUEE MARQUEE MARQUEE', { name: 'faixa', x: 540, y: 800, size: 200, color: '#FFFFFF', keys: { x: [kf(0, 1400, ease.linear), kf(4, -300)] } });
    expect(outOfFrame([scrolling])).toEqual([expect.objectContaining({ severity: 'info' })]);
    const still = layer.text('MOTIONLABS STUDIO', { name: 'Título final', x: 540, y: 800, size: 170, weight: 900, color: '#FFB020' });
    expect(outOfFrame([still])).toEqual([expect.objectContaining({ severity: 'warn' })]);
  });
});

describe('catalog fitting with a font', () => {
  it('fitSize measures Inter 800 by default (what the lint measures), and the given font when there is one', () => {
    const inter = fitSize('LANÇAMENTO', 200, 900);
    expect(inter).toBe(Math.floor((200 * 900) / (textWidthEm('LANÇAMENTO', 'Inter', 800)! * 200)));
    expect(fitSize('LANÇAMENTO', 200, 900, undefined, { family: 'Unbounded', weight: 900 })).toBeLessThan(inter);
    expect(fitSize('LANÇAMENTO', 200, 900, undefined, { family: 'Bebas Neue' })).toBe(200);
    // a family that is not bundled: the Inter-shaped estimate, still in the same range
    expect(Math.abs(fitSize('LANÇAMENTO', 200, 900, undefined, { family: 'Fonte Desconhecida' }) - inter)).toBeLessThan(6);
  });
});

// P3-53: fontFamily written the CSS way is normalized on validation; P3-54: info for a font nobody provides
describe('fontFamily normalization and font-unavailable', () => {
  const withText = (fontFamily: string, assets: unknown[] = []) => {
    const p = project({ name: 'f', aspect: '9:16', scenes: [scene('A', 3, [layer.text('Olá', { name: 't', x: 540, y: 900, size: 90, font: fontFamily })])] });
    return { ...p, assets: [...p.assets, ...assets] } as typeof p;
  };

  it('cleanFontFamily: quotes and CSS lists → the first family; generics and placeholders stay', () => {
    expect(cleanFontFamily('"Bebas Neue"')).toBe('Bebas Neue');
    expect(cleanFontFamily("'Anton', sans-serif")).toBe('Anton');
    expect(cleanFontFamily('sans-serif')).toBe('sans-serif');
    expect(cleanFontFamily('{{font}}')).toBe('{{font}}');
  });

  it('validateProject stores the plain family (lint, bundled fonts and the editor recognize it)', () => {
    const v = validateProject(JSON.parse(JSON.stringify(withText('"Anton", sans-serif'))));
    expect(v.ok && v.project.scenes[0].layers[0].type === 'text' && v.project.scenes[0].layers[0].props.fontFamily).toBe('Anton');
  });

  it('the render CSS takes the first family of a list that skipped validation', () => {
    expect(fontFamilyCss("'Anton', sans-serif")).toBe('"Anton", sans-serif');
    expect(fontFamilyCss('monospace')).toBe('monospace');
  });

  const unavailable = (p: ReturnType<typeof withText>) => lintProject(p).filter((i) => i.rule === 'font-unavailable');
  it('a family that is not bundled nor imported is an info (once per family); bundled, imported and generic are fine', () => {
    const p = withText('Montserrat');
    p.scenes[0].layers.push(layer.text('de novo', { name: 't2', x: 540, y: 1100, size: 90, font: 'Montserrat' }) as never);
    expect(unavailable(p)).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/"Montserrat"/) })]);
    expect(unavailable(withText('Anton'))).toEqual([]);
    expect(unavailable(withText('serif'))).toEqual([]);
    expect(unavailable(withText('Montserrat', [{ id: 'f1', type: 'font', name: 'Montserrat-Bold.ttf', path: 'assets/m.ttf', fontFamily: 'Montserrat', fontWeight: 700 }]))).toEqual([]);
  });
});

// P2-28: an opaque title bigger than the frame is a warning; `fit` keeps a swapped-in longer name inside the frame
describe('text fit', () => {
  const reel = (content: string, fit?: unknown) =>
    project({ name: 'r', aspect: '9:16', scenes: [scene('A', 3, [layer.text(content, { name: 'Título final', x: 540, y: 800, size: 170, weight: 900, color: '#FFB020', ...(fit ? { fit } : {}) } as never)])] });

  it('fittedFontSize shrinks (never grows) to the width, measured with the font; minSize stops it', () => {
    const p = { content: 'MOTIONLABS STUDIO', fontFamily: 'Inter', fontSize: 170, fontWeight: 900, letterSpacing: 0 };
    const s = fittedFontSize({ ...p, fit: { width: 900 } });
    expect(s).toBeLessThan(170);
    expect(textWidthEm(p.content, 'Inter', 900)! * s).toBeLessThanOrEqual(900);
    expect(textWidthEm(p.content, 'Inter', 900)! * (s + 0.2)).toBeGreaterThan(900);
    expect(fittedFontSize({ ...p, content: 'OI', fit: { width: 900 } })).toBe(170);
    expect(fittedFontSize({ ...p, fit: { width: 900, minSize: 150 } })).toBe(150);
    expect(fittedFontSize({ ...p, fit: null })).toBe(170);
  });

  it('fit: true becomes 90% of the frame width when the project is validated; render and lint see the fitted size', () => {
    const v = validateProject(JSON.parse(JSON.stringify(reel('MOTIONLABS STUDIO', true))));
    expect(v.ok).toBe(true);
    const t = v.ok ? v.project.scenes[0].layers[0] : null;
    expect(t?.type === 'text' && t.props.fit).toEqual({ width: 972 });
    const ev = evaluatedLayer(t!, 1);
    expect(ev.type === 'text' && ev.props.fontSize).toBeLessThan(170);
  });

  it('the overflowing name without fit is a warning; with fit it is clean', () => {
    const lintOut = (p: ReturnType<typeof reel>) => lintProject(p).filter((i) => i.rule === 'text-out-of-frame');
    expect(lintOut(reel('MOTIONLABS STUDIO'))).toEqual([expect.objectContaining({ severity: 'warn', fix: expect.stringMatching(/fit/) })]);
    expect(lintOut(reel('MOTIONLABS STUDIO', true))).toEqual([]);
  });
});

describe('variable faces ("Inter Variable") are the bundled families', () => {
  it('measured with the nearest static weight, and not reported as unavailable', () => {
    expect(textWidthEm('Marca', 'Inter Variable', 680)).toBe(textWidthEm('Marca', 'Inter', 700));
    const p = project({ name: 'v', aspect: '9:16', scenes: [scene('a', 2, [layer.text('Marca', { font: 'Inter Variable', weight: 650, size: 120 })] as never[])] });
    expect(lintProject(p).filter((i) => i.rule === 'font-unavailable')).toEqual([]);
  });
});
