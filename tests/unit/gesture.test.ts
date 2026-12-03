import { describe, expect, it } from 'vitest';
import { appendSample, applyGesture, simplifyGesture, GESTURE_TOLERANCE } from '../../src/model/gesture';
import { kf, layer, project, scene } from '../../src/sdk';

const line = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => ({ t: i / 30, x: f(i)[0], y: f(i)[1] }));

describe('gesto: simplificação (RDP sincronizado no tempo)', () => {
  it('a tolerância de fábrica é 2 px', () => expect(GESTURE_TOLERANCE).toBe(2));

  it('reta em velocidade constante vira 2 pontos', () => expect(simplifyGesture(line(31, (i) => [100 + 10 * i, 50]))).toHaveLength(2));

  it('canto em L mantém o canto', () => {
    const s = line(21, (i) => (i <= 10 ? [i * 10, 0] : [100, (i - 10) * 10]));
    expect(simplifyGesture(s).map((p) => p.t)).toEqual([0, 10 / 30, 20 / 30]);
  });

  it('pausa mantém o tempo (o RDP comum a perderia)', () => {
    const s = line(20, (i) => [Math.min(i, 9) * 10, 0]);
    expect(simplifyGesture(s).map((p) => Math.round(p.t * 30))).toEqual([0, 9, 19]);
  });

  it('tolerância de 2 px é estrita', () => {
    const s = line(11, (i) => [i * 10, 0]);
    expect(simplifyGesture(s.map((p, i) => (i === 5 ? { ...p, y: 2 } : p)))).toHaveLength(2);
    expect(simplifyGesture(s.map((p, i) => (i === 5 ? { ...p, y: 2.5 } : p)))).toHaveLength(3);
  });

  it('0, 1 e 2 amostras voltam como estão; não muta a entrada', () => {
    expect(simplifyGesture([])).toEqual([]);
    const one = [{ t: 0, x: 1, y: 2 }];
    expect(simplifyGesture(one)).toEqual(one);
    const s = line(31, (i) => [i * 10, 0]);
    const copy = JSON.parse(JSON.stringify(s));
    simplifyGesture(s);
    expect(s).toEqual(copy);
  });

  it('amostras com o mesmo tempo não dividem por zero', () => {
    const out = simplifyGesture([{ t: 1, x: 0, y: 0 }, { t: 1, x: 10, y: 0 }, { t: 1, x: 0, y: 0 }]);
    expect(out.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(out[0]).toEqual({ t: 1, x: 0, y: 0 });
    expect(out[out.length - 1]).toEqual({ t: 1, x: 0, y: 0 });
  });
});

describe('gesto: acrescentar amostra', () => {
  it('para quando o tempo volta; ignora o mesmo quadro', () => {
    const s = [{ t: 1, x: 0, y: 0 }];
    expect(appendSample(s, { t: 1.01, x: 1, y: 0 }, 30)).toBe('same-frame');
    expect(s).toHaveLength(1);
    expect(appendSample(s, { t: 1 + 1 / 30, x: 1, y: 0 }, 30)).toBe('added');
    expect(s).toHaveLength(2);
    expect(appendSample(s, { t: 0, x: 2, y: 0 }, 30)).toBe('stop');
    expect(s).toHaveLength(2);
  });

  it('a primeira amostra entra sempre', () => {
    const s: { t: number; x: number; y: number }[] = [];
    expect(appendSample(s, { t: 0.5, x: 1, y: 1 }, 30)).toBe('added');
    expect(s).toHaveLength(1);
  });
});

describe('gesto: aplicar na camada', () => {
  const make = () =>
    project({ name: 'g', aspect: '9:16', scenes: [scene('a', 4, [layer.rect({ id: 'r', width: 100, height: 100, keys: { x: [kf(0, 0), kf(3, 300)] } })])] }).scenes[0].layers[0];

  it('aplica só no trecho gravado e mantém o resto', () => {
    const l = make();
    expect(applyGesture(l, line(31, (i) => [100 + i, 50]).map((p) => ({ ...p, t: p.t + 1 })), 30)).toBe(true);
    expect(l.keyframes.x!.map((k) => [k.time, k.value])).toEqual([[0, 0], [1, 100], [2, 130], [3, 300]]);
    expect(l.keyframes.y!.map((k) => k.value)).toEqual([50, 50]);
    expect(l.keyframes.x!.every((k) => k.easing.type === 'linear')).toBe(true);
    expect(new Set([...l.keyframes.x!, ...l.keyframes.y!].map((k) => k.id)).size).toBe(l.keyframes.x!.length + l.keyframes.y!.length);
    expect(applyGesture(l, [{ t: 1, x: 0, y: 0 }], 30)).toBe(false);
    expect(l.keyframes.x).toHaveLength(4);
  });

  it('valores arredondados a 0,1 e tempos no quadro', () => {
    const l = make();
    applyGesture(l, [{ t: 0.51, x: 10.04, y: 20.06 }, { t: 1.02, x: 50.26, y: 0.01 }], 30);
    expect(l.keyframes.x!.map((k) => [k.time, k.value])).toEqual([[0, 0], [15 / 30, 10], [31 / 30, 50.3], [3, 300]]);
    expect(l.keyframes.y!.map((k) => k.value)).toEqual([20.1, 0]);
  });

  it('começo fora do quadro ao lado de um keyframe existente: substitui, sem dois keyframes no mesmo quadro', () => {
    const l = make();
    l.keyframes.x = [kf(0, 0), kf(1, 100), kf(3, 300)];
    // t0 = 1.01 cai no quadro 30 (= o keyframe de 1 s); t1 = 2.01 cai no quadro 60
    applyGesture(l, [{ t: 1.01, x: 5, y: 1 }, { t: 1.5, x: 6, y: 1 }, { t: 2.01, x: 7, y: 1 }], 30);
    const frames = l.keyframes.x!.map((k) => Math.round(k.time * 30));
    expect(new Set(frames).size).toBe(frames.length);
    expect(l.keyframes.x!.map((k) => k.value)).toEqual([0, 5, 7, 300]);
    expect(frames).toEqual([0, 30, 60, 90]);
  });

  it('keyframe existente logo depois da última amostra, no mesmo quadro, também é substituído', () => {
    const l = make();
    l.keyframes.x = [kf(2, 50)];
    applyGesture(l, [{ t: 1, x: 0, y: 0 }, { t: 1.99, x: 9, y: 0 }], 30);
    expect(l.keyframes.x!.map((k) => [k.time, k.value])).toEqual([[1, 0], [2, 9]]);
  });

  it('amostras que caem no mesmo quadro geram um keyframe só (vale a última)', () => {
    const l = make();
    applyGesture(l, [{ t: 1, x: 0, y: 0 }, { t: 1.01, x: 40, y: 0 }, { t: 2, x: 80, y: 0 }], 30, 0);
    const frames = l.keyframes.x!.map((k) => Math.round(k.time * 30));
    expect(new Set(frames).size).toBe(frames.length);
    expect(l.keyframes.x!.map((k) => k.value)).toEqual([0, 40, 80, 300]);
  });

  it('smoke: 5000 amostras com ruído simplificam rápido e sem keyframes repetidos no quadro', () => {
    const l = make();
    const fps = 30;
    const s = Array.from({ length: 5000 }, (_, i) => ({ t: i / fps, x: 300 + 200 * Math.sin(i / 40) + ((i * 7919) % 5) / 5, y: 100 + ((i * 104729) % 9) / 3 }));
    const t0 = performance.now();
    expect(applyGesture(l, s, fps)).toBe(true);
    expect(performance.now() - t0).toBeLessThan(2000);
    for (const axis of ['x', 'y'] as const) {
      const ks = l.keyframes[axis]!;
      const frames = ks.map((k) => Math.round(k.time * fps));
      expect(new Set(frames).size).toBe(frames.length);
      expect(ks.length).toBeGreaterThan(2);
      expect(ks.length).toBeLessThan(2500);
      expect(frames).toEqual([...frames].sort((a, b) => a - b));
    }
  });
});
