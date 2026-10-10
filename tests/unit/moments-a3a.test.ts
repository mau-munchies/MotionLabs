import { describe, expect, it } from 'vitest';
import { getRecipe } from '../../src/catalog';
import { previewProject } from '../../src/catalog/preview';
import type { Layer, Project } from '../../src/model/schema';
import { layerPose } from '../../src/render/geometry';

const apply = (id: string, params: Record<string, unknown> = {}) => previewProject(getRecipe(id)!, params).project;
const named = (layers: Layer[], name: string) => layers.find((l) => l.name === name)!;

/** pose of a layer at a LOCAL time: where its centre goes, how big (scale) and the angle */
function pose(p: Project, si: number, l: Layer, lt: number) {
  const { matrix: m } = layerPose(l, lt, { scene: p.scenes[si] });
  return { x: m[4], y: m[5], s: Math.hypot(m[0], m[1]), rot: (Math.atan2(m[1], m[0]) * 180) / Math.PI };
}
const angleDiff = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

describe('A3a · object-through-cuts', () => {
  for (const object of ['coin', 'icon'])
    it(`${object}: posição, escala e rotação na saída da cena A = às da entrada na cena B`, () => {
      const p = apply('object-through-cuts', { object, spin: 300, zoom: 1.4 });
      const a = named(p.scenes[0].layers, 'Objeto (saída)');
      const b = named(p.scenes[1].layers, 'Objeto (entrada)');
      const end = pose(p, 0, a, a.duration);
      const start = pose(p, 1, b, 0);
      expect(start.x).toBeCloseTo(end.x, 4);
      expect(start.y).toBeCloseTo(end.y, 4);
      expect(start.s).toBeCloseTo(end.s, 4);
      expect(angleDiff(start.rot, end.rot)).toBeLessThan(1e-3);
      // a saída termina exatamente no fim da cena A e a entrada começa no quadro 0 da B
      expect(a.start + a.duration).toBeCloseTo(p.scenes[0].duration, 6);
      expect(b.start).toBe(0);
      // e o objeto se mexe: no começo do trecho A está longe da pose do corte
      const first = pose(p, 0, a, 0);
      expect(Math.hypot(first.x - end.x, first.y - end.y)).toBeGreaterThan(100);
    });

  it('encadeia: o 2º trecho começa onde o 1º terminou (from = to anterior)', () => {
    const first = apply('object-through-cuts', { toX: 0.7, toY: 0.3 });
    const b1 = named(first.scenes[1].layers, 'Objeto (entrada)');
    const dest = pose(first, 1, b1, 0.9); // lead
    const second = apply('object-through-cuts', { fromX: 0.7, fromY: 0.3, zoom: 1.2, intro: false });
    const a2 = named(second.scenes[0].layers, 'Objeto (saída)');
    const w = first.settings.width;
    const h = first.settings.height;
    const s2 = pose(second, 0, a2, 0);
    expect(s2.x).toBeCloseTo(0.7 * w, 3);
    expect(s2.y).toBeCloseTo(0.3 * h, 3);
    expect(dest.x).toBeCloseTo(0.7 * w, 3);
    expect(dest.y).toBeCloseTo(0.3 * h, 3);
  });
});

describe('A3a · icon-match-cut', () => {
  it('o ícone chega ao x/y/size pedidos e a cena B o recebe na mesma pose', () => {
    const p = apply('icon-match-cut', { x: 0.3, y: 0.6 });
    const a = named(p.scenes[0].layers, 'Ícone (saída)');
    const b = named(p.scenes[1].layers, 'Ícone (entrada)');
    const end = pose(p, 0, a, a.duration);
    const start = pose(p, 1, b, 0);
    expect(end.x).toBeCloseTo(0.3 * p.settings.width, 3);
    expect(end.y).toBeCloseTo(0.6 * p.settings.height, 3);
    expect(start.x).toBeCloseTo(end.x, 4);
    expect(start.y).toBeCloseTo(end.y, 4);
    expect(start.s).toBeCloseTo(end.s, 4);
    expect(angleDiff(start.rot, end.rot)).toBeLessThan(1e-3);
  });
});

describe('A3a · reveal-pullback', () => {
  const p = apply('reveal-pullback');
  const sc = p.scenes[0];
  const phone = named(sc.layers, 'Aparelho');
  const { width: W, height: H } = p.settings;

  it('termina com o aparelho no centro do quadro', () => {
    const end = pose(p, 0, phone, sc.duration - 0.2);
    expect(end.x).toBeCloseTo(W / 2, 1);
    expect(end.y).toBeCloseTo(H / 2, 1);
    // e inteiro dentro do quadro (a escala final deixa folga)
    expect((end.s * 600) / W).toBeLessThan(0.95);
    expect((end.s * 1240) / H).toBeLessThan(0.95);
  });

  it('no quadro 0 a região da tela cobre o quadro inteiro (o aparelho está fora; só se vê o caos)', () => {
    const tela = named(sc.layers, 'Fundo da tela');
    const s0 = pose(p, 0, tela, 0).s;
    expect(564 * s0).toBeGreaterThanOrEqual(W);
    expect(1204 * s0).toBeGreaterThanOrEqual(H);
  });

  it('o recuo encolhe a câmera (escala cai) entre `at` e `at + length`', () => {
    const cam = named(sc.layers, 'Câmera do recuo');
    const s = (t: number) => pose(p, 0, cam, t).s;
    expect(s(1.0)).toBeGreaterThan(s(2.3) * 1.5);
    expect(s(2.3)).toBeCloseTo(1, 1);
  });

  it('determinístico: mesma semente, mesma bagunça; outra semente, outra', () => {
    const xs = (q: Project) => named(q.scenes[0].layers, 'Cartão 1').keyframes.x.map((k) => k.value);
    expect(xs(apply('reveal-pullback'))).toEqual(xs(apply('reveal-pullback')));
    expect(xs(apply('reveal-pullback', { seed: 99 }))).not.toEqual(xs(apply('reveal-pullback')));
  });
});
