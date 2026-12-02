import { describe, expect, it } from 'vitest';
import { diffProjects, formatChanges } from '../../src/model/projectDiff';

type TL = { id: string; name: string; x: number; y: number; start: number; duration: number; keyframes: object; props: Record<string, string> };
const base = () => ({ settings: { fps: 30 }, assets: [{ id: 'a1' }], scenes: [{ id: 's1', name: 'Abre', start: 0, duration: 3, layers: [
  { id: 'L1', name: 'Título', x: 0, y: 0, start: 0, duration: 3, keyframes: {}, props: { content: 'Oi', color: '#fff' } },
  { id: 'L2', name: 'Fundo', x: 0, y: 0, start: 0, duration: 3, keyframes: {}, props: { fill: '#000' } } ] as TL[] }] });

describe('diffProjects', () => {
  it('classifica mudanças por camada', () => {
    const a = base(); const b = base();
    b.scenes[0].layers[0].x = 40; b.scenes[0].layers[0].props.content = 'Olá';
    b.scenes[0].layers[1].props.fill = '#111';
    b.scenes[0].layers.push({ id: 'L3', name: 'Logo', x: 0, y: 0, start: 1, duration: 2, keyframes: {}, props: {} });
    const c = diffProjects(a, b);
    expect(c.layers).toEqual([
      { scene: 'Abre', sceneId: 's1', layerId: 'L1', layerName: 'Título', kinds: ['moved', 'retyped'] },
      { scene: 'Abre', sceneId: 's1', layerId: 'L2', layerName: 'Fundo', kinds: ['recoloured'] },
      { scene: 'Abre', sceneId: 's1', layerId: 'L3', layerName: 'Logo', kinds: ['added'] },
    ]);
  });
  it('cena removida, asset novo e settings', () => {
    const a = base(); const b = { ...base(), scenes: [], assets: [{ id: 'a1' }, { id: 'a2' }], settings: { fps: 60 } };
    expect(diffProjects(a, b)).toEqual({ layers: [{ scene: 'Abre', sceneId: 's1', kinds: ['removed'] }], settings: true, assets: { added: ['a2'], removed: [] } });
  });
  it('iguais e entradas inválidas não lançam', () => {
    expect(formatChanges(diffProjects(base(), base()))).toBe('nada mudou');
    expect(() => diffProjects(null, { scenes: 'x' })).not.toThrow();
  });
  it('camada removida vem depois, cena nova só gera a entrada da cena, cena retimed', () => {
    const a = base(); const b = base();
    b.scenes[0].layers.shift();
    b.scenes[0].duration = 5;
    b.scenes.push({ id: 's2', name: 'Fecha', start: 5, duration: 2, layers: [{ id: 'L9', name: 'X', x: 0, y: 0, start: 0, duration: 2, keyframes: {}, props: {} }] });
    expect(diffProjects(a, b).layers).toEqual([
      { scene: 'Abre', sceneId: 's1', kinds: ['retimed'] },
      { scene: 'Abre', sceneId: 's1', layerId: 'L1', layerName: 'Título', kinds: ['removed'] },
      { scene: 'Fecha', sceneId: 's2', kinds: ['added'] },
    ]);
  });
  it('regras de classificação: animated, retimed, restyled, ordem e sem repetição', () => {
    const a = base(); const b = base();
    const l = b.scenes[0].layers[0] as Record<string, unknown>;
    l.opacity = 0.5; l.keyframes = { x: [1] }; l.start = 1; l.visible = false; l.rotation = 10;
    (l.props as Record<string, unknown>).animator = { a: 1 };
    (l.props as Record<string, unknown>).fontSize = 90;
    expect(diffProjects(a, b).layers[0].kinds).toEqual(['moved', 'animated', 'retimed', 'restyled']);
  });
  it('formatChanges: linha por camada e corte com "… e mais N"', () => {
    const a = base(); const b = base();
    b.scenes[0].layers[0].x = 5; b.scenes[0].layers[0].keyframes = { x: [1] } as never;
    b.scenes[0].layers[1].props.fill = '#111';
    const c = diffProjects(a, b);
    expect(formatChanges(c)).toBe('cena "Abre" · "Título" (L1): movida, animada\ncena "Abre" · "Fundo" (L2): recolorida');
    expect(formatChanges(c, 1)).toBe('cena "Abre" · "Título" (L1): movida, animada\n… e mais 1');
  });
  it('formatChanges: settings e assets sempre aparecem, antes do "… e mais N"', () => {
    const a = base(); const b = { ...base(), settings: { fps: 60 }, assets: [{ id: 'a2' }] };
    b.scenes[0].layers[0].props.content = 'Olá'; b.scenes[0].layers[1].props.fill = '#111';
    const c = diffProjects(a, b);
    expect(formatChanges(c).split('\n')).toEqual([
      'cena "Abre" · "Título" (L1): texto alterado',
      'cena "Abre" · "Fundo" (L2): recolorida',
      'configurações alteradas',
      'assets adicionados: a2',
      'assets removidos: a1',
    ]);
    expect(formatChanges(c, 1).split('\n')).toEqual([
      'cena "Abre" · "Título" (L1): texto alterado',
      'configurações alteradas',
      'assets adicionados: a2',
      'assets removidos: a1',
      '… e mais 1',
    ]);
  });
});
