import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useRovingFocus } from './useRovingFocus';

/**
 * The inverted pill of a segmented rail slides to the active tab: it measures the `[aria-selected="true"]` tab (offsetLeft / offsetWidth,
 * relative to the rail, which is `position: relative`) and writes `--pill-x` / `--pill-w` on the rail; `.seg-pill` animates the change.
 * It measures again when the rail or a tab changes size (a folding column, a badge arriving, the font loading) and when `.main` ends a
 * column transition. A width of 0 (the rail is hidden) is not written: the pill keeps its last place until the rail is back.
 */
export function useSlidingPill(list: RefObject<HTMLElement | null>, activeKey: string): void {
  useLayoutEffect(() => {
    const rail = list.current;
    if (!rail) return;
    const place = () => {
      const on = rail.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!on || on.offsetWidth === 0) return;
      rail.style.setProperty('--pill-x', `${on.offsetLeft}px`);
      rail.style.setProperty('--pill-w', `${on.offsetWidth}px`);
      // the first placement jumps (no slide in from nothing); from then on the pill glides
      if (!rail.hasAttribute('data-pill')) requestAnimationFrame(() => rail.setAttribute('data-pill', 'ready'));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(rail);
    rail.querySelectorAll('[role="tab"]').forEach((tab) => observer.observe(tab));
    const main = rail.closest('.main');
    const onEnd = (e: Event) => { if (e.target === main) place(); };
    main?.addEventListener('transitionend', onEnd);
    void document.fonts?.ready.then(place);
    return () => { observer.disconnect(); main?.removeEventListener('transitionend', onEnd); };
  }, [list, activeKey]);
}

export type TabItem = { value: string; label: string; content: ReactNode; testId?: string; badge?: ReactNode };

/**
 * `layout` decides where the rail and the panels go (the Inspector puts the rail in its 44 px head and the panels in the scrolling
 * body); without it they follow each other.
 */
export function Tabs({ label, value, onChange, items, className = '', layout }: { label: string; value: string; onChange: (value: string) => void; items: TabItem[]; className?: string; layout?: (rail: ReactNode, panels: ReactNode) => ReactNode }) {
  const id = useId(), rove = useRovingFocus('[role="tab"]', true), list = useRef<HTMLDivElement>(null);
  useSlidingPill(list, value);
  const rail = (
    <div ref={list} role="tablist" aria-label={label} className={`ui-tabs ${className}`} onKeyDown={rove}>
      <span className="seg-pill" aria-hidden="true" />
      {items.map((x) => <button key={x.value} id={`${id}-${x.value}`} role="tab" aria-selected={value === x.value} aria-controls={`${id}-panel-${x.value}`} tabIndex={value === x.value ? 0 : -1} data-testid={x.testId} onClick={() => onChange(x.value)}>{x.label}{x.badge}</button>)}
    </div>
  );
  const panels = items.map((x) => <div key={x.value} id={`${id}-panel-${x.value}`} role="tabpanel" className="ui-tabpanel" aria-labelledby={`${id}-${x.value}`} hidden={value !== x.value}>{x.content}</div>);
  return <>{layout ? layout(rail, panels) : <>{rail}{panels}</>}</>;
}
