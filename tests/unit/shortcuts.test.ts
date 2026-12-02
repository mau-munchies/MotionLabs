import { afterEach, describe, expect, it, vi } from 'vitest';
import { comboFromEvent, effectiveShortcuts, findConflicts, formatCombo, isCombo, loadShortcutOverrides, matchShortcut, saveShortcutOverrides, SHORTCUTS, SHORTCUTS_CHANGED_EVENT, shortcutText } from '../../src/editor/shortcuts';

const ev = (key: string, m: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean } = {}) => ({ key, ctrlKey: !!m.ctrl, metaKey: !!m.meta, shiftKey: !!m.shift, altKey: !!m.alt });
const byId = (id: string) => SHORTCUTS.find((s) => s.id === id)!;
const none = { overrides: {} };

describe('combinações canônicas', () => {
  it('comboFromEvent: ordem Ctrl+Alt+Shift, letra maiúscula, Meta = Ctrl, Shift da pontuação vem do caractere', () => {
    const cases: [ReturnType<typeof ev>, string][] = [
      [ev('d', { ctrl: true, shift: true }), 'Ctrl+Shift+D'], [ev('s', { meta: true }), 'Ctrl+S'], [ev('i', { alt: true }), 'Alt+I'],
      [ev('T'), 'T'], [ev('ç'), 'Ç'], [ev(' '), 'Space'], [ev('ArrowLeft', { shift: true }), 'Shift+ArrowLeft'],
      [ev('?', { shift: true }), '?'], [ev('>', { shift: true }), 'Shift+.'], [ev('<', { shift: true }), 'Shift+,'], [ev(',', { shift: true }), 'Shift+,'],
      [ev('+', { ctrl: true, shift: true }), 'Ctrl+='], [ev('+', { ctrl: true }), 'Ctrl+='], [ev('_', { ctrl: true, shift: true }), 'Ctrl+-'],
      [ev("'", { ctrl: true }), "Ctrl+'"], [ev('['), '['], [ev('Control', { ctrl: true }), ''], [ev('Shift', { shift: true }), ''], [ev('Dead'), ''],
    ];
    for (const [e, c] of cases) expect(comboFromEvent(e), e.key).toBe(c);
  });

  it('formatCombo e isCombo', () => {
    expect(formatCombo('Ctrl+Shift+D')).toBe('Ctrl + Shift + D');
    expect(formatCombo('Space')).toBe('Espaço');
    expect(formatCombo('Shift+ArrowLeft')).toBe('Shift + ←');
    expect(formatCombo('Escape')).toBe('Esc');
    expect(formatCombo("Ctrl+'")).toBe("Ctrl + '");
    for (const c of ['Ctrl+Shift+D', 'Space', "Ctrl+'", '[', 'Alt+I', 'Shift+,']) expect(isCombo(c), c).toBe(true);
    for (const c of ['ctrl+d', 'd', 'Ctrl+Shift', 'Shift+Ctrl+D', '', 'Ctrl+ D']) expect(isCombo(c), c).toBe(false);
  });

  it('o painel mostra exatamente o texto de antes', () => {
    const before: Record<string, string> = {
      save: 'Ctrl + S', 'save-as': 'Ctrl + Shift + S', play: 'Espaço', 'frame-back-10': 'Shift + ←  ·  Shift + ,', 'frame-forward-10': 'Shift + →  ·  Shift + .',
      'frame-back': '←  ·  ,', 'frame-forward': '→  ·  .', home: 'Home', undo: 'Ctrl + Z', redo: 'Ctrl + Shift + Z  ·  Ctrl + Y', split: 'Ctrl + Shift + D',
      duplicate: 'Ctrl + D', 'copy-keyframes': 'Ctrl + C', 'paste-keyframes': 'Ctrl + V', delete: 'Delete  ·  Backspace', escape: 'Esc',
      'add-text': 'T', 'add-rect': 'R', 'add-ellipse': 'E', pen: 'P', select: 'V', help: '?', 'view-fit': 'Ctrl + 0', 'view-100': 'Ctrl + 1',
      'view-zoom-in': 'Ctrl + =', 'view-zoom-out': 'Ctrl + -', 'view-rulers': 'Shift + R', 'view-grid': "Ctrl + '",
      slip: 'Alt + arrastar a barra de um vídeo', 'pen-close': 'Enter  ·  Esc',
    };
    for (const [id, text] of Object.entries(before)) expect(shortcutText(byId(id)), id).toBe(text);
  });
});

