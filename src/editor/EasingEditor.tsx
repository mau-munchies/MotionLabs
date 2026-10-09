import { defaultEasing, easingFn, EASING_LABELS } from '../model/easing';
import type { Easing } from '../model/schema';
import { NumberField } from './ui';

const W = 200;
const H = 110;
const PAD = 14;

export function EasingCurve({ easing }: { easing: Easing }) {
  const fn = easingFn(easing);
  const n = 80;
  const vals: number[] = [];
  for (let i = 0; i <= n; i++) vals.push(fn(i / n));
  const lo = Math.min(0, ...vals);
  const hi = Math.max(1, ...vals);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - PAD * 2);
  const pts = vals.map((v, i) => `${PAD + (i / n) * (W - PAD * 2)},${y(v)}`).join(' ');
  return (
    <svg className="easing-curve" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} className="guide" />
      <line x1={PAD} x2={W - PAD} y1={y(1)} y2={y(1)} className="guide" />
      <polyline points={pts} className="curve" />
    </svg>
  );
}

const PRESET_SPRINGS: { label: string; e: Easing }[] = [
  { label: 'Suave', e: { type: 'spring', stiffness: 120, damping: 20, mass: 1 } },
  { label: 'Padrão', e: { type: 'spring', stiffness: 180, damping: 22, mass: 1 } },
  { label: 'Elástica', e: { type: 'spring', stiffness: 220, damping: 10, mass: 1 } },
  { label: 'Pesada', e: { type: 'spring', stiffness: 160, damping: 26, mass: 2 } },
];

export function EasingEditor({
  value,
  onChange,
  onBegin,
  onEnd,
}: {
  value: Easing;
  onChange: (e: Easing) => void;
  onBegin?: () => void;
  onEnd?: () => void;
}) {
  return (
    <div className="easing-editor">
      <label className="field" title="Como a mudança acelera e desacelera entre este keyframe e o próximo">
        <span className="field-label">Curva</span>
        <select value={value.type} onChange={(e) => onChange(defaultEasing(e.target.value as Easing['type']))} data-testid="easing-type">
          {(Object.keys(EASING_LABELS) as Easing['type'][]).map((t) => (
            <option key={t} value={t}>{EASING_LABELS[t]}</option>
          ))}
        </select>
      </label>
      <EasingCurve easing={value} />
      {value.type === 'cubicBezier' && (
        <div className="grid2">
          {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
            <NumberField
              key={k}
              label={k}
              value={value[k]}
              step={0.01}
              min={k.startsWith('x') ? 0 : -2}
              max={k.startsWith('x') ? 1 : 3}
              onBegin={onBegin}
              onEnd={onEnd}
              onChange={(v) => onChange({ ...value, [k]: v })}
              tooltip="Pontos de controle da curva bezier (como no CSS cubic-bezier)"
            />
          ))}
        </div>
      )}
      {value.type === 'spring' && (
        <>
          <div className="chips">
            {PRESET_SPRINGS.map((p) => (
              <button key={p.label} className="small" onClick={() => onChange(p.e)}>{p.label}</button>
            ))}
          </div>
          <NumberField label="Rigidez" value={value.stiffness} min={1} max={1000} step={1} precision={0} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, stiffness: v })} tooltip="Stiffness: quanto maior, mais rápida e enérgica a mola" />
          <NumberField label="Amortecimento" value={value.damping} min={1} max={200} step={0.5} precision={1} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, damping: v })} tooltip="Damping: quanto maior, menos ela balança. Aumente se o elemento continua quicando quando o público deveria estar lendo." />
          <NumberField label="Massa" value={value.mass} min={0.1} max={20} step={0.1} precision={1} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, mass: v })} tooltip="Mass: quanto maior, mais pesado e lento o movimento" />
          <p className="muted small-text">A mola é esticada para caber entre os dois keyframes.</p>
        </>
      )}
      {value.type === 'back' && (
        <NumberField label="Passada" value={value.overshoot} min={0} max={6} step={0.1} precision={2} onBegin={onBegin} onEnd={onEnd}
          onChange={(v) => onChange({ ...value, overshoot: v })} tooltip="Quanto passa do alvo antes de voltar (1,7 ≈ 10 %, 3 ≈ 20 %, 0 = não passa)" />
      )}
      {value.type === 'elastic' && (
        <div className="grid2">
          <NumberField label="Amplitude" value={value.amplitude} min={1} max={4} step={0.1} precision={2} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, amplitude: v })} tooltip="Quanto o elástico passa do alvo (1 = o mínimo)" />
          <NumberField label="Período" value={value.period} min={0.05} max={1} step={0.01} precision={2} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, period: v })} tooltip="Duração de cada balanço, em fração do trecho (menor = balança mais vezes)" />
        </div>
      )}
      {value.type === 'bounce' && (
        <div className="grid2">
          <NumberField label="Quiques" value={value.bounces} min={1} max={8} step={1} precision={0} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, bounces: Math.round(v) })} tooltip="Quantas vezes quica depois de chegar" />
          <NumberField label="Restituição" value={value.restitution} min={0.1} max={0.9} step={0.05} precision={2} onBegin={onBegin} onEnd={onEnd}
            onChange={(v) => onChange({ ...value, restitution: v })} tooltip="Altura de cada quique em relação ao anterior (0,5 = metade)" />
        </div>
      )}
    </div>
  );
}
