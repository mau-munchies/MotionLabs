import { describe, expect, it } from 'vitest';
import { springPosition } from '../../src/model/easing';
import {
  analyzeFrameDiffs,
  contrastRatio,
  formatLint,
  lintProject,
  pacingMotions,
  minDamping,
  springOvershoot,
  type FrameDiffs,
  type LintRule,
} from '../../src/node/lint';
import { comp, ease, expr, kf, layer, motion, project, scene, textAnim, transitions, type LayerSpec } from '../../src/sdk';
import { vectorLayerFromSvg } from '../../src/node/svgImport';

/** 9:16, 1080×1920, background #0f1115 */
const proj = (...scenes: ReturnType<typeof scene>[]) => project({ name: 't', aspect: '9:16', scenes });
const only = (p: ReturnType<typeof proj>, rule: LintRule) => lintProject(p, { rules: { [rule]: true } }).filter((i) => i.rule === rule);
const box = (o: Partial<Parameters<typeof layer.rect>[0]> = {}) => layer.rect({ x: 540, y: 960, width: 200, height: 200, ...o });

describe('linear-motion', () => {
  it('warns on a linear move, suggests expoOut for an entrance; eased moves pass', () => {
    const issues = only(proj(scene('a', 2, [box({ keys: { x: [kf(0, 0), kf(0.5, 540)] } })])), 'linear-motion');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'warn', path: 'scenes[0].layers[0].keyframes["x"]', time: 0 });
    expect(issues[0].fix).toMatch(/expoOut/);
    expect(only(proj(scene('a', 2, [box({ keys: { x: [kf(0, 0, ease.expoOut), kf(0.5, 540)] } })])), 'linear-motion')).toEqual([]);
  });

  it('is info for continuous spins, loops, slow drifts and drifts that ride an eased move', () => {
    const sev = (o: Partial<Parameters<typeof layer.rect>[0]>) => only(proj(scene('a', 3, [box(o)])), 'linear-motion').map((i) => i.severity);
    expect(sev({ keys: motion.spin(2, 360) })).toEqual(['info']);
    expect(sev({ keys: { x: [kf(0, 0), kf(0.5, 540)] }, expressions: { x: expr.loop() } })).toEqual(['info']);
    expect(sev({ keys: { y: [kf(0, 960), kf(0.8, 940)] } })).toEqual(['info']);
    expect(sev({ keys: { y: [kf(0, 2400, ease.expoIn), kf(0.4, 960)], x: [kf(0, 700), kf(0.4, 400)] } })).toEqual(['info']);
    // a one-frame jump is a cut, not a move
    expect(sev({ keys: { x: [kf(0, 0), kf(1 / 30, 540)] } })).toEqual([]);
  });
});

describe('overshoot', () => {
  it('springOvershoot is exact for springPosition and minDamping reaches the limit', () => {
    for (const [k, d] of [[200, 12], [170, 14], [300, 8]]) {
      let peak = 0;
      for (let t = 0; t < 3; t += 1e-4) peak = Math.max(peak, springPosition(t, k, d, 1) - 1);
      expect(springOvershoot(k, d, 1)).toBeCloseTo(peak, 4);
    }
    expect(springOvershoot(200, 30, 1)).toBe(0);
    const d = minDamping(200, 1, 0.02);
    expect(springOvershoot(200, d, 1)).toBeLessThanOrEqual(0.02);
    expect(springOvershoot(200, d - 1, 1)).toBeGreaterThan(0.02);
  });

  it('warns on a wobbly spring (>30%), info on the guide\'s lively spring and on pops from zero, nothing on soft', () => {
    const run = (keys: Record<string, ReturnType<typeof kf>[]>) => only(proj(scene('a', 2, [box({ keys })])), 'overshoot');
    const wobbly = run({ y: [kf(0, 1400, ease.spring(200, 7)), kf(0.8, 960)] });
    expect(wobbly).toHaveLength(1);
    expect(wobbly[0]).toMatchObject({ severity: 'warn', path: 'scenes[0].layers[0].keyframes["y"][0]' });
    expect(wobbly[0].fix).toMatch(/damping ≥ \d+/);
    expect(run({ y: [kf(0, 1400, ease.bouncy), kf(0.8, 960)] })[0].severity).toBe('info');
    expect(run({ y: [kf(0, 1400, ease.backOut), kf(0.8, 960)] })[0].severity).toBe('info');
    // pop from zero: scale and the rotation riding on it stay info, one issue per layer
    const pop = run({ scale: [kf(0, 0, ease.spring(200, 7)), kf(0.6, 1)], rotation: [kf(0, 30, ease.spring(200, 7)), kf(0.6, 0)] });
    expect(pop).toHaveLength(1);
    expect(pop[0].severity).toBe('info');
    expect(run({ y: [kf(0, 1400, ease.soft), kf(0.8, 960)] })).toEqual([]);
    expect(run({ opacity: [kf(0, 0, ease.spring(200, 5)), kf(0.5, 1)] })).toEqual([]); // clamped: invisible
  });
});

