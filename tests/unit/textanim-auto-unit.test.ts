import { describe, expect, it } from 'vitest';
import type { Layer, TextAnimator } from '../../src/model/schema';
import { layer, project, scene, textAnim } from '../../src/sdk';

/** the animator a text layer gets for `content` with `animate` (through project(), as a script builds it) */
const animatorOf = (content: string, animate: TextAnimator): TextAnimator => {
  const p = project({ name: 'x', aspect: '9:16', scenes: [scene('A', 3, [layer.text(content, { x: 540, y: 960, size: 100, animate })])] });
  return (p.scenes[0].layers[0] as Extract<Layer, { type: 'text' }>).props.animator!;
};

describe('textAnim.rise / pop: by word on a text over 8 characters (no half-drawn words, blind round 2)', () => {
  it('a long text rises by word at the word pace; a short one keeps letters', () => {
    const long = animatorOf('Lançamento', textAnim.rise());
    expect(long.unit).toBe('word');
    expect(long.in!.stagger).toBe(0.08);
    expect(long.in!.y).toBe(1.15);
    const short = animatorOf('Oi, Ana!', textAnim.rise());
    expect(short.unit).toBe('letter');
    expect(short.in!.stagger).toBe(0.035);
    // spaces at the ends do not count
    expect(animatorOf('  Oi, Ana!  ', textAnim.rise()).unit).toBe('letter');
    expect(animatorOf('Guarde sem pensar', textAnim.pop()).unit).toBe('word');
  });

  it("the author's unit and stagger win; other presets and the preset object itself are untouched", () => {
    expect(animatorOf('Guarde sem pensar', textAnim.rise({ unit: 'letter' })).unit).toBe('letter');
    const own = animatorOf('Guarde sem pensar', textAnim.rise({ stagger: 0.05 }));
    expect([own.unit, own.in!.stagger]).toEqual(['word', 0.05]);
    expect(animatorOf('Guarde sem pensar', textAnim.rise({ unit: 'line' })).unit).toBe('line');
    for (const preset of [textAnim.drop(), textAnim.center()]) expect(animatorOf('Guarde sem pensar', preset).unit).toBe('letter');
    // the out phase stays as given
    const out = animatorOf('Guarde sem pensar', textAnim.rise({ out: textAnim.exitUp() }));
    expect(out.out).toMatchObject({ y: -1.15, duration: 0.32 });
    // the preset (what a hand-written project.json holds) still says letter: saved projects never change
    expect(textAnim.rise().unit).toBe('letter');
    expect(JSON.stringify(textAnim.rise())).toBe(JSON.stringify(textAnim.rise()));
  });
});
