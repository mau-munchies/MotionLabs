// A hand-written text animator in the SDK may leave its defaults out (QA R-7: "animate: { out: {...} }" was refused
// with "animator.unit/order: Invalid option" and "seed: expected number").
import { describe, expect, it } from 'vitest';
import { TextAnimatorSchema, type Layer } from '../../src/model/schema';
import { ease, layer, project, scene, textAnim } from '../../src/sdk';

const animatorOf = (animate: unknown) => {
  const p = project({ name: 'x', aspect: '9:16', scenes: [scene('A', 3, [layer.text('Tarefas demais?', { x: 540, y: 960, size: 100, animate: animate as never })])] });
  return (p.scenes[0].layers[0] as Extract<Layer, { type: 'text' }>).props.animator!;
};

describe('hand-written text animator (SDK)', () => {
  it('only the exit: the rest takes the defaults', () => {
    const a = animatorOf({ out: { y: -1, duration: 0.4 } });
    expect([a.unit, a.order, a.seed, a.clip, a.in]).toEqual(['letter', 'forward', 1, false, null]);
    expect(a.out).toMatchObject({ y: -1, duration: 0.4, delay: 0, stagger: 0.03, x: 0, scale: 1, rotation: 0, opacity: 0 });
    expect(a.out!.easing).toEqual(ease.expoIn);
    const w = animatorOf({ unit: 'word', out: textAnim.exitUp() });
    expect(w.unit).toBe('word');
    expect(w.out).toEqual(TextAnimatorSchema.shape.out.parse(textAnim.exitUp()));
  });

  it('an entrance in part eases out; a textAnim preset passes unchanged', () => {
    const a = animatorOf({ in: { y: 1.15 } });
    expect(a.in).toMatchObject({ y: 1.15, opacity: 0, duration: 0.5 });
    expect(a.in!.easing).toEqual(ease.expoOut);
    // an explicit unit (a long text without it rises by word: textanim-auto-unit.test.ts)
    const rise = textAnim.rise({ unit: 'letter', out: textAnim.exitFade() });
    expect(animatorOf(rise)).toEqual(TextAnimatorSchema.parse(rise)); // as before: only validation touches it
  });

  it('a field that does not exist is refused with the valid ones (not silently dropped)', () => {
    expect(() => animatorOf({ out: { preset: 'up', duration: 0.5 } })).toThrow(/animate\.out: campo desconhecido "preset".*valem: delay, duration.*textAnim/);
    expect(() => animatorOf({ units: 'word' })).toThrow(/animate: campo desconhecido "units"/);
    expect(() => animatorOf({ out: 3 })).toThrow(/animate\.out: esperado um objeto de fase/);
  });
});