describe('simultaneous-start', () => {
  const three = (gap: number) =>
    proj(scene('a', 2, [0, 1, 2].map((i) => box({ name: `b${i}`, y: 400 + i * 300, keys: motion.fadeIn(0.2 + i * gap) }))));
  it('warns when 3 layers start on the same frame, not when staggered', () => {
    const issues = only(three(0), 'simultaneous-start');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'warn', path: 'scenes[0]', time: 0.2 });
    expect(issues[0].message).toMatch(/"b0", "b1", "b2"/);
    expect(only(three(0.06), 'simultaneous-start')).toEqual([]);
  });
});

describe('long-hold and final-hold', () => {
  it('long-hold: a frozen stretch in the middle; secondary motion or the final hold do not count', () => {
    const frozen = proj(scene('a', 3, [box({ keys: motion.fadeIn(0, 0.4) })]), scene('b', 1.5, [box({ keys: motion.fadeIn(0, 0.3) })]));
    const issues = only(frozen, 'long-hold');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ time: 0.4, path: 'scenes[0]' });
    expect(issues[0].message).toMatch(/2\.6 s/);
    const floating = proj(
      scene('a', 3, [box({ keys: motion.fadeIn(0, 0.4), expressions: { y: expr.oscillate(0.5, 12) } })]),
      scene('b', 1.5, [box({ keys: motion.fadeIn(0, 0.3) })]),
    );
    expect(only(floating, 'long-hold')).toEqual([]);
  });

  it('final-hold: warns when the last main move ends too close to the end; slow drifts are fine', () => {
    expect(only(proj(scene('a', 2, [box({ keys: motion.fadeIn(1.6, 0.3) })])), 'final-hold')).toMatchObject([
      { severity: 'warn', time: 1.9 },
    ]);
    expect(only(proj(scene('a', 2, [box({ keys: motion.fadeIn(0, 0.4) })])), 'final-hold')).toEqual([]);
    const drift = box({ keys: { ...motion.fadeIn(0, 0.4), y: [kf(0.4, 960), kf(2, 940)] } });
    expect(only(proj(scene('a', 2, [drift])), 'final-hold')).toEqual([]);
  });
});

describe('reading-time', () => {
  const words = 'Olá mundo bonito'; // 14 characters → 0.4 + 0.7 = 1.1 s
  it('warns when the text is readable for less than 0.4 s + 0.05 s/char', () => {
    const issues = only(proj(scene('a', 0.8, [layer.text(words, { x: 540, y: 960, keys: motion.fadeIn(0, 0.3) })])), 'reading-time');
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toMatch(/14 caracteres.*0\.5 s.*1\.1 s/);
    expect(only(proj(scene('a', 3, [layer.text(words, { x: 540, y: 960, keys: motion.fadeIn(0, 0.3) })])), 'reading-time')).toEqual([]);
  });

  it('counts from the end of the text animator entrance; slow drift does not stop reading; decorative text is skipped', () => {
    const animated = layer.text(words, { x: 540, y: 960, animate: { unit: 'letter', order: 'forward', seed: 1, clip: false, in: {
      delay: 0, duration: 0.5, stagger: 0.05, easing: ease.expoOut, x: 0, y: 1, scale: 1, rotation: 0, opacity: 0 }, out: null } });
    // entrance ends at 0.5 + 15 × 0.05 = 1.25 s; scene 2 s → 0.75 s readable
    expect(only(proj(scene('a', 2, [animated])), 'reading-time')).toHaveLength(1);
    const drifting = layer.text(words, { x: 540, y: 960, keys: { y: [kf(0, 960), kf(2, 930)] } });
    expect(only(proj(scene('a', 2, [drifting])), 'reading-time')).toEqual([]);
    const ghost = layer.text(words, { x: 540, y: 960, opacity: 0.2 });
    expect(only(proj(scene('a', 0.5, [ghost])), 'reading-time')).toEqual([]);
  });
});

describe('text placement and size', () => {
  it('text-out-of-frame: warns for a box past the 5% margin; oversized marquee text is info only while it scrolls', () => {
    const out = only(proj(scene('a', 2, [layer.text('Lançamento', { x: 120, y: 960, size: 90 })])), 'text-out-of-frame');
    expect(out).toMatchObject([{ severity: 'warn', path: 'scenes[0].layers[0]' }]);
    const marquee = layer.text('SEM AÇÚCAR • '.repeat(6), { x: 540, y: 960, size: 80, keys: { x: [kf(0, 1600, ease.linear), kf(2, -500)] } });
    expect(only(proj(scene('a', 2, [marquee])), 'text-out-of-frame')[0].severity).toBe('info');
    // the same text standing still is a headline that does not fit (P2-28)
    const still = layer.text('SEM AÇÚCAR • '.repeat(6), { x: 540, y: 960, size: 80 });
    expect(only(proj(scene('a', 2, [still])), 'text-out-of-frame')[0].severity).toBe('warn');
    expect(only(proj(scene('a', 2, [layer.text('Oi', { x: 540, y: 960 })])), 'text-out-of-frame')).toEqual([]);
  });

  it('text-out-of-frame follows the parent transform', () => {
    const ctrl = layer.null({ id: 'g', x: 1000, y: 960 });
    const child = layer.text('Oi', { parent: 'g', x: 0, y: 0, size: 90 });
    expect(only(proj(scene('a', 2, [ctrl, child])), 'text-out-of-frame')).toHaveLength(1);
  });

  it('text-in-corner', () => {
    expect(only(proj(scene('a', 2, [layer.text('Oi', { x: 120, y: 150, size: 60 })])), 'text-in-corner')).toHaveLength(1);
    expect(only(proj(scene('a', 2, [layer.text('Oi', { x: 540, y: 150, size: 60 })])), 'text-in-corner')).toEqual([]);
  });

  it('tiny-text: 3% of the height in portrait, 2.5% in landscape', () => {
    expect(only(proj(scene('a', 2, [layer.text('pequeno', { x: 540, y: 960, size: 40 })])), 'tiny-text')).toMatchObject([
      { path: 'scenes[0].layers[0].props.fontSize' },
    ]);
    expect(only(proj(scene('a', 2, [layer.text('ok', { x: 540, y: 960, size: 80 })])), 'tiny-text')).toEqual([]);
    const wide = project({ name: 'w', aspect: '16:9', scenes: [scene('a', 2, [layer.text('ok', { x: 960, y: 540, size: 30 })])] });
    expect(only(wide, 'tiny-text')).toEqual([]);
  });
});

