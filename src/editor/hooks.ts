import { useEffect, useState } from 'react';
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
