// v1.1 item 3 (dev2): "texto vivo" — rich text spans, typing with a caret, scramble, swap, the ink box.
import { describe, expect, it } from 'vitest';
import { normalizeProject } from '../../src/model/project';
import { parseProject, TextAnimatorSchema } from '../../src/model/schema';
import {
  activeSpans,
  animatorActive,
  caretVisible,
  scrambleEnd,
  scrambleGlyph,
  spanLines,
  swapEnd,
  swapState,
  typedCount,
  typingEnd,
} from '../../src/model/textAnimatorLive';
import { fittedFontSize } from '../../src/model/textFit';
import { lintProject } from '../../src/node/lint';
import { layer, project, scene, textAnim } from '../../src/sdk';

const typing = (o: object) => TextAnimatorSchema.shape.typing.unwrap().unwrap().parse(o);
const scrambleOf = (o: object) => TextAnimatorSchema.shape.scramble.unwrap().unwrap().parse(o);
const swapOf = (o: object) => TextAnimatorSchema.shape.swap.unwrap().unwrap().parse(o);

describe('rich text spans', () => {
  it('spans are drawn only while their text equals content; lines cut across spans', () => {
    const spans = [{ text: 'Made for the way you ' }, { text: 'think', color: '#FBC751', italic: true }];
    expect(activeSpans({ content: 'Made for the way you think', spans })).toBe(spans);
    // content edited alone (the editor, a template param): back to plain text
    expect(activeSpans({ content: 'Made for you', spans })).toBeNull();
    expect(activeSpans({ content: 'x', spans: [] })).toBeNull();
    const lines = spanLines([{ text: 'one ' }, { text: 'two\nthree', weight: 900 }, { text: ' four' }]);
    expect(lines.map((l) => l.map((s) => s.text))).toEqual([['one ', 'two'], ['three', ' four']]);
    expect(lines[1][0].weight).toBe(900);
  });

  it('layer.text takes runs: content is the joined text; anchor/box shortcuts', () => {
    const l = layer.text(['Made for the way you ', { text: 'think', color: '#FBC751' }], { anchor: 'left', box: 'ink' }) as unknown as {
      anchorX: number; props: { content: string; spans: unknown[]; box: string };
    };
    expect(l.props.content).toBe('Made for the way you think');
    expect(l.props.spans).toHaveLength(2);
    expect(l.anchorX).toBe(0);
    expect(l.props.box).toBe('ink');
    expect((layer.text('a', { anchor: 'right' }) as unknown as { anchorX: number }).anchorX).toBe(1);
    // an explicit anchorX wins over the shortcut
    expect((layer.text('a', { anchor: 'right', anchorX: 0.25 }) as unknown as { anchorX: number }).anchorX).toBe(0.25);
  });

  it('a project written with spans and no content gets content from them; old projects parse unchanged', () => {
    const p = project({ name: 't', scenes: [scene('A', 2, [layer.text('plain')])] });
    const raw = JSON.parse(JSON.stringify(p));
    raw.scenes[0].layers[0].props.content = '';
    raw.scenes[0].layers[0].props.spans = [{ text: 'a ' }, { text: 'b', color: '#ff0000' }];
    const parsed = parseProject(raw);
    normalizeProject(parsed);
    expect((parsed.scenes[0].layers[0].props as { content: string }).content).toBe('a b');
    const old = parseProject(JSON.parse(JSON.stringify(p)));
    expect(old.scenes[0].layers[0].props).not.toHaveProperty('spans');
    expect(old.scenes[0].layers[0].props).not.toHaveProperty('box');
  });

  it('fit measures each span with its weight', () => {
    const base = { content: 'Made for you', fontFamily: 'Inter', fontSize: 200, fontWeight: 400, letterSpacing: 0, fit: { width: 900 } };
    const light = fittedFontSize({ ...base, spans: [{ text: 'Made for ' }, { text: 'you' }] });
    const heavy = fittedFontSize({ ...base, spans: [{ text: 'Made for ' }, { text: 'you', weight: 900 }] });
    expect(heavy).toBeLessThan(light);
    expect(fittedFontSize({ ...base, spans: [{ text: 'Made for ' }, { text: 'you' }] })).toBe(fittedFontSize(base));
  });
});

