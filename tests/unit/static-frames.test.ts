import { describe, expect, it } from 'vitest';
import { parseProject } from '../../src/model/schema';
import { staticFrameRuns } from '../../src/model/staticFrames';

const kf = (time: number, value: number) => ({ id: `k${time}`, time, value, easing: { type: 'linear' } });

function shape(id: string, start: number, duration: number, keyframes: Record<string, unknown[]> = {}): any {
  return {
    id, name: id, type: 'shape', visible: true, locked: false, start, duration, anchorX: 0.5, anchorY: 0.5,
    x: 160, y: 284, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes,
    props: { shape: 'ellipse', width: 140, height: 140, color: '#FBC751', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 },
  };
}
const videoLayer = (id: string, start: number, duration: number): any => ({
  ...shape(id, start, duration), type: 'video', props: { assetId: 'vid', width: 100, height: 100 },
});
const imageLayer = (id: string, assetId: string): any => ({ ...shape(id, 0, 2), type: 'image', props: { assetId, width: 100, height: 100 } });
const textLayer = (extra: Record<string, unknown>): any => ({
  ...shape('t', 0, 2), type: 'text',
  props: { content: 'oi', fontFamily: 'Inter', fontSize: 40, fontWeight: 400, lineHeight: 1.2, letterSpacing: 0, align: 'center', color: '#ffffff', ...extra },
});

function proj(scenes: { duration: number; layers: any[] }[], settings: Record<string, unknown> = {}, assets: any[] = []) {
  const total = scenes.reduce((s, sc) => s + sc.duration, 0);
  let start = 0;
  return parseProject({
    version: 1, name: 't',
    settings: { durationSec: total, aspect: 'custom', width: 320, height: 568, fps: 10, background: '#14213D', ...settings },
    scenes: scenes.map((sc, i) => {
      const s = { id: `s${i}`, name: `s${i}`, start, duration: sc.duration, layers: sc.layers };
      start += sc.duration;
      return s;
    }),
    assets: [{ id: 'vid', originalName: 'v.mp4', relativePath: 'assets/v.mp4', type: 'video', hash: 'h', width: 100, height: 100, duration: 5 }, ...assets],
    comps: [], audio: [], markers: [],
  });
}