describe('tabela de fábrica', () => {
  it('teclas novas, travados, nenhuma combinação repetida e todas canônicas', () => {
    const NEW: Record<string, string[]> = {
      'play-reverse': ['J'], pause: ['K'], 'play-forward': ['L'], 'mark-in': ['I'], 'mark-out': ['O'], 'clear-in': ['Alt+I'], 'clear-out': ['Alt+O'],
      mute: ['M'], fullscreen: ['F'], 'tool-blade': ['B'], 'tool-snap': ['N'], 'tool-range': ['D'], 'zoom-selection': ['Z'], 'select-before': ['['],
      'select-after': [']'], palette: ['Ctrl+K'], 'view-safe-area': ['S'], 'ask-agent': ['A'], 'annotate-pin': ['C'],
    };
    for (const [id, keys] of Object.entries(NEW)) expect(byId(id)?.keys, id).toEqual(keys);
    expect(SHORTCUTS.filter((s) => s.locked).map((s) => s.id).sort()).toEqual(['escape', 'redo', 'save', 'save-as', 'undo']);
    for (const s of SHORTCUTS) for (const k of s.keys) {
      expect(isCombo(k), `${s.id} ${k}`).toBe(true);
      expect(findConflicts({}, s.id, k), `${s.id} ${k}`).toEqual([]);
    }
  });

  it('as teclas novas casam e as de hoje continuam', () => {
    const want: [ReturnType<typeof ev>, string | null][] = [
      [ev('j'), 'play-reverse'], [ev('i', { alt: true }), 'clear-in'], [ev('i'), 'mark-in'], [ev('k', { ctrl: true }), 'palette'], [ev('d'), 'tool-range'],
      [ev('['), 'select-before'], [ev('s'), 'view-safe-area'], [ev('a'), 'ask-agent'], [ev('c'), 'annotate-pin'], [ev('c', { ctrl: true }), 'copy-keyframes'],
      [ev('z'), 'zoom-selection'], [ev('T'), 'add-text'], [ev('>', { shift: true }), 'frame-forward-10'], [ev('+', { ctrl: true, shift: true }), 'view-zoom-in'],
      [ev('s', { ctrl: true, alt: true }), null], [ev('P', { shift: true }), null],
    ];
    for (const [e, id] of want) expect(matchShortcut(e, none)?.id ?? null, e.key).toBe(id);
  });

  it('remapear: override troca as teclas, [] tira a tecla, travados e gestos ignoram, conflito aponta o outro', () => {
    expect(findConflicts({}, 'tool-range', 'B').map((s) => s.id)).toEqual(['tool-blade']);
    expect(matchShortcut(ev('b'), { overrides: { 'tool-range': ['B'] } })?.id).toBe('tool-blade'); // sem Trocar: vale o primeiro da tabela
    const swapped = { 'tool-range': ['B'], 'tool-blade': [] };
    expect(matchShortcut(ev('b'), { overrides: swapped })?.id).toBe('tool-range');
    expect(matchShortcut(ev('d'), { overrides: swapped })).toBeNull();
    expect(findConflicts(swapped, 'tool-snap', 'B').map((s) => s.id)).toEqual(['tool-range']);
    expect(findConflicts({}, 'split', 'Ctrl+Shift+D')).toEqual([]);
    expect(effectiveShortcuts({ save: ['Ctrl+P'] }).find((s) => s.id === 'save')!.keys).toEqual(['Ctrl+S']);
    expect(matchShortcut(ev('p', { ctrl: true }), { overrides: { save: ['Ctrl+P'] } })).toBeNull();
    expect(effectiveShortcuts({ slip: ['X'] }).find((s) => s.id === 'slip')!.keys).toEqual([]);
  });
});

describe('overrides no localStorage', () => {
  const mem = new Map<string, string>();
  const fake = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  afterEach(() => { saveShortcutOverrides({}); mem.clear(); vi.unstubAllGlobals(); });

  it('grava em ml.shortcuts, avisa a janela e o matchShortcut sem overrides passa a usar', () => {
    vi.stubGlobal('localStorage', fake);
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    const heard = vi.fn();
    win.addEventListener(SHORTCUTS_CHANGED_EVENT, heard);
    saveShortcutOverrides({ 'tool-range': ['B'], 'tool-blade': [] });
    expect(JSON.parse(mem.get('ml.shortcuts')!)).toEqual({ 'tool-range': ['B'], 'tool-blade': [] });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(loadShortcutOverrides()).toEqual({ 'tool-range': ['B'], 'tool-blade': [] });
    expect(matchShortcut(ev('b'))?.id).toBe('tool-range');
  });

  it('JSON inválido, array, ids desconhecidos, combinações inválidas, travados e gestos caem no padrão', () => {
    vi.stubGlobal('localStorage', fake);
    mem.set('ml.shortcuts', '{nope');
    expect(loadShortcutOverrides()).toEqual({});
    mem.set('ml.shortcuts', '[1,2]');
    expect(loadShortcutOverrides()).toEqual({});
    mem.set('ml.shortcuts', JSON.stringify({ save: ['Ctrl+P'], 'nao-existe': ['X'], pen: 'P', select: ['v', 'Ctrl+Shift'], 'tool-range': ['B', 'b'], slip: ['X'] }));
    expect(loadShortcutOverrides()).toEqual({ 'tool-range': ['B'] });
  });

  it('armazenamento bloqueado: lê {} e grava sem lançar (vale na sessão)', () => {
    const boom = () => { throw new Error('bloqueado'); };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom });
    expect(loadShortcutOverrides()).toEqual({});
    expect(() => saveShortcutOverrides({ mute: ['X'] })).not.toThrow();
    expect(matchShortcut(ev('x'))?.id).toBe('mute');
  });
});
