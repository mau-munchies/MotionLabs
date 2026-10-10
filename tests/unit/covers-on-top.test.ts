// coversOnTop(scene): the transition covers back on top of everything (the guide promises it; agents of the blind round 2
// reordered layers by hand after applyRecipe pushed a card over the circle). applyRecipe calls it.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import { coversOnTop, frameSize, isCover, layer, project, scene, transitions } from '../../src/sdk';

const { width: W, height: H } = frameSize('9:16');
const names = (sc: { layers: { name: string }[] }) => sc.layers.map((l) => l.name);

describe('coversOnTop', () => {
  it('moves the covers (closing and opening halves) above the rest, keeping both orders; returns the same scene', () => {
    const sc = scene('A', 3, [
      transitions.circleOpen({ color: '#111111', width: W, height: H }),
      layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: '#eeeeee' }),
      transitions.circle({ color: '#222222', width: W, height: H }),
      layer.text('Título', { name: 'Título', x: W / 2, y: H / 2, size: 120 }),
      layer.rect({ name: 'Card', x: W / 2, y: H / 2, width: 600, height: 400, color: '#ffffff' }),
    ]);
    expect(coversOnTop(sc)).toBe(sc);
    expect(names(sc)).toEqual(['Fundo', 'Título', 'Card', 'Transição · círculo abre', 'Transição · círculo']);
  });

  it('a short static layer, a long one or a text are not covers', () => {
    const sc = scene('A', 3, [
      layer.rect({ name: 'selo', x: 100, y: 100, width: 80, height: 80, start: 2.4, duration: 0.6 }), // no animation
      layer.rect({ name: 'barra', x: 100, y: 100, width: 80, height: 80, keys: { opacity: [{ id: 'k1', time: 0, value: 0, easing: { type: 'linear' } }, { id: 'k2', time: 1, value: 1, easing: { type: 'linear' } }] } }),
      layer.text('fim', { name: 'fim', x: 100, y: 100, size: 80, start: 2.5, duration: 0.5, keys: { opacity: [{ id: 'k3', time: 0, value: 0, easing: { type: 'linear' } }, { id: 'k4', time: 0.4, value: 1, easing: { type: 'linear' } }] } }),
    ]);
    expect(sc.layers.map((l) => isCover(l, sc))).toEqual([false, false, false]);
  });

  it('applyRecipe keeps the covers on top: a card added after the transition goes under it, in this scene and the next', () => {
    const p = project({ name: 'c', aspect: '9:16', scenes: [
      scene('A', 3, [layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: '#eeeeee' }), transitions.circle({ color: '#222222', width: W, height: H })]),
      scene('B', 3, [layer.rect({ name: 'Fundo B', x: W / 2, y: H / 2, width: W, height: H, color: '#222222' })]),
    ] });
    applyRecipe(p, 'iris', {}, { scene: 0 }); // its closing half on A, the opening on B
    applyRecipe(p, 'cta-bounce', {}, { scene: 0 });
    applyRecipe(p, 'cta-bounce', {}, { scene: 1 });
    const a = names(p.scenes[0]);
    expect(a.slice(-2)).toEqual(['Transição · círculo', 'Íris fecha']);
    expect(a.indexOf('Botão')).toBeLessThan(a.indexOf('Transição · círculo'));
    const b = names(p.scenes[1]);
    expect(b.at(-1)).toBe('Íris abre');
  });
});
