import { Button, type ButtonProps } from './Button';
import { Tooltip } from './Tooltip';
export function IconButton({ on, shortcut, ...props }: Omit<ButtonProps, 'children'> & { 'aria-label': string; on?: boolean; shortcut?: string }) {
  return <Tooltip text={props['aria-label']} shortcut={shortcut}><Button variant="ghost" {...props} aria-pressed={on} className={`ui-icon-button ${props.className ?? ''}`} /></Tooltip>;
}
