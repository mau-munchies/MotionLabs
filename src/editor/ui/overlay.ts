export function overlayRoot() {
  let root = document.getElementById('overlay-root');
  if (!root) { root = document.createElement('div'); root.id = 'overlay-root'; document.body.append(root); }
  return root;
}
/** Only the foremost overlay handles dismissal and focus. */
export const overlays: HTMLElement[] = [];
export const focusable = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter(x => x.getClientRects().length && !x.closest('[inert]'));
