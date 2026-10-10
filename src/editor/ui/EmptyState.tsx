import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon';

/** The one empty-state pattern: icon in a soft violet tile, one bold sentence, one help line, at most one action. */
export function EmptyState({ icon, title, help, action, note, eyebrow, size = 'md', as: Title = 'strong', className, testId }: {
  icon: IconName; title: string; help?: ReactNode; action?: ReactNode; note?: ReactNode; eyebrow?: string;
  size?: 'sm' | 'md' | 'lg'; as?: 'strong' | 'h1' | 'h3'; className?: string; testId?: string;
}) {
  return (
    <div className={`empty-state is-${size}${className ? ` ${className}` : ''}`} data-testid={testId}>
      <span className="empty-tile" aria-hidden="true"><Icon name={icon} size={size === 'lg' ? 26 : size === 'sm' ? 18 : 22} /></span>
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <Title className="empty-title">{title}</Title>
      {help && <p className="empty-help">{help}</p>}
      {action && <div className="empty-action">{action}</div>}
      {note && <span className="empty-note">{note}</span>}
    </div>
  );
}
