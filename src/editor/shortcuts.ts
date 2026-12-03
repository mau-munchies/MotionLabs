/**
 * Every editor shortcut, in one table: App.tsx and Preview.tsx dispatch the keyboard ones through `matchShortcut`, and the
 * shortcuts panel ("?") lists all of them — so the list can never drift from what the keys really do.
 *
 * A keyboard shortcut declares its `keys` as canonical combos ("Ctrl+Shift+D", "Space", "Shift+ArrowLeft", "["): modifiers in the
 * order Ctrl+Alt+Shift+, letters in upper case, Meta counts as Ctrl. The user can remap them (`ShortcutOverrides`, kept in
 * localStorage); the ones marked `locked` never change. Entries with `keys: []` are mouse gestures handled where they happen
 * (timeline, canvas, graph editor); their `hint` is the text the panel shows.
 */
export type ShortcutGroup = 'Reprodução' | 'Edição' | 'Arquivo' | 'Ferramentas' | 'Timeline' | 'Canvas' | 'Vista' | 'Curvas';

/** where the key is live: anywhere, only over the stage, or only over the timeline */
export type ShortcutScope = 'global' | 'stage' | 'timeline';

export interface Shortcut {
  id: string;
  label: string;
  group: ShortcutGroup;
  /** canonical combos ("Ctrl+Shift+D"); empty for mouse gestures */
  keys: string[];
  /** free text the panel shows instead of `keys` (mouse gestures) */
  hint?: string;
  scope: ShortcutScope;
  /** never remapped (save, undo, redo, escape) */
  locked?: boolean;
  /** also works while typing in a field (save) */
  whileTyping?: boolean;
}

export type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/** shortcut id -> the combos the user chose ([] = no key at all) */
export type ShortcutOverrides = Record<string, string[]>;

export const SHORTCUTS_STORAGE_KEY = 'ml.shortcuts';
/** fired on `window` by `saveShortcutOverrides` so open views can refresh */
export const SHORTCUTS_CHANGED_EVENT = 'motionlabs:shortcuts-changed';

const key = (id: string, label: string, group: ShortcutGroup, keys: string[], scope: ShortcutScope = 'global', extra: Partial<Shortcut> = {}): Shortcut => ({ id, label, group, keys, scope, ...extra });
const gesture = (id: string, hint: string, label: string, group: ShortcutGroup): Shortcut => ({ id, label, group, keys: [], hint, scope: group === 'Timeline' ? 'timeline' : 'stage' });

