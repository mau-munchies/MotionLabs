// Lint rules from the v1.1 blind revalidation (what the reviewers saw and the agent let through) and the false
// positives the agents reported. html-overflow runs in the browser: see review.test.ts.
import { describe, expect, it } from 'vitest';
import type { Layer } from '../../src/model/schema';
import { lintProject, type LintIssue, type LintRule } from '../../src/node/lint';
import { applyRecipe } from '../../src/catalog';
import { comp, ease, kf, layer, project, scene, textAnim } from '../../src/sdk';

const W = 1080;
const H = 1920;
const only = (issues: LintIssue[], rule: LintRule) => issues.filter((i) => i.rule === rule);
const bg = (c = '#101317') => layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: c });
const card = (html = '<div class="c">Reunião de time</div>') =>
  ({ html, css: '.c{width:100%;height:100%;background:#1D2129;color:#fff;font:700 40px Inter;display:flex;align-items:center;justify-content:center}' });

describe('html layers have a size (R-2: they were 0×0 for every geometric rule)', () => {
  it('hook-missing sees an html card on screen — also inside a 3D group (child of a 3D null)', () => {
    const c = card();
    const p = project({
      name: 'h', aspect: '9:16', background: '#101317',
      scenes: [scene('a', 3, [
        bg(),
        layer.html(c.html, { name: 'Card 1', x: 540, y: 500, width: 700, height: 220, css: c.css }),
        layer.null({ id: 'g', name: 'Grupo 3D', x: 540, y: 1100, rotationY: -18, rotationX: 8 }),
        layer.html(c.html, { name: 'Card 3D', parent: 'g', x: 0, y: 0, width: 700, height: 220, css: c.css }),
      ])],
    });
    (p.settings as Record<string, unknown>).hook = { mustShow: ['Card 1', 'Card 3D'], by: 1 };
    expect(only(lintProject(p), 'hook-missing')).toEqual([]);
  });

  it('a full-frame html, comp or video is content: no empty-frame (the scene after zoom-through-screen)', () => {
    const screen = comp('Tela', { width: W, height: H * 1.2, duration: 3 }, [layer.rect({ name: 'UI', x: W / 2, y: H * 0.6, width: W, height: H * 1.2, color: '#FFF4E0' })]);
    const p = project({ name: 'z', aspect: '9:16', comps: [screen], scenes: [scene('a', 3, [layer.comp(screen, { name: 'Tela (continua)', x: W / 2, y: H / 2 })])] });
    expect(only(lintProject(p), 'empty-frame')).toEqual([]);
  });
});

describe('a full-frame component instance is measured by what it draws (5f: phone-hand 1080×1920 read as a background)', () => {
  it('a phone in a full-frame phone-hand instance + a small label: no empty-frame (the phone is content)', () => {
    const p = project({ name: 'ph', aspect: '9:16', scenes: [scene('App', 3.5, [
      bg(),
      layer.component('phone-hand', { name: 'Celular', x: 540, y: 960 }),
      layer.text('o app', { name: 'Rótulo', x: 540, y: 200, size: 60 }),
    ])] });
    expect(only(lintProject(p), 'empty-frame')).toEqual([]);
  });
});

describe('reading-time: cards of a series in ONE scene are info (the saas had feature 1/2/3 swapping in place)', () => {
  it('three texts with the same layout taking turns → info; a lone fast text → warn', () => {
    const turn = (i: number, t: string) => layer.text(t, { name: `Feature ${i + 1}`, x: 540, y: 1190, size: 120, start: i * 1.2, duration: 1.2, animate: textAnim.rise({ delay: 0, out: { ...textAnim.rise().in!, delay: 0 } }) });
    const p = project({ name: 's', aspect: '9:16', scenes: [scene('a', 3.6, [bg(), turn(0, 'Marca sozinha'), turn(1, 'Blinda seu foco'), turn(2, 'Remarca por você')])] });
    const rt = only(lintProject(p), 'reading-time');
    expect(rt.length).toBeGreaterThan(0);
    for (const i of rt) expect(i.severity).toBe('info');
    const lone = project({ name: 'l', aspect: '9:16', scenes: [scene('a', 3.6, [bg(), layer.text('Uma frase comprida demais para ler', { name: 'Rápido', x: 540, y: 900, size: 80, duration: 0.6 }), layer.rect({ name: 'apoio', x: 540, y: 1300, width: 600, height: 300, color: '#333' })])] });
    expect(only(lintProject(lone), 'reading-time').some((i) => i.severity === 'warn')).toBe(true);
  });
});