describe('typing', () => {
  const ty = typing({ delay: 0.5, cps: 10, caret: { blink: 1 } });
  it('characters appear at delay + k / cps; spaces cost no time', () => {
    const text = 'ab cd';
    expect(typedCount(ty, text, 0.49)).toBe(0);
    expect(typedCount(ty, text, 0.5)).toBe(1);
    expect(typedCount(ty, text, 0.6)).toBe(2);
    expect(typedCount(ty, text, 0.7)).toBe(3);
    expect(typedCount(ty, text, 9)).toBe(4);
    expect(typingEnd(ty, text)).toBeCloseTo(0.8);
    // duration: the whole text spread over it
    expect(typingEnd(typing({ duration: 2 }), 'abcd')).toBeCloseTo(1.5);
  });

  it('the caret is solid while typing and blinks before and after', () => {
    const text = 'abcd'; // typed 0.5 … 0.8, done at 0.9
    expect([0.6, 0.7, 0.85].every((t) => caretVisible(ty, text, t))).toBe(true);
    expect(caretVisible(ty, text, 0.1)).toBe(true);
    expect(caretVisible(ty, text, 0.4)).toBe(true);
    expect(caretVisible(ty, text, 1.2)).toBe(true);
    expect(caretVisible(ty, text, 1.5)).toBe(false);
    expect(caretVisible(ty, text, 1.95)).toBe(true);
    expect(caretVisible(typing({ cps: 10, caret: { blink: 0 } }), text, 1.5)).toBe(true);
    expect(caretVisible(typing({ cps: 10 }), text, 0.2)).toBe(false);
  });

  it('textAnim.typewriter: cps / duration / the old stagger, caret on request', () => {
    const a = textAnim.typewriter({ cps: 14, delay: 0.4, caret: { color: '#FBC751' } });
    expect(a.in).toBeNull();
    expect(a.typing).toMatchObject({ delay: 0.4, cps: 14, caret: { color: '#FBC751', blink: 1 } });
    expect(textAnim.typewriter({ stagger: 0.05 }).typing).toMatchObject({ cps: 20, caret: null });
    expect(textAnim.typewriter({ duration: 2 }).typing).toMatchObject({ duration: 2 });
    expect(animatorActive(textAnim.typewriter())).toBe(true);
    expect(() => TextAnimatorSchema.parse(a)).not.toThrow();
  });
});

describe('scramble', () => {
  const sc = scrambleOf({ delay: 0.2, duration: 0.6, stagger: 0.1, glyphs: 6, charset: 'XYZ' });
  it('hidden before its start, random glyphs from the charset while scrambling, then the real letter', () => {
    expect(scrambleGlyph(sc, 1, 2, 2, 0.3, 'A').ch).toBeNull(); // starts at 0.4
    const g = scrambleGlyph(sc, 1, 2, 2, 0.5, 'A');
    expect(g.settled).toBe(false);
    expect('XYZ').toContain(g.ch);
    expect(scrambleGlyph(sc, 1, 2, 2, 1.0, 'A')).toEqual({ ch: 'A', settled: true });
    // lowercase letters scramble in lowercase
    expect('xyz').toContain(scrambleGlyph(sc, 1, 0, 0, 0.3, 'a').ch);
    expect(scrambleEnd(sc, 5)).toBeCloseTo(1.2);
  });

  it('deterministic: the same seed gives the same glyphs, another seed differs somewhere', () => {
    const seq = (seed: number) => Array.from({ length: 30 }, (_, i) => scrambleGlyph(sc, seed, 0, i % 5, 0.2 + (i % 6) * 0.1, 'Q').ch).join('');
    expect(seq(3)).toBe(seq(3));
    expect(seq(3)).not.toBe(seq(4));
  });

  it('together: every letter scrambles from the delay and they settle one by one', () => {
    const t = scrambleOf({ delay: 0, duration: 0.5, stagger: 0.2, together: true });
    expect(scrambleGlyph(t, 1, 3, 3, 0.05, 'A').ch).not.toBeNull();
    expect(scrambleGlyph(t, 1, 3, 3, 1.05, 'A').settled).toBe(false);
    expect(scrambleGlyph(t, 1, 3, 3, 1.1, 'A').settled).toBe(true);
  });
});

describe('swap', () => {
  const sw = swapOf({ to: 'depois', at: 1, duration: 0.4, stagger: 0.05 });
  it('the old letters leave upward, the new ones arrive from below', () => {
    expect(swapState(sw, 0, 0.99, 'out')).toEqual({ dy: -0, opacity: 1 });
    expect(swapState(sw, 0, 1.4, 'out').opacity).toBe(0);
    expect(swapState(sw, 0, 1.0, 'in').opacity).toBe(0);
    expect(swapState(sw, 0, 1.0, 'in').dy).toBeCloseTo(0.9);
    expect(swapState(sw, 0, 2, 'in')).toEqual({ dy: 0, opacity: 1 });
    expect(swapEnd(sw, 5, 6)).toBeCloseTo(1 + 0.4 * 0.35 + 5 * 0.05 + 0.4);
  });

  it('textAnim.swap and swap on an entrance preset', () => {
    const a = textAnim.swap('depois', 1.5);
    expect(a.swap).toMatchObject({ to: 'depois', at: 1.5, duration: 0.45 });
    expect(a.clip).toBe(true);
    const r = textAnim.rise({ swap: { to: 'B', at: 2 } });
    expect(r.in).not.toBeNull();
    expect(r.swap?.to).toBe('B');
    expect(() => textAnim.swap(undefined as never, 1)).toThrow(/swap/);
  });
});

