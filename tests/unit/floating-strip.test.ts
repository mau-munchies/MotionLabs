// v1.5 C5: faixa flutuante — campos por tipo e posição em relação à seleção.
import { describe, expect, it } from 'vitest';
import { fontFamilies } from '../../src/editor/fontFamilies';
import { mediaFits, moveTarget, pointsBounds, stripFields, stripPlacement, withRotHandle } from '../../src/editor/floatingStripLogic';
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

describe('stripPlacement com régua', () => {
  it('a faixa não entra sob as réguas (topo e esquerda)', () => {
    expect(stripPlacement({ x: -100, y: 200, w: 200, h: 100 }, strip, area, 20).x).toBe(28);
    // sem espaço em cima (acima daria 5 < 28): vai para baixo
    expect(stripPlacement({ x: 100, y: 60, w: 200, h: 100 }, strip, area, 20)).toMatchObject({ below: true });
    expect(stripPlacement({ x: 100, y: 60, w: 200, h: 100 }, strip, area, 0)).toMatchObject({ y: 16, below: false });
  });
});

describe('stripPlacement com limites (doca em cima, player embaixo)', () => {
  const bounds = { top: 44, bottom: 76 };
  const strip44 = { w: 200, h: 44 }, area800 = { w: 800, h: 600 };
  it('sem espaço em cima (a doca) vai para baixo da seleção', () => {
    expect(stripPlacement({ x: 300, y: 50, w: 100, h: 40 }, strip44, area800, 0, bounds)).toMatchObject({ y: 98, below: true });
  });
  it('cabe acima só abaixo da doca: 8 de margem + 44 de limite', () => {
    expect(stripPlacement({ x: 300, y: 200, w: 100, h: 40 }, strip44, area800, 0, bounds)).toMatchObject({ y: 148, below: false });
    expect(stripPlacement({ x: 300, y: 100, w: 100, h: 40 }, strip44, area800, 0, bounds)).toMatchObject({ below: true });
  });
  it('presa antes do player: a faixa nunca entra nos 76 px do pé', () => {
    const tall = stripPlacement({ x: 300, y: 40, w: 100, h: 520 }, strip44, area800, 0, bounds);
    expect(tall.y + 44).toBeLessThanOrEqual(600 - 76 - 8);
  });
  it('sem limites o resultado é o de sempre', () => {
    expect(stripPlacement({ x: 100, y: 200, w: 200, h: 100 }, strip, area, 0, { top: 0, bottom: 0 })).toEqual(stripPlacement({ x: 100, y: 200, w: 200, h: 100 }, strip, area));
  });
});

describe('moveTarget', () => {
  it('move: normaliza e prende no quadro', () => {
    expect(moveTarget([320, 180], [512, 108], { w: 640, h: 360 })).toEqual({ from: [0.5, 0.5], to: [0.8, 0.3] });
    expect(moveTarget([320, 180], [700, -20], { w: 640, h: 360 }).to).toEqual([1, 0]);
  });
  it('4 casas e a origem também presa (camada com o centro fora do quadro)', () => {
    expect(moveTarget([-50, 400], [1, 1], { w: 640, h: 360 })).toEqual({ from: [0, 1], to: [0.0016, 0.0028] });
  });
});

describe('mediaFits', () => {
  it('confere a extensão com o tipo da camada', () => {
    expect(mediaFits('image', 'foto.PNG')).toBe(true);
    expect(mediaFits('image', 'logo.svg')).toBe(true);
    expect(mediaFits('image', 'clipe.mp4')).toBe(false);
    expect(mediaFits('video', 'clipe.MOV')).toBe(true);
    expect(mediaFits('video', 'foto.png')).toBe(false);
    expect(mediaFits('video', 'semextensao')).toBe(false);
    expect(mediaFits('image', 'fonte.ttf')).toBe(false);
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

describe('withRotHandle', () => {
  const box: [number, number][] = [[100, 200], [300, 200], [300, 300], [100, 300]];
  it('o círculo de rotação entra na caixa: 26 px acima do topo, mais o raio e uma folga', () => {
    const pts = withRotHandle(box);
    expect(pts).toHaveLength(5);
    expect(pts[4]).toEqual([200, 200 - 35]);
    expect(pointsBounds(pts)).toEqual({ x: 100, y: 165, w: 200, h: 135 });
  });
  it('a faixa fica acima do círculo, não sobre ele', () => {
    const b = pointsBounds(withRotHandle([[100, 300], [300, 300], [300, 400], [100, 400]]));
    expect(stripPlacement(b, strip, area).y + strip.h).toBeLessThanOrEqual(265 - 8 + 1e-9); // círculo em y=265
  });
  it('camada girada 90°: o círculo vai para o lado', () => {
    const pts = withRotHandle([[300, 100], [300, 300], [100, 300], [100, 100]]); // "para cima" da camada aponta para +x
    expect(pts[4][0]).toBeCloseTo(300 + 35, 6);
    expect(pts[4][1]).toBeCloseTo(200, 6);
  });
  it('menos de 4 cantos: devolve como veio', () => expect(withRotHandle([[0, 0], [1, 1]])).toEqual([[0, 0], [1, 1]]));
});
