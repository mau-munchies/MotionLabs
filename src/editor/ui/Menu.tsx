import { useId, useRef, useState } from 'react';
import { IconButton } from './IconButton';
import { Button } from './Button';
import { Icon, type IconName } from '../Icon';
import { Popover } from './Popover';
import { useRovingFocus } from './useRovingFocus';
export type MenuItem = { label: string; icon?: IconName; shortcut?: string; danger?: boolean; disabled?: boolean; testId?: string; onSelect: () => void } | { separator: true } | { heading: string };
export function Menu({ label, items, icon, compact, accessibleLabel, testId, className }: { label: string; items: MenuItem[]; icon?: IconName; compact?: boolean; accessibleLabel?: string; testId?: string; className?: string }) {
  const ref = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), id = useId();
  const rove = useRovingFocus('[role="menuitem"]');
  const triggerProps = { ref, 'aria-haspopup': 'menu' as const, 'aria-expanded': open, 'aria-controls': open ? id : undefined, 'aria-label': accessibleLabel ?? label, 'data-testid': testId, className, onClick: () => setOpen(!open), onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } } };
  return <>{compact ? <IconButton {...triggerProps} icon={icon ?? 'more'} /> : <Button {...triggerProps} variant="ghost">{label}{icon && <Icon name={icon} size={14} />}</Button>}
    {open && <Popover anchor={ref} label={label} role="menu" onClose={() => setOpen(false)} onKeyDown={rove}><div id={id}>{items.map((item, i) => 'separator' in item ? <hr key={i} /> : 'heading' in item ? <div key={i} className="ui-menu-heading">{item.heading}</div> : <button key={i} role="menuitem" data-testid={item.testId} className={`ui-menu-item ${item.danger ? 'danger' : ''}`} disabled={item.disabled} tabIndex={i === items.findIndex(x => 'onSelect' in x && !x.disabled) ? 0 : -1} onClick={() => { ref.current?.focus(); setOpen(false); item.onSelect(); }}>{item.icon && <Icon name={item.icon} size={16} />}<span>{item.label}</span>{item.shortcut && <kbd>{item.shortcut}</kbd>}</button>)}</div></Popover>}
  </>;
}
