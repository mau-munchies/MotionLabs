import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { leaveGhost, overlayRoot } from './overlay';
import { durMs } from '../motion';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { Icon } from '../Icon';
type Notice = { id: number; message: string; kind: 'ok' | 'info' | 'error'; action?: { label: string; run: () => void } };
let next = 0, notices: Notice[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(f => f());
const remove = (id: number) => { notices = notices.filter(x => x.id !== id); emit(); };
export function toast(message: string, kind: Notice['kind'] = 'info', action?: Notice['action']) { const id = ++next; notices = [...notices, { id, message, kind, action }].slice(-3); emit(); return id; }
function NoticeView({ notice: n }: { notice: Notice }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    return () => leaveGhost(el, durMs('toast'));
  }, []);
  useEffect(() => { if (n.kind === 'error') return; const timer = setTimeout(() => remove(n.id), 5000); return () => clearTimeout(timer); }, [n]);
  return <div ref={ref} className={`ui-toast ui-toast-${n.kind}`} data-testid="toast" data-state="open"><Icon name={n.kind === 'error' ? 'alert' : n.kind === 'ok' ? 'check' : 'info'} /><span>{n.message}</span>{n.action && <Button size="sm" onClick={() => { remove(n.id); n.action?.run(); }}>{n.action.label}</Button>}<IconButton size="sm" aria-label="Fechar aviso" icon="close" onClick={() => remove(n.id)} /></div>;
}
/** the distance of the toasts from the bottom of the window: 12 px above the timeline (20 px when there is none, it is hidden or on the phone) */
export function toastBottom(): number {
  if (window.matchMedia('(max-width: 760px)').matches) return 20;
  const tl = document.querySelector('.timeline');
  return tl?.getClientRects().length ? Math.max(20, Math.round(window.innerHeight - tl.getBoundingClientRect().top + 12)) : 20;
}
export function ToastHost() {
  const list = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => notices);
  const [bottom, setBottom] = useState(20);
  useLayoutEffect(() => {
    const update = () => setBottom(toastBottom());
    update();
    const timeline = document.querySelector('.timeline');
    const observer = timeline ? new ResizeObserver(update) : null;
    if (timeline) observer?.observe(timeline);
    window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [list.length]);
  return createPortal(<div className="ui-toasts" style={{ bottom }} aria-live="polite" aria-relevant="additions">{list.map(n => <NoticeView key={n.id} notice={n} />)}</div>, overlayRoot());
}
