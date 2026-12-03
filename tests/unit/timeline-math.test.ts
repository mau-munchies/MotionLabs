import { describe, expect, it } from 'vitest';
import {
  clipWords, edgeTargets, kfDotLeft, findRowGaps, findSeams, gapContext, gapRequestFields, layersEndingBefore, layersStartingAfter, peakSlice, rangeFromDrag, rangeRequestFields, waveformColumns, scrollForAnchor, screenXOf, selectionSpan, snapMove, snapTimeline, thumbSlots, videoThumbIndices, zoomShare, zoomToRange, type SnapContext,
} from '../../src/editor/timelineMath';
import { bladeCut } from '../../src/editor/timelineActions';
import { normalizeProject } from '../../src/model/project';
import type { Scene } from '../../src/model/schema';
import { layer, project, scene } from '../../src/sdk';

const ctx = (o: Partial<SnapContext> = {}): SnapContext => ({ fps: 30, pps: 100, magnet: true, beatOn: false, targets: [], ...o });
const L = (id: string, start: number, duration: number, extra: object = {}) => ({ id, name: id, type: 'shape', start, duration, locked: false, visible: true, ...extra });
const sc = (start: number, duration: number, layers: object[]) => ({ id: 's', name: 's', start, duration, layers }) as unknown as Scene;
/** 'Abre' 0–2 s with `x`; 'Meio' 2–6 s with `bg` "Fundo" (the whole scene) and `box` "Caixa" 1–3 s local */
const twoScenes = () => {
  const p = project({ name: 'z', width: 640, height: 360, scenes: [
    scene('Abre', 2, [layer.rect({ id: 'x', name: 'X', width: 10, height: 10 })]),
    scene('Meio', 4, [layer.rect({ id: 'bg', name: 'Fundo', width: 10, height: 10 }), layer.rect({ id: 'box', name: 'Caixa', start: 1, duration: 2, width: 10, height: 10 })]),
  ] });
  normalizeProject(p);
  return p;
};

