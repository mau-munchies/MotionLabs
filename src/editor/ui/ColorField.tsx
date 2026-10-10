import { CONTENT } from '../contentDefaults';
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
