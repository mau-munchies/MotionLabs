import { useSyncExternalStore, type MouseEvent } from 'react';
export type Theme = 'light' | 'dark';
const KEY = 'motionlabs-theme';
const listeners = new Set<() => void>();
function preferredTheme(): Theme {
  try { const stored = localStorage.getItem(KEY); if (stored === 'light' || stored === 'dark') return stored; } catch { /* private storage */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  listeners.forEach(f => f());
}
applyTheme(preferredTheme());
let transition: ViewTransition | undefined;
let requestedTheme = document.documentElement.dataset.theme as Theme;
let requestId = 0;
export function useTheme() {
  const theme = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => document.documentElement.dataset.theme as Theme);
  const toggleTheme = (event?: MouseEvent<HTMLButtonElement>) => {
    const next = requestedTheme === 'light' ? 'dark' : 'light';
    requestedTheme = next;
    const id = ++requestId;
    const change = () => {
      if (id !== requestId) return;
      applyTheme(next);
      try { localStorage.setItem(KEY, next); } catch { /* Theme still works. */ }
    };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
    const rect = event?.currentTarget.getBoundingClientRect();
    const x = event?.detail ? event.clientX : rect ? rect.x + rect.width / 2 : innerWidth / 2;
    const y = event?.detail ? event.clientY : rect ? rect.y + rect.height / 2 : 24;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    transition?.skipTransition();
    transition = document.startViewTransition(change);
    void transition.ready.then(() => {
      document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(() => { /* A newer toggle may supersede this animation. */ });
  };
  return { theme, toggleTheme };
}