describe('contrast', () => {
  it('WCAG ratio', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('checks against the opaque shape behind the text, else the video background', () => {
    const dark = only(proj(scene('a', 2, [layer.text('Olá', { x: 540, y: 960, color: '#333333' })])), 'contrast');
    expect(dark).toHaveLength(1);
    expect(dark[0].message).toMatch(/o fundo do vídeo #0f1115/);
    const onCard = only(
      proj(scene('a', 2, [box({ name: 'Card', width: 900, height: 400, color: '#ffffff' }), layer.text('Olá', { x: 540, y: 960, color: '#eeeeee' })])),
      'contrast',
    );
    expect(onCard[0].message).toMatch(/"Card" #ffffff/);
    expect(onCard[0].fix).toMatch(/#111111/);
    const fine = proj(scene('a', 2, [box({ width: 900, height: 400, color: '#111111' }), layer.text('Olá', { x: 540, y: 960 })]));
    expect(only(fine, 'contrast')).toEqual([]);
  });

  it('a giant tone-on-tone ghost word is info, not a warning', () => {
    const ghost = layer.text('AGUA', { x: 540, y: 960, size: 400, color: '#1a1d22' });
    expect(only(proj(scene('a', 2, [ghost])), 'contrast')).toMatchObject([{ severity: 'info' }]);
  });
});

describe('crossfade-only', () => {
  const cover = (o: Partial<Parameters<typeof layer.rect>[0]>) => layer.rect({ x: 540, y: 960, width: 1200, height: 2100, color: '#000000', fromEnd: 0.4, ...o });
  it('is info when the top layer at the end of a scene only fades over the frame', () => {
    const fade = cover({ keys: motion.fadeIn(0, 0.4) });
    expect(only(proj(scene('a', 2, [box(), fade]), scene('b', 1, [box()])), 'crossfade-only')).toMatchObject([
      { severity: 'info', path: 'scenes[0].layers[1]' },
    ]);
    const circle = transitions.circle({ color: '#000000', width: 1080, height: 1920 });
    expect(only(proj(scene('a', 2, [box(), circle]), scene('b', 1, [box()])), 'crossfade-only')).toEqual([]);
  });
});

describe('options and output', () => {
  const p = proj(scene('a', 0.8, [layer.text('Olá mundo bonito', { x: 540, y: 960, size: 40, color: '#333333' })]));
  it('rules can be turned off or re-ranked; issues sort by severity then time', () => {
    const all = lintProject(p);
    expect(all.some((i) => i.rule === 'contrast')).toBe(true);
    expect(lintProject(p, { rules: { contrast: false } }).some((i) => i.rule === 'contrast')).toBe(false);
    const ranked = lintProject(p, { rules: { 'tiny-text': 'error' } });
    expect(ranked[0]).toMatchObject({ rule: 'tiny-text', severity: 'error' });
    const order = { error: 0, warn: 1, info: 2 };
    for (let i = 1; i < all.length; i++) expect(order[all[i - 1].severity]).toBeLessThanOrEqual(order[all[i].severity]);
    expect(lintProject(p, { thresholds: { contrast: 1.2 } }).some((i) => i.rule === 'contrast')).toBe(false); // #333 on #0f1115 ≈ 1.49:1
  });

  it('formatLint shows warnings in full and summarizes infos', () => {
    const text = formatLint(lintProject(p));
    expect(text).toMatch(/^0 erros, \d+ avisos/);
    expect(text).toMatch(/warn .* reading-time .*\n .*\n +→ /);
    expect(formatLint([])).toMatch(/Nenhum/);
  });

  it('the SDK example layers of the presets lint clean of warnings', () => {
    const clean = proj(scene('a', 3, [
      layer.text('Lançamento', { x: 540, y: 900, size: 110, keys: motion.fadeIn(0.1) }) as LayerSpec,
      box({ y: 1300, keys: motion.popIn(0.2) }),
    ]));
    // preset snippets are building blocks: pacing and empty frames are judged on whole videos
    expect(lintProject(clean, { rules: { 'film-silent': false, pacing: false, 'empty-frame': false, 'empty-first-frame': false } }).filter((i) => i.severity !== 'info')).toEqual([]);
  });
});

describe('vector layers', () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect id="card" x="0" y="0" width="400" height="400" fill="#ffffff"/></svg>';
  it('tolerates vector layers: exact bounds, no color guess behind text, item keyframes count as motion', () => {
    const vec = vectorLayerFromSvg(SVG, { x: 540, y: 960, keys: { 'props.items.card.opacity': [kf(0, 0, ease.inOut), kf(0.4, 1)] } });
    const text = layer.text('Olá', { x: 540, y: 960, color: '#eeeeee', keys: motion.fadeIn(0.4) });
    const p = proj(scene('a', 3, [vec, text]), scene('b', 1, [box({ keys: motion.fadeIn(0) })]));
    const issues = lintProject(p);
    expect(issues.filter((i) => i.rule === 'contrast')).toEqual([]); // a vector behind: cannot judge from JSON
    expect(issues.filter((i) => i.rule === 'long-hold')).toHaveLength(1); // 0.8 → 3 s frozen
    const off = vectorLayerFromSvg(SVG, { x: 1000, y: 960 });
    expect(() => lintProject(proj(scene('a', 2, [off])))).not.toThrow();
  });
});

describe('analyzeFrameDiffs (pixel rules)', () => {
  const series = (n: number, base: number, fps = 30, cuts: number[] = []): FrameDiffs => ({
    fps, frames: n, cuts, d: Array.from({ length: n }, (_, i) => (i ? base : 0)), s: Array.from({ length: n }, (_, i) => (i > 1 ? base * 2 : 0)),
  });

  it('finds a one-frame pop against steady motion', () => {
    const fd = series(60, 0.004);
    fd.d[30] = 0.2;
    fd.d[31] = 0.2;
    fd.s[31] = 0.006; // frames 29 and 31 are alike
    const issues = analyzeFrameDiffs(fd);
    expect(issues).toMatchObject([{ rule: 'pixel-pop', path: 'frames[30]', time: 1 }]);
    expect(analyzeFrameDiffs(series(60, 0.05))).toEqual([]); // fast but continuous motion
  });

  it('flags a flash at a scene cut but not a normal cut', () => {
    const cut = series(90, 0.004, 30, [45]);
    cut.d[45] = 0.5; // the cut itself
    expect(analyzeFrameDiffs(cut)).toEqual([]);
    cut.d[46] = 0.45; // frame 45 differs from both neighbours
    cut.s[46] = 0.3;
    expect(analyzeFrameDiffs(cut)).toMatchObject([{ rule: 'pixel-flash', path: 'frames[45]' }]);
  });

  it('reports frozen stretches longer than 1 s, except at the end', () => {
    const fd = series(150, 0.01);
    for (let i = 21; i <= 70; i++) fd.d[i] = 0; // frames 20..70 identical (1.67 s)
    for (let i = 101; i < 150; i++) fd.d[i] = 0; // final hold
    expect(analyzeFrameDiffs(fd)).toMatchObject([{ rule: 'pixel-static', path: 'frames[20..70]', time: 0.67 }]);
    expect(analyzeFrameDiffs(fd, { rules: { 'pixel-static': false } })).toEqual([]);
  });
});

describe('dry run 2: tiny-text tiers and text inside comps', () => {
  const lintOf = (layers: unknown[], comps: unknown[] = []) =>
    lintProject(project({ name: 't', aspect: '9:16', scenes: [scene('a', 4, layers as never[])], comps: comps as never[] }))
      .filter((i) => i.rule === 'tiny-text');

  it('below ~75% of the minimum warns; between that and the minimum is info (secondary text)', () => {
    // 9:16 1080×1920: minimum ~58 px, hard floor ~43 px
    expect(lintOf([layer.text('rodapé legal', { x: 540, y: 1600, size: 30, duration: 4 })])[0]).toMatchObject({ severity: 'warn', message: expect.stringMatching(/ilegível/) });
    expect(lintOf([layer.text('legenda menor', { x: 540, y: 1600, size: 48, duration: 4 })])[0]).toMatchObject({ severity: 'info', message: expect.stringMatching(/texto secundário/) });
    expect(lintOf([layer.text('Título grande', { x: 540, y: 900, size: 120, duration: 4 })])).toEqual([]);
  });

  it('text inside a comp is checked at the size it is drawn (comp scaled down → its text shrinks)', () => {
    const phone = comp('Cartão', { width: 600, height: 1200, duration: 4, id: 'cp_cel' }, [layer.text('Pedido confirmado', { x: 300, y: 600, size: 60 })]);
    // drawn at half size: 60 px → 30 px on screen
    const issues = lintOf([layer.comp(phone, { x: 540, y: 960, width: 300, height: 600 })], [phone]);
    expect(issues).toEqual([expect.objectContaining({ severity: 'warn', path: 'comps[0].layers[0].props.fontSize', message: expect.stringMatching(/30 px na tela dentro de "Cartão" \(desenhada a 50%\)/) })]);
    // drawn at full size: fine
    expect(lintOf([layer.comp(phone, { x: 540, y: 960 })], [phone])).toEqual([]);
  });
});

describe('QA P3-39 / P3-40: video lint', () => {
  const clip = { id: 'as_v', originalName: 'c.mp4', relativePath: 'assets/c.mp4', type: 'video' as const, hash: 'a'.repeat(64), width: 640, height: 360, fps: 30, duration: 4, hasAudio: true };
  const lintVideo = (layers: unknown[], comps: unknown[] = []) =>
    lintProject(project({ name: 'v', aspect: '9:16', assets: [clip], comps: comps as never[], scenes: [scene('a', 5, layers as never[])] })).filter((i) => i.rule === 'video');

  it('a time remap past the end of the clip warns with the stretch where the image freezes', () => {
    const issues = lintVideo([layer.video(clip, { width: 640, duration: 5, muted: true, timeRemap: [kf(0, 0, ease.linear), kf(5, 100)] })]);
    expect(issues).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/passa do fim do vídeo \(4 s\) entre 0\.2\d? e 4\.97 s/) })]);
    expect(lintVideo([layer.video(clip, { width: 640, duration: 4, muted: true, timeRemap: [kf(0, 0, ease.linear), kf(4, 4)] })])).toEqual([]);
  });

  it('audio of remapped or nested video layers that would be lost is reported; muted silences it', () => {
    expect(lintVideo([layer.video(clip, { width: 640, duration: 4, timeRemap: [kf(0, 0), kf(4, 4)] })])[0].message).toMatch(/não entra no export: o tempo dele é remapeado/);
    const inner = comp('Tela', { width: 640, height: 360, duration: 4, id: 'cp_t' }, [layer.video(clip, { width: 640, duration: 4 })]);
    expect(lintVideo([layer.comp(inner, { x: 540, y: 960 })], [inner])[0].message).toMatch(/dentro da composição "Tela"/);
    expect(lintVideo([layer.video(clip, { width: 640, duration: 4, loop: true })])).toEqual([]);
  });
});

