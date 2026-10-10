import { useId, type ReactNode } from 'react';
import { useRovingFocus } from './useRovingFocus';
export function Tabs({ label, value, onChange, items }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string; content: ReactNode }[] }) {
  const id = useId(), rove = useRovingFocus('[role="tab"]', true);
  return <><div role="tablist" aria-label={label} className="ui-tabs" onKeyDown={rove}>{items.map(x => <button key={x.value} id={`${id}-${x.value}`} role="tab" aria-selected={value === x.value} aria-controls={`${id}-panel-${x.value}`} tabIndex={value === x.value ? 0 : -1} onClick={() => onChange(x.value)}>{x.label}</button>)}</div>{items.map(x => <div key={x.value} id={`${id}-panel-${x.value}`} role="tabpanel" aria-labelledby={`${id}-${x.value}`} hidden={value !== x.value}>{x.content}</div>)}</>;
}
