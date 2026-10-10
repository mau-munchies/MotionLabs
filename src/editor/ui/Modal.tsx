import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton';
import { useDismiss } from './useDismiss';
import { useFocusTrap } from './useFocusTrap';
import { overlayRoot } from './overlay';
export function Modal({ title, onClose, children, destructive = false }: { title: string; onClose: () => void; children: ReactNode; destructive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose); useFocusTrap(ref);
  return createPortal(<div className="modal-backdrop"><div ref={ref} className="modal" role={destructive ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={title} tabIndex={-1}>
    <div className="modal-head"><h2>{title}</h2><IconButton aria-label="Fechar" icon="close" onClick={onClose} /></div>{children}
  </div></div>, overlayRoot());
}