describe('wave-1 agent: kinetic words and never-visible procedurals', () => {
  it('single words cut on the beat (a run of 3+) are info, a lone short word stays warn', () => {
    const word = (w: string, start: number) => layer.text(w, { x: 540, y: 960, size: 220, start, duration: 0.3 });
    const run = lintProject(project({ name: 'k', aspect: '9:16', scenes: [scene('a', 3, [word('ON', 0.2), word('THE', 0.5), word('BEAT', 0.8)])] })).filter((i) => i.rule === 'reading-time');
    expect(run.length).toBe(3);
    expect(run.every((i) => i.severity === 'info' && /tipografia cinética/.test(i.message))).toBe(true);
    const lone = lintProject(project({ name: 'k', aspect: '9:16', scenes: [scene('a', 3, [word('ON', 0.2), word('THE', 2)])] })).filter((i) => i.rule === 'reading-time');
    expect(lone.length).toBeGreaterThan(0);
    expect(lone.every((i) => i.severity === 'warn')).toBe(true);
  });

  it('a procedural whose delay is past what the layer reaches never shows → warn', () => {
    const p = (delay: number) => project({ name: 'c', aspect: '9:16', scenes: [scene('a', 3, [layer.procedural('chart.bars', { width: 800, height: 600, x: 540, y: 960, duration: 2, params: { delay } })])] });
    expect(lintProject(p(2.5)).filter((i) => i.rule === 'never-visible')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/nunca aparece: delay 2\.5 s/) })]);
    expect(lintProject(p(0.5)).filter((i) => i.rule === 'never-visible')).toEqual([]);
  });
});

