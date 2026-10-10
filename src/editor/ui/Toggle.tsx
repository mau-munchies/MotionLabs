import type { ButtonHTMLAttributes } from 'react';
export function Toggle({ checked, onChange, segmented = false, children, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> & { checked: boolean; onChange: (v: boolean) => void; segmented?: boolean }) {
  return <button type="button" {...props} className="ui-toggle" role={segmented ? undefined : 'switch'} aria-checked={segmented ? undefined : checked} aria-pressed={segmented ? checked : undefined} onClick={() => onChange(!checked)} onKeyDown={e => { if (e.key === ' ') e.stopPropagation(); }}>{!segmented && <span className="ui-switch-track"><i /></span>}{children}</button>;
}
