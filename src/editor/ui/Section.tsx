import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from '../Icon';

/** Which layer type the inspector is showing; only sections rendered under a provider are collapsible. */
export const SectionScope = createContext<string | null>(null);

const STORE_KEY = 'motionlabs.inspector.sections';
let saved: Record<string, boolean> | null = null;
let version = 0;
const subs = new Set<() => void>();
const live = new Set<string>();
function load(): Record<string, boolean> {
  if (saved) return saved;
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, boolean>; } catch { saved = {}; }
  if (!saved || typeof saved !== 'object') saved = {};
  return saved;
}
function write(entries: Record<string, boolean>) {
  saved = { ...load(), ...entries };
  version++;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* storage blocked: keep it in memory only */ }
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
const snapshot = () => version;

/** Opens a section by its id/title from anywhere (an action that targets a section opens it). */
export function revealSection(scope: string, id: string) {
  write({ [`${scope}|${id}`]: true });
  window.dispatchEvent(new CustomEvent('inspector-reveal', { detail: id }));
}

/** `summary` is the one line the header shows while the section is closed ("540, 1510 · 0°"): what the open fields would have told you. */
export function Section({ title, children, right, count, id, defaultOpen, summary }: { title: string; children: ReactNode; right?: ReactNode; count?: number; id?: string; defaultOpen?: boolean; summary?: string }) {
  const scope = useContext(SectionScope);
  const key = scope ? `${scope}|${id ?? title}` : '';
  useSyncExternalStore(subscribe, snapshot);
  useEffect(() => { if (!key) return; live.add(key); return () => void live.delete(key); }, [key]);
  if (!scope) {
    return (
      <div className="section">
        <div className="section-head"><span>{title}</span>{right}</div>
        <div className="section-body"><div className="section-inner">{children}</div></div>
      </div>
    );
  }
  const stored = load()[key];
  const open = stored ?? (defaultOpen ?? (count === undefined || count > 0));
  const toggle = (e: React.MouseEvent) => {
    if (!e.altKey) return write({ [key]: !open });
    const next: Record<string, boolean> = {};
    for (const k of live) if (k.startsWith(`${scope}|`)) next[k] = !open;
    write(next);
  };
  return (
    <div className="section" data-open={open}>
      <div className="section-head">
        <button type="button" className="section-toggle" aria-expanded={open} onClick={toggle}>
          <Icon name="down" size={14} />
          <span>{title}</span>
        </button>
        {count !== undefined && <span className="count-badge">{count}</span>}
        {!open && summary && <span className="section-summary">{summary}</span>}
        {right && <div className="section-actions" onClickCapture={() => { if (!open) write({ [key]: true }); }}>{right}</div>}
      </div>
      <div className="section-body" inert={!open}><div className="section-inner">{children}</div></div>
    </div>
  );
}