describe('timeline math', () => {
  it('ímã desligado: só o quadro', () => {
    expect(snapTimeline(1.02, 0, ctx({ magnet: false, targets: [1.03] }))).toBeCloseTo(31 / 30, 9);
  });
  it('encaixa em borda a até 8 px de tela, respeitando a base', () => {
    expect(snapTimeline(1.95, 0, ctx({ targets: [2] }))).toBe(2);
    expect(snapTimeline(1.9, 0, ctx({ targets: [2] }))).toBeCloseTo(1.9, 9);
    expect(snapTimeline(1.97, 1, ctx({ targets: [3] }))).toBe(2);
    expect(snapTimeline(2.04, 0, ctx({ targets: [2, 2.06] }))).toBe(2.06);
  });
  it('batida só com o ímã e o botão da batida ligados', () => {
    const beat = { bpm: 120, offset: 0, beatsPerBar: 4 };
    expect(snapTimeline(1.47, 0, ctx({ beatOn: true, beat }))).toBe(1.5);
    expect(snapTimeline(1.47, 0, ctx({ beatOn: false, beat }))).toBeCloseTo(44 / 30, 9);
    expect(snapTimeline(1.47, 0, ctx({ magnet: false, beatOn: true, beat }))).toBeCloseTo(44 / 30, 9);
  });
  it('mover encaixa o início ou o fim da barra', () => {
    expect(snapMove(1, 1.97, 0, ctx({ targets: [3] }))).toBeCloseTo(1.03, 9);
    expect(snapMove(1.02, 1, 0, ctx({ targets: [1] }))).toBe(1);
    expect(snapMove(1.02, 1, 0, ctx())).toBeCloseTo(31 / 30, 9);
  });
  it('alvos: bordas das outras camadas, cena e agulha', () => {
    expect(edgeTargets(sc(2, 4, [L('a', 0, 1), L('b', 1.5, 1)]), { exclude: 'b', playhead: 2.5 })).toEqual([2, 2.5, 3, 6]);
  });
  it('[ e ]: terminam antes / começam depois da agulha', () => {
    const s = sc(0, 4, [L('a', 0, 1), L('b', 1, 2), L('c', 2, 2), L('cam', 0, 4, { type: 'camera' }), L('lk', 3, 1, { locked: true })]);
    expect(layersEndingBefore(s, 1.5)).toEqual(['a']);
    expect(layersStartingAfter(s, 1.5)).toEqual(['c']);
  });
  it('extensão da seleção no filme', () => {
    const p = project({ name: 'z', width: 640, height: 360, scenes: [scene('a', 2, [layer.rect({ id: 'x', width: 10, height: 10 })]), scene('b', 3, [layer.rect({ id: 'r', start: 0.5, duration: 1, width: 10, height: 10 })])] });
    normalizeProject(p);
    expect(selectionSpan(p, ['r'])).toEqual({ from: 2.5, to: 3.5 });
    expect(selectionSpan(p, [])).toBeNull();
  });
  it('zoom na seleção', () => {
    expect(zoomToRange(1, 3, 1000)).toEqual({ pps: 450, scrollLeft: 400 });
    expect(zoomToRange(0, 0.1, 1000)).toEqual({ pps: 600, scrollLeft: 0 });
    expect(zoomToRange(2, 2, 1000)).toEqual({ pps: 600, scrollLeft: 1150 });
  });
  it('lâmina só corta dentro da barra (a 1 quadro das bordas)', () => {
    const s = sc(0, 4, [L('box', 1, 2)]);
    expect(bladeCut(s, 'box', 1, 30)).toBe(false);
    expect(bladeCut(s, 'box', 3, 30)).toBe(false);
    expect(bladeCut(s, 'box', 2, 30)).toBe(true);
  });
  it('emendas entre mídias a até 1 quadro; fundo da cena e texto não contam', () => {
    // 2.015625 = 2 + 1/64: dentro de 1 quadro (1/30) e exato em ponto flutuante
    const s = sc(0, 6, [L('a', 0, 2, { type: 'video' }), L('b', 2.015625, 2, { type: 'video' }), L('t', 4.015625, 1, { type: 'text' }), L('c', 4.015625, 1.5, { type: 'image' }), L('bg', 0, 6, { type: 'image' })]);
    expect(findSeams(s, 30)).toEqual([{ aId: 'a', bId: 'b', t: 2 }, { aId: 'b', bId: 'c', t: 4.015625 }]);
  });
  it('vão maior que 1 quadro não é emenda', () => {
    expect(findSeams(sc(0, 6, [L('a', 0, 2, { type: 'video' }), L('b', 2.1, 2, { type: 'video' })]), 30)).toEqual([]);
  });
  it('quantas miniaturas cabem', () => {
    expect(thumbSlots(200, 24, 16 / 9)).toEqual({ count: 5, tileW: 43 });
    expect(thumbSlots(10, 24, 0.5)).toEqual({ count: 1, tileW: 16 });
    expect(thumbSlots(10000, 24, 1).count).toBe(60);
  });
  it('quadros da tira de um vídeo (trimIn, velocidade, loop, fim do clipe)', () => {
    const v = { duration: 4, trimIn: 1, rate: 1, loop: false, assetDuration: 10, fps: 30 };
    expect(videoThumbIndices(v, 4)).toEqual([45, 75, 105, 135]);
    expect(videoThumbIndices({ ...v, rate: 2 }, 2)).toEqual([90, 210]);
    expect(videoThumbIndices({ ...v, loop: true, assetDuration: 3 }, 4)).toEqual([45, 75, 15, 45]);
    expect(videoThumbIndices({ ...v, assetDuration: 3 }, 4)).toEqual([45, 75, 89, 89]);
  });
  it('fatia de picos para as colunas visíveis', () => {
    const peaks = [0.1, 0.5, 1, 0.2];
    expect(peakSlice(peaks, 4, 0, 4, 2)).toEqual([0.5, 1]);
    expect(peakSlice(peaks, 4, 1, 2, 2)).toEqual([0.5, 1]);
    expect(peakSlice(peaks, 4, 3, 2, 2)).toEqual([0.2, 0]);
  });
  it('colunas da forma de onda: 2 px cada, nunca mais que os picos do trecho (barra larga demais não vira dezenas de milhares)', () => {
    expect(waveformColumns(100, 2000, 180, 180)).toBe(50);
    expect(waveformColumns(54000, 2000, 180, 180)).toBe(2000);
    expect(waveformColumns(1800, 2000, 180, 3)).toBe(34);
    expect(waveformColumns(0, 2000, 180, 3)).toBe(1);
    expect(waveformColumns(500, 0, 180, 3)).toBe(1);
  });

  it('arrasto vira trecho: ordena, recorta e ignora toque curto', () => {
    expect(rangeFromDrag(2, 1, 4, 30)).toEqual({ from: 1, to: 2 });
    expect(rangeFromDrag(3.5, 5, 4, 30)).toEqual({ from: 3.5, to: 4 });
    expect(rangeFromDrag(-1, 0.5, 4, 30)).toEqual({ from: 0, to: 0.5 });
    expect(rangeFromDrag(1, 1.05, 4, 30)).toBeNull();
  });

  it('campos do pedido de trecho em segundos do filme, com duas cenas', () => {
    const p = twoScenes();
    expect(rangeRequestFields(p, 1.5, 2.5)).toEqual({ from: 1.5, to: 2.5, time: 2, layerIds: ['x', 'bg'], sceneId: p.scenes[1].id, sceneName: 'Meio' });
  });

  it('vãos de uma linha: antes e depois da barra, até a cena ou a vizinha', () => {
    expect(findRowGaps(sc(0, 4, [L('box', 1, 2)]), 'box', 30)).toEqual([
      { side: 'before', from: 0, to: 1, after: 'box' },
      { side: 'after', from: 3, to: 4, before: 'box' },
    ]);
    expect(findRowGaps(sc(0, 4, [L('title', 0, 0.5), L('box', 1, 2), L('tag', 3.5, 0.5)]), 'box', 30)).toEqual([
      { side: 'before', from: 0.5, to: 1, before: 'title', after: 'box' },
      { side: 'after', from: 3, to: 3.5, before: 'box', after: 'tag' },
    ]);
    expect(findRowGaps(sc(0, 4, [L('box', 0, 4)]), 'box', 30)).toEqual([]);
    expect(findRowGaps(sc(0, 4, [L('box', 0.04, 3.9)]), 'box', 30)).toEqual([]); // < 2 quadros
  });
  it('contexto e campos do vão em segundos do filme (segunda cena)', () => {
    const p = twoScenes();
    const [g] = findRowGaps(p.scenes[1], 'box', 30);
    expect(gapContext(p, 1, g, 'box')).toBe('De 2,0 s a 3,0 s, antes de "Caixa" entrar. Toca: Fundo.');
    expect(gapRequestFields(p, 1, g, 'box')).toEqual({ from: 2, to: 3, time: 2.5, rowLayerId: 'box', layerId: 'box', layerName: 'Caixa', after: 'box', sceneId: p.scenes[1].id, sceneName: 'Meio' });
  });
  it('vão depois da barra, sem nada tocando', () => {
    const p = twoScenes();
    p.scenes[1].layers = p.scenes[1].layers.filter((l) => l.id === 'box');
    const g = findRowGaps(p.scenes[1], 'box', 30).find((x) => x.side === 'after')!;
    expect(gapContext(p, 1, g, 'box')).toBe('De 5,0 s a 6,0 s, depois que "Caixa" sai. Nada mais toca aqui.');
  });
  it('contexto não imprime "undefined" se a linha ou a vizinha sumiu', () => {
    const p = twoScenes();
    const [g] = findRowGaps(p.scenes[1], 'box', 30);
    p.scenes[1].layers = p.scenes[1].layers.filter((l) => l.id === 'bg');
    expect(gapContext(p, 1, g, 'box')).not.toMatch(/undefined/);
  });
  it('vizinhas que não contam: câmera, nulo e camada oculta', () => {
    const row = L('box', 1, 2);
    expect(findRowGaps(sc(0, 4, [L('cam', 0, 0.5, { type: 'camera' }), L('n', 3.5, 0.5, { type: 'null' }), L('hid', 0, 0.5, { visible: false }), row]), 'box', 30)).toEqual([
      { side: 'before', from: 0, to: 1, after: 'box' },
      { side: 'after', from: 3, to: 4, before: 'box' },
    ]);
  });
});

