import { useEffect, useState, type RefObject } from 'react';
import { assets } from '../render/assets';

/** Re-renders the component whenever an asset finishes loading or fails. */
export function useAssetsVersion(): number {
  const [v, setV] = useState(assets.version);
  useEffect(() => {
    const unsub = assets.subscribe(() => setV(assets.version));
    return () => void unsub();
  }, []);
  return v;
}

export function useElementSize<T extends HTMLElement>(ref: React.RefObject<T | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** the width (CSS px, border box) of an element, kept up to date by a ResizeObserver; 0 until it is measured */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.offsetWidth);
    const ro = new ResizeObserver(() => setW(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}
