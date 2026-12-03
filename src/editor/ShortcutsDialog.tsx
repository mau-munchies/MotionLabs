// Shortcuts panel ("?" or the help button): the drawn keyboard plus the full list, both generated from shortcuts.ts — the same table
// (with the user's remaps) the keys dispatch. Remapping goes through shortcutEdit.assignCombo; a taken key asks "Trocar".
import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { KeyboardMap } from './KeyboardMap';
import { assignCombo } from './shortcutEdit';
import { setOverrides, useShortcutOverrides } from './shortcutPrefs';
import { comboFromEvent, effectiveShortcuts, formatCombo, SHORTCUT_GROUPS, shortcutText, type Shortcut, type ShortcutOverrides } from './shortcuts';
import { Modal } from './ui';
import { Button } from './ui/Button';

/** window event that opens the panel (the "?" key, handled in App.tsx) */
export const SHORTCUTS_EVENT = 'motionlabs:shortcuts';

interface Pending { id: string; combo: string; conflicts: Shortcut[]; swapped: ShortcutOverrides }

/**
 * While `active`, takes every key press as the new combo (Esc cancels). It lives inside the Modal so its listener is registered before
 * the Modal's own Esc handler (child effects run first) and sees Esc first.
 */
function CaptureKeys({ active, onCombo, onCancel }: { active: boolean; onCombo: (combo: string) => void; onCancel: () => void }) {
  const latest = useRef({ active, onCombo, onCancel });
  latest.current = { active, onCombo, onCancel };
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = latest.current;
      if (!cur.active) return;
      if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; } // a held key is not a new press
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cur.onCancel(); return; }
      const combo = comboFromEvent(e);
      if (!combo) return; // only a modifier so far
      e.preventDefault();
      e.stopImmediatePropagation();
      cur.onCombo(combo);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return null;
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const overrides = useShortcutOverrides();
  const shortcuts = effectiveShortcuts(overrides);
  const [selected, setSelected] = useState<string | null>(null);
  const [capturing, setCapturing] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const label = (id: string) => shortcuts.find((s) => s.id === id)?.label ?? id;
  const clearNotes = () => { setPending(null); setRefused(null); };

  const attempt = (id: string, combo: string) => {
    const r = assignCombo(overrides, id, combo);
    setCapturing(null);
    clearNotes();
    if (r.kind === 'ok') setOverrides(r.overrides);
    else if (r.kind === 'conflict') setPending({ id, combo, conflicts: r.conflicts, swapped: r.swapped });
    else setRefused(r.reason);
  };
  const selectKey = (k: string) => { setSelected(k); setCapturing(null); clearNotes(); };
  const startCapture = (id: string) => { clearNotes(); setCapturing(id); };

  const onKey = selected ? shortcuts.find((s) => s.keys.includes(selected)) : undefined;
  const assignable = shortcuts.filter((s) => !s.locked && s.keys.length > 0);
  const taken = pending && pending.conflicts.map((c) => `“${c.label}”`).join(' e ');
  const pendingKey = pending && <b>{formatCombo(pending.combo)}</b>;
  // what "Trocar" really does: the other shortcut gets the target's previous key(s); with none to give, it may be left without a key
  const previous = pending ? shortcuts.find((s) => s.id === pending.id)?.keys ?? [] : [];
  const afterSwap = pending ? effectiveShortcuts(pending.swapped) : [];
  const leftBare = pending ? pending.conflicts.every((c) => !afterSwap.find((s) => s.id === c.id)?.keys.length) : false;
  const swapEffect = !pending ? null : previous.length
    ? <>Trocar dá a {taken} {previous.length > 1 ? 'as teclas' : 'a tecla'} <b>{previous.map(formatCombo).join(' e ')}</b>.</>
    : leftBare ? <>Trocar deixa {taken} sem tecla.</> : <>Trocar tira {pendingKey} de {taken}.</>;

  return (
    <Modal title="Atalhos" onClose={onClose}>
      <CaptureKeys active={capturing !== null} onCombo={(c) => capturing && attempt(capturing, c)} onCancel={() => setCapturing(null)} />
      <div className="kb">
        <p className="muted">Clique numa tecla para ver ou trocar o que ela faz. As teclas em violeta já têm função. No Mac, Ctrl = ⌘.</p>
        <KeyboardMap overrides={overrides} selected={selected} onSelect={selectKey} />
        {selected && (
          <div className="kb-key">
            <span>{onKey ? <><b>{formatCombo(selected)}</b> faz “{onKey.label}”</> : <><b>{formatCombo(selected)}</b> está livre</>}</span>
            <select data-testid="key-assign" aria-label={`Atribuir ${formatCombo(selected)} a…`} value="" onChange={(e) => e.target.value && attempt(e.target.value, selected)}>
              <option value="">Atribuir {formatCombo(selected)} a…</option>
              {assignable.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        )}
        {capturing && <div className="conflict" data-testid="shortcut-capture" role="status"><span>Pressione a combinação para “{label(capturing)}”… Esc cancela</span></div>}
        {pending && (
          <div className="conflict" data-testid="shortcut-conflict" role="alert">
            <Icon name="alert" size={16} />
            <span>{pendingKey} já é {taken}. {swapEffect}</span>
            <div className="spacer" />
            <Button size="sm" data-testid="shortcut-swap" onClick={() => { setOverrides(pending.swapped); clearNotes(); }}>Trocar</Button>
            <Button size="sm" variant="ghost" data-testid="shortcut-conflict-cancel" onClick={clearNotes}>Cancelar</Button>
          </div>
        )}
        {refused && <div className="conflict" data-testid="shortcut-refused" role="alert"><Icon name="alert" size={16} /><span>{refused}</span></div>}
      </div>
      <div className="shortcut-groups" data-testid="shortcuts">
        {SHORTCUT_GROUPS.map((g) => {
          const list = shortcuts.filter((s) => s.group === g);
          if (!list.length) return null;
          return (
            <section key={g}>
              <h4>{g}</h4>
              <div className="shortcut-list">
                {list.map((s) => (
                  <div key={s.id} data-shortcut={s.id}>
                    <span>{s.label}</span>
                    <span className="shortcut-keys">
                      <kbd>{shortcutText(s)}</kbd>
                      {!s.locked && s.keys.length > 0 && <Button size="sm" variant="ghost" data-testid={`shortcut-edit-${s.id}`} aria-label={`Alterar a tecla de “${s.label}”`} onClick={() => startCapture(s.id)}>Alterar</Button>}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <div className="kb-foot">
        <p className="muted">Clique no losango ao lado de uma propriedade para criar keyframes; avance no tempo e mude o valor.</p>
        <Button variant="ghost" data-testid="shortcuts-reset" onClick={() => { setOverrides({}); clearNotes(); setCapturing(null); }}>Restaurar padrão</Button>
      </div>
    </Modal>
  );
}
