import { Component } from 'react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { CONTENT } from './contentDefaults';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => [...(modalRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]') ?? [])].filter(el => el.getClientRects().length > 0);
    (focusable()[0] ?? modalRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab') {
        const items = focusable();
        const first = items[0], last = items[items.length - 1];
        if (!first) { e.preventDefault(); return; }
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); previous?.focus(); };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={modalRef} className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} title="Fechar" aria-label="Fechar"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section">
      <div className="section-head">
        <span>{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

/**
 * Number input that supports typing and dragging the label (scrub) to change values.
 * Calls onBegin/onEnd around a scrub so the whole drag is one undo step.
 */
export function NumberField(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  onBegin?: () => void;
  onEnd?: () => void;
  step?: number;
  min?: number;
  max?: number;
  precision?: number;
  tooltip?: string;
  suffix?: string;
  testId?: string;
}) {
  const { label, value, onChange, step = 1, min, max, precision = 2, tooltip, suffix } = props;
  const [text, setText] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const fmt = (v: number) => String(Number(v.toFixed(precision)));
  const drag = useRef<{ x: number; v: number } | null>(null);

  return (
    <label className="field" title={tooltip}>
      <span
        className="field-label scrub"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, v: value };
          props.onBegin?.();
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          onChange(clamp(Number((drag.current.v + dx * step * (e.shiftKey ? 10 : 1)).toFixed(precision))));
        }}
        onPointerUp={() => {
          drag.current = null;
          props.onEnd?.();
        }}
      >
        {label}
      </span>
      <input
        data-testid={props.testId}
        type="text"
        inputMode="decimal"
        value={text ?? fmt(value)}
        onFocus={(e) => {
          setText(fmt(value));
          e.target.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== null) {
            const v = Number(text.replace(',', '.'));
            if (Number.isFinite(v) && fmt(v) !== fmt(value)) onChange(clamp(v));
          }
          setText(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(null);
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            const v = clamp(Number((value + d).toFixed(precision)));
            onChange(v);
            setText(fmt(v));
          }
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </label>
  );
}

/** Keeps one panel's crash from blanking the whole editor; shows the error and a retry button. */
export class PanelBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(`painel ${this.props.name}:`, error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel-error" role="alert" data-testid={`panel-error-${this.props.name}`}>
        <strong>{this.props.name}: algo deu errado ao desenhar este painel.</strong>
        <p className="small-text">{this.state.error.message}</p>
        <p className="muted small-text">Desfaça a última alteração (Ctrl+Z) ou corrija o dado inválido; o resto do editor continua funcionando.</p>
        <button className="small" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
      </div>
    );
  }
}

export function ColorField({ label, value, onChange, tooltip }: { label: string; value: string; onChange: (v: string) => void; tooltip?: string }) {
  // <input type=color> only accepts #rrggbb: expand #rgb/#rgba, drop alpha
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])?$/i.exec(value);
  const hex6 = short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : /^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : CONTENT.black;
  return (
    <label className="field" title={tooltip}>
      <span className="field-label">{label}</span>
      <input type="color" value={hex6} onChange={(e) => onChange(e.target.value)} />
      <input
        key={value}
        type="text"
        defaultValue={value}
        onBlur={(e) => /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(e.target.value) && e.target.value !== value && onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        style={{ width: 80 }}
      />
    </label>
  );
}