describe('wave 1 (blind test): pacing, empty frames, text scale, kinetic reading-time fix', () => {
  const bg = () => layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318' });
  const lint9 = (layers: unknown[], d = 6) => lintProject(project({ name: 'w', aspect: '9:16', scenes: [scene('a', d, layers as never[])] }));

  it('pacing: a 2.5 s stretch where nothing relevant moves warns; a drifting background alone does not count as motion', () => {
    const title = layer.text('SHAPE SHIFTS', { x: 540, y: 960, size: 160, duration: 6, animate: textAnim.rise() });
    const issues = lint9([layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318', expressions: { y: expr.oscillate(0.2, 8) } }), title]).filter((i) => i.rule === 'pacing');
    expect(issues).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/trecho parado de [\d.]+ s/) })]);
    // the next element entering every second keeps the pace: no warning
    const busy = [bg(), ...[0, 1, 2, 3, 4].map((i) => layer.text(`Palavra${i}`, { x: 540, y: 400 + i * 260, size: 120, start: i, duration: 6 - i, animate: textAnim.pop() }))];
    expect(lint9(busy).filter((i) => i.rule === 'pacing')).toEqual([]);
    // long horizontal videos are not judged by the Reels pace
    expect(lintProject(project({ name: 'h', aspect: '16:9', scenes: [scene('a', 40, [layer.rect({ x: 960, y: 540, width: 1920, height: 1080, color: '#111318' }), layer.text('Aula', { x: 960, y: 540, size: 120, duration: 40 })])] })).filter((i) => i.rule === 'pacing')).toEqual([]);
  });

  it('empty-frame: a small element alone on the background warns; content covering the frame does not', () => {
    const tiny = lint9([bg(), layer.ellipse({ x: 540, y: 960, width: 120, height: 120, color: '#F2C14E', keys: { scale: [kf(0, 0.5, ease.inOut), kf(6, 1)] } })]).filter((i) => i.rule === 'empty-frame');
    expect(tiny).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/quadro quase vazio/) })]);
    const full = lint9([bg(), layer.rect({ x: 540, y: 960, width: 800, height: 900, radius: 40, color: '#3A5FA8', keys: { scale: [kf(0, 0.9, ease.inOut), kf(6, 1)] } })]).filter((i) => i.rule === 'empty-frame');
    expect(full).toEqual([]);
  });

  it('text-scale: the scene headline under 45% of the width in 9:16 is info', () => {
    const small = lint9([bg(), layer.text('Oi', { x: 540, y: 960, size: 90, duration: 6 })]).filter((i) => i.rule === 'text-scale');
    expect(small).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/título pequeno para Reels/) })]);
    expect(lint9([bg(), layer.text('LANÇAMENTO', { x: 540, y: 960, size: 170, duration: 6 })]).filter((i) => i.rule === 'text-scale')).toEqual([]);
  });

  it('reading-time on kinetic words suggests repeating on the next beat, never a longer hold', () => {
    const word = (w: string, start: number) => layer.text(w, { x: 540, y: 960, size: 220, start, duration: 0.3 });
    const r = lint9([bg(), word('ON', 0.2), word('THE', 0.5), word('BEAT', 0.8)], 3).filter((i) => i.rule === 'reading-time');
    expect(r.every((i) => /repita a palavra\/ideia no próximo beat/.test(i.fix) && !/estenda/.test(i.fix))).toBe(true);
  });
});