export const SHORTCUTS: Shortcut[] = [
  // ---- file
  key('save', 'Salvar projeto', 'Arquivo', ['Ctrl+S'], 'global', { locked: true, whileTyping: true }),
  key('save-as', 'Salvar como (nova cópia)', 'Arquivo', ['Ctrl+Shift+S'], 'global', { locked: true, whileTyping: true }),
  // ---- playback
  key('play', 'Reproduzir / pausar', 'Reprodução', ['Space']),
  // ← → step frames when nothing is selected (with a selection Preview.tsx uses them to nudge it); , and . always step
  key('frame-back-10', 'Voltar 10 frames', 'Reprodução', ['Shift+ArrowLeft', 'Shift+,']),
  key('frame-forward-10', 'Avançar 10 frames', 'Reprodução', ['Shift+ArrowRight', 'Shift+.']),
  key('frame-back', 'Frame anterior (← só sem camada selecionada)', 'Reprodução', ['ArrowLeft', ',']),
  key('frame-forward', 'Frame seguinte (→ só sem camada selecionada)', 'Reprodução', ['ArrowRight', '.']),
  key('home', 'Voltar ao início', 'Reprodução', ['Home']),
  key('play-reverse', 'Reproduzir para trás (de novo: mais rápido)', 'Reprodução', ['J']),
  key('pause', 'Pausar', 'Reprodução', ['K']),
  key('play-forward', 'Reproduzir (de novo: 2×, 4×)', 'Reprodução', ['L']),
  key('mark-in', 'Marcar entrada do trecho', 'Reprodução', ['I']),
  key('mark-out', 'Marcar saída do trecho', 'Reprodução', ['O']),
  key('clear-in', 'Limpar entrada', 'Reprodução', ['Alt+I']),
  key('clear-out', 'Limpar saída', 'Reprodução', ['Alt+O']),
  key('mute', 'Som da prévia: mudo / ligado', 'Reprodução', ['M']),
  key('fullscreen', 'Palco em tela cheia (Esc sai)', 'Reprodução', ['F']),
  // ---- editing
  key('undo', 'Desfazer', 'Edição', ['Ctrl+Z'], 'global', { locked: true }),
  key('redo', 'Refazer', 'Edição', ['Ctrl+Shift+Z', 'Ctrl+Y'], 'global', { locked: true }),
  key('split', 'Dividir a camada no cursor', 'Edição', ['Ctrl+Shift+D']),
  key('duplicate', 'Duplicar camada', 'Edição', ['Ctrl+D']),
  key('copy-keyframes', 'Copiar keyframes selecionados', 'Edição', ['Ctrl+C']),
  key('paste-keyframes', 'Colar keyframes no cursor', 'Edição', ['Ctrl+V']),
  key('delete', 'Excluir seleção (camadas ou keyframes)', 'Edição', ['Delete', 'Backspace']),
  key('escape', 'Sair da caneta / da edição de caminho; senão, desmarcar', 'Edição', ['Escape'], 'global', { locked: true }),
  // ---- tools
  key('add-text', 'Adicionar texto', 'Ferramentas', ['T']),
  key('add-rect', 'Adicionar retângulo', 'Ferramentas', ['R']),
  key('add-ellipse', 'Adicionar elipse', 'Ferramentas', ['E']),
  key('pen', 'Caneta (liga/desliga)', 'Ferramentas', ['P']),
  key('select', 'Seleção', 'Ferramentas', ['V']),
  key('palette', 'Paleta de comandos: camadas, ações e projetos', 'Ferramentas', ['Ctrl+K']),
  key('ask-agent', 'Pedir ao agente sobre a camada selecionada', 'Ferramentas', ['A']),
  key('annotate-pin', 'Marcar um ponto para o agente (pino)', 'Ferramentas', ['C'], 'stage'),
  key('help', 'Esta lista de atalhos', 'Ferramentas', ['?']),
  // ---- stage view (Preview.tsx handles these: zoom keys only while the pointer is over the stage, so the browser keeps its own elsewhere)
  key('view-fit', 'Zoom: ajustar ao espaço', 'Vista', ['Ctrl+0'], 'stage'),
  key('view-100', 'Zoom: 100 %', 'Vista', ['Ctrl+1'], 'stage'),
  key('view-zoom-in', 'Aproximar', 'Vista', ['Ctrl+='], 'stage'),
  key('view-zoom-out', 'Afastar', 'Vista', ['Ctrl+-'], 'stage'),
  key('view-rulers', 'Mostrar/ocultar réguas', 'Vista', ['Shift+R'], 'stage'),
  key('view-grid', 'Mostrar/ocultar grade', 'Vista', ["Ctrl+'"], 'stage'),
  key('view-safe-area', 'Mostrar/ocultar área segura (Reels / TikTok / Shorts)', 'Vista', ['S'], 'stage'),
  key('fold-left', 'Recolher / abrir o painel esquerdo', 'Vista', ['Ctrl+\\']),
  gesture('view-wheel-zoom', 'Ctrl + roda  ·  pinça do trackpad', 'Zoom no ponto do cursor', 'Vista'),
  gesture('view-wheel-pan', 'Roda  ·  Shift + roda', 'Mover o palco na vertical / na horizontal', 'Vista'),
  gesture('view-space-pan', 'Espaço + arrastar  ·  botão do meio', 'Mover o palco (mão)', 'Vista'),
  gesture('view-guides', 'Arrastar da régua', 'Criar guia; arraste a guia para mover, de volta à régua para apagar, duplo clique para a posição exata', 'Vista'),
  // ---- timeline keys
  key('tool-blade', 'Lâmina: clicar numa barra divide ali', 'Timeline', ['B'], 'timeline'),
  key('tool-snap', 'Ímã da timeline (liga/desliga)', 'Timeline', ['N'], 'timeline'),
  key('tool-range', 'Pedir por trecho: arrastar na régua', 'Timeline', ['D'], 'timeline'),
  key('zoom-selection', 'Zoom da timeline na seleção', 'Timeline', ['Z'], 'timeline'),
  key('select-before', 'Selecionar as camadas que terminam antes da agulha', 'Timeline', ['['], 'timeline'),
  key('select-after', 'Selecionar as camadas que começam depois da agulha', 'Timeline', [']'], 'timeline'),
  // ---- mouse gestures (handled where they happen)
  gesture('multi-select', 'Shift/Ctrl + clique', 'Adicionar/remover da seleção (camadas, keyframes)', 'Timeline'),
  gesture('slip', 'Alt + arrastar a barra de um vídeo', 'Slip: muda o trecho do clipe sem mover a barra', 'Timeline'),
  gesture('zoom-timeline', 'Ctrl + roda do mouse', 'Zoom da timeline', 'Timeline'),
  gesture('enter-comp', 'Duplo clique numa composição', 'Editar a composição por dentro', 'Timeline'),
  gesture('axis-lock', 'Shift ao arrastar', 'Mover travando o eixo / girar de 15 em 15°', 'Canvas'),
  gesture('snap', 'Arrastar uma camada', 'Ímã: encaixa nas bordas e centros do quadro e das outras camadas, nas guias e na grade (liga/desliga em Vista)', 'Canvas'),
  gesture('snap-off', 'Alt  ·  Ctrl (segurado)', 'Desliga o ímã enquanto arrasta', 'Canvas'),
  gesture('marquee', 'Arrastar no fundo do palco', 'Laço: seleciona as camadas que o retângulo toca (Shift soma, Alt subtrai)', 'Canvas'),
  gesture('nudge', '← ↑ → ↓  ·  Shift + setas', 'Mover a seleção 1 px (10 px com Shift); uma rajada é um passo no Desfazer', 'Canvas'),
  gesture('free-scale', 'Alças dos cantos e das bordas', 'Escala livre (largura e altura); Shift mantém a proporção, Alt escala a partir do centro', 'Canvas'),
  gesture('stage-menu', 'Botão direito', 'Menu da camada ou do palco (duplicar, ordem, travar, ocultar, pedir ao agente…)', 'Canvas'),
  gesture('text-edit', 'Duplo clique num texto', 'Editar o texto no palco; Enter quebra a linha, Ctrl + Enter ou clicar fora confirma, Esc cancela', 'Canvas'),
  gesture('pen-close', 'Enter  ·  Esc', 'Terminar o caminho da caneta', 'Canvas'),
  gesture('break-tangent', 'Alt ao arrastar uma alça', 'Quebrar a tangente (alças independentes)', 'Canvas'),
  gesture('drop-files', 'Arrastar arquivos para a janela', 'Importar imagens, fontes, áudio e vídeo', 'Canvas'),
  gesture('graph-shift', 'Shift ao arrastar um keyframe', 'Mover só no tempo (mantém o valor)', 'Curvas'),
];

