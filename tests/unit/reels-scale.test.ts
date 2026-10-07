// "Reels scale" of the component recipes (9:16): readable text and a hero that fills — without changing the
// components themselves (their defaults render the same; regress) nor the square/wide layouts.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import { BUILTIN_COMPONENTS } from '../../src/components/library';
import { expandComponent } from '../../src/components/runtime';
import type { Layer } from '../../src/model/schema';
import { project, scene } from '../../src/sdk';

type Inst = Extract<Layer, { type: 'component' }>;
const place = (id: string, aspect: '9:16' | '1:1' | '16:9' = '9:16') => {
  const p = project({ name: id, aspect, scenes: [scene('s', 5, [])] });
  applyRecipe(p, id, {}, { scene: 0 });
  return p.scenes[0].layers.find((l) => l.type === 'component') as Inst;
};
/** on-screen font sizes of the instance's texts (component px × the instance's scale) */
const textsOnScreen = (l: Inst) => {
  const comp = expandComponent(BUILTIN_COMPONENTS[l.props.ref], l.props.ref, l.props.params);
  const k = (l.props.width / comp.width) * l.scale;
  return comp.layers.filter((x) => x.type === 'text').map((x) => ({ name: x.name, px: (x as Extract<Layer, { type: 'text' }>).props.fontSize * k }));
};

// main text (by layer name) and the secondary texts that must stay ≥ 44 px
const CASES: [string, string, string[]][] = [
  ['review-card-proof', 'depoimento', ['autor', 'usuário']],
  ['comparison-columns', 'título esquerda', ['item e1', 'item d1']],
  ['ios-notification-card', 'título', ['mensagem', 'app', 'horário']],
  ['cta-button-click', 'texto', []],
  ['progress-goal', 'rótulo', []],
  ['timeline-steps', 'etapa1', ['detalhe1']],
  ['before-after-slider', 'rótulo antes', []],
  ['loader-spinner', '', []],
];

describe('Reels scale (9:16)', () => {
  for (const [id, main, secondary] of CASES)
    it(`${id}: main text ≥ 58 px, secondary ≥ 44 px on screen`, () => {
      const texts = textsOnScreen(place(id));
      const biggest = Math.max(...texts.map((x) => x.px));
      expect(main ? texts.find((x) => x.name === main)!.px : biggest).toBeGreaterThanOrEqual(58 - 0.5);
      for (const s of secondary) expect(texts.find((x) => x.name === s)!.px, s).toBeGreaterThanOrEqual(44 - 0.5);
    });

  it('stat-ring-counter: the ring takes ≥ 60% of the width, the label ≥ 44 px', () => {
    const l = place('stat-ring-counter');
    const k = (l.props.width / 600) * l.scale;
    expect(474 * k).toBeGreaterThanOrEqual(0.6 * 1080 - 1);
    expect(textsOnScreen(l).find((x) => x.name === 'legenda')!.px).toBeGreaterThanOrEqual(44);
  });

  it('loader-spinner: the ring takes ≥ 45% of the width; progress-goal: a thick bar', () => {
    const l = place('loader-spinner');
    expect(242 * (l.props.width / 600) * l.scale).toBeGreaterThanOrEqual(0.45 * 1080 - 1);
    const g = place('progress-goal');
    const comp = expandComponent(BUILTIN_COMPONENTS['progress-bar'], 'progress-bar', g.props.params);
    const track = comp.layers.find((x) => x.name === 'trilho') as Extract<Layer, { type: 'shape' }>;
    expect(track.props.height).toBe(108);
  });

  it('phone-mockup is as big as phone-in-hand', () => {
    expect(place('phone-mockup').props.width).toBeCloseTo(place('phone-in-hand').props.width, 3);
  });

  it('everything stays inside the frame', () => {
    for (const [id] of CASES) {
      const l = place(id);
      expect(l.props.height * l.scale, id).toBeLessThanOrEqual(1920);
    }
  });

  it('square and wide frames keep their layout (no textScale, same size as before the Reels scale)', () => {
    for (const aspect of ['1:1', '16:9'] as const)
      for (const [id] of CASES) {
        const l = place(id, aspect);
        if ('textScale' in l.props.params) expect(l.props.params.textScale, `${id} ${aspect}`).toBe(1);
        const mod = BUILTIN_COMPONENTS[l.props.ref];
        expect(l.props.width / mod.width, `${id} ${aspect}`).toBeLessThanOrEqual(1);
      }
  });
});
