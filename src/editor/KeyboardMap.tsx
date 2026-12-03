// The drawn keyboard of the shortcuts dialog: the letter keys (shortcutEdit.KEYBOARD_ROWS) plus Space, tinted when they do something.
import { KEYBOARD_ROWS, bareKeyMap } from './shortcutEdit';
import type { ShortcutOverrides } from './shortcuts';

/** the short caption under a key (the key is small); anything missing falls back to the first word of the label */
const SHORT: Record<string, string> = {
  'add-text': 'texto', 'add-rect': 'retâng.', 'add-ellipse': 'elipse', pen: 'caneta', select: 'selecionar', 'ask-agent': 'perguntar',
  'annotate-pin': 'pino', 'view-safe-area': 'área seg.', 'tool-range': 'por trecho', 'tool-blade': 'lâmina', 'tool-snap': 'ímã',
  'zoom-selection': 'zoom sel.', 'select-before': 'sel. antes', 'select-after': 'sel. depois', 'mark-in': 'entrada', 'mark-out': 'saída',
  'play-reverse': 'voltar', pause: 'pausa', 'play-forward': 'avançar', mute: 'mudo', fullscreen: 'tela cheia', play: 'reproduzir',
  'frame-back': 'frame ←', 'frame-forward': 'frame →',
};
const caption = (id: string, label: string) => SHORT[id] ?? label.split(/[ (]/)[0].toLowerCase();

export function KeyboardMap({ overrides, selected, onSelect }: { overrides: ShortcutOverrides; selected: string | null; onSelect: (key: string) => void }) {
  const map = bareKeyMap(overrides);
  const key = (k: string, label = k, cls = '') => {
    const sc = map.get(k);
    return (
      <button key={k} type="button" className={`key${sc ? ' b' : ''}${selected === k ? ' edit' : ''}${cls}`} data-key={k} data-assigned={sc?.id} aria-pressed={selected === k} aria-label={sc ? `${label}: ${sc.label}` : label} onClick={() => onSelect(k)}>
        {label}
        {sc && <em>{caption(sc.id, sc.label)}</em>}
      </button>
    );
  };
  const off = (label: string) => <button key={label} type="button" className="key w2" disabled>{label}</button>;
  return (
    <div className="keys" data-testid="shortcuts-keyboard">
      {KEYBOARD_ROWS.map((row, i) => <div key={i} className="krow">{row.map((k) => key(k))}</div>)}
      <div className="krow">{off('Ctrl')}{off('Alt')}{key('Space', 'Espaço', ' w6')}{off('Shift')}</div>
    </div>
  );
}