describe('staticFrameRuns', () => {
  it('keyframe de 0 a 0,5 s numa cena de 2 s: repete do quadro 7 ao 19', () => {
    expect(staticFrameRuns(proj([{ duration: 2, layers: [shape('a', 0, 2, { x: [kf(0, 0), kf(0.5, 100)] })] }]))).toEqual([[7, 19]]);
  });
  it('corte de cena e entrada de camada quebram a repetição', () => {
    const p = proj([{ duration: 1, layers: [shape('a', 0, 1)] }, { duration: 1, layers: [shape('b', 0, 1)] }]);
    expect(staticFrameRuns(p)).toEqual([[2, 9], [12, 19]]);
  });
  it('lag do filho estende a janela do pai', () => {
    const p = proj([{ duration: 2, layers: [shape('pai', 0, 2, { x: [kf(0, 0), kf(0.5, 100)] }), { ...shape('filho', 0, 2), parent: 'pai', lag: 0.3 }] }]);
    expect(staticFrameRuns(p)).toEqual([[10, 19]]);
  });
  it('vídeo e expressão não repetem enquanto vivos; vídeo que já saiu não impede o resto', () => {
    expect(staticFrameRuns(proj([{ duration: 2, layers: [videoLayer('v', 0, 2)] }]))).toEqual([]);
    expect(staticFrameRuns(proj([{ duration: 2, layers: [{ ...shape('e', 0, 2), expressions: { x: { type: 'wiggle', amp: 5, freq: 2, seed: 1 } } }] }]))).toEqual([]);
    expect(staticFrameRuns(proj([{ duration: 2, layers: [shape('a', 0, 2), videoLayer('v', 0, 0.5)] }]))).toEqual([[7, 19]]);
  });

  it('camada invisível também conta: o keyframe de uma camada escondida bloqueia', () => {
    const hidden = { ...shape('h', 0, 2, { x: [kf(0, 0), kf(1, 100)] }), visible: false };
    expect(staticFrameRuns(proj([{ duration: 2, layers: [shape('a', 0, 2), hidden] }]))).toEqual([[12, 19]]);
  });
  it('trilha com um só keyframe não muda nada', () => {
    expect(staticFrameRuns(proj([{ duration: 2, layers: [shape('a', 0, 2, { x: [kf(0.5, 0)] })] }]))).toEqual([[2, 19]]);
  });
  it('motionPath com 2 pontos bloqueia entre o primeiro e o último', () => {
    const pt = (time: number, x: number) => ({ id: `p${time}`, time, x, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, easing: { type: 'linear' } });
    const l = { ...shape('a', 0, 2), motionPath: { points: [pt(0, 0), pt(1, 100)] } };
    expect(staticFrameRuns(proj([{ duration: 2, layers: [l] }]))).toEqual([[12, 19]]);
  });
  it('tipo de camada fora da lista nasce "mudando"', () => {
    const p = proj([{ duration: 2, layers: [shape('a', 0, 2)] }]);
    const novo = { ...shape('n', 0, 2), type: 'brand-new' } as any;
    expect(staticFrameRuns({ ...p, scenes: [{ ...p.scenes[0], layers: [shape('a', 0, 2), novo] }] })).toEqual([]);
  });
  it('animador de texto, echo, glitch e gif vivem a vida inteira', () => {
    expect(staticFrameRuns(proj([{ duration: 2, layers: [textLayer({})] }]))).toEqual([[2, 19]]);
    const animated = proj([{ duration: 2, layers: [textLayer({ animator: { unit: 'letter', order: 'forward', seed: 1, clip: false, out: null, in: { delay: 0, duration: 0.3, stagger: 0.05, easing: { type: 'linear' }, x: 0, y: 1, scale: 1, rotation: 0, opacity: 0 } } })] }]);
    expect(staticFrameRuns(animated)).toEqual([]);
    const echo = { ...shape('e', 0, 2), effects: [{ type: 'echo', name: 'e' }] };
    expect(staticFrameRuns(proj([{ duration: 2, layers: [echo] }]))).toEqual([]);
    const glitch = { ...shape('g', 0, 2), effects: [{ type: 'glitch', name: 'g' }] };
    expect(staticFrameRuns(proj([{ duration: 2, layers: [glitch] }]))).toEqual([]);
    const gif = proj([{ duration: 2, layers: [imageLayer('i', 'g')] }], {}, [{ id: 'g', originalName: 'a.gif', relativePath: 'assets/a.gif', type: 'image', hash: 'h' }]);
    expect(staticFrameRuns(gif)).toEqual([]);
    const png = proj([{ duration: 2, layers: [imageLayer('i', 'g')] }], {}, [{ id: 'g', originalName: 'a.png', relativePath: 'assets/a.png', type: 'image', hash: 'h' }]);
    expect(staticFrameRuns(png)).toEqual([[2, 19]]);
    const sumido = proj([{ duration: 2, layers: [imageLayer('i', 'nao-existe')] }]);
    expect(staticFrameRuns(sumido)).toEqual([]);
  });
  it('item wiggle ou array keys em props mantém a camada viva', () => {
    const vec = (items: unknown[]) => ({ ...shape('v', 0, 2), type: 'vector', props: { width: 100, height: 100, items } });
    const p = proj([{ duration: 2, layers: [shape('a', 0, 2)] }]);
    const wig = { ...p, scenes: [{ ...p.scenes[0], layers: [vec([{ type: 'wiggle', id: 'w', size: 2 }])] }] } as any;
    expect(staticFrameRuns(wig)).toEqual([]);
    const keys = { ...p, scenes: [{ ...p.scenes[0], layers: [vec([{ type: 'path', id: 'p', keys: [{ time: 0 }] }])] }] } as any;
    expect(staticFrameRuns(keys)).toEqual([]);
    const still = { ...p, scenes: [{ ...p.scenes[0], layers: [vec([{ type: 'path', id: 'p', keys: [] }])] }] } as any;
    expect(staticFrameRuns(still)).toEqual([[2, 19]]);
  });

  it('motion blur amplia a janela dos dois lados', () => {
    const base = shape('a', 0, 2, { x: [kf(0.22, 0), kf(0.56, 100)] });
    expect(staticFrameRuns(proj([{ duration: 2, layers: [base] }]))).toEqual([[2, 2], [7, 19]]);
    // obturador de 180° a 10 fps = 0,05 s: o quadro 2 já enxerga o começo (0,2 + 0,05 >= 0,22) e o 7 ainda enxerga o fim
    expect(staticFrameRuns(proj([{ duration: 2, layers: [{ ...base, motionBlur: true }] }]))).toEqual([[8, 19]]);
    expect(staticFrameRuns(proj([{ duration: 2, layers: [base] }], { autoMotionBlur: true }))).toEqual([[8, 18]]); // olha um quadro adiante: o 19 já vê a camada sair
  });
  it('o obturador também olha adiante: movimento que começa logo depois do quadro bloqueia o quadro', () => {
    const base = shape('a', 0, 2, { x: [kf(0.82, 0), kf(1.5, 100)] });
    // sem blur o quadro 8 (t=0,8) repete o 7; com blur o obturador do 8 já enxerga o movimento de 0,82
    expect(staticFrameRuns(proj([{ duration: 2, layers: [base] }]))).toEqual([[2, 8], [17, 19]]);
    expect(staticFrameRuns(proj([{ duration: 2, layers: [{ ...base, motionBlur: true }] }]))).toEqual([[2, 7], [17, 19]]);
  });
  it('câmera com motionBlur conta como blur da cena', () => {
    const cam = { ...shape('c', 0, 2, { x: [kf(0.22, 0), kf(0.56, 100)] }), type: 'camera', props: { mode: '2d', centerX: 160, centerY: 284, motionBlur: true } };
    expect(staticFrameRuns(proj([{ duration: 2, layers: [cam] }]))).toEqual([[8, 19]]);
  });
  it('a cena é dividida por corte mesmo sem camadas animadas', () => {
    expect(staticFrameRuns(proj([{ duration: 1, layers: [] }, { duration: 1, layers: [] }]))).toEqual([[1, 9], [11, 19]]);
  });
  it('projeto de 1 quadro não tem repetidos', () => {
    expect(staticFrameRuns(proj([{ duration: 0.1, layers: [shape('a', 0, 0.1)] }]))).toEqual([]);
  });
  it('lags somam ao longo da cadeia de pais (pai, filho lag 0,3, neto lag 0,3 olha 0,6 s atrás)', () => {
    const p = proj([{ duration: 2, layers: [
      shape('pai', 0, 2, { x: [kf(0, 0), kf(0.5, 100)] }),
      { ...shape('filho', 0, 2), parent: 'pai', lag: 0.3 },
      { ...shape('neto', 0, 2), parent: 'filho', lag: 0.3 },
    ] }]);
    // o pai para em 0,5; o neto só para em 1,1 (0,5 + 0,6): o quadro 12 ainda conta (folga de um quadro), o 13 repete
    // (com o maior lag em vez da soma, a janela seria de 0,3 s e repetiria já a partir do quadro 9)
    expect(staticFrameRuns(p)).toEqual([[13, 19]]);
  });
  it('pai com expressão que morre antes do filho: o filho muda a vida inteira dele', () => {
    const pai = { ...shape('pai', 0, 1), type: 'null', props: { size: 120 }, expressions: { x: { type: 'wiggle', amp: 50, freq: 2, seed: 1 } } };
    expect(staticFrameRuns(proj([{ duration: 2, layers: [pai, { ...shape('filho', 0, 2), parent: 'pai' }] }]))).toEqual([]);
  });
  it('avô vivo herdado pela cadeia inteira', () => {
    const avo = { ...shape('avo', 0, 1), type: 'null', props: { size: 120 }, expressions: { x: { type: 'wiggle', amp: 50, freq: 2, seed: 1 } } };
    const p = proj([{ duration: 2, layers: [avo, { ...shape('pai', 0, 2), type: 'null', props: { size: 120 }, parent: 'avo' }, { ...shape('filho', 0, 2), parent: 'pai' }] }]);
    expect(staticFrameRuns(p)).toEqual([]);
  });
  it('fonte de matte que muda a vida inteira (vídeo curto) faz a camada com matte mudar a vida inteira', () => {
    const fonte = videoLayer('v', 0, 0.5);
    const p = proj([{ duration: 2, layers: [fonte, { ...shape('alvo', 0, 2), matte: { layer: 'v', mode: 'alpha' } }] }]);
    expect(staticFrameRuns(p)).toEqual([]);
  });
  it('matte estático não atrapalha', () => {
    const p = proj([{ duration: 2, layers: [{ ...shape('m', 0, 0.5), visible: false }, { ...shape('alvo', 0, 2), matte: { layer: 'm', mode: 'alpha' } }] }]);
    expect(staticFrameRuns(p)).toEqual([[2, 4], [7, 19]]); // só as bordas da fonte (0 e 0,5) bloqueiam
  });
  it('ciclo de pais não trava e conta como vivo', () => {
    const p = proj([{ duration: 2, layers: [{ ...shape('a', 0, 2), parent: 'b' }, { ...shape('b', 0, 2), parent: 'a' }] }]);
    expect(staticFrameRuns(p)).toEqual([]);
  });
  it('animatedAssets: imagem de asset que anima (webp/APNG/SVG) muda a vida inteira', () => {
    const asset = { id: 'g', originalName: 'a.webp', relativePath: 'assets/a.webp', type: 'image', hash: 'h' };
    const p = proj([{ duration: 2, layers: [imageLayer('i', 'g')] }], {}, [asset]);
    expect(staticFrameRuns(p)).toEqual([[2, 19]]);
    expect(staticFrameRuns(p, new Set(['g']))).toEqual([]);
    expect(staticFrameRuns(p, { animatedAssets: new Set(['g']) })).toEqual([]);
    expect(staticFrameRuns(p, new Set(['outro']))).toEqual([[2, 19]]);
  });
});
