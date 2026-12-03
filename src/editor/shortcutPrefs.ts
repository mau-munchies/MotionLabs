/**
 * The shortcut remaps in force: a normalized in-memory copy of what `shortcuts.ts` keeps in localStorage, refreshed when this
 * tab saves (`SHORTCUTS_CHANGED_EVENT`) or another tab does (`storage`). Key handlers call `activeOverrides()` on every key press.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { normalizeOverrides } from './shortcutEdit';
import { currentShortcutOverrides, effectiveShortcuts, formatCombo, loadShortcutOverrides, saveShortcutOverrides, SHORTCUTS_CHANGED_EVENT, SHORTCUTS_STORAGE_KEY, type ShortcutOverrides } from './shortcuts';

const EMPTY: ShortcutOverrides = {};
let cache: ShortcutOverrides | null = null;
let listeningOn: object | null = null;

/** replaces the cache only when the content changed, so React sees a stable snapshot */
function adopt(next: ShortcutOverrides) {
  if (!cache || JSON.stringify(next) !== JSON.stringify(cache)) cache = next;
}

function ensureListening() {
  if (typeof window === 'undefined' || listeningOn === window) return;
  listeningOn = window;
  window.addEventListener(SHORTCUTS_CHANGED_EVENT, () => adopt(normalizeOverrides(currentShortcutOverrides())));
  window.addEventListener('storage', (e) => {
    const key = (e as Partial<StorageEvent>).key;
    if (key && key !== SHORTCUTS_STORAGE_KEY) return;
    adopt(normalizeOverrides(loadShortcutOverrides()));
  });
}

/** the remaps in force (the same object until they change) */
export function activeOverrides(): ShortcutOverrides {
  ensureListening();
  if (!cache) adopt(normalizeOverrides(loadShortcutOverrides()));
  return cache!;
}

/** normalizes, saves, makes them active and tells the window */
export function setOverrides(o: ShortcutOverrides): void {
  ensureListening();
  const next = normalizeOverrides(o);
  saveShortcutOverrides(next);
  adopt(next);
}

function subscribe(onChange: () => void): () => void {
  ensureListening();
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SHORTCUTS_CHANGED_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(SHORTCUTS_CHANGED_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** React hook: re-renders when the remaps change */
export function useShortcutOverrides(): ShortcutOverrides {
  return useSyncExternalStore(subscribe, activeOverrides, () => EMPTY);
}

/** the first key of shortcut `id` as shown ("Espaço", "Ctrl + K") once the remaps `o` apply; '' when it has no key */
export function shortcutKeyLabel(id: string, o: ShortcutOverrides): string {
  const k = effectiveShortcuts(o).find((s) => s.id === id)?.keys[0];
  return k ? formatCombo(k) : '';
}

/**
 * React hook for every tooltip / <kbd> that names a key: follows the user's remaps (never a hand-written "Espaço"), and only
 * recomputes when they change — not on every render of a bar that re-renders each frame while playing.
 */
export function useKeyLabel(id: string): string {
  const o = useShortcutOverrides();
  return useMemo(() => shortcutKeyLabel(id, o), [id, o]);
}

/** the same hook under its first name, kept so older imports keep working */
export const useShortcutKey = useKeyLabel;