describe('pacing: what counts as keeping the pace', () => {
  it('a slow push-in keyframed on the title or a camera drift keeps the pace; an oscillating background does not', () => {
    const bg = layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318', expressions: { y: expr.oscillate(0.2, 8) } });
    const pace = (layers: unknown[]) => lintProject(project({ name: 'p', aspect: '9:16', scenes: [scene('a', 6, layers as never[])] })).filter((i) => i.rule === 'pacing');
    const still = layer.text('TÍTULO', { x: 540, y: 960, size: 170, duration: 6, animate: textAnim.rise() });
    expect(pace([bg, still]).length).toBe(1);
    const pushed = layer.text('TÍTULO', { x: 540, y: 960, size: 170, duration: 6, animate: textAnim.rise(), keys: { scale: [kf(0.8, 1, ease.inOut), kf(5.2, 1.06)] } });
    expect(pace([bg, pushed])).toEqual([]);
    const cam = layer.camera({ keys: { zoom: [kf(0.8, 1, ease.inOut), kf(5.2, 1.08)] } });
    expect(pace([bg, still, cam])).toEqual([]);
  });
});

describe('wave 4 (blind test): pacing sees finished charts, settled components and ghost drifts', () => {
  const bg = () => layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318' });
  const title = () => layer.text('Economia', { x: 540, y: 500, size: 120, animate: textAnim.rise() });
  const pacing = (layers: unknown[], d = 6) =>
    lintProject(project({ name: 'w4', aspect: '9:16', scenes: [scene('a', d, layers as never[])] })).filter((i) => i.rule === 'pacing');

  it('a counter that finished counting is a still picture; a procedural that keeps animating keeps the pace', () => {
    const counter = layer.procedural('chart.counter', { name: 'Contador', x: 540, y: 1000, width: 700, height: 300, params: { from: 0, to: 3840, duration: 1, delay: 0 } });
    // the count reads as done at ~97% of the value (0.5 s of its 1 s expoOut); the tail and the 6% pulse are too small
    expect(pacing([bg(), title(), counter])).toEqual([expect.objectContaining({ message: expect.stringMatching(/entre 0\.\d+s/) })]);
    const blob = layer.procedural('shape.blob', { name: 'Blob', x: 540, y: 1000, width: 500, height: 500 });
    expect(pacing([bg(), title(), blob])).toEqual([]);
  });

  it('a component moves while its own layers move (review-card: entrance, then a long rest)', () => {
    const card = layer.component('review-card', { x: 540, y: 1000, duration: 6 });
    expect(pacing([bg(), title(), card])).toEqual([expect.objectContaining({ severity: 'warn' })]);
  });

  it('a slow drift on a ghost glyph (translucent color) is not motion; the same drift on a solid title is', () => {
    const drift = (color: string) => layer.text('“', { name: 'Aspas', x: 170, y: 1060, size: 760, color, keys: { y: [kf(0, 1100, ease.linear), kf(6, 1040)] } });
    expect(pacing([bg(), title(), drift('#FF5C8A30')])).toHaveLength(1);
    expect(pacing([bg(), title(), drift('#FF5C8A')])).toEqual([]);
  });
});