describe('lint knows the live animators', () => {
  const lint = (l: ReturnType<typeof layer.text>) => lintProject(project({ name: 't', aspect: '16:9', scenes: [scene('A', 4, [l])] }));
  it('a swap to a longer text is measured for the frame', () => {
    const ok = lint(layer.text('curto', { x: 960, y: 540, size: 120 }));
    expect(ok.filter((i) => i.rule === 'text-out-of-frame')).toHaveLength(0);
    const long = lint(layer.text('curto', { x: 960, y: 540, size: 120, animate: textAnim.swap('um texto muito mais comprido que o quadro', 1) }));
    expect(long.filter((i) => i.rule === 'text-out-of-frame').length).toBeGreaterThan(0);
  });

  it('typing counts as motion (like an entrance): no still stretch while it types', () => {
    const pacing = (animate: ReturnType<typeof textAnim.typewriter> | null) =>
      lint(layer.text('npm install motionlabs', { x: 960, y: 540, size: 150, animate })).filter((i) => i.rule === 'pacing');
    expect(pacing(null)).toHaveLength(1);
    // 21 letters at 8/s: moving until ~2.6 s of 4
    expect(pacing(textAnim.typewriter({ cps: 8 }))).toHaveLength(0);
  });
});

describe('swap through a list of words (v1.1 R-3)', () => {
  const sw = TextAnimatorSchema.shape.swap.unwrap().unwrap().parse({ to: ['rápido', 'simples', 'seu'], at: 1, every: 1.5 });
  it('steps through the words in order, from the layer text, and stays on the last', async () => {
    const { swapStep, swapEnd, swapTargets, swapEvery } = await import('../../src/model/textAnimatorLive');
    expect(swapStep(sw, 'antes', 0.9)).toBeNull();
    expect(swapStep(sw, 'antes', 1.2)).toEqual({ from: 'antes', to: 'rápido', at: 1, index: 0 });
    expect(swapStep(sw, 'antes', 2.6)).toEqual({ from: 'rápido', to: 'simples', at: 2.5, index: 1 });
    expect(swapStep(sw, 'antes', 9)).toEqual({ from: 'simples', to: 'seu', at: 4, index: 2 });
    expect(swapTargets({ to: 'um' })).toEqual(['um']);
    expect(swapEvery({ duration: 0.45 })).toBe(1.2);
    expect(swapEnd(sw, 3, 3)).toBeGreaterThan(4);
  });

  it('textAnim.swap takes a list; the lint measures the widest word', () => {
    const a = textAnim.swap(['rápido', 'um texto muito mais comprido que o quadro inteiro'], 1, { every: 1 });
    expect(a.swap).toMatchObject({ to: ['rápido', 'um texto muito mais comprido que o quadro inteiro'], every: 1 });
    expect(() => textAnim.swap([] as never, 1)).toThrow(/lista/);
    const issues = lintProject(project({ name: 't', aspect: '16:9', scenes: [scene('A', 5, [layer.text('curto', { x: 960, y: 540, size: 120, animate: a })])] }));
    expect(issues.some((i) => i.rule === 'text-out-of-frame')).toBe(true);
  });
});

describe('editor: texto vivo helpers', () => {
  it('one live effect at a time; "none" drops an animator left empty, keeps one with an entrance', async () => {
    const { effectOf, setEffect } = await import('../../src/editor/textLive');
    const l = project({ name: 't', scenes: [scene('A', 2, [layer.text('Oi')])] }).scenes[0].layers[0] as never as Parameters<typeof setEffect>[0];
    expect(effectOf(l.props.animator)).toBe('none');
    setEffect(l, 'typing');
    expect(effectOf(l.props.animator)).toBe('typing');
    expect(l.props.animator?.typing).toMatchObject({ cps: 14, delay: 0.3, caret: { blink: 1 } });
    setEffect(l, 'scramble');
    expect(l.props.animator?.typing).toBeNull();
    expect(l.props.animator?.scramble?.glyphs).toBe(8);
    setEffect(l, 'swap');
    expect(l.props.animator?.swap?.to).toEqual(['novo']);
    setEffect(l, 'none');
    expect(l.props.animator).toBeNull();
    l.props.animator = textAnim.rise();
    setEffect(l, 'typing');
    setEffect(l, 'none');
    expect(l.props.animator?.in).not.toBeNull();
    expect(() => TextAnimatorSchema.parse(l.props.animator)).not.toThrow();
  });

  it('highlight a word = three runs, content kept in sync; no runs = plain text', async () => {
    const { highlightWord, setSpans } = await import('../../src/editor/textLive');
    expect(highlightWord('Made for the way you think', 'think', '#FBC751')).toEqual([
      { text: 'Made for the way you ' }, { text: 'think', color: '#FBC751', weight: 800 },
    ]);
    expect(highlightWord('abc', 'zzz', '#fff')).toBeNull();
    const l = project({ name: 't', scenes: [scene('A', 2, [layer.text('a b c')])] }).scenes[0].layers[0] as never as Parameters<typeof setSpans>[0];
    setSpans(l, [{ text: 'x ' }, { text: 'y', color: '#ff0000' }]);
    expect(l.props.content).toBe('x y');
    expect(activeSpans(l.props)).toHaveLength(2);
    setSpans(l, null);
    expect(l.props.spans).toBeNull();
  });
});
