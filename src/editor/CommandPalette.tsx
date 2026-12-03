// v1.5 C4: Ctrl+K — one search box for layers, scenes, actions, projects and stage view toggles (commands.ts builds the list,
// commandSearch.ts ranks it). It is its own portal (not a Modal): no title bar, the search field is the whole header.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api';
import { bestIndex, searchCommands, type Match } from './commandSearch';
import { buildCommands, type Command, type ProjectInfo } from './commands';
import { Icon } from './Icon';
import { activeOverrides } from './shortcutPrefs';
import { matchShortcut } from './shortcuts';
import { durMs } from './motion';
import { leaveGhost, overlayRoot } from './ui/overlay';
import { useDismiss } from './ui/useDismiss';
import { useFocusTrap } from './ui/useFocusTrap';
import { toast } from './ui/Toast';

/** how long the open cascade lasts: 9 items 40 ms apart plus the 200 ms rise (the CSS reads the same tokens) */
const OPENING_MS = 600;

/** window event that opens the palette (Ctrl+K handled in App.tsx, the button in the top bar) */
export const PALETTE_EVENT = 'motionlabs:palette';

/** the label with the matched ranges in <mark> */
function Highlighted({ text, ranges }: { text: string; ranges: Match['ranges'] }) {
  const parts: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([from, to], i) => {
    if (from > at) parts.push(<Fragment key={`t${i}`}>{text.slice(at, from)}</Fragment>);
    parts.push(<mark key={`m${i}`}>{text.slice(from, to)}</mark>);
    at = to;
  });
  if (at < text.length) parts.push(<Fragment key="end">{text.slice(at)}</Fragment>);
  return <span className="palette-label">{parts}</span>;
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null), backdrop = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose);
  useFocusTrap(ref);
  useLayoutEffect(() => {
    const el = backdrop.current;
    return () => leaveGhost(el, durMs('dialog-out'));
  }, []);
  const [query, setQuery] = useState('');
  // the items rise in cascade only while the palette opens (the projects arriving a moment later join in); a result that shows up
  // while typing appears at once
  const [opening, setOpening] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpening(false), OPENING_MS);
    return () => clearTimeout(t);
  }, []);
  // the highlighted command by identity (null: none chosen since the last keystroke → the best match)
  const [activeId, setActiveId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const now = useMemo(() => Date.now(), []);

  // a failure leaves the "Projetos" group empty, without a toast
  useEffect(() => {
    let live = true;
    api.listProjects().then((list) => { if (live) setProjects(list); }, () => undefined);
    return () => { live = false; };
  }, []);

  const commands = useMemo(() => buildCommands(projects, now), [projects, now]);
  const groups = useMemo(() => searchCommands(commands, query), [commands, query]);
  const flat = useMemo(() => groups.flatMap((g) => g.hits), [groups]);
  // a keystroke clears the choice (the highlight goes to the best match); the projects arriving keep the chosen command where it is
  const found = activeId === null ? -1 : flat.findIndex((h) => h.item.id === activeId);
  const active = found >= 0 ? found : Math.max(0, bestIndex(groups));
  useLayoutEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active, groups]);

  const choose = (command: Command) => {
    onClose();
    Promise.resolve().then(() => command.run()).catch((e) => toast((e as Error).message, 'error'));
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    // the palette key again (Ctrl+K) closes it, instead of reaching the browser's own Ctrl+K (search bar)
    if (matchShortcut(e.nativeEvent, { overrides: activeOverrides() })?.id === 'palette') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (flat.length) setActiveId(flat[(active + (e.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length].item.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = flat[active];
      if (hit) choose(hit.item);
    }
  };

  let index = -1;
  return createPortal(
    <div ref={backdrop} className="modal-backdrop palette-backdrop" data-state="open">
      <div ref={ref} className="modal palette" data-opening={opening} role="dialog" aria-modal="true" aria-label="Paleta de comandos" tabIndex={-1} data-testid="command-palette">
        <div className="palette-q">
          <Icon name="search" size={16} />
          <input
            data-autofocus data-testid="palette-input" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
            aria-activedescendant={flat[active] ? `palette-${active}` : undefined} aria-label="Buscar ação, camada, projeto…" placeholder="Buscar ação, camada, projeto…"
            autoComplete="off" spellCheck={false} value={query} onChange={(e) => { setQuery(e.target.value); setActiveId(null); setOpening(false); }} onKeyDown={onKeyDown}
          />
        </div>
        <div className="palette-list" id="palette-list" role="listbox" aria-label="Resultados">
          {groups.map((g) => (
            <div key={g.group} className="palette-group" role="group" aria-label={g.group} data-testid="palette-group" data-group={g.group}>
              <div className="palette-group-title" aria-hidden="true">{g.group}</div>
              {g.hits.map((h) => {
                const i = ++index;
                const on = i === active;
                return (
                  <div
                    key={h.item.id} id={`palette-${i}`} className="palette-item" role="option" aria-selected={on} data-testid="palette-item" data-command={h.item.id}
                    style={{ '--i': Math.min(i, 8) } as CSSProperties}
                    onMouseMove={() => { if (!on) setActiveId(h.item.id); }} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(h.item)}
                  >
                    {h.item.icon && <Icon name={h.item.icon} size={15} />}
                    <Highlighted text={h.item.label} ranges={h.match.ranges} />
                    {h.item.detail && <span className="palette-detail">{h.item.detail}</span>}
                    {(h.item.keys || on) && <kbd>{h.item.keys ?? 'Enter'}</kbd>}
                  </div>
                );
              })}
            </div>
          ))}
          {!groups.length && <div className="palette-empty" role="status">Nada encontrado para “{query.trim()}”</div>}
        </div>
      </div>
    </div>,
    overlayRoot(),
  );
}
