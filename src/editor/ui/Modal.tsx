import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton';
import { useDismiss } from './useDismiss';
import { useFocusTrap } from './useFocusTrap';
import { leaveGhost, overlayRoot } from './overlay';
import { durMs } from '../motion';
export function Modal({ title, onClose, children, destructive = false }: { title: string; onClose: () => void; children: ReactNode; destructive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose); useFocusTrap(ref);
  useLayoutEffect(() => {
    const el = backdrop.current;
    return () => leaveGhost(el, durMs('dialog-out'));
  }, []);
  return createPortal(<div ref={backdrop} className="modal-backdrop" data-state="open"><div ref={ref} className="modal" role={destructive ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={title} tabIndex={-1}>
    <div className="modal-head"><h2>{title}</h2><IconButton aria-label="Fechar" icon="close" onClick={onClose} /></div>{children}
  </div></div>, overlayRoot());
}
