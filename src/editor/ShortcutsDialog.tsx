// Shortcuts panel ("?" or the help button): generated from shortcuts.ts — the same table (with the user's remaps) the keys dispatch.
import { effectiveShortcuts, SHORTCUT_GROUPS, shortcutText } from './shortcuts';
import { Modal } from './ui';

/** window event that opens the panel (the "?" key, handled in App.tsx) */
export const SHORTCUTS_EVENT = 'motionlabs:shortcuts';

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const shortcuts = effectiveShortcuts();
  return (
    <Modal title="Mais fluidez, menos cliques." onClose={onClose}>
      <p className="muted">Todos os atalhos do Motionlabs. No Mac, Ctrl = ⌘.</p>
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
                    <kbd>{shortcutText(s)}</kbd>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className="muted">Clique no losango ao lado de uma propriedade para criar keyframes; avance no tempo e mude o valor.</p>
    </Modal>
  );
}
