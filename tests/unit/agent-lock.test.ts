import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAgentActivity } from '../../src/editor/agentActivity';
import type { ActivityEvent } from '../../src/model/agentActivity';
import { newProject } from '../../src/model/project';
import { isEditLocked, setLockNotice, useEditor } from '../../src/state/store';

const S = () => useEditor.getState();
const now = 10_000_000;
const ev = (kind: ActivityEvent['kind'], phase: 'start' | 'end', agoMs: number, call: string): ActivityEvent => ({ at: new Date(now - agoMs).toISOString(), call, tool: `${kind}_tool`, kind, phase });

beforeEach(() => {
  S().loadProject(newProject(), null, null);
  S().setAgentLock(null);
  S().resetUnlock();
  setLockNotice(null);
  useAgentActivity.getState().reset(null);
});

describe('trava enquanto o agente grava', () => {
  it('travado: commit, live, undo e redo não mudam nada e avisam', () => {
    const notice = vi.fn();
    setLockNotice(notice);
    S().commit((p) => { p.name = 'antes'; });
    S().setAgentLock('agent');
    S().commit((p) => { p.name = 'x'; });
    S().live((p) => { p.name = 'y'; });
    S().undo();
    expect(S().project.name).toBe('antes');
    expect(notice).toHaveBeenCalledTimes(3);
    S().setAgentLock(null);
    S().undo();
    expect(S().project.name).not.toBe('antes');
    S().setAgentLock('agent');
    S().redo();
    expect(S().project.name).not.toBe('antes');
    expect(notice).toHaveBeenCalledTimes(4);
  });

  it('edição que não mudaria o projeto não avisa (clique sem arraste)', () => {
    const notice = vi.fn();
    setLockNotice(notice);
    S().setAgentLock('agent');
    S().commit((p) => { p.name = p.name; });
    S().live((p) => { p.name = p.name; });
    S().undo(); // nada a desfazer
    expect(notice).not.toHaveBeenCalled();
  });

  it('Destravar libera até resetUnlock', () => {
    S().setAgentLock('agent');
    S().unlockByUser();
    expect(isEditLocked(S())).toBe(false);
    S().commit((p) => { p.name = 'x'; });
    expect(S().project.name).toBe('x');
    S().resetUnlock();
    expect(isEditLocked(S())).toBe(true);
    S().commit((p) => { p.name = 'z'; });
    expect(S().project.name).toBe('x');
  });

  it('replaceProject (versão do agente), seleção, tempo e reprodução passam com a trava', () => {
    S().setAgentLock('agent');
    S().replaceProject({ ...S().project, name: 'agente' });
    expect(S().project.name).toBe('agente');
    S().selectLayers([]);
    S().setTime(0.2);
    S().setPlaying(true);
    expect(S().playing).toBe(true);
    S().loadProject(newProject('novo'), null, null);
    expect(S().project.name).toBe('novo');
  });

  it('a atividade liga e desliga a trava; o Destravar vale até a sessão acabar', () => {
    const a = useAgentActivity.getState();
    a.ingest([ev('read', 'start', 1_500, 'r'), ev('read', 'end', 1_000, 'r')], now);
    expect(S().lockedBy).toBeNull();
    a.ingest([ev('write', 'start', 500, 'w')], now);
    expect(S().lockedBy).toBe('agent');
    S().unlockByUser();
    a.ingest([ev('write', 'end', 100, 'w')], now);
    a.recompute(now + 7_000);
    expect(S().lockedBy).toBe('agent');
    expect(S().unlockedByUser).toBe(true);
    a.recompute(now + 9_000); // 8 s depois do end: parado, mas a sessão segue aberta
    expect(S().lockedBy).toBeNull();
    expect(S().unlockedByUser).toBe(true);
    a.recompute(now + 121_000); // 120 s sem atividade: sessão fechada
    expect(S().unlockedByUser).toBe(false);
  });
});
