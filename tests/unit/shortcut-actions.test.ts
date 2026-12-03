// v1.5 final: a paleta (Ctrl+K) e o teclado rodam a MESMA ação — sem tecla sintética (← empurrava a camada, Espaço pegava a mão).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../src/editor/ui/Toast', () => ({ toast }));

import { runShortcut } from '../../src/editor/commands';
import { runShortcutAction } from '../../src/editor/shortcutActions';
import { newProject, newShapeLayer } from '../../src/model/project';
import { useEditor } from '../../src/state/store';

const S = () => useEditor.getState();

beforeEach(() => {
  const p = newProject();
  const l = newShapeLayer(p, p.scenes[0], 'rect');
  l.id = 'box';
  p.scenes[0].layers.push(l);
  S().loadProject(p, null, null);
  S().setTime(1);
  S().selectLayers(['box']);
});

describe('runShortcutAction', () => {
  it('Frame ± anda a agulha mesmo com camada selecionada (não empurra a camada, não cria passo no Desfazer)', () => {
    const x = S().project.scenes[0].layers[0].x;
    const fps = S().project.settings.fps;
    expect(runShortcutAction('frame-forward')).toBe(true);
    expect(S().time).toBeCloseTo(1 + 1 / fps, 6);
    expect(runShortcutAction('frame-back-10')).toBe(true);
    expect(S().time).toBeCloseTo(1 - 9 / fps, 6);
    expect(S().project.scenes[0].layers[0].x).toBe(x);
    expect(S().past).toHaveLength(0);
  });
  it('Reproduzir liga e desliga a reprodução', () => {
    expect(S().playing).toBe(false);
    runShortcutAction('play');
    expect(S().playing).toBe(true);
    runShortcutAction('play');
    expect(S().playing).toBe(false);
  });
  it('Ctrl+C sem keyframe selecionado não é nosso (o texto copia normalmente); id desconhecido também não', () => {
    expect(runShortcutAction('copy-keyframes')).toBe(false);
    expect(runShortcutAction('ghost')).toBe(false);
  });
  it('a paleta chama a ação depois de fechar, sem disparar tecla nenhuma', async () => {
    const keys = vi.fn();
    vi.stubGlobal('document', { body: { dispatchEvent: keys } });
    try {
      runShortcut('frame-forward');
      await new Promise((r) => setTimeout(r, 5));
      expect(S().time).toBeGreaterThan(1);
      expect(keys).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
