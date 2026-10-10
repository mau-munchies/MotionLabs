import { useRef, type KeyboardEvent } from 'react';
export function useRovingFocus(selector: string, activate = false) {
  const search = useRef({ text: '', time: 0 });
  return (e: KeyboardEvent<HTMLElement>) => {
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)].filter(x => !x.hasAttribute('disabled') && x.getAttribute('aria-disabled') !== 'true');
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    let index = -1;
    if (e.key === 'Home') index = 0;
    else if (e.key === 'End') index = items.length - 1;
    else if (['ArrowDown', 'ArrowRight'].includes(e.key)) index = (at + 1) % items.length;
    else if (['ArrowUp', 'ArrowLeft'].includes(e.key)) index = (at - 1 + items.length) % items.length;
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = performance.now();
      search.current.text = (now - search.current.time < 600 ? search.current.text : '') + e.key.toLocaleLowerCase();
      search.current.time = now;
      index = items.findIndex((_, i) => items[(at + 1 + i) % items.length].textContent?.trim().toLocaleLowerCase().startsWith(search.current.text));
      if (index >= 0) index = (at + 1 + index) % items.length;
    }
    if (index < 0) return;
    e.preventDefault(); e.stopPropagation();
    items.forEach((x, i) => x.tabIndex = i === index ? 0 : -1);
    items[index].focus(); if (activate) items[index].click();
  };
}