describe('transition-gap: short flat windows at a covered cut (≥ 2 frames) are info', () => {
  const cover = (color: string) =>
    layer.ellipse({ name: 'Transição · círculo', x: 540, y: 960, width: 2400, height: 2400, color, start: 1.55, duration: 0.45, keys: { scale: [kf(0, 0, ease.expoIn), kf(0.4, 1)] } });
  const next = (enter: number) =>
    scene('B', 2, [bg('#FF6FB5'), layer.image('as_x', { name: 'Porquinho', x: 540, y: 960, width: 500, height: 500, keys: { scale: [kf(enter, 0, ease.backOut), kf(enter + 0.5, 1)] } })]);
  const make = (enter: number, withCover = true) =>
    project({ name: 'g', aspect: '9:16', assets: [{ id: 'as_x', originalName: 'x.png', relativePath: 'assets/x.png', type: 'image', hash: 'h', width: 500, height: 500 }],
      scenes: [scene('A', 2, [bg(), layer.text('Antes', { name: 'Texto', x: 540, y: 960, size: 140 }), ...(withCover ? [cover('#FF6FB5')] : [])]), next(enter)] });

  it('the pink frame of the app: a full cover, then the new scene with only its background for a few frames → info', () => {
    const g = only(lintProject(make(0)), 'transition-gap');
    expect(g).toEqual([expect.objectContaining({ severity: 'info', path: 'scenes[1]', message: expect.stringMatching(/quadro quase vazio por \d+ quadros/) })]);
  });
  it('a plain cut (no cover) is not a transition gap; a masked iris closing to a point is not counted', () => {
    expect(only(lintProject(make(0, false)), 'transition-gap')).toEqual([]);
    const iris = make(0);
    const c = iris.scenes[0].layers.find((l) => l.name === 'Transição · círculo')!;
    c.masks = [{ name: 'iris', mode: 'add', inverted: true, feather: 6, opacity: 1, shape: 'ellipse', x: 0, y: 0, width: 100, height: 100, roundness: 0 }] as Layer['masks'];
    // the frames while the iris closes (before the cut) do not count; the new scene's own bare frames still do
    expect(only(lintProject(iris), 'transition-gap').filter((i) => /quadros/.test(i.message) && (i.time ?? 0) < 2 - 1e-6)).toEqual([]);
  });
});

describe('static-ending: the last relevant movement ≥ 3.5 s before the end', () => {
  const ending = (still: number, extra: ReturnType<typeof layer.rect>[] = []) =>
    project({ name: 'e', aspect: '9:16', scenes: [scene('CTA', 1 + still, [bg(), layer.rect({ name: 'Botão', x: 540, y: 1100, width: 900, height: 360, radius: 180, color: '#FF5A36', keys: { y: [kf(0, 1700, ease.expoOut), kf(0.8, 1100)] } }), ...extra])] });
  it('4 s still after the button lands → warn; 1.5 s → nothing', () => {
    expect(only(lintProject(ending(4)), 'static-ending')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/últimos 4(\.\d+)? s ficam quase parados/) })]);
    expect(only(lintProject(ending(1.5)), 'static-ending')).toEqual([]);
  });
  it('a burst of particles or a ticking digit does not keep it alive; a real move at the end does', () => {
    const burst = layer.procedural('particles.burst', { name: 'Explosão', x: 540, y: 1100, width: 1080, height: 1080, start: 2, duration: 2 });
    expect(only(lintProject(ending(4, [burst as never])), 'static-ending')).toHaveLength(1);
    const push = layer.rect({ name: 'Marca', x: 540, y: 600, width: 800, height: 300, color: '#3A5FA8', keys: { scale: [kf(0.5, 1, ease.inOut), kf(4.9, 1.25)], y: [kf(3, 600, ease.inOut), kf(4.6, 520)] } });
    expect(only(lintProject(ending(4, [push])), 'static-ending')).toEqual([]);
  });
});

describe('text-effect-long: a scramble busy for more than 40% of the text’s screen time', () => {
  const p = (duration: number, stagger: number) =>
    project({ name: 't', aspect: '9:16', scenes: [scene('a', 2.4, [bg(), layer.text('SEG · 09:00 · 4 CONFLITOS', { name: 'Rótulo', x: 540, y: 1220, size: 60, animate: textAnim.scramble({ delay: 0.3, duration, stagger }) })])] });
  it('the saas label (0.5 s + 0.02 s per letter, in 2.4 s) → warn; a quick decode → nothing', () => {
    expect(only(lintProject(p(0.9, 0.04)), 'text-effect-long')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/fica embaralhado/) })]);
    expect(only(lintProject(p(0.3, 0.01)), 'text-effect-long')).toEqual([]);
  });
});

describe('small-product: a phone under 45% of the width in a vertical video', () => {
  const phone = (scale: number, aspect: '9:16' | '16:9' = '9:16') =>
    project({ name: 'p', aspect, scenes: [scene('Produto', 3, [bg(), layer.component('phone-frame', { name: 'Celular', x: aspect === '9:16' ? 540 : 960, y: aspect === '9:16' ? 1270 : 540, scale })])] });
  it('phone-frame at 0.8 (≈ 44%) → warn; at 1.15 → nothing; a landscape video → nothing', () => {
    expect(only(lintProject(phone(0.8)), 'small-product')).toEqual([expect.objectContaining({ severity: 'warn', layer: 'Celular', message: expect.stringMatching(/4\d% da largura/) })]);
    expect(only(lintProject(phone(1.15)), 'small-product')).toEqual([]);
    expect(only(lintProject(phone(0.5, '16:9')), 'small-product')).toEqual([]);
  });
});

