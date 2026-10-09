// QA etapa 1: easings back/elastic/bounce e keyframe `continuous`, medidos direto na interpolação (sem render).
// Extremos, ultrapassagem, quiques, continuidade de velocidade no keyframe contínuo, mola que herda velocidade e
// valores ruins no validate. Uso: node bin/motionlabs.mjs run scripts/qa/easing-check.ts
import { layer, kf, ease } from '../../src/sdk';
import { numAt } from '../../src/model/interpolate';
import { ProjectSchema, type Easing, type Keyframe, type Layer } from '../../src/model/schema';

const rect = (keys: Record<string, Keyframe[]>): Layer => layer.rect({ name: 'q', x: 0, y: 0, width: 10, height: 10, color: '#fff', duration: 10, keys }) as Layer;
const sample = (l: Layer, prop: string, t0: number, t1: number, n = 2000) => Array.from({ length: n + 1 }, (_, i) => numAt(l, prop, t0 + ((t1 - t0) * i) / n));
const f3 = (v: number) => v.toFixed(3);
// curva normalizada 0→1 em 1 s
const curve = (e: Easing) => sample(rect({ x: [kf(0, 0, e), kf(1, 1)] }), 'x', 0, 1);
const extrema = (a: number[]) => { let mins = 0, maxs = 0; for (let i = 1; i < a.length - 1; i++) { if (a[i] < a[i - 1] && a[i] <= a[i + 1]) mins++; if (a[i] > a[i - 1] && a[i] >= a[i + 1]) maxs++; } return { mins, maxs }; };

console.log('## easings 0→1 (início, fim, máx, mín, extremos locais)');
const cases: [string, Easing][] = [
  ['back padrão', ease.back()], ['back 3', ease.back(3)], ['back 0', ease.back(0)],
  ['elastic padrão', ease.elastic()], ['elastic amp 2', ease.elastic(2)], ['elastic período 0.05', ease.elastic(1, 0.05)], ['elastic período 5', ease.elastic(1, 5)],
  ['bounce padrão', ease.bounce()], ['bounce 1', ease.bounce(1)], ['bounce 8 rest 0.9', ease.bounce(8, 0.9)], ['bounce rest 0.05', ease.bounce(3, 0.05)],
];
for (const [name, e] of cases) {
  const c = curve(e);
  const { mins, maxs } = extrema(c);
  const nan = c.some((v) => !Number.isFinite(v));
  console.log(`  ${name.padEnd(22)} ${f3(c[0])} → ${f3(c[c.length - 1])} · máx ${f3(Math.max(...c))} · mín ${f3(Math.min(...c))} · máximos ${maxs} mínimos ${mins}${nan ? ' · NaN/∞!' : ''}`);
}

console.log('## keyframe contínuo: velocidade que chega × que sai no keyframe do meio (unidades/s)');
const speedAt = (l: Layer, prop: string, t: number, h = 1e-4) => ({ in: (numAt(l, prop, t) - numAt(l, prop, t - h)) / h, out: (numAt(l, prop, t + h) - numAt(l, prop, t)) / h });
const cont: [string, Keyframe[]][] = [
  ['linear 0→100→300', [kf(0, 0), kf(1, 100, ease.linear, { continuous: true }), kf(2, 300)]],
  ['linear sem continuous', [kf(0, 0), kf(1, 100), kf(2, 300)]],
  ['inOut 0→100→300', [kf(0, 0, ease.inOut), kf(1, 100, ease.inOut, { continuous: true }), kf(2, 300, ease.inOut)]],
  ['volta 0→100→0 (vira)', [kf(0, 0), kf(1, 100, ease.linear, { continuous: true }), kf(2, 0)]],
  ['tempos desiguais 0→100 (0,2 s) →110 (3 s)', [kf(0, 0), kf(0.2, 100, ease.linear, { continuous: true }), kf(3, 110)]],
  ['back depois do contínuo', [kf(0, 0), kf(1, 100, ease.back(), { continuous: true }), kf(2, 300)]],
  ['hold no contínuo', [kf(0, 0), kf(1, 100, { type: 'hold' }, { continuous: true }), kf(2, 300)]],
  ['contínuo no 1º keyframe', [kf(0, 0, ease.linear, { continuous: true }), kf(1, 100), kf(2, 300)]],
  ['contínuo no último', [kf(0, 0), kf(1, 100), kf(2, 300, ease.linear, { continuous: true })]],
];
for (const [name, keys] of cont) {
  const l = rect({ x: keys });
  const mid = keys[1].time;
  const s = speedAt(l, 'x', mid);
  const vals = sample(l, 'x', 0, keys[keys.length - 1].time, 400);
  const passes = keys.every((k) => Math.abs(numAt(l, 'x', k.time) - Number(k.value)) < 1e-6);
  console.log(`  ${name.padEnd(42)} chega ${s.in.toFixed(1).padStart(7)} · sai ${s.out.toFixed(1).padStart(7)} · passa pelos keyframes ${passes} · faixa ${f3(Math.min(...vals))}..${f3(Math.max(...vals))}`);
}

console.log('## mola saindo de keyframe contínuo (deve partir com a velocidade de chegada)');
const spring: Easing = { type: 'spring', stiffness: 120, damping: 14, mass: 1 };
for (const c of [false, true]) {
  const l = rect({ x: [kf(0, 0), kf(1, 200, spring, { continuous: c }), kf(2.5, 400)] });
  const s = speedAt(l, 'x', 1);
  console.log(`  continuous ${String(c).padEnd(5)} chega ${s.in.toFixed(1)} · sai ${s.out.toFixed(1)} · em 2,5 s ${f3(numAt(l, 'x', 2.5))}`);
}

console.log('## valores ruins (schema)');
const bad: [string, unknown][] = [
  ['elastic amplitude 0.5', { type: 'elastic', amplitude: 0.5, period: 0.3 }], ['elastic período 0', { type: 'elastic', amplitude: 1, period: 0 }],
  ['bounce 0 quiques', { type: 'bounce', bounces: 0, restitution: 0.5 }], ['bounce 9 quiques', { type: 'bounce', bounces: 9, restitution: 0.5 }],
  ['bounce 2,5 quiques', { type: 'bounce', bounces: 2.5, restitution: 0.5 }], ['bounce restituição 1', { type: 'bounce', bounces: 3, restitution: 1 }],
  ['back overshoot −1', { type: 'back', overshoot: -1 }], ['elastic sem campos', { type: 'elastic' }],
];
const proj = (e: unknown) => ({ version: 1, name: 'e', settings: { durationSec: 2, aspect: '16:9', width: 1920, height: 1080, fps: 30, background: '#000' }, assets: [],
  scenes: [{ id: 's', name: 'A', start: 0, duration: 2, layers: [{ ...rect({ x: [kf(0, 0), kf(1, 1)] }), keyframes: { x: [{ id: 'a', time: 0, value: 0, easing: e }, { id: 'b', time: 1, value: 1, easing: { type: 'linear' } }] } }] }] });
for (const [name, e] of bad) {
  const r = ProjectSchema.safeParse(proj(e));
  console.log(`  ${name.padEnd(24)} ${r.success ? `ACEITO → ${JSON.stringify(r.data.scenes[0].layers[0].keyframes.x[0].easing)}` : 'recusado: ' + r.error.issues.map((i) => `${i.path.slice(-1)} ${i.message}`).join('; ').slice(0, 110)}`);
}
