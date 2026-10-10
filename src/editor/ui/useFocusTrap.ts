import { useLayoutEffect, useRef, type RefObject } from 'react';
import { focusable, overlays } from './overlay';
let traps = 0;
let wasInert = false;
export function useFocusTrap(ref: RefObject<HTMLElement | null>) {
  // Capture before React applies autoFocus to a newly mounted child.
  const previous = useRef(document.activeElement as HTMLElement | null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const below = overlays.filter(x => x !== el).map(x => ({ el: x, inert: x.inert }));
    for (const item of below) item.el.inert = true;
    const root = document.getElementById('root');
    if (root && traps++ === 0) { wasInert = root.inert; root.inert = true; }
    const initial = el.querySelector<HTMLElement>('[data-autofocus]') ?? focusable(el)[0] ?? el;
    initial.focus(); if (initial instanceof HTMLInputElement) initial.select();
    const key = (e: KeyboardEvent) => {
      if (overlays.at(-1) !== el || e.key !== 'Tab') return;
      const items = focusable(el), first = items[0], last = items.at(-1);
      if (!first) { e.preventDefault(); el.focus(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === el)) { e.preventDefault(); first.focus(); }
    };
    const focus = (e: FocusEvent) => { if (overlays.at(-1) === el && !el.contains(e.target as Node)) (focusable(el)[0] ?? el).focus(); };
    window.addEventListener('keydown', key, true); document.addEventListener('focusin', focus);
    return () => {
      window.removeEventListener('keydown', key, true); document.removeEventListener('focusin', focus);
      if (root && --traps === 0) root.inert = wasInert;
      for (const item of below) item.el.inert = item.inert;
      if (previous.current?.isConnected) previous.current.focus();
    };
  }, [ref]);
}