describe('name-mismatch: two first names for the person of the video (info)', () => {
  const app = (author: string) => {
    const tela = comp('Tela do app', { width: 564, height: 1204, duration: 3 }, [layer.html('<div class="hello">oi, Ana</div>', { name: 'UI', x: 282, y: 602, width: 564, height: 1204 })]);
    return project({
      name: 'n', aspect: '9:16', comps: [tela],
      scenes: [
        scene('Gancho', 3, [bg(), layer.comp(tela, { name: 'Tela', x: 540, y: 960 })]),
        scene('Depoimento', 3, [bg(), layer.text('Guardei 2.480 reais', { name: 'Frase', x: 540, y: 700, size: 90 }), layer.text(author, { name: 'Autor', x: 540, y: 1100, size: 60 })]),
      ],
    });
  };
  it('"oi, Ana" on the app screen × author "Marina Lopes" → info; the same name → nothing', () => {
    expect(only(lintProject(app('Marina Lopes')), 'name-mismatch')).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/"(Ana|Marina)".*"(Ana|Marina)"/) })]);
    expect(only(lintProject(app('Ana Souza')), 'name-mismatch')).toEqual([]);
  });
  it('a capitalized word that is not after a greeting or in a name field is not a person', () => {
    const p = project({ name: 'n', aspect: '9:16', scenes: [scene('a', 3, [bg(), layer.text('1:1 com Ana', { name: 'Card', x: 540, y: 700, size: 60 })]), scene('b', 3, [bg(), layer.text('Marina Bay', { name: 'Lugar', x: 540, y: 700, size: 60 })])] });
    expect(only(lintProject(p), 'name-mismatch')).toEqual([]);
  });
});

describe('easing shapes on purpose (QA P3)', () => {
  it('back / elastic / bounce are not overshoot slips; a linear segment through a continuous keyframe is not mechanical', () => {
    const p = project({
      name: 'e', aspect: '9:16',
      scenes: [scene('a', 3, [
        bg(),
        layer.rect({ name: 'Back', x: 540, y: 500, width: 300, height: 300, color: '#f50', keys: { scale: [kf(0, 0.5, ease.back(3)), kf(0.6, 1)] } }),
        layer.rect({ name: 'Elástico', x: 540, y: 900, width: 300, height: 300, color: '#0a5', keys: { rotation: [kf(0, -40, ease.elastic(1.2, 0.3)), kf(0.8, 0)] } }),
        layer.rect({ name: 'Quique', x: 540, y: 1300, width: 300, height: 300, color: '#35f', keys: { y: [kf(0, 1000, ease.bounce(3, 0.5)), kf(0.9, 1300)] } }),
        layer.rect({ name: 'Contínuo', x: 200, y: 1700, width: 120, height: 120, color: '#fff', keys: { x: [kf(0, 200, ease.expoIn), kf(0.6, 500, ease.linear, { continuous: true }), kf(1.4, 880)] } }),
      ])],
    });
    const issues = lintProject(p);
    expect(only(issues, 'overshoot')).toEqual([]);
    expect(only(issues, 'linear-motion')).toEqual([]);
  });
});

describe('tap-off-center: the tap lands near the edge of the button (blind revalidation)', () => {
  const tap = (x: number, y: number, withButton = true) =>
    project({ name: 't', aspect: '9:16', scenes: [scene('CTA', 3, [
      bg(),
      ...(withButton ? [layer.rect({ name: 'Botão', x: 540, y: 1250, width: 780, height: 190, radius: 95, color: '#B6F23A' })] : []),
      layer.cursor({ name: 'Toque', style: 'touch', start: 0.5, points: [{ time: 0, x: 900, y: 1600 }, { time: 0.5, x, y }], clicks: [0.55] }),
    ])] });
  it('a tap at the centre is fine; at 45% of the half-width it warns (the saas tapped at ~82%)', () => {
    expect(only(lintProject(tap(560, 1260)), 'tap-off-center')).toEqual([]);
    expect(only(lintProject(tap(540 + 0.45 * 390 + 12, 1250)), 'tap-off-center')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/cai a \d+% do centro de "Botão"/) })]);
    expect(only(lintProject(tap(870, 1300)), 'tap-off-center')).toHaveLength(1);
  });
  it('a tap on an empty background is not judged', () => {
    expect(only(lintProject(tap(870, 1300, false)), 'tap-off-center')).toEqual([]);
  });
  it('the cta-button-click recipe (its own touch pointer, 9:16 defaults) taps near the middle', () => {
    const p = project({ name: 'c', aspect: '9:16', background: '#101317', scenes: [scene('a', 4, [])] });
    applyRecipe(p, 'cta-button-click', {}, { scene: 0 });
    expect(only(lintProject(p), 'tap-off-center')).toEqual([]);
  });
});

