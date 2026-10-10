import { useLayoutEffect, useState, type RefObject } from 'react';
export function useAnchor(anchor: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>) {
  const [pos, setPos] = useState({ left: 0, top: 0, visibility: 'hidden' as 'hidden' | 'visible' });
  useLayoutEffect(() => {
    const update = () => {
      const a = anchor.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect(); if (!a || !p) return;
      const top = a.bottom + p.height + 8 <= window.innerHeight ? a.bottom + 6 : Math.max(8, a.top - p.height - 6);
      setPos({ left: Math.max(8, Math.min(a.left, window.innerWidth - p.width - 8)), top, visibility: 'visible' });
    };
    update(); const observer = new ResizeObserver(update);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [anchor, panel]);
  return pos;
}
