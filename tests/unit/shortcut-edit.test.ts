import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHORTCUT_ACTION_IDS } from '../../src/editor/shortcutActions';
import { assignCombo, bareKeyMap, KEYBOARD_ROWS, normalizeOverrides, RESERVED_COMBOS } from '../../src/editor/shortcutEdit';
import { activeOverrides, setOverrides } from '../../src/editor/shortcutPrefs';
import { effectiveShortcuts, matchShortcut, saveShortcutOverrides, SHORTCUTS, shortcutText } from '../../src/editor/shortcuts';

const ev = (key: string, m: { ctrl?: boolean; shift?: boolean } = {}) => ({ key, ctrlKey: !!m.ctrl, metaKey: false, shiftKey: !!m.shift, altKey: false });

describe('remapear atalhos: lógica pura', () => {
  it('tecla livre: ok, e voltar ao padrão limpa a entrada', () => {
    expect(assignCombo({}, 'add-text', 'G')).toEqual({ kind: 'ok', overrides: { 'add-text': ['G'] } });
    expect(assignCombo({ 'add-text': ['G'] }, 'add-text', 'T')).toEqual({ kind: 'ok', overrides: {} });
  });
  it('conflito: R já é “Adicionar retângulo”; Trocar dá T ao retângulo e desfaz a troca de volta', () => {
    const r = assignCombo({}, 'add-text', 'R');
    expect(r.kind).toBe('conflict');
    if (r.kind !== 'conflict') return;
    expect(r.conflicts.map((s) => s.id)).toEqual(['add-rect']);
    expect(r.swapped).toEqual({ 'add-text': ['R'], 'add-rect': ['T'] });
    const back = assignCombo(r.swapped, 'add-text', 'T');
    expect(back.kind === 'conflict' && back.swapped).toEqual({});
  });
  it('recusa combinação do navegador', () => {
    const r = assignCombo({}, 'add-text', 'Ctrl+W');
    expect(r.kind).toBe('refused');
    expect(r.kind === 'refused' && r.reason).toContain('navegador');
    for (const c of RESERVED_COMBOS) expect(assignCombo({}, 'add-text', c).kind, c).toBe('refused');
    // Tab / Shift+Tab move the focus and Enter presses the focused control: a shortcut there would break the keyboard
    for (const c of ['Tab', 'Shift+Tab', 'Enter']) expect(assignCombo({}, 'add-text', c).kind, c).toBe('refused');
  });
  it('recusa atalho fixo (como alvo e como conflito)', () => {
    const fixed = SHORTCUTS.find((s) => s.locked && s.keys.length)!;
    expect(assignCombo({}, fixed.id, 'G').kind).toBe('refused');
    const r = assignCombo({}, 'add-text', fixed.keys[0]);
    expect(r.kind === 'refused' && r.reason).toContain('fixo');
    for (const s of SHORTCUTS.filter((x) => x.locked)) for (const k of s.keys) expect(assignCombo({}, 'play', k).kind, `${s.id} ${k}`).toBe('refused');
  });
  it('recusa gesto, id inexistente e mantém a combinação única sem mudança', () => {
    expect(assignCombo({}, 'slip', 'G')).toEqual({ kind: 'refused', reason: 'Este atalho não pode ser trocado' });
    expect(assignCombo({}, 'ghost', 'G')).toEqual({ kind: 'refused', reason: 'Este atalho não pode ser trocado' });
    expect(assignCombo({ 'add-text': ['G'] }, 'add-text', 'G')).toEqual({ kind: 'ok', overrides: { 'add-text': ['G'] } });
  });
  it('troca sem repetir combinações e normaliza a saída', () => {
    // frame-back = ArrowLeft + ","; dar "," a outro atalho deixa ArrowLeft e a combinação anterior do outro
    const r = assignCombo({}, 'add-text', ',');
    expect(r.kind).toBe('conflict');
    if (r.kind !== 'conflict') return;
    expect(r.swapped).toEqual({ 'add-text': [','], 'frame-back': ['ArrowLeft', 'T'] });
  });
  it('normaliza sobras: id que não existe, valor quebrado, igual ao padrão', () => {
    expect(normalizeOverrides({ ghost: ['Q'], 'add-text': 'G', 'add-rect': ['R'] })).toEqual({});
    expect(normalizeOverrides(null)).toEqual({});
    expect(normalizeOverrides({ 'add-text': ['G'], mute: [] })).toEqual({ 'add-text': ['G'], mute: [] });
  });
  it('mapa do teclado segue a troca', () => {
    expect(bareKeyMap({}).get('T')?.id).toBe('add-text');
    const m = bareKeyMap({ 'add-text': ['G'] });
    expect(m.get('G')?.id).toBe('add-text');
    expect(m.get('T')).toBeUndefined();
    expect(bareKeyMap({}).has('Ctrl+Z')).toBe(false);
    expect(KEYBOARD_ROWS.flat()).not.toContain(';');
  });
});

