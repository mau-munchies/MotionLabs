import { useId, useRef, useState } from 'react';
export function NumberField(props: {
  label: string; value: number; onChange: (v: number) => void; onBegin?: () => void; onEnd?: () => void;
  step?: number; min?: number; max?: number; precision?: number; tooltip?: string; suffix?: string; testId?: string; animated?: boolean;
}) {
  const { label, value, onChange, step = 1, min, max, precision = 2, tooltip, suffix } = props;
  const [text, setText] = useState<string | null>(null), [invalid, setInvalid] = useState(false), id = useId();
  const drag = useRef<{ x: number; v: number } | null>(null), cancel = useRef(false);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const fmt = (v: number) => String(Number(v.toFixed(precision)));
  const parsed = () => text?.trim() ? Number(text.replace(',', '.')) : NaN;
  const commit = () => {
    if (cancel.current) { cancel.current = false; setText(null); setInvalid(false); return true; }
    if (text === null) return true;
    const v = parsed(); if (!Number.isFinite(v)) { setInvalid(true); return false; }
    if (fmt(clamp(v)) !== fmt(value)) onChange(clamp(v)); setText(null); setInvalid(false); return true;
  };
  const end = () => { if (drag.current) { drag.current = null; props.onEnd?.(); } };
  return <label className={`field ${props.animated ? 'ui-animated' : ''}`} title={tooltip}>
    <span className="field-label scrub" onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, v: value }; setText(null); setInvalid(false); props.onBegin?.(); }}
      onPointerMove={e => { if (drag.current) onChange(clamp(Number((drag.current.v + (e.clientX - drag.current.x) * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)).toFixed(precision)))); }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>{label}</span>
    <input data-testid={props.testId} type="text" inputMode="decimal" value={text ?? fmt(value)} aria-invalid={invalid || undefined} aria-describedby={invalid ? id : undefined}
      onFocus={e => e.target.select()} onChange={e => { setText(e.target.value); setInvalid(false); }} onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); if (commit()) { cancel.current = true; e.currentTarget.blur(); } }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel.current = true; setText(null); setInvalid(false); e.currentTarget.blur(); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const base = text === null ? value : parsed(); if (!Number.isFinite(base)) { setInvalid(true); return; } const v = clamp(Number((base + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)).toFixed(precision))); onChange(v); setText(fmt(v)); setInvalid(false); }
      }} />{suffix && <span className="suffix">{suffix}</span>}{invalid && <span id={id} className="ui-field-error" role="alert">Digite um número válido.</span>}
  </label>;
}
