import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORIES, RecipeError, applyRecipe, formatSummaries, getRecipe, paramInfo, searchCatalog } from '../../src/catalog';
import { textSize } from '../../src/catalog/helpers';
import { previewProject } from '../../src/catalog/preview';
import type { Layer } from '../../src/model/schema';
import { validateProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { layer, project, scene } from '../../src/sdk';

const valid = (p: unknown) => {
  const r = validateProject(JSON.parse(JSON.stringify(p)));
  return r.ok ? [] : r.issues;
};

/** One override per param: each end of every numeric range, every enum option, both booleans. */
function extremes(id: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const p of paramInfo(getRecipe(id)!)) {
    if (p.options) for (const o of p.options) out.push({ [p.name]: o });
    else if (p.type === 'boolean') out.push({ [p.name]: true }, { [p.name]: false });
    else if (p.min !== undefined || p.max !== undefined) {
      if (p.min !== undefined) out.push({ [p.name]: p.min });
      if (p.max !== undefined) out.push({ [p.name]: p.max });
    }
  }
  return out;
}

describe('catalog: shape of every recipe', () => {
  it('has around 40+ recipes with unique kebab ids, Portuguese copy and every category covered', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(40);
    const ids = CATALOG.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of CATALOG) {
      expect(r.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(r.name.length).toBeGreaterThan(2);
      expect(r.description.length).toBeGreaterThan(30);
      expect(r.tags.length).toBeGreaterThan(1);
      expect(CATEGORIES).toContain(r.category);
      expect(() => r.params.parse({})).not.toThrow();
    }
    for (const c of CATEGORIES) expect(CATALOG.some((r) => r.category === c)).toBe(true);
  });
});

describe('catalog: docs', () => {
  it('the catalog reference of the guide lists every recipe id, marking the ones that animate a layer', () => {
    const guide = fs.readFileSync(path.resolve('docs/guide/catalogo.md'), 'utf8');
    for (const r of CATALOG) expect(guide, r.id).toContain(r.target === 'layer' ? `*${r.id}` : r.id);
  });
});

describe('catalog: every recipe, default params', () => {
  for (const r of CATALOG)
    it(`${r.id} validates and lints with zero warnings`, () => {
      const { project: p, result } = previewProject(r);
      expect(valid(p)).toEqual([]);
      expect(result.added.length + (result.target ? 1 : 0)).toBeGreaterThan(0);
      // a recipe is a building block, not a finished video: pacing, empty frames and a still ending are judged on whole projects
      const warnings = lintProject(p, { rules: { 'film-silent': false, pacing: false, 'empty-frame': false, 'thin-after-cover': false, 'empty-first-frame': false, 'static-ending': false } }).filter((i) => i.severity !== 'info');
      expect(warnings.map((w) => `${w.rule} ${w.path}: ${w.message}`)).toEqual([]);
    });
});

describe('catalog: every recipe, extreme params', () => {
  for (const r of CATALOG)
    it(`${r.id} validates at the ends of every range`, () => {
      for (const params of extremes(r.id)) {
        const { project: p } = previewProject(r, params);
        const issues = valid(p);
        expect(issues, `${r.id} ${JSON.stringify(params)}`).toEqual([]);
      }
    });
});

describe('catalog: search', () => {
  it('ranks name/tag hits above description hits and ignores accents', () => {
    const logo = searchCatalog({ query: 'logo' });
    expect(logo.slice(0, 3).every((r) => r.category === 'logo')).toBe(true);
    expect(searchCatalog({ query: 'transicao circulo' })[0].id).toBe('circle-cover');
    expect(searchCatalog({ query: 'TRANSIÇÃO' }).every((r) => r.tags.some((t) => t.includes('transição')) || r.category === 'transicao')).toBe(true);
    expect(searchCatalog({ query: 'xyzzy' })).toEqual([]);
  });

  it('filters by category and energy and lists params with ranges and defaults', () => {
    const calm = searchCatalog({ category: 'fundo', energy: 'calma' });
    expect(calm.length).toBeGreaterThan(0);
    expect(calm.every((r) => r.category === 'fundo' && r.energy === 'calma')).toBe(true);
    const rise = searchCatalog({ query: 'rise-mask' })[0];
    expect(rise.target).toBe('layer');
    expect(rise.params.find((p) => p.name === 'duration')).toMatchObject({ type: 'number', min: 0.4, max: 0.9, default: 0.6 });
    expect(formatSummaries([rise], true)).toMatch(/duration \(0\.4–0\.9\) = 0\.6/);
  });
});

