import { useLayoutEffect, useRef, type RefObject } from 'react';
import { overlays } from './overlay';
export function useDismiss(ref: RefObject<HTMLElement | null>, close: () => void, anchor?: RefObject<HTMLElement | null>) {
  const latest = useRef(close); latest.current = close;
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    overlays.push(el);
    const key = (e: KeyboardEvent) => {
      if (overlays.at(-1) !== el) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); latest.current(); }
    };
    const outside = (e: PointerEvent) => {
      if (overlays.at(-1) === el && !el.contains(e.target as Node) && !anchor?.current?.contains(e.target as Node)) { e.preventDefault(); latest.current(); }
    };
    window.addEventListener('keydown', key, true); document.addEventListener('pointerdown', outside);
    return () => { overlays.splice(overlays.indexOf(el), 1); window.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', outside); };
  }, [ref, anchor]);
}
