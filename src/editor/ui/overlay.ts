import { reducedMotion } from '../motion';

export function overlayRoot() {
  let root = document.getElementById('overlay-root');
  if (!root) { root = document.createElement('div'); root.id = 'overlay-root'; document.body.append(root); }
  return root;
}

/**
 * The exit of an overlay (spec §4): React unmounts it at once (so nothing of it is reachable any more), and a copy of its last
 * frame plays the leave animation in #overlay-root. The copy keeps the classes and the box of the original but nothing that a
 * test, a screen reader or the keyboard could reach: no id, data-testid, role, aria-*, tabindex; it is inert and aria-hidden.
 * With no element, ms <= 0 or reduced motion (durMs gives 0) there is no copy.
 */
export function leaveGhost(el: HTMLElement | null, ms: number): void {
  if (!el || !(ms > 0) || reducedMotion() || !el.isConnected) return;
  const rect = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const node of [ghost, ...ghost.querySelectorAll<HTMLElement>('*')]) {
    for (const name of node.getAttributeNames()) if (name === 'id' || name === 'data-testid' || name === 'role' || name === 'tabindex' || name.startsWith('aria-')) node.removeAttribute(name);
  }
  ghost.setAttribute('aria-hidden', 'true');
  ghost.setAttribute('inert', '');
  ghost.classList.add('ui-ghost');
  ghost.dataset.state = 'closing';
  Object.assign(ghost.style, { position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: '0', boxSizing: 'border-box' });
  overlayRoot().append(ghost);
  setTimeout(() => ghost.remove(), ms);
}

/** Only the foremost overlay handles dismissal and focus. */
export const overlays: HTMLElement[] = [];
export const focusable = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter(x => x.getClientRects().length && !x.closest('[inert]'));