describe('catalog: applyRecipe', () => {
  const base = () =>
    project({ name: 'a', aspect: '9:16', scenes: [
      scene('a', 3, [layer.rect({ id: 'card', x: 540, y: 960, width: 400, height: 300 }), layer.text('Oi', { id: 'txt', x: 540, y: 600 })]),
      scene('b', 2, [layer.rect({ id: 'b1', x: 540, y: 960, width: 100, height: 100 })]),
    ] });

  it('rejects unknown ids, bad params, a missing target and an unsupported layer type', () => {
    const p = base();
    expect(() => applyRecipe(p, 'nope')).toThrow(RecipeError);
    expect(() => applyRecipe(p, 'pop-spring', { duration: 9 }, { layer: 'card' })).toThrow(/duration/);
    expect(() => applyRecipe(p, 'pop-spring')).toThrow(/informe layer/);
    expect(() => applyRecipe(p, 'line-draw', {}, { layer: 'card' })).toThrow(/só funciona em camadas vector/);
    expect(() => applyRecipe(p, 'pop-spring', {}, { layer: 'zz' })).toThrow(/camada inexistente/);
    expect(() => applyRecipe(p, 'gradient-shift', {}, { scene: 7 })).toThrow(/cena inexistente/);
  });

  it('layer recipes merge keys; masks applied twice are renamed and their key paths follow', () => {
    const p = base();
    applyRecipe(p, 'rise-mask', {}, { layer: 'txt' });
    applyRecipe(p, 'rise-mask', {}, { layer: 'txt', at: 1 });
    const t = p.scenes[0].layers.find((l) => l.id === 'txt') as Layer;
    expect(t.masks!.map((m) => m.name)).toEqual(['rise', 'rise2']);
    expect(Object.keys(t.keyframes)).toEqual(expect.arrayContaining(['y', 'masks.rise.y', 'masks.rise2.y']));
    expect(t.keyframes.y.map((k) => k.time)).toEqual([0, 0.6, 1, 1.6]);
    expect(valid(p)).toEqual([]);
  });

  it('scene recipes: `at` shifts new layers, backgrounds go to the back, two-part transitions fill the next scene', () => {
    const p = base();
    const t = applyRecipe(p, 'text-rise-letters', { text: 'Olá' }, { at: 0.5 });
    expect(t.added[0].start).toBe(0.5);
    applyRecipe(p, 'gradient-shift');
    expect(p.scenes[0].layers[0].name).toBe('Fundo gradiente');
    const f = applyRecipe(p, 'flood-contract', {}, { scene: 0 });
    expect(f.added[0].start).toBeCloseTo(3 - 0.45, 9);
    expect(f.addedNext).toHaveLength(1);
    expect(p.scenes[1].layers.at(-1)!.name).toBe('Recolhe');
    const last = applyRecipe(p, 'iris', {}, { scene: 1 });
    expect(last.notes.join()).toMatch(/não há próxima cena/);
    // P3-76: a cover with no next scene gets the one note, not also "start the next scene on…" (contradictory)
    const cover = applyRecipe(p, 'circle-cover', {}, { scene: 1 });
    expect(cover.notes).toEqual(['não há próxima cena: a cobertura pinta o fim do vídeo — aplique a transição numa cena que tenha uma seguinte']);
    expect(applyRecipe(p, 'circle-cover', {}, { scene: 0 }).notes.join()).toMatch(/comece a próxima cena com fundo/);
    const c = applyRecipe(p, 'counter', { to: 99 });
    expect(p.comps.map((x) => x.id)).toContain((c.added[0] as Extract<Layer, { type: 'comp' }>).props.compId);
    expect(valid(p)).toEqual([]);
  });

  it('is repeatable: the same scene recipe twice produces unique layer ids', () => {
    const p = base();
    applyRecipe(p, 'cursor-click');
    applyRecipe(p, 'cursor-click');
    const ids = p.scenes[0].layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(valid(p)).toEqual([]);
  });
});