describe('pacing weighted by area (wave 4: holds the evaluator saw, with small things still moving)', () => {
  const bg = () => layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318' });
  const title = () => layer.text('Economia', { x: 540, y: 500, size: 120, animate: textAnim.rise() });
  const pacing = (layers: unknown[], d = 5) =>
    lintProject(project({ name: 'a', aspect: '9:16', scenes: [scene('a', d, layers as never[])] })).filter((i) => i.rule === 'pacing');

  it('a small icon sliding the whole time does not keep the frame alive; a big card sliding does', () => {
    const slide = (w: number) => layer.rect({ name: 'peça', x: 300, y: 1200, width: w, height: w, color: '#FF5C8A', keys: { x: [kf(0, 200, ease.linear), kf(5, 880)] } });
    expect(pacing([bg(), title(), slide(60)])).toHaveLength(1);
    expect(pacing([bg(), title(), slide(700)])).toEqual([]);
  });

  it('a thin trend line drawing in and a counter pulse are small; the bars growing are not', () => {
    const chart = (trend: boolean) => layer.procedural('chart.bars', { name: 'Barras', x: 540, y: 1200, width: 900, height: 700,
      params: { values: [1, 2, 3, 4, 5, 6], stagger: 0.4, grow: 1.5, delay: 0, baseline: trend ? 3 : 0, trend } });
    // growth 0 → 3.5 s keeps the pace; the baseline + trend afterwards (≈ 1 s of thin lines) would not
    expect(pacing([bg(), title(), chart(true)], 4.5)).toEqual([]);
    expect(pacingMotions(project({ name: 'b', aspect: '9:16', scenes: [scene('a', 6, [bg(), chart(true)] as never[])] }))
      .filter((m) => m.layer === 'Barras' && m.from >= 3.5).every((m) => m.salience < 0.035)).toBe(true);
  });

  it('pacingMotions: an eased circle transition starts small and ends covering the frame', () => {
    const circle = layer.ellipse({ name: 'Círculo', x: 540, y: 960, width: 2300, height: 2300, color: '#FF5C8A', start: 1, duration: 1,
      keys: { scale: [kf(0, 0, ease.in), kf(0.5, 1)] } });
    const ms = pacingMotions(project({ name: 'c', aspect: '9:16', scenes: [scene('a', 3, [bg(), circle] as never[])] })).filter((m) => m.layer === 'Círculo');
    const at = (t: number) => ms.filter((m) => m.from <= t && t < m.to).reduce((s, m) => s + m.salience, 0);
    // grows into the frame (most change mid-way), then nothing left to change once it covers it
    expect(at(1.02)).toBeLessThan(at(1.2));
    expect(at(1.2)).toBeGreaterThan(0.5);
    expect(at(1.6)).toBeLessThan(0.01);
  });
});

describe('transition-gap: the scene after a wipe must not sit empty (blind test, waves 1–3)', () => {
  const W = 1080;
  const H = 1920;
  const bg = (c: string) => layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: c });
  // scene A ends under a circle that grows to cover the frame; scene B's title enters `delay` s after the cut
  const wipe = (delay: number, cover = true) => {
    const circle = layer.ellipse({ name: 'Cobertura', x: W / 2, y: H / 2, width: 2400, height: 2400, color: '#1E2C66', start: 1.6, duration: 0.4,
      keys: { scale: [kf(0, 0, ease.in), kf(0.4, 1)] } });
    return project({ name: 'g', aspect: '9:16', scenes: [
      scene('A', 2, [bg('#111318'), layer.text('Antes', { x: W / 2, y: 900, size: 140 }), ...(cover ? [circle] : [])] as never[]),
      scene('B', 3, [bg('#1E2C66'), layer.text('Depois', { name: 'Título B', x: W / 2, y: 900, size: 160, animate: textAnim.rise({ delay }) })] as never[]),
    ] });
  };
  const gap = (p: ReturnType<typeof wipe>) => lintProject(p).filter((i) => i.rule === 'transition-gap');

  it('content entering 0.6 s after the cover clears is a warning; entering on the cut is fine', () => {
    expect(gap(wipe(0.6))).toEqual([expect.objectContaining({ severity: 'warn', path: 'scenes[1]', time: 2, message: expect.stringMatching(/quadro quase vazio por 0\.\d+ s depois da transição em 2\.00s/) })]);
    // entering on the cut: no warning (a cover peak of a few frames is at most an info — see the short-gap test)
    expect(gap(wipe(0.05)).filter((i) => i.severity !== 'info')).toEqual([]);
  });

  it('a plain cut (no cover) is not a transition gap — pacing/empty-frame judge it', () => {
    expect(gap(wipe(0.6, false))).toEqual([]);
  });

  it('a cover at the start of the scene counts from when it leaves', () => {
    const p = project({ name: 'g2', aspect: '9:16', scenes: [
      scene('A', 1.5, [bg('#111318'), layer.text('Antes', { x: W / 2, y: 900, size: 140 })] as never[]),
      scene('B', 3, [bg('#1E2C66'),
        layer.text('Depois', { name: 'Título B', x: W / 2, y: 900, size: 160, animate: textAnim.rise({ delay: 1.2 }) }),
        layer.rect({ name: 'Portas', x: W / 2, y: H / 2, width: W, height: H, color: '#FFB020', duration: 0.6, keys: { scaleX: [kf(0.2, 1, ease.in), kf(0.6, 0)] } })] as never[]),
    ] });
    expect(gap(p)).toEqual([expect.objectContaining({ path: 'scenes[1]' })]);
  });
});

describe('tiny-text: identity micro-labels (wave 4)', () => {
  const tiny = (o: { content: string; size: number; spacing?: number; font?: string }) =>
    lintProject(project({ name: 't', aspect: '9:16', scenes: [scene('a', 3, [layer.text(o.content, { x: 540, y: 900, size: o.size, letterSpacing: o.spacing ?? 0, font: o.font })] as never[])] }))
      .filter((i) => i.rule === 'tiny-text');
  it('short CAPS with tracking, or mono, between ~26 px and the minimum: info "micro-rótulo"', () => {
    expect(tiny({ content: 'NOVO APP · COFRINHO', size: 30, spacing: 3 })).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/micro-rótulo de identidade/) })]);
    expect(tiny({ content: 'seu saldo', size: 40, font: 'JetBrains Mono' })).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/micro-rótulo/) })]);
  });
  it('below ~26 px, without tracking, or a sentence: still a warning', () => {
    expect(tiny({ content: 'NOVO APP · COFRINHO', size: 22, spacing: 3 })[0].severity).toBe('warn');
    expect(tiny({ content: 'NOVO APP · COFRINHO', size: 30 })[0].severity).toBe('warn');
    expect(tiny({ content: 'Guardar dinheiro no automático', size: 30, spacing: 3 })[0].severity).toBe('warn');
  });
});

