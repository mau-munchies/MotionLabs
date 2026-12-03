import { useLayoutEffect, useRef, type ReactNode, type RefObject, type KeyboardEventHandler } from 'react';
import { createPortal } from 'react-dom';
import { focusable, leaveGhost, overlayRoot } from './overlay';
import { durMs } from '../motion';
import { useDismiss } from './useDismiss';
import { useAnchor } from './useAnchor';
export function Popover({ anchor, onClose, children, label, role = 'dialog', onKeyDown }: { anchor: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode; label: string; role?: 'dialog' | 'menu'; onKeyDown?: KeyboardEventHandler<HTMLDivElement> }) {
  const ref = useRef<HTMLDivElement>(null), pos = useAnchor(anchor, ref);
  useDismiss(ref, onClose, anchor);
  useLayoutEffect(() => {
    const trigger = anchor.current;
    return () => { if (trigger?.isConnected) trigger.focus(); };
  }, [anchor]);
  useLayoutEffect(() => {
    const el = ref.current;
    return () => leaveGhost(el, durMs('close'));
  }, []);
  useLayoutEffect(() => { if (pos.visibility === 'visible' && ref.current) (focusable(ref.current)[0] ?? ref.current).focus(); }, [pos.visibility]);
  return createPortal(<div ref={ref} role={role} aria-label={label} className="ui-popover" data-state="open" style={pos} tabIndex={-1} onKeyDown={e => { onKeyDown?.(e); if (e.key === 'Tab' && role === 'menu') onClose(); e.stopPropagation(); }}>{children}</div>, overlayRoot());
}
