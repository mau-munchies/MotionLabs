import { Button, type ButtonProps } from './Button';
import { Tooltip } from './Tooltip';
import { useKeyLabel } from '../shortcutPrefs';
/** `shortcutId` names a shortcut of shortcuts.ts: the tip shows the key the user has now (remaps included), never a hand-written one. */
export function IconButton({ on, shortcutId, ...props }: Omit<ButtonProps, 'children'> & { 'aria-label': string; on?: boolean; shortcutId?: string }) {
  const key = useKeyLabel(shortcutId ?? '');
  return <Tooltip text={props['aria-label']} shortcut={key || undefined}><Button variant="ghost" {...props} aria-pressed={on} className={`ui-icon-button ${props.className ?? ''}`} /></Tooltip>;
}