describe('tiny-text: UI text inside a device screen is texture (wave 4)', () => {
  const screen = (name: string) => comp(name, { width: 600, height: 1200, duration: 3 }, [layer.text('Olá, Marina', { x: 300, y: 200, size: 28 })]);
  const lintWith = (c: ReturnType<typeof screen>, extra: unknown[] = []) =>
    lintProject(project({ name: 'u', aspect: '9:16', comps: [c], scenes: [scene('a', 3, [layer.comp(c, { name: c.name, x: 540, y: 960 }), ...extra] as never[])] }))
      .filter((i) => i.rule === 'tiny-text');
  it('a comp named like a screen: info "detalhe de interface"; any other comp: still a warning', () => {
    expect(lintWith(screen('Tela do app'))).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/detalhe de interface/) })]);
    expect(lintWith(screen('Cartão'))[0].severity).toBe('warn');
  });
  it('a comp shown as a component screen (screenComp) counts as a device screen', () => {
    const c = screen('Conteúdo');
    const phone = layer.component('phone-frame', { x: 540, y: 960, params: { screenComp: c.id } });
    expect(lintWith(c, [phone]).filter((i) => i.path.startsWith('comps'))).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/detalhe de interface/) })]);
  });
});

describe('empty-first-frame (QA P3-71)', () => {
  const bg = () => layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318' });
  const first = (delay: number) =>
    lintProject(project({ name: 'f', aspect: '9:16', scenes: [scene('Gancho', 3, [bg(), layer.text('LANÇAMENTO', { x: 540, y: 900, size: 160, animate: textAnim.rise({ delay }) })] as never[])] }))
      .filter((i) => i.rule === 'empty-first-frame');
  it('a hook whose title only starts at 0.3 s opens on the bare background: warn', () => {
    expect(first(0.3)).toEqual([expect.objectContaining({ severity: 'warn', time: 0, message: expect.stringMatching(/o quadro 0 só tem fundo/) })]);
  });
  it('content on frame 0, or something already entering by 0.1 s, is fine', () => {
    expect(first(0)).toEqual([]);
    expect(first(0.08)).toEqual([]);
  });
});

describe('reading-time: a button press and a series of cards (revalidation, v1)', () => {
  const bg = () => layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#111318' });
  const reading = (layers: unknown[] | (() => unknown[]), scenes = 1, d = 2.4) =>
    lintProject(project({ name: 'r', aspect: '9:16', scenes: Array.from({ length: scenes }, (_, i) => scene(`S${i}`, d, (typeof layers === 'function' ? layers() : layers) as never[])) }))
      .filter((i) => i.rule === 'reading-time');
  it('a CTA "press" (button scale pulse ≤ 8%) does not break the stillness of its label; a big pop does', () => {
    const button = (dip: number) => layer.rect({ id: 'btn', name: 'Botão', x: 540, y: 1200, width: 600, height: 140, radius: 70, color: '#FF5C8A',
      keys: { scale: [kf(0, 1, ease.inOut), kf(0.9, 1, ease.inOut), kf(1.05, dip, ease.inOut), kf(1.2, 1)] } });
    const label = layer.text('Entrar na lista de espera', { name: 'CTA', parent: 'btn', x: 0, y: 0, size: 64 });
    expect(reading([bg(), button(0.95), label])).toEqual([]);
    expect(reading([bg(), button(0.4), label]).length).toBeGreaterThan(0);
  });
  it('the same short card title in 3+ scenes is info ("sequência"); in a single scene it is a warning', () => {
    const title = () => layer.text('Agenda sozinha e mais um pouco de texto', { name: 'Recurso', x: 540, y: 700, size: 80, start: 0.3, duration: 0.8 });
    const three = reading(() => [bg(), title()], 3);
    expect(three.length).toBe(3);
    expect(three.every((i) => i.severity === 'info' && /sequência de 3/.test(i.message))).toBe(true);
    expect(reading(() => [bg(), title()], 1)[0].severity).toBe('warn');
  });
});

describe('out-of-frame: what a component instance draws (QA P3-80)', () => {
  it('a CTA pushed to the corner is flagged with the share outside; in place it is not', async () => {
    const { applyRecipe } = await import('../../src/catalog');
    const at = (posX: number, posY: number) => {
      const p = project({ name: 'c', aspect: '9:16', scenes: [scene('a', 4, [] as never[])] });
      applyRecipe(p, 'cta-button-click', { posX, posY });
      return lintProject(p).filter((i) => i.rule === 'out-of-frame');
    };
    expect(at(0.95, 0.95)).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/^metade do componente .* fica fora do quadro/) })]);
    expect(at(0.5, 0.62)).toEqual([]);
  });
});
