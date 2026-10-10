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

describe('QA v1.1 release P3s and the 3D model box', () => {
  it('R-21: a big title sliding or growing slowly until near the end is not a static ending', () => {
    const slide = project({ name: 'a', aspect: '9:16', scenes: [scene('a', 6, [bg(), layer.text('Título grande', { name: 'Título', x: 540, y: 700, size: 120, keys: { y: [kf(0, 500, ease.inOut), kf(4.8, 840)] } })])] });
    expect(only(lintProject(slide), 'static-ending')).toEqual([]);
    const grow = project({ name: 'b', aspect: '9:16', scenes: [scene('a', 6, [bg(), layer.text('Título grande', { name: 'Título', x: 540, y: 900, size: 120, keys: { scale: [kf(0, 1, ease.inOut), kf(6, 1.06)] } })])] });
    expect(only(lintProject(grow), 'static-ending')).toEqual([]);
  });

  it('R-22: a 360 px screen in a 9:16 is a small product — as an html layer or a precomp named like a screen', () => {
    const html = project({ name: 'a', aspect: '9:16', scenes: [scene('a', 3, [bg(), layer.html('<b>x</b>', { name: 'Tela do app', x: 540, y: 960, width: 360, height: 760 })])] });
    expect(only(lintProject(html), 'small-product')).toHaveLength(1);
    const tela = comp('Celular', { width: 360, height: 760, duration: 3 }, [layer.html('<b>x</b>', { name: 'UI', x: 180, y: 380, width: 360, height: 760 })]);
    const pc = project({ name: 'b', aspect: '9:16', comps: [tela], scenes: [scene('a', 3, [bg(), layer.comp(tela, { name: 'Peça', x: 540, y: 960 })])] });
    expect(only(lintProject(pc), 'small-product')).toHaveLength(1);
  });

  it('R-25: a countdown told to hold its last word to the end gets no pacing warning for that hold', () => {
    const p = project({ name: 'a', aspect: '9:16', scenes: [scene('a', 8, [bg(), layer.component('countdown', { name: 'Contagem', x: 540, y: 960, duration: 8, params: { from: 3, hold: true } })])] });
    expect(only(lintProject(p), 'pacing')).toEqual([]);
    // without hold the same stillness at the end still counts
    const q = project({ name: 'b', aspect: '9:16', scenes: [scene('a', 8, [bg(), layer.text('Título', { name: 'Título', x: 540, y: 960, size: 120, keys: { opacity: [kf(0, 0), kf(0.5, 1)] } })])] });
    expect(only(lintProject(q), 'pacing').length).toBeGreaterThan(0);
  });

  it('atrito 7: a long tracked/mono micro-label is told to get shorter, not bigger', () => {
    const p = project({ name: 'a', aspect: '9:16', scenes: [scene('a', 4, [bg(), layer.text('REF. 0042 — LOTE DE OUTUBRO/26', { name: 'Rótulo', x: 540, y: 960, size: 30, font: 'JetBrains Mono' })])] });
    const tiny = only(lintProject(p), 'tiny-text');
    expect(tiny).toHaveLength(1);
    expect(tiny[0].severity).toBe('warn');
    expect(tiny[0].fix).toMatch(/Encurte/);
  });

  it('a 3D model seen edge-on still fills its part of the screen (a volume, not its plane)', () => {
    const p = project({ name: 'a', aspect: '16:9', scenes: [scene('a', 3, [layer.rect({ name: 'Fundo', x: 960, y: 540, width: 1920, height: 1080, color: '#101317' }),
      layer.model({ shape: 'frasco' }, { name: 'Produto', x: 960, y: 540, size: 700, keys: { rotationY: [kf(0, -145, ease.out), kf(1, -75)] } })])] });
    expect(only(lintProject(p), 'empty-frame')).toEqual([]);
  });
});