describe('catalog: camera, component and preview additions', () => {
  it('camera-* recipes add one real camera layer (centered, so it changes nothing until animated); the whip turns on motion blur', () => {
    for (const id of ['camera-push-in', 'camera-whip-pan', 'camera-parallax-pan']) {
      const { project: p, result } = previewProject(getRecipe(id)!);
      const cams = result.added.filter((l) => l.type === 'camera') as Extract<Layer, { type: 'camera' }>[];
      expect(cams, id).toHaveLength(1);
      expect(cams[0].props).toMatchObject({ centerX: 540, centerY: 960 });
      expect(valid(p), id).toEqual([]);
    }
    const whip = previewProject(getRecipe('camera-whip-pan')!).result.added.find((l) => l.type === 'camera') as Extract<Layer, { type: 'camera' }>;
    expect(whip.props.motionBlur).toBe(true);
    const planes = previewProject(getRecipe('camera-parallax-pan')!).result.added.filter((l) => l.type !== 'camera');
    expect(planes.map((l) => l.parallax)).toEqual([0.3, 1, 1.6]);
  });

  it('component recipes take the component params plus posX/posY/fit/length and keep the component inside the frame', () => {
    const r = getRecipe('price-tag-drop')!;
    expect(paramInfo(r).map((p) => p.name)).toEqual(expect.arrayContaining(['posX', 'posY', 'fit', 'length']));
    const { result } = previewProject(r, { fit: 0.2, length: 2 });
    const c = result.added[0] as Extract<Layer, { type: 'component' }>;
    expect(c.type).toBe('component');
    expect(c.duration).toBe(2);
    expect(c.props.width).toBeLessThanOrEqual(1080 * 0.2 + 1e-9);
  });

  it('formatSummaries shows the preview path when there is one', () => {
    const [s] = searchCatalog({ query: 'toast' });
    expect(formatSummaries([{ ...s, preview: '/x/toast.webp' }])).toContain('prévia: /x/toast.webp');
    expect(formatSummaries([s])).not.toContain('prévia');
  });
});

