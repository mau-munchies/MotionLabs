import type { ReactNode } from 'react';
import { Button, type ButtonProps } from './Button';
import { Tooltip } from './Tooltip';
import { useKeyLabel } from '../shortcutPrefs';
/** the tip with the key the user has now: only buttons that name a shortcut subscribe to the remaps */
function KeyedTip({ id, text, children }: { id: string; text: string; children: ReactNode }) {
  const key = useKeyLabel(id);
  return <Tooltip text={text} shortcut={key || undefined}>{children}</Tooltip>;
}
/** `shortcutId` names a shortcut of shortcuts.ts: the tip shows the key the user has now (remaps included), never a hand-written one. */
export function IconButton({ on, shortcutId, ...props }: Omit<ButtonProps, 'children'> & { 'aria-label': string; on?: boolean; shortcutId?: string }) {
  const button = <Button variant="ghost" {...props} aria-pressed={on} className={`ui-icon-button ${props.className ?? ''}`} />;
  return shortcutId ? <KeyedTip id={shortcutId} text={props['aria-label']}>{button}</KeyedTip> : <Tooltip text={props['aria-label']}>{button}</Tooltip>;
}
