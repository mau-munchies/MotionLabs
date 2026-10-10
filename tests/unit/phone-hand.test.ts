// phone-hand / phone-frame: flat hand colors by param, no translucent overlay, a default app screen that fills the screen.
import { describe, expect, it } from 'vitest';
import { BUILTIN_COMPONENTS } from '../../src/components/library';
import { expandComponent } from '../../src/components/runtime';

const layers = (ref: string, params: Record<string, unknown> = {}) => {
  const mod = BUILTIN_COMPONENTS[ref];
  return JSON.parse(JSON.stringify(expandComponent(mod, ref, params, { duration: 4 }).layers)) as { name: string }[];
};
const json = (x: unknown) => JSON.stringify(x);

describe('phone-hand', () => {
  it('hand colors come from the params; shade and cuff follow them when not given', () => {
    const a = json(layers('phone-hand', { skin: '#336699', sleeve: '#ff0000' }));
    expect(a).toContain('#336699');
    expect(a).toContain('#ff0000');
    expect(a).not.toContain('#E3A583');
    const b = json(layers('phone-hand', { skin: '#336699', skinShade: '#010203', cuff: '#040506' }));
    expect(b).toContain('#010203');
    expect(b).toContain('#040506');
  });

  it('the hand has four drawn fingers and one thumb, with no translucent overlay (no ghost thumb)', () => {
    const ls = layers('phone-hand');
    const hand = json(ls.filter((l) => l.name.startsWith('mão')));
    expect(hand.match(/"dedo \d"/g)).toHaveLength(4);
    expect(ls.filter((l) => l.name === 'mão (polegar)')).toHaveLength(1);
    // nothing in the hand is painted translucent: black/white overlays are what read as a ghost shape
    const noFx = ls.filter((l) => l.name.startsWith('mão')).map((l) => ({ ...l, effects: undefined }));
    expect(json(noFx)).not.toMatch(/"opacity":0\.\d+/);
  });
});

describe('default app screen', () => {
  for (const ref of ['phone-frame', 'phone-hand']) {
    it(`${ref}: with no screen/screenComp it draws a full-screen app, in the param colors`, () => {
      const out = json(layers(ref, { screenColor: '#101820', appAccent: '#ff00aa', appValue: 'R$ 99' }));
      expect(out).toContain('tela (app padrão)');
      expect(out).toContain('#ff00aa');
      expect(out).toContain('R$ 99');
      expect(out).not.toContain('sua tela aqui');
    });
    it(`${ref}: a screenComp or an image keeps the user's screen (no placeholder app)`, () => {
      expect(json(layers(ref, { screenComp: 'ui' }))).not.toContain('app padrão');
      expect(json(layers(ref, { screen: 'img1' }))).not.toContain('app padrão');
    });
  }
});