describe('pontos da revisão da Base', () => {
  it('uma troca nunca toma a combinação de um atalho fixo; matchShortcut dá o fixo primeiro', () => {
    const hostile = { play: ['Ctrl+Z'], mute: ['Ctrl+S', 'X'] };
    expect(matchShortcut(ev('z', { ctrl: true }), { overrides: hostile })?.id).toBe('undo');
    expect(matchShortcut(ev('s', { ctrl: true }), { overrides: hostile })?.id).toBe('save');
    expect(effectiveShortcuts(hostile).find((s) => s.id === 'play')!.keys).toEqual(['Space']);
    expect(effectiveShortcuts(hostile).find((s) => s.id === 'mute')!.keys).toEqual(['X']);
    expect(normalizeOverrides(hostile)).toEqual({ mute: ['X'] });
  });
  it('“sem tecla” aparece como “—”, nunca vazio', () => {
    const none = effectiveShortcuts({ mute: [] }).find((s) => s.id === 'mute')!;
    expect(none.keys).toEqual([]);
    expect(shortcutText(none)).toBe('—');
    expect(shortcutText(SHORTCUTS.find((s) => s.id === 'slip')!)).toContain('arrastar');
  });
});

describe('preferências ativas', () => {
  const mem = new Map<string, string>();
  const fake = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  afterEach(() => { saveShortcutOverrides({}); mem.clear(); vi.unstubAllGlobals(); });

  it('setOverrides normaliza, grava, atualiza o cache e avisa a janela; storage de outra aba relê', () => {
    vi.stubGlobal('localStorage', fake);
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    setOverrides({ 'add-text': ['G'], 'add-rect': ['R'], ghost: ['Q'] });
    expect(activeOverrides()).toEqual({ 'add-text': ['G'] });
    expect(JSON.parse(mem.get('ml.shortcuts')!)).toEqual({ 'add-text': ['G'] });
    expect(matchShortcut(ev('g'))?.id).toBe('add-text');
    const before = activeOverrides();
    win.dispatchEvent(new Event('motionlabs:shortcuts-changed'));
    expect(activeOverrides()).toBe(before); // mesma referência quando nada mudou
    mem.set('ml.shortcuts', JSON.stringify({ mute: ['X'] }));
    win.dispatchEvent(new Event('storage'));
    expect(activeOverrides()).toEqual({ mute: ['X'] });
  });
  it('armazenamento bloqueado: a escolha vale na sessão', () => {
    const boom = () => { throw new Error('bloqueado'); };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom });
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    expect(() => setOverrides({ mute: ['X'] })).not.toThrow();
    expect(activeOverrides()).toEqual({ mute: ['X'] });
  });
});

describe('ações dos atalhos', () => {
  it('todo atalho de teclado da tabela tem ação, e nada além deles', () => {
    const keyboard = SHORTCUTS.filter((s) => s.keys.length).map((s) => s.id).sort();
    expect([...SHORTCUT_ACTION_IDS].sort()).toEqual(keyboard);
  });
});