describe('catalog: text on a path', () => {
  it('layer.text onPath fills defaults; the three recipes place text on a path and validate', () => {
    const t = layer.text('Olá', { onPath: { path: { vertices: [[0, 0], [100, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false } } }) as unknown as Extract<Layer, { type: 'text' }>;
    expect(t.props.onPath).toMatchObject({ offset: 0, align: 'start', baselineShift: 0 });
    expect(() => layer.text('x', { onpath: {} } as never)).toThrow(/onPath/);
    for (const id of ['circular-badge-text', 'text-along-wave', 'text-on-arc-reveal']) {
      const { project: p, result } = previewProject(getRecipe(id)!);
      expect(result.added.some((l) => l.type === 'text' && l.props.onPath), id).toBe(true);
      expect(valid(p), id).toEqual([]);
    }
    const wave = previewProject(getRecipe('text-along-wave')!).result.added[0];
    expect(Object.keys(wave.keyframes)).toContain('props.onPath.offset');
  });
});

describe('catalog: QA P3-34 / P3-35', () => {
  it('recipes anchored to the scene end say that `at` was ignored', () => {
    const p = project({ name: 'q', aspect: '9:16', scenes: [scene('a', 8, []), scene('b', 2, [])] });
    const r = applyRecipe(p, 'starfield-warp', {}, { at: 6 });
    expect(r.notes.join(' ')).toMatch(/se posiciona no fim da cena: at \(6s\) foi ignorado/);
    expect(applyRecipe(p, 'starfield-warp', {}).notes.join(' ')).not.toMatch(/ignorado/);
  });

  it('"caminho" / "path" find the text-on-path recipes', () => {
    for (const q of ['caminho', 'path', 'texto em caminho'])
      expect(searchCatalog({ query: q }).map((s) => s.id), q).toEqual(expect.arrayContaining(['circular-badge-text', 'text-along-wave', 'text-on-arc-reveal']));
  });
});

describe('catalog: whole scenes keep the pace (blind test, wave 1)', () => {
  it('every "cena" recipe passes the pacing rule on its own (something keeps moving after the entrance)', () => {
    for (const r of CATALOG.filter((x) => x.category === 'cena' && x.target === 'scene' && !x.edit)) {
      const { project: p } = previewProject(r);
      expect(lintProject(p).filter((i) => i.rule === 'pacing'), r.id).toEqual([]);
    }
  });
});

describe('P3-77 hook-kinetic: the strong line at the end of the push-in', () => {
  for (const aspect of ['9:16', '1:1', '16:9'] as const)
    it(`${aspect}: ≤ 90% of the width after both pushes; the underline below descenders and cedillas, above line 3`, () => {
      const p = project({ name: 'h', aspect, scenes: [scene('a', 4, [])] });
      applyRecipe(p, 'hook-kinetic', { line1: 'Você ainda', line2: 'começa já', line3: 'editando vídeo?' }, { scene: 0 });
      const W = p.settings.width;
      const ls = p.scenes[0].layers;
      const scaleEnd = (l: Layer) => Math.max(1, ...((l.keyframes.scale ?? []) as { value: number }[]).map((k) => k.value));
      const group = ls.find((l) => l.name === 'Gancho')!;
      const strong = ls.find((l) => l.name === 'Linha 2') as Extract<Layer, { type: 'text' }>;
      const w = textSize(strong.props.content, strong.props.fontSize, 1, undefined, { family: strong.props.fontFamily, weight: strong.props.fontWeight }).width;
      expect((w * scaleEnd(strong) * scaleEnd(group)) / W).toBeLessThanOrEqual(0.9);
      const under = ls.find((l) => l.name === 'Sublinhado') as Extract<Layer, { type: 'shape' }>;
      const line3 = ls.find((l) => l.name === 'Linha 3') as Extract<Layer, { type: 'text' }>;
      const big = strong.props.fontSize;
      // a cedilla/descender reaches ≈ 0.6 em under the line's center
      expect(under.y - under.props.height / 2 - strong.y).toBeGreaterThanOrEqual(big * 0.62);
      expect(line3.y - line3.props.fontSize / 2).toBeGreaterThan(under.y + under.props.height / 2);
    });
});


describe('P3-74 cursor-click: the label fits its button', () => {
  for (const aspect of ['9:16', '1:1', '16:9'] as const)
    for (const label of ['Começar agora', 'Quero garantir minha vaga com desconto já'])
      it(`${aspect} · ${label.length} chars: inside the button (two lines and a taller button when needed)`, () => {
        const p = project({ name: 'c', aspect, scenes: [scene('a', 3, [])] });
        applyRecipe(p, 'cursor-click', { label }, { scene: 0 });
        const ls = p.scenes[0].layers;
        const btn = ls.find((l) => l.name === 'Botão') as Extract<Layer, { type: 'shape' }>;
        const t = ls.find((l) => l.name === 'Botão · texto') as Extract<Layer, { type: 'text' }>;
        const m = textSize(t.props.content, t.props.fontSize, t.props.lineHeight);
        expect(m.width).toBeLessThanOrEqual(btn.props.width * 0.9);
        expect(m.height).toBeLessThanOrEqual(btn.props.height);
        expect(t.props.fontSize).toBeGreaterThanOrEqual(Math.ceil((aspect === '9:16' ? 0.031 : 0.026) * p.settings.height));
      });
});

// v1.1 item 6: recipes that use the new features by default (3D planes, light, back/bounce easings, live text)
describe('v1.1 recipes: 3D, light, easings and live text, lint-clean in 9:16, 16:9 and 1:1', () => {
  const ids = ['ui-panel-3d', 'card-flip-3d', 'depth-stack', 'title-sheen', 'cta-bounce', 'word-swap', 'prompt-typing'];
  for (const id of ids)
    for (const aspect of ['9:16', '16:9', '1:1'] as const)
      it(`${id} · ${aspect}`, () => {
        const r = getRecipe(id)!;
        const p = project({ name: id, aspect, background: '#0E1016', scenes: [scene('a', r.preview?.duration ?? 4, [])] });
        applyRecipe(p, id, {}, { scene: 0 });
        expect(valid(p)).toEqual([]);
        const warnings = lintProject(p, { rules: { 'film-silent': false, pacing: false, 'empty-frame': false, 'thin-after-cover': false, 'empty-first-frame': false, 'static-ending': false } }).filter((i) => i.severity !== 'info');
        expect(warnings.map((w) => `${w.rule} ${w.path}: ${w.message}`)).toEqual([]);
      });

  it('they use the features: 3D props on a null with children, edgeGlow/bloom/sheen, back easing, swap/typing/spans', () => {
    const make = (id: string, params: Record<string, unknown> = {}) => {
      const p = project({ name: id, aspect: '9:16', background: '#0E1016', scenes: [scene('a', getRecipe(id)!.preview?.duration ?? 4, [])] });
      return applyRecipe(p, id, params, { scene: 0 }).added;
    };
    const panel = make('ui-panel-3d');
    const group = panel.find((l) => l.type === 'null')!;
    expect(Object.keys(group.keyframes)).toEqual(expect.arrayContaining(['z', 'rotationY', 'rotationX']));
    expect(group.keyframes.rotationY.some((k) => k.continuous)).toBe(true);
    expect(panel.filter((l) => l.parent === group.id).length).toBeGreaterThanOrEqual(3);
    expect(panel.find((l) => l.name === 'Painel')!.effects![0].type).toBe('edgeGlow');

    const flip = make('card-flip-3d');
    const card = flip.find((l) => l.name === 'Card 3D')!;
    expect(card.keyframes.rotationY.map((k) => k.value)).toEqual(expect.arrayContaining([0, 180]));
    expect(flip.find((l) => l.name === 'Verso (lado)')!.rotationY).toBe(180);

    const stack = make('depth-stack', { items: 'A|B|C' });
    expect(stack.filter((l) => l.type === 'null' && l.keyframes.z?.length).length).toBe(3);

    expect(make('title-sheen').find((l) => l.name === 'Título')!.effects![0].type).toBe('sheen');
    const cta = make('cta-bounce').find((l) => l.name === 'Botão')!;
    // back easing; its strength is capped so the landing peak stays inside the safe area (QA round 3)
    expect(cta.keyframes.scale[0].easing).toMatchObject({ type: 'back' });
    expect((cta.keyframes.scale[0].easing as { overshoot: number }).overshoot).toBeGreaterThan(1);
    expect(cta.effects![0].type).toBe('bloom');

    const swap = make('word-swap').filter((l) => l.type === 'text' && l.name.startsWith('Palavra')) as Extract<Layer, { type: 'text' }>[];
    expect(swap.map((l) => l.props.animator?.swap?.to).filter(Boolean)).toEqual(['edita', 'publica']);

    const prompt = make('prompt-typing').find((l) => l.name === 'Prompt') as Extract<Layer, { type: 'text' }>;
    expect(prompt.props.animator?.typing?.caret).toBeTruthy();
    expect(prompt.props.spans?.some((s) => s.color && /lançamento/.test(s.text))).toBe(true);
  });
});
