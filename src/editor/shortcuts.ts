/**
 * Every editor shortcut, in one table: App.tsx dispatches the keyboard ones through `matchShortcut`, and the
 * shortcuts panel ("?") lists all of them — so the list can never drift from what the keys really do.
 * Entries without `match` are mouse gestures handled where they happen (timeline, canvas, graph editor); they are
 * here only so the panel shows them.
 */
export type ShortcutGroup = 'Reprodução' | 'Edição' | 'Arquivo' | 'Ferramentas' | 'Timeline' | 'Canvas' | 'Vista' | 'Curvas';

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
  // ← → step frames when nothing is selected (with a selection Preview.tsx uses them to nudge it); , and . always step
  { id: 'frame-back-10', keys: 'Shift + ←  ·  Shift + ,', label: 'Voltar 10 frames', group: 'Reprodução', match: (e) => !mod(e) && e.shiftKey && (e.key === 'ArrowLeft' || e.key === '<' || e.key === ',') },
  { id: 'frame-forward-10', keys: 'Shift + →  ·  Shift + .', label: 'Avançar 10 frames', group: 'Reprodução', match: (e) => !mod(e) && e.shiftKey && (e.key === 'ArrowRight' || e.key === '>' || e.key === '.') },
  { id: 'frame-back', keys: '←  ·  ,', label: 'Frame anterior (← só sem camada selecionada)', group: 'Reprodução', match: (e) => !mod(e) && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === ',') },
  { id: 'frame-forward', keys: '→  ·  .', label: 'Frame seguinte (→ só sem camada selecionada)', group: 'Reprodução', match: (e) => !mod(e) && !e.shiftKey && (e.key === 'ArrowRight' || e.key === '.') },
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
  // ---- stage view (Preview.tsx handles these: zoom keys only while the pointer is over the stage, so the browser keeps its own elsewhere)
  { id: 'view-fit', keys: 'Ctrl + 0', label: 'Zoom: ajustar ao espaço', group: 'Vista', match: (e) => mod(e) && !e.shiftKey && e.key === '0' },
  { id: 'view-100', keys: 'Ctrl + 1', label: 'Zoom: 100 %', group: 'Vista', match: (e) => mod(e) && !e.shiftKey && e.key === '1' },
  { id: 'view-zoom-in', keys: 'Ctrl + =', label: 'Aproximar', group: 'Vista', match: (e) => mod(e) && (e.key === '=' || e.key === '+') },
  { id: 'view-zoom-out', keys: 'Ctrl + -', label: 'Afastar', group: 'Vista', match: (e) => mod(e) && (e.key === '-' || e.key === '_') },
  { id: 'view-rulers', keys: 'Shift + R', label: 'Mostrar/ocultar réguas', group: 'Vista', match: (e) => !mod(e) && !e.altKey && e.shiftKey && key(e, 'r') },
  { id: 'view-grid', keys: "Ctrl + '", label: 'Mostrar/ocultar grade', group: 'Vista', match: (e) => mod(e) && !e.shiftKey && e.key === "'" },
  { id: 'view-wheel-zoom', keys: 'Ctrl + roda  ·  pinça do trackpad', label: 'Zoom no ponto do cursor', group: 'Vista' },
  { id: 'view-wheel-pan', keys: 'Roda  ·  Shift + roda', label: 'Mover o palco na vertical / na horizontal', group: 'Vista' },
  { id: 'view-space-pan', keys: 'Espaço + arrastar  ·  botão do meio', label: 'Mover o palco (mão)', group: 'Vista' },
  { id: 'view-guides', keys: 'Arrastar da régua', label: 'Criar guia; arraste a guia para mover, de volta à régua para apagar, duplo clique para a posição exata', group: 'Vista' },
  // ---- mouse gestures (handled where they happen)
  { id: 'multi-select', keys: 'Shift/Ctrl + clique', label: 'Adicionar/remover da seleção (camadas, keyframes)', group: 'Timeline' },
  { id: 'slip', keys: 'Alt + arrastar a barra de um vídeo', label: 'Slip: muda o trecho do clipe sem mover a barra', group: 'Timeline' },
  { id: 'zoom-timeline', keys: 'Ctrl + roda do mouse', label: 'Zoom da timeline', group: 'Timeline' },
  { id: 'enter-comp', keys: 'Duplo clique numa composição', label: 'Editar a composição por dentro', group: 'Timeline' },
  { id: 'axis-lock', keys: 'Shift ao arrastar', label: 'Mover travando o eixo / girar de 15 em 15°', group: 'Canvas' },
  { id: 'snap', keys: 'Arrastar uma camada', label: 'Ímã: encaixa nas bordas e centros do quadro e das outras camadas, nas guias e na grade (liga/desliga em Vista)', group: 'Canvas' },
  { id: 'snap-off', keys: 'Alt  ·  Ctrl (segurado)', label: 'Desliga o ímã enquanto arrasta', group: 'Canvas' },
  { id: 'marquee', keys: 'Arrastar no fundo do palco', label: 'Laço: seleciona as camadas que o retângulo toca (Shift soma, Alt subtrai)', group: 'Canvas' },
  { id: 'nudge', keys: '← ↑ → ↓  ·  Shift + setas', label: 'Mover a seleção 1 px (10 px com Shift); uma rajada é um passo no Desfazer', group: 'Canvas' },
  { id: 'free-scale', keys: 'Alças dos cantos e das bordas', label: 'Escala livre (largura e altura); Shift mantém a proporção, Alt escala a partir do centro', group: 'Canvas' },
  { id: 'stage-menu', keys: 'Botão direito', label: 'Menu da camada ou do palco (duplicar, ordem, travar, ocultar, pedir ao agente…)', group: 'Canvas' },
  { id: 'text-edit', keys: 'Duplo clique num texto', label: 'Editar o texto no palco; Enter quebra a linha, Ctrl + Enter ou clicar fora confirma, Esc cancela', group: 'Canvas' },
  { id: 'pen-close', keys: 'Enter  ·  Esc', label: 'Terminar o caminho da caneta', group: 'Canvas' },
  { id: 'break-tangent', keys: 'Alt ao arrastar uma alça', label: 'Quebrar a tangente (alças independentes)', group: 'Canvas' },
  { id: 'drop-files', keys: 'Arrastar arquivos para a janela', label: 'Importar imagens, fontes, áudio e vídeo', group: 'Canvas' },
  { id: 'graph-shift', keys: 'Shift ao arrastar um keyframe', label: 'Mover só no tempo (mantém o valor)', group: 'Curvas' },
];

/** The keyboard shortcut an event triggers (first match in table order), or null. */
export function matchShortcut(e: KeyLike, o: { typing?: boolean } = {}): Shortcut | null {
  return SHORTCUTS.find((s) => s.match?.(e) && (!o.typing || s.whileTyping)) ?? null;
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = ['Reprodução', 'Edição', 'Arquivo', 'Ferramentas', 'Timeline', 'Canvas', 'Vista', 'Curvas'];
