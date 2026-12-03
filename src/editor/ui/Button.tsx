import type { ButtonHTMLAttributes, Ref } from 'react';
import { Icon, type IconName } from '../Icon';
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement>; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; icon?: IconName; loading?: boolean; /** main actions of a bar: pill-shaped, 30 px */ pill?: boolean };
export function Button({ variant = 'secondary', size = 'md', icon, loading, pill, children, className = '', disabled, ...props }: ButtonProps) {
  return <button type="button" {...props} className={`ui-button ui-${variant} ui-${size} ${pill ? 'ui-pill ' : ''}${className}`} disabled={disabled || loading} aria-busy={loading || undefined}>{icon && <Icon name={icon} size={16} />}{loading ? 'Aguarde…' : children}</button>;
}
