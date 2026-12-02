// A linha do tempo fica travada enquanto o agente grava (store.lockedBy): o selo avisa e o toast explica quando o
// humano tenta editar. "Destravar" libera até a sessão do agente acabar.
import { isEditLocked, setLockNotice, useEditor } from '../state/store';
import './agent.css';
import { Icon } from './Icon';
import { toast } from './ui/Toast';

const NOTICE_GAP_MS = 2_000;

/** Selo na barra da linha do tempo; some quando a trava sai ou o humano destrava. */
export function TimelineLockBadge() {
  const locked = useEditor(isEditLocked);
  if (!locked) return null;
  return <span className="timeline-lock" role="status" data-testid="timeline-lock">
    <Icon name="lock" size={13} />
    <span>Travada enquanto o agente edita</span>
    <button className="small" data-testid="timeline-unlock" onClick={() => useEditor.getState().unlockByUser()}>Destravar</button>
  </span>;
}

/** Faz uma edição barrada pela trava virar um toast com "Destravar" (no máximo um a cada 2 s). Devolve quem desinstala. */
export function installLockNotice(): () => void {
  let last = -Infinity;
  setLockNotice(() => {
    const now = Date.now();
    if (now - last < NOTICE_GAP_MS) return;
    last = now;
    toast('Travado enquanto o agente edita', 'info', { label: 'Destravar', run: () => useEditor.getState().unlockByUser() });
  });
  return () => setLockNotice(null);
}
