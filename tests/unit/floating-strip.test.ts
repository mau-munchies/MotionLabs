// v1.5 C5: faixa flutuante — campos por tipo e posição em relação à seleção.
import { describe, expect, it } from 'vitest';
import { fontFamilies } from '../../src/editor/fontFamilies';
import { pointsBounds, stripFields, stripPlacement } from '../../src/editor/floatingStripLogic';
import type { Layer } from '../../src/model/schema';
import { newProject } from '../../src/model/project';

const area = { w: 1000, h: 700 }, strip = { w: 300, h: 36 };

describe('stripPlacement', () => {
  it('acima e centrada', () => expect(stripPlacement({ x: 100, y: 200, w: 200, h: 100 }, strip, area)).toEqual({ x: 50, y: 156, below: false }));
  it('sem espaço em cima vai para baixo', () => expect(stripPlacement({ x: 100, y: 30, w: 200, h: 100 }, strip, area)).toEqual({ x: 50, y: 138, below: true }));
  it('presa nas bordas', () => {
    expect(stripPlacement({ x: -100, y: 200, w: 200, h: 100 }, strip, area).x).toBe(8);
    expect(stripPlacement({ x: 900, y: 200, w: 200, h: 100 }, strip, area).x).toBe(692);
    expect(stripPlacement({ x: 0, y: -50, w: 1000, h: 900 }, strip, area)).toEqual({ x: 350, y: 656, below: true });
  });
  it('faixa mais larga que a área fica na margem esquerda', () => {
    expect(stripPlacement({ x: 100, y: 200, w: 200, h: 100 }, { w: 400, h: 36 }, { w: 300, h: 700 }).x).toBe(8);
  });
});

describe('stripFields', () => {
  it('campos por tipo', () => {
    expect(stripFields({ type: 'text' } as Layer)).toEqual(['font', 'size', 'weight', 'color', 'opacity']);
    expect(stripFields({ type: 'shape' } as Layer)).toEqual(['fill', 'opacity']);
    expect(stripFields({ type: 'image' } as Layer)).toEqual(['opacity', 'media']);
    expect(stripFields({ type: 'video' } as Layer)).toEqual(['opacity', 'media']);
    expect(stripFields({ type: 'null' } as Layer)).toEqual([]);
    expect(stripFields({ type: 'camera' } as Layer)).toEqual([]);
  });
});

describe('pointsBounds', () => {
  it('caixa dos cantos, mesmo girados', () => {
    expect(pointsBounds([[10, 20], [50, 10], [60, 40], [20, 50]])).toEqual({ x: 10, y: 10, w: 50, h: 40 });
  });
});

describe('fontFamilies', () => {
  it('fontes do motor, do sistema e as importadas, sem repetir', () => {
    const p = newProject();
    p.assets.push({ id: 'f1', originalName: 'a.ttf', relativePath: 'assets/a.ttf', type: 'font', hash: 'h', fontFamily: 'Minha Fonte' });
    p.assets.push({ id: 'f2', originalName: 'i.ttf', relativePath: 'assets/i.ttf', type: 'font', hash: 'h2', fontFamily: 'Inter' });
    const list = fontFamilies(p);
    expect(list).toContain('Minha Fonte');
    expect(list).toContain('Arial');
    expect(list.filter((f) => f === 'Inter')).toHaveLength(1);
    expect(new Set(list).size).toBe(list.length);
  });
});