export const SHORTCUT_GROUPS: ShortcutGroup[] = ['Reprodução', 'Edição', 'Arquivo', 'Ferramentas', 'Timeline', 'Canvas', 'Vista', 'Curvas'];

// ---- combos

const IGNORED_KEYS = new Set(['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'Dead', 'Unidentified', 'Process', 'Compose']);

/**
 * The canonical combo of a key event ("" when it is only a modifier or a dead key). Meta counts as Ctrl; letters are upper case;
 * the Shift of punctuation comes from the character itself (Shift+/ is "?", Shift+= is "+"), except `,` and `.` where Shift stays
 * a modifier (frame steps) and `<` `>` map back to Shift+, and Shift+. .
 */
export function comboFromEvent(e: KeyLike): string {
  const k = e.key;
  if (!k || IGNORED_KEYS.has(k)) return '';
  const ctrl = e.ctrlKey || e.metaKey;
  let shift = e.shiftKey;
  let main: string;
  if (k === ' ') main = 'Space';
  else if ([...k].length > 1) main = k; // named key: ArrowLeft, Delete, Home, Enter, Tab, F1…
  else if (/^\p{L}$/u.test(k)) main = k.toUpperCase();
  else if (/^\d$/.test(k)) main = k;
  else if (k === '>' || k === '<') { main = k === '>' ? '.' : ','; shift = true; }
  else if (k === '+') { main = '='; shift = false; }
  else if (k === '_') { main = '-'; shift = false; }
  else { main = k; if (k !== ',' && k !== '.') shift = false; }
  return (ctrl ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (shift ? 'Shift+' : '') + main;
}

/** is `c` a well-formed canonical combo */
export function isCombo(c: string): boolean {
  return typeof c === 'string' && /^(Ctrl\+)?(Alt\+)?(Shift\+)?(?!(?:Ctrl|Alt|Shift|Meta|Control)$)([^\s+a-z]|[A-Z][A-Za-z0-9]+)$/.test(c);
}

const KEY_NAMES: Record<string, string> = { Space: 'Espaço', Escape: 'Esc', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };

/** "Ctrl+Shift+D" -> "Ctrl + Shift + D" */
export function formatCombo(c: string): string {
  return c.split('+').map((p) => KEY_NAMES[p] ?? p).join(' + ');
}

/** what the panel shows for a shortcut: the gesture hint, or the combos side by side */
export function shortcutText(s: Pick<Shortcut, 'keys' | 'hint'>): string {
  return s.hint ?? (s.keys.length ? s.keys.map(formatCombo).join('  ·  ') : '—');
}

// ---- overrides

let cache: ShortcutOverrides | null = null;

const remappable = (s: Shortcut | undefined): s is Shortcut => !!s && !s.locked && s.keys.length > 0;

/** the combos of the locked shortcuts (save, undo…): no remap may take them */
const LOCKED_COMBOS = new Set(SHORTCUTS.filter((s) => s.locked).flatMap((s) => s.keys));

/** keeps only what can legitimately override the table: known, unlocked keyboard shortcuts with valid, distinct combos that are not a locked shortcut's */
export function sanitizeOverrides(raw: unknown): ShortcutOverrides {
  const out: ShortcutOverrides = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw)) {
    if (!remappable(SHORTCUTS.find((s) => s.id === id)) || !Array.isArray(v)) continue;
    const keys = [...new Set(v.filter((c): c is string => typeof c === 'string' && isCombo(c) && !LOCKED_COMBOS.has(c)))];
    if (v.length && !keys.length) continue; // everything was invalid: back to the factory keys
    out[id] = keys;
  }
  return out;
}

/** the user's remaps from localStorage ({} when empty, broken or blocked); also becomes what `matchShortcut` uses */
export function loadShortcutOverrides(): ShortcutOverrides {
  let raw: string | null;
  try {
    raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
  } catch {
    return {};
  }
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  cache = sanitizeOverrides(parsed);
  return cache;
}

/** saves the remaps (blocked storage: they still hold for this session), then tells the window */
export function saveShortcutOverrides(o: ShortcutOverrides): void {
  cache = sanitizeOverrides(o);
  try {
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    /* storage blocked: the session cache above still applies */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SHORTCUTS_CHANGED_EVENT));
}

