import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { overlayRoot } from './overlay';
import { useAnchor } from './useAnchor';
let warmUntil = 0;
function Tip({ anchor, id, text, shortcut }: { anchor: RefObject<HTMLElement | null>; id: string; text: string; shortcut?: string }) {
  const ref = useRef<HTMLDivElement>(null), pos = useAnchor(anchor, ref);
  return createPortal(<div ref={ref} id={id} role="tooltip" className="ui-tooltip" style={pos}>{text}{shortcut && <kbd>{shortcut}</kbd>}</div>, overlayRoot());
}
export function Tooltip({ text, shortcut, children }: { text: string; shortcut?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false), id = useId();
  const close = () => { clearTimeout(timer.current); if (open) warmUntil = performance.now() + 300; setOpen(false); };
  const show = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(true), performance.now() < warmUntil ? 0 : 400); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const control = ref.current?.querySelector('button');
    if (open) control?.setAttribute('aria-describedby', id); else control?.removeAttribute('aria-describedby');
  }, [open, id]);
  return <span ref={ref} className="ui-tooltip-anchor" onPointerEnter={show} onPointerLeave={close} onFocus={show} onBlur={close} onPointerDown={close} onClick={close} onKeyDown={close}>{children}{open && <Tip anchor={ref} id={id} text={text} shortcut={shortcut} />}</span>;
}
