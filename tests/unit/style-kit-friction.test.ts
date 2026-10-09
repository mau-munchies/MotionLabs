// Style kit and transitions friction (cf P3: model of reference by 5f + QA R-23).
import { describe, expect, it } from 'vitest';
import type { Layer } from '../../src/model/schema';
import { frameSize, layer, style, transitions } from '../../src/sdk';

const content = (l: unknown) => (l as Extract<Layer, { type: 'text' }>).props.content;

describe('style kit text', () => {
  it('label in caps keeps mixed-case brand words ("iOS" is not "IOS"); caps: false keeps the case; caps: true forces it', () => {
    const s = style('tech-ousado'); // its label font is in caps
    expect(content(s.label('Novo no iOS e iPhone'))).toBe('NOVO NO iOS E iPhone');
    expect(content(s.label('Novo no iOS', { caps: false }))).toBe('Novo no iOS');
    expect(content(s.body('beta aberto', { caps: true }))).toBe('BETA ABERTO');
    expect(content(s.body('beta aberto'))).toBe('beta aberto');
    // caps is a kit option, not a layer field
    expect('caps' in (s.label('x', { caps: false }) as Record<string, unknown>)).toBe(false);
  });

  it('title fits the frame by default (wide display fonts); fit: null switches it off; an explicit fit wins', () => {
    const s = style('ludico-jovem');
    const props = (l: unknown) => (l as Extract<Layer, { type: 'text' }>).props;
    expect(props(s.title('Chegou')).fit).toBe(true);
    expect(props(s.title('Chegou', { fit: null })).fit).toBeUndefined();
    expect(props(s.title('Chegou', { fit: { width: 600 } })).fit).toMatchObject({ width: 600 });
    expect(props(layer.text('Chegou')).fit).toBeUndefined(); // only the kit's title
  });
});

describe('transitions without the frame size (QA R-23)', () => {
  it('a readable error that shows frameSize, not NaN everywhere', () => {
    for (const make of [() => transitions.circleOpen({ color: '#000' } as never), () => transitions.circle({ color: '#000' } as never), () => transitions.bar({ color: '#000' } as never), () => transitions.stripes({ colors: ['#000', '#111', '#222'] } as never)])
      expect(make).toThrow(/passe o tamanho do quadro em width e height .*frameSize/);
    expect(() => transitions.circleOpen({ color: '#000', ...frameSize('9:16') })).not.toThrow();
  });
});