/** the remaps in force right now (what `saveShortcutOverrides` or the last load left in memory) */
export const currentShortcutOverrides = (): ShortcutOverrides => cache ?? loadShortcutOverrides();

/** the table with the remaps applied (locked entries and gestures ignore them) */
export function effectiveShortcuts(o: ShortcutOverrides = currentShortcutOverrides()): Shortcut[] {
  const clean = sanitizeOverrides(o);
  return SHORTCUTS.map((s) => (remappable(s) && clean[s.id] ? { ...s, keys: clean[s.id] } : s));
}

/** the other shortcuts that already use `combo` once `o` is applied */
export function findConflicts(o: ShortcutOverrides, id: string, combo: string): Shortcut[] {
  return effectiveShortcuts(o).filter((s) => s.id !== id && s.keys.includes(combo));
}

/** The keyboard shortcut an event triggers (the locked ones first, then table order), or null. */
export function matchShortcut(e: KeyLike, o: { typing?: boolean; overrides?: ShortcutOverrides } = {}): Shortcut | null {
  const combo = comboFromEvent(e);
  if (!combo) return null;
  const hits = effectiveShortcuts(o.overrides).filter((s) => s.keys.includes(combo) && (!o.typing || s.whileTyping));
  return hits.find((s) => s.locked) ?? hits[0] ?? null;
}
