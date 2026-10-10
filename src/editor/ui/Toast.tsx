import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { overlayRoot } from './overlay';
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
  useEffect(() => { if (n.kind === 'error') return; const timer = setTimeout(() => remove(n.id), 5000); return () => clearTimeout(timer); }, [n]);
  return <div className={`ui-toast ui-toast-${n.kind}`} data-testid="toast"><Icon name={n.kind === 'error' ? 'alert' : n.kind === 'ok' ? 'check' : 'info'} /><span>{n.message}</span>{n.action && <Button size="sm" onClick={() => { remove(n.id); n.action?.run(); }}>{n.action.label}</Button>}<IconButton size="sm" aria-label="Fechar aviso" icon="close" onClick={() => remove(n.id)} /></div>;
}
export function ToastHost() {
  const list = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => notices);
  return createPortal(<div className="ui-toasts" aria-live="polite" aria-relevant="additions">{list.map(n => <NoticeView key={n.id} notice={n} />)}</div>, overlayRoot());
}