describe('zoom animado (D5)', () => {
  it('scrollForAnchor é o inverso de screenXOf, e nunca fica negativo', () => {
    const x = screenXOf(3, 80, 232, 500);
    expect(x).toBe(3 * 80 + 232 + 10 - 500);
    expect(scrollForAnchor(3, 80, 232, x)).toBe(500);
    expect(scrollForAnchor(0, 80, 232, 5)).toBe(237);
    expect(scrollForAnchor(0, 80, 232, 900)).toBe(0);
  });
  it('zoomShare: 0 no começo, 1 no fim, meio pela razão (não pela soma)', () => {
    expect(zoomShare(10, 160, 10)).toBe(0);
    expect(zoomShare(10, 160, 160)).toBe(1);
    expect(zoomShare(10, 160, 40)).toBeCloseTo(0.5, 6);
    expect(zoomShare(160, 10, 40)).toBeCloseTo(0.5, 6);
    expect(zoomShare(80, 80, 80)).toBe(1);
    expect(zoomShare(0, 80, 40)).toBe(1);
  });
  it('kfDotLeft: o losango nunca é cortado ao meio pela borda do clipe', () => {
    expect([kfDotLeft(0, 200), kfDotLeft(100, 200), kfDotLeft(200, 200), kfDotLeft(3, 10)]).toEqual([6, 100, 194, 5]);
  });
  it('clipWords junta as palavras numa linha só e corta o excesso', () => {
    expect(clipWords('  Lance  seu\napp\thoje ')).toBe('Lance seu app hoje');
    expect(clipWords('x'.repeat(500)).length).toBe(160);
    expect(clipWords('')).toBe('');
    expect(clipWords(' '.repeat(300) + 'hello')).toBe('hello');
    expect(clipWords('\n\t '.repeat(200) + 'a  b')).toBe('a b');
  });
});