describe('pacing / static-ending see text running along its path and a cut into a new scene (QA f1)', () => {
  it('a big text running along a wave at constant speed is motion; the cut to scene B is the frame changing', () => {
    const wave = { vertices: [[-400, 0], [0, -120], [400, 0]] as [number, number][], inTangents: [[0, 0], [-150, 0], [0, 0]] as [number, number][], outTangents: [[0, 0], [150, 0], [0, 0]] as [number, number][], closed: false };
    const run = layer.text('Texto na onda', { name: 'Onda', x: 540, y: 960, size: 144, keys: { 'props.onPath.offset': [kf(0, -900, ease.linear), kf(4.5, 900)] } });
    (run.props as Record<string, unknown>).onPath = { path: wave, offset: -900, align: 'start' };
    const p = project({ name: 'a', aspect: '9:16', scenes: [scene('a', 4.5, [bg(), run])] });
    const issues = lintProject(p);
    expect(only(issues, 'pacing')).toEqual([]);
    expect(only(issues, 'static-ending')).toEqual([]);
    // two still scenes: the cut at 3 s is the last change, so the ending holds 1.8 s, not 4.8 s
    const still = (t: string) => layer.text(t, { name: t, x: 540, y: 960, size: 130 });
    const q = project({ name: 'b', aspect: '9:16', scenes: [scene('A', 3, [bg(), still('Cena A')]), scene('B', 1.8, [bg('#202020'), still('Cena B')])] });
    expect(only(lintProject(q), 'static-ending')).toEqual([]);
  });
});

