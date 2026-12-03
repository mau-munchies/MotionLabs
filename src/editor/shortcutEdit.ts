/**
 * Remapping shortcuts, pure logic (no React, no storage): what a new key does to the table and to the other shortcuts.
 * The dialog and the keyboard map call `assignCombo`; whatever it returns has already gone through `normalizeOverrides`.
 */
import { effectiveShortcuts, findConflicts, formatCombo, sanitizeOverrides, SHORTCUTS, type Shortcut, type ShortcutOverrides } from './shortcuts';

/** keys the browser keeps for itself (a page cannot take them), and the keyboard's own navigation (Tab moves the focus, Enter presses) */
export const RESERVED_COMBOS = ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+T', 'Ctrl+Shift+N', 'Ctrl+Shift+W', 'Tab', 'Shift+Tab', 'Enter'];

export type AssignResult =
  | { kind: 'ok'; overrides: ShortcutOverrides }
  | { kind: 'conflict'; conflicts: Shortcut[]; swapped: ShortcutOverrides }
  | { kind: 'refused'; reason: string };

const sameKeys = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

/** drops unknown ids, values that are not valid combo lists, locked combos, and entries equal to the factory keys */
export function normalizeOverrides(o: unknown): ShortcutOverrides {
  const clean = sanitizeOverrides(o);
  const out: ShortcutOverrides = {};
  for (const [id, keys] of Object.entries(clean)) {
    const factory = SHORTCUTS.find((s) => s.id === id);
    if (factory && !sameKeys(factory.keys, keys)) out[id] = keys;
  }
  return out;
}

/** gives `combo` to shortcut `id`: ok, or a conflict with a proposed swap, or a refusal with the reason to show */
export function assignCombo(o: ShortcutOverrides, id: string, combo: string): AssignResult {
  const target = SHORTCUTS.find((s) => s.id === id);
  if (!target || target.locked || !target.keys.length) return { kind: 'refused', reason: 'Este atalho não pode ser trocado' };
  if (RESERVED_COMBOS.includes(combo)) return { kind: 'refused', reason: `${formatCombo(combo)} é do navegador` };
  const current = effectiveShortcuts(o).find((s) => s.id === id)!.keys;
  if (current.length === 1 && current[0] === combo) return { kind: 'ok', overrides: normalizeOverrides(o) };
  const conflicts = findConflicts(o, id, combo);
  const fixed = conflicts.find((s) => s.locked);
  if (fixed) return { kind: 'refused', reason: `${formatCombo(combo)} é fixo: “${fixed.label}”` };
  if (!conflicts.length) return { kind: 'ok', overrides: normalizeOverrides({ ...o, [id]: [combo] }) };
  const swapped: ShortcutOverrides = { ...o, [id]: [combo] };
  for (const c of conflicts) swapped[c.id] = [...new Set([...c.keys.filter((k) => k !== combo), ...current])];
  return { kind: 'conflict', conflicts, swapped: normalizeOverrides(swapped) };
}

/** the letter keys the on-screen keyboard draws (canonical keys only; ";" is left out) */
export const KEYBOARD_ROWS: string[][] = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', "'"],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.'],
];

const HAS_MODIFIER = /^(Ctrl|Alt|Shift)\+/;

/** key -> the shortcut whose effective combo is that key alone (first one in table order) */
export function bareKeyMap(o: ShortcutOverrides): Map<string, Shortcut> {
  const map = new Map<string, Shortcut>();
  for (const s of effectiveShortcuts(o)) for (const k of s.keys) if (!HAS_MODIFIER.test(k) && !map.has(k)) map.set(k, s);
  return map;
}
