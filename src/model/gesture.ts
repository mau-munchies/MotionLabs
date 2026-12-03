import { snapToFrame, uid } from './project';
import type { Keyframe, Layer } from './schema';

/** t = tempo local da camada (segundos); x/y no espaço da camada. */
export interface GestureSample {
  t: number;
  x: number;
  y: number;
}

/** desvio máximo (px) que a simplificação aceita entre o gesto e os keyframes lineares */
export const GESTURE_TOLERANCE = 2;

/** distância entre a amostra e o ponto onde o segmento a→b põe a camada NO TEMPO da amostra */
const sed = (p: GestureSample, a: GestureSample, b: GestureSample) => {
  const u = b.t === a.t ? 0 : (p.t - a.t) / (b.t - a.t);
  return Math.hypot(p.x - (a.x + (b.x - a.x) * u), p.y - (a.y + (b.y - a.y) * u));
};

/**
 * Ramer–Douglas–Peucker com distância sincronizada no tempo: pausas e mudanças de velocidade sobrevivem como
 * keyframes lineares (o RDP comum só olha a forma do caminho). Iterativo; sempre mantém a primeira e a última amostra.
 */
export function simplifyGesture(s: GestureSample[], tolerance = GESTURE_TOLERANCE): GestureSample[] {
  if (s.length <= 2) return s.slice();
  const keep = new Array<boolean>(s.length).fill(false);
  keep[0] = true;
  keep[s.length - 1] = true;
  const stack: Array<[number, number]> = [[0, s.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let worst = -1;
    let worstD = tolerance;
    for (let k = i + 1; k < j; k++) {
      const d = sed(s[k], s[i], s[j]);
      if (d > worstD) {
        worstD = d;
        worst = k;
      }
    }
    if (worst < 0) continue;
    keep[worst] = true;
    stack.push([i, worst], [worst, j]);
  }
  return s.filter((_, i) => keep[i]);
}

/**
 * Acrescenta `next` em `s` (muta) só quando devolve 'added'. 'stop': o tempo é menor que o da última amostra (loop,
 * agulha movida). 'same-frame': cai no mesmo quadro da última.
 */
export function appendSample(s: GestureSample[], next: GestureSample, fps: number): 'added' | 'same-frame' | 'stop' {
  const last = s[s.length - 1];
  if (last) {
    if (next.t < last.t) return 'stop';
    if (Math.round(next.t * fps) === Math.round(last.t * fps)) return 'same-frame';
  }
  s.push(next);
  return 'added';
}

const round1 = (v: number) => Math.round(v * 10) / 10 + 0; // "+ 0" troca -0 por 0

/**
 * Grava o gesto em x/y da camada (muta): troca os keyframes que caem no trecho gravado pelos simplificados (lineares,
 * no quadro, valores a 0,1 px); o que está fora do trecho fica. O trecho é medido em QUADROS (os keyframes novos são
 * gravados no quadro): um keyframe existente no mesmo quadro de uma ponta é substituído, e nunca saem dois keyframes
 * no mesmo quadro (vale o último). As amostras devem ser monotônicas no tempo (use `appendSample`). Menos de 2
 * amostras: não mexe e devolve false.
 */
export function applyGesture(layer: Layer, samples: GestureSample[], fps: number, tolerance = GESTURE_TOLERANCE): boolean {
  if (samples.length < 2) return false;
  const pts = simplifyGesture(samples, tolerance);
  const f0 = Math.round(samples[0].t * fps);
  const f1 = Math.round(samples[samples.length - 1].t * fps);
  for (const axis of ['x', 'y'] as const) {
    const outside = (layer.keyframes[axis] ?? []).filter((k) => {
      const f = Math.round(k.time * fps);
      return f < f0 || f > f1;
    });
    const byFrame = new Map<number, Keyframe>();
    for (const p of pts) {
      const time = snapToFrame(p.t, fps);
      byFrame.set(Math.round(time * fps), { id: uid('kf'), time, value: round1(p[axis]), easing: { type: 'linear' } });
    }
    layer.keyframes[axis] = [...outside, ...byFrame.values()].sort((a, b) => a.time - b.time);
  }
  return true;
}