describe('blind round 2: what the reviewers saw and the creators ran into', () => {
  type Layers = ReturnType<typeof layer.rect>[];
  const vid = (D: number, layers: Layers, more: Layers = [bg('#202020')]) =>
    project({ name: 'v', aspect: '9:16', scenes: [scene('a', D, [bg(), ...layers]), scene('b', 2, more)] });

  it('hook-static: a hook that stops making events from 0.5 to ~2 s (a slow zoom does not count); a piece on its own has no hook', () => {
    const still = vid(3, [layer.text('CAOS', { name: 'Caos', x: 540, y: 900, size: 215, animate: textAnim.rise({ duration: 0.35, stagger: 0.04 }), keys: { scale: [kf(0, 1, ease.linear), kf(3, 1.06)] } })]);
    expect(only(lintProject(still), 'hook-static')).toEqual([expect.objectContaining({ severity: 'warn' })]);
    // a word swapping at 1.1 s keeps the hook going
    const swaps = vid(3, [layer.text('CAOS', { name: 'Caos', x: 540, y: 900, size: 215, animate: textAnim.swap('PAZ', 1.1) })]);
    expect(only(lintProject(swaps), 'hook-static')).toEqual([]);
    const alone = project({ name: 'p', aspect: '9:16', scenes: [scene('a', 6, [bg(), layer.text('CAOS', { name: 'Caos', x: 540, y: 900, size: 215 })])] });
    expect(only(lintProject(alone), 'hook-static')).toEqual([]);
  });

  it('cover-origin: a circle born as a small disc on a text still on screen; born from the background or from its own color it is the move', () => {
    const circle = (x: number, y: number, color: string) => layer.ellipse({ name: 'Transição · círculo', x, y, width: 2300, height: 2300, color, start: 2, duration: 0.45, keys: { scale: [kf(0, 0, ease.in), kf(0.42, 1)] } });
    const p = (c: ReturnType<typeof circle>, extra: Layers = []) => project({ name: 'c', aspect: '9:16', scenes: [scene('a', 2.45, [bg(), layer.text('CAOS', { name: 'Caos', x: 540, y: 900, size: 215, color: '#FFFFFF' }), ...extra, c]), scene('b', 3, [bg('#7C5CFF')])] });
    expect(only(lintProject(p(circle(540, 900, '#7C5CFF'))), 'cover-origin')).toEqual([expect.objectContaining({ message: expect.stringMatching(/sobre "Caos"/) })]);
    expect(only(lintProject(p(circle(540, 1700, '#7C5CFF'))), 'cover-origin')).toEqual([]);
    const button = layer.rect({ name: 'Botão', x: 540, y: 1500, width: 600, height: 160, radius: 80, color: '#7C5CFF' });
    expect(only(lintProject(p(circle(540, 1500, '#7C5CFF'), [button])), 'cover-origin')).toEqual([]);
  });

  it('hook-static measures the real still stretch (QA R-37: cards ready at 0.89 s, only a tremble until the circle at 1.97 s = 1.08 s)', () => {
    const tremble = { rotation: { type: 'wiggle', freq: 3, amp: 4, seed: 1, octaves: 1 } } as never;
    const cards = [0, 0.18, 0.36, 0.54].map((st, i) => layer.rect({ name: `Evento ${i + 1}`, x: 540, y: 700 + i * 190, width: 860, height: 160, radius: 24, color: '#2A2F45', start: st,
      expressions: tremble, keys: { scale: [kf(0, 0.6, ease.out), kf(0.35, 1)], opacity: [kf(0, 0), kf(0.12, 1)] } }));
    const circle = layer.ellipse({ name: 'Transição · círculo', x: 540, y: 960, width: 2300, height: 2300, color: '#101317', start: 1.97, duration: 0.45, keys: { scale: [kf(0, 0, ease.in), kf(0.42, 1)] } });
    const p = project({ name: 'saas', aspect: '9:16', scenes: [scene('a', 2.42, [bg(), layer.text('CAOS', { name: 'Caos', x: 540, y: 400, size: 215 }), ...cards, circle]), scene('b', 3, [bg('#202020')])] });
    const hook = only(lintProject(p), 'hook-static');
    expect(hook).toEqual([expect.objectContaining({ severity: 'warn' })]);
    expect(hook[0].time).toBeLessThan(1);
  });

  it('counter-zero: a counter waiting at "+0" on screen; the default 0.1 s delay is fine', () => {
    const counter = (delay: number) => vid(4, [layer.procedural('chart.counter', { name: 'Contador', x: 540, y: 960, width: 900, height: 200, params: { from: 0, to: 5111, prefix: '+', delay, duration: 1.4 } })]);
    expect(only(lintProject(counter(1.6)), 'counter-zero')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/\+0/) })]);
    expect(only(lintProject(counter(0.1)), 'counter-zero')).toEqual([]);
    const html = vid(4, [layer.html('<b>R$ {{saldo:0}}</b>', { name: 'Saldo', x: 540, y: 960, width: 600, height: 200, vars: { saldo: 0 }, keys: { 'props.vars.saldo': [kf(1.2, 0, ease.out), kf(2.4, 2480)] } })]);
    expect(only(lintProject(html), 'counter-zero')).toHaveLength(1);
  });

  it('frozen-countdown: a hand-made countdown stopping on "01" and staying; one that reaches zero is fine', () => {
    const swap = (to: string[]) => vid(5, [layer.text('05', { name: 'Seg', x: 540, y: 960, size: 200, animate: textAnim.swap(to, 0.5, { every: 1 }) })]);
    expect(only(lintProject(swap(['04', '03', '02', '01'])), 'frozen-countdown')).toEqual([expect.objectContaining({ message: expect.stringMatching(/"01"/) })]);
    expect(only(lintProject(swap(['04', '03', '02', '01', '00'])), 'frozen-countdown')).toEqual([]);
    const seq = vid(5, ['3', '2', '1'].map((n, i) => layer.text(n, { name: `n${n}`, x: 540, y: 960, size: 200, start: i, duration: i < 2 ? 1 : 3 })));
    expect(only(lintProject(seq), 'frozen-countdown')).toHaveLength(1);
  });

  it('overlay-translucent: a 95%-opaque banner over the text under it; an opaque one is fine', () => {
    const banner = (color: string) => vid(4, [
      layer.text('R$ 2.465', { name: 'Saldo', x: 540, y: 700, size: 120 }),
      layer.rect({ name: 'Notificação', x: 540, y: 700, width: 960, height: 300, radius: 52, color }),
    ]);
    expect(only(lintProject(banner('#F2F2F7F2')), 'overlay-translucent')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/95% opaco/) })]);
    expect(only(lintProject(banner('#F2F2F7')), 'overlay-translucent')).toEqual([]);
  });

  it('text-effect-long: a phrase rising letter by letter through a clip for long is info (a weak finish signal); one word or a soft fade is not flagged', () => {
    const t = (content: string, animate: ReturnType<typeof textAnim.rise>) => vid(4, [layer.text(content, { name: 'T', x: 540, y: 960, size: 80, animate })]);
    // unit: 'letter' explicit — without it the SDK already rises a text over 8 characters by word
    expect(only(lintProject(t('Zero conflitos', textAnim.rise({ unit: 'letter', duration: 0.45, stagger: 0.015 }))), 'text-effect-long')).toEqual([expect.objectContaining({ severity: 'info', fix: expect.stringMatching(/por palavra/) })]);
    expect(only(lintProject(t('Rota', textAnim.rise({ duration: 0.45, stagger: 0.08 }))), 'text-effect-long')).toEqual([]);
  });

  it('final-hold: a CTA pulsing ±4% to the end is alive, not a new move — even with its last beat squeezed', () => {
    const p = vid(3, [layer.text('x', { name: 'x', x: 540, y: 300, size: 80 })], [bg('#202020'), layer.rect({ name: 'Botão', x: 540, y: 1200, width: 700, height: 160, radius: 80, color: '#3B6CFF',
      keys: { scale: [kf(0, 0.2, ease.back(3)), kf(0.5, 1, ease.inOut), kf(0.95, 1.04, ease.inOut), kf(1.4, 1, ease.inOut), kf(1.62, 1.04, ease.inOut), kf(1.85, 1)] } })]);
    expect(only(lintProject(p), 'final-hold')).toEqual([]);
  });

  it('tiny-text: a support line under a bigger title reads at ~44 px in 9:16 (warn only under ~40)', () => {
    const p = (size: number) => vid(3, [layer.text('Agenda sozinha', { name: 'Título', x: 540, y: 800, size: 64 }), layer.text('A IA encaixa cada tarefa', { name: 'Apoio', x: 540, y: 900, size })]);
    expect(only(lintProject(p(44)), 'tiny-text')).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/texto de apoio/) })]);
    expect(only(lintProject(p(36)), 'tiny-text')).toEqual([expect.objectContaining({ severity: 'warn', fix: expect.stringMatching(/≥ 45 px/) })]);
  });

  it('out-of-frame: the arm of phone-hand leaving at the bottom is the drawing; contrast of a component\'s text over the scene', () => {
    const hand = vid(3, [layer.component('phone-hand', { name: 'Celular', x: 540, y: 1160, duration: 3, params: { still: true } })]);
    expect(only(lintProject(hand), 'out-of-frame')).toEqual([]);
    const pink = project({ name: 'c', aspect: '9:16', scenes: [scene('a', 6, [bg('#FF6FB5'), layer.component('countdown', { name: 'Contagem', x: 540, y: 960, duration: 6, params: { mode: 'clock', clock: '07:23:59:04', text: '#FFFFFF', from: 4, hold: true } })])] });
    expect(only(lintProject(pink), 'contrast')).toEqual(expect.arrayContaining([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/do componente countdown .*#FF6FB5/) })]));
  });
});

describe('blind round 3: what the lint let through', () => {
  type Layers = ReturnType<typeof layer.rect>[];
  const vid = (D: number, layers: Layers) => project({ name: 'v', aspect: '9:16', scenes: [scene('a', D, [bg(), ...layers]), scene('b', 2, [bg('#202020')])] });

  it('overshoot-frame: a button whose back overshoot reaches the frame edges; a smaller one stays inside', () => {
    const button = (width: number) => vid(3, [layer.rect({ name: 'Botão', x: 540, y: 1260, width, height: 236, radius: 118, color: '#3B6CFF', keys: { scale: [kf(0, 0.18, ease.back(3.5)), kf(0.55, 1)] } })]);
    expect(only(lintProject(button(860)), 'overshoot-frame')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/nas duas laterais/) })]);
    expect(only(lintProject(button(700)), 'overshoot-frame')).toEqual([]);
  });

  it('text-collision: two texts over each other at rest; stacked lines with a tight gap do not touch', () => {
    const over = vid(3, [layer.text('sem Pauta', { name: 'Rótulo', x: 300, y: 1000, size: 44 }), layer.text('5h', { name: 'Valor', x: 300, y: 1004, size: 44 })]);
    expect(only(lintProject(over), 'text-collision')).toEqual([expect.objectContaining({ severity: 'warn' })]);
    const stacked = vid(3, [layer.text('Call com cliente', { name: 'Evento', x: 300, y: 944, size: 48 }), layer.text('09:00', { name: 'Hora', x: 300, y: 996, size: 30 })]);
    expect(only(lintProject(stacked), 'text-collision')).toEqual([]);
  });

  it('text-crossfade: two different texts half-faded in the same place (a crossfade fused into a ghost); a quick swap is fine', () => {
    const fade = (len: number) => vid(3, [
      layer.text('9 conflitos', { name: 'Antes', x: 540, y: 960, size: 80, keys: { opacity: [kf(1, 1), kf(1 + len, 0)] } }),
      layer.text('Dia organizado', { name: 'Depois', x: 540, y: 960, size: 80, keys: { opacity: [kf(1, 0), kf(1 + len, 1)] } }),
    ]);
    expect(only(lintProject(fade(0.6)), 'text-crossfade')).toEqual([expect.objectContaining({ severity: 'warn' })]);
    expect(only(lintProject(fade(0.1)), 'text-crossfade')).toEqual([]);
  });

  it('chart-sync: a total that keeps counting after the bars stopped; one ending with them is fine', () => {
    const chart = (duration: number) => vid(4, [
      layer.procedural('chart.bars', { name: 'Gráfico', x: 540, y: 1100, width: 900, height: 700, params: { values: [180, 420, 760, 1240, 1810, 2480], delay: 0.3, stagger: 0.07, grow: 0.5 } }),
      layer.procedural('chart.counter', { name: 'Total', x: 540, y: 500, width: 900, height: 200, start: 0.3, params: { from: 180, to: 2480, delay: 0, duration } }),
    ]);
    expect(only(lintProject(chart(2.2)), 'chart-sync')).toEqual([expect.objectContaining({ message: expect.stringMatching(/depois de as barras/) })]);
    expect(only(lintProject(chart(1.0)), 'chart-sync')).toEqual([]);
  });

  it('tap-off-center: the finger leaving right after the tap drags the click ring off the button', () => {
    const tap = (leave: number) => vid(3, [
      layer.rect({ name: 'Botão', x: 540, y: 1260, width: 700, height: 200, radius: 100, color: '#3B6CFF' }),
      layer.cursor({ name: 'Toque', style: 'touch', size: 90, start: 0.5, duration: 1.5, clicks: [0.75], smoothing: false,
        points: [{ time: 0, x: 800, y: 1600 }, { time: 0.6, x: 560, y: 1270 }, { time: leave, x: 560, y: 1270 }, { time: leave + 0.4, x: 860, y: 1840 }] }),
    ]);
    expect(only(lintProject(tap(0.85)), 'tap-off-center')).toEqual([expect.objectContaining({ message: expect.stringMatching(/anel do toque sai/) })]);
    expect(only(lintProject(tap(1.3)), 'tap-off-center')).toEqual([]);
  });
});
