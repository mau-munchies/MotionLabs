/**
 * Every editor shortcut, in one table: App.tsx dispatches the keyboard ones through `matchShortcut`, and the
 * shortcuts panel ("?") lists all of them — so the list can never drift from what the keys really do.
 * Entries without `match` are mouse gestures handled where they happen (timeline, canvas, graph editor); they are
 * here only so the panel shows them.
 */
export type ShortcutGroup = 'Reprodução' | 'Edição' | 'Arquivo' | 'Ferramentas' | 'Timeline' | 'Canvas' | 'Curvas';

export interface Shortcut {
  id: string;
  /** how it is shown: "Ctrl + Shift + D" */
  keys: string;
  label: string;
  group: ShortcutGroup;
  /** keyboard shortcuts App.tsx handles (order matters: specific combinations come before general ones) */
  match?: (e: KeyLike) => boolean;
  /** also works while typing in a field (save) */
  whileTyping?: boolean;
}

export type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

const mod = (e: KeyLike) => e.ctrlKey || e.metaKey;
const key = (e: KeyLike, k: string) => e.key.toLowerCase() === k;

export const SHORTCUTS: Shortcut[] = [
  // ---- file
  { id: 'save', keys: 'Ctrl + S', label: 'Salvar projeto', group: 'Arquivo', match: (e) => mod(e) && !e.shiftKey && key(e, 's'), whileTyping: true },
  { id: 'save-as', keys: 'Ctrl + Shift + S', label: 'Salvar como (nova cópia)', group: 'Arquivo', match: (e) => mod(e) && e.shiftKey && key(e, 's'), whileTyping: true },
  // ---- playback
  { id: 'play', keys: 'Espaço', label: 'Reproduzir / pausar', group: 'Reprodução', match: (e) => !mod(e) && e.key === ' ' },
  { id: 'frame-back-10', keys: 'Shift + ←', label: 'Voltar 10 frames', group: 'Reprodução', match: (e) => !mod(e) && e.shiftKey && e.key === 'ArrowLeft' },
  { id: 'frame-forward-10', keys: 'Shift + →', label: 'Avançar 10 frames', group: 'Reprodução', match: (e) => !mod(e) && e.shiftKey && e.key === 'ArrowRight' },
  { id: 'frame-back', keys: '←', label: 'Frame anterior', group: 'Reprodução', match: (e) => !mod(e) && !e.shiftKey && e.key === 'ArrowLeft' },
  { id: 'frame-forward', keys: '→', label: 'Frame seguinte', group: 'Reprodução', match: (e) => !mod(e) && !e.shiftKey && e.key === 'ArrowRight' },
  { id: 'home', keys: 'Home', label: 'Voltar ao início', group: 'Reprodução', match: (e) => e.key === 'Home' },
  // ---- editing
  { id: 'undo', keys: 'Ctrl + Z', label: 'Desfazer', group: 'Edição', match: (e) => mod(e) && !e.shiftKey && key(e, 'z') },
  { id: 'redo', keys: 'Ctrl + Shift + Z  ·  Ctrl + Y', label: 'Refazer', group: 'Edição', match: (e) => mod(e) && ((e.shiftKey && key(e, 'z')) || key(e, 'y')) },
  { id: 'split', keys: 'Ctrl + Shift + D', label: 'Dividir a camada no cursor', group: 'Edição', match: (e) => mod(e) && e.shiftKey && key(e, 'd') },
  { id: 'duplicate', keys: 'Ctrl + D', label: 'Duplicar camada', group: 'Edição', match: (e) => mod(e) && !e.shiftKey && key(e, 'd') },
  { id: 'copy-keyframes', keys: 'Ctrl + C', label: 'Copiar keyframes selecionados', group: 'Edição', match: (e) => mod(e) && key(e, 'c') },
  { id: 'paste-keyframes', keys: 'Ctrl + V', label: 'Colar keyframes no cursor', group: 'Edição', match: (e) => mod(e) && key(e, 'v') },
  { id: 'delete', keys: 'Delete  ·  Backspace', label: 'Excluir seleção (camadas ou keyframes)', group: 'Edição', match: (e) => !mod(e) && (e.key === 'Delete' || e.key === 'Backspace') },
  { id: 'escape', keys: 'Esc', label: 'Sair da caneta / da edição de caminho; senão, desmarcar', group: 'Edição', match: (e) => e.key === 'Escape' },
  // ---- tools
  ...(['text', 'rect', 'ellipse'] as const).map((kind, i) => ({ id: 'add-' + kind, keys: ['T', 'R', 'E'][i], label: ['Adicionar texto', 'Adicionar retângulo', 'Adicionar elipse'][i], group: 'Ferramentas' as const, match: (e: KeyLike) => !mod(e) && !e.altKey && !e.shiftKey && key(e, ['t', 'r', 'e'][i]) })),
  { id: 'pen', keys: 'P', label: 'Caneta (liga/desliga)', group: 'Ferramentas', match: (e) => !mod(e) && !e.altKey && key(e, 'p') },
  { id: 'select', keys: 'V', label: 'Seleção', group: 'Ferramentas', match: (e) => !mod(e) && !e.altKey && key(e, 'v') },
  { id: 'help', keys: '?', label: 'Esta lista de atalhos', group: 'Ferramentas', match: (e) => !mod(e) && e.key === '?' },
  // ---- mouse gestures (handled where they happen)
  { id: 'multi-select', keys: 'Shift/Ctrl + clique', label: 'Adicionar/remover da seleção (camadas, keyframes)', group: 'Timeline' },
  { id: 'slip', keys: 'Alt + arrastar a barra de um vídeo', label: 'Slip: muda o trecho do clipe sem mover a barra', group: 'Timeline' },
  { id: 'zoom-timeline', keys: 'Ctrl + roda do mouse', label: 'Zoom da timeline', group: 'Timeline' },
  { id: 'enter-comp', keys: 'Duplo clique numa composição', label: 'Editar a composição por dentro', group: 'Timeline' },
  { id: 'axis-lock', keys: 'Shift ao arrastar', label: 'Mover travando o eixo / girar de 15 em 15° / escala em passos', group: 'Canvas' },
  { id: 'pen-close', keys: 'Enter  ·  Esc', label: 'Terminar o caminho da caneta', group: 'Canvas' },
  { id: 'break-tangent', keys: 'Alt ao arrastar uma alça', label: 'Quebrar a tangente (alças independentes)', group: 'Canvas' },
  { id: 'drop-files', keys: 'Arrastar arquivos para a janela', label: 'Importar imagens, fontes, áudio e vídeo', group: 'Canvas' },
  { id: 'graph-shift', keys: 'Shift ao arrastar um keyframe', label: 'Mover só no tempo (mantém o valor)', group: 'Curvas' },
];

/** The keyboard shortcut an event triggers (first match in table order), or null. */
export function matchShortcut(e: KeyLike, o: { typing?: boolean } = {}): Shortcut | null {
  return SHORTCUTS.find((s) => s.match?.(e) && (!o.typing || s.whileTyping)) ?? null;
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = ['Reprodução', 'Edição', 'Arquivo', 'Ferramentas', 'Timeline', 'Canvas', 'Curvas'];
