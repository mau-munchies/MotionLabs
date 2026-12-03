// v1.5 final: quem chama commit/live respeita a trava do agente (o store diz se a edição entrou) e não sobe arquivo à toa.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  uploadAsset: vi.fn(),
  newWorkDir: vi.fn(async () => ({ dir: 'C:/tmp/work' })),
  save: vi.fn(async () => undefined),
  saveAs: vi.fn(),
  history: vi.fn(),
  open: vi.fn(),
  restoreHistory: vi.fn(),
}));
vi.mock('../../src/editor/api', () => ({ api }));
const dialog = vi.hoisted(() => ({ confirm: vi.fn(async () => false), choose: vi.fn(), prompt: vi.fn() }));
vi.mock('../../src/editor/ui/Dialog', () => ({ dialog }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../../src/editor/ui/Toast', () => ({ toast }));

import { addLayer, importFiles, saveProject, splitAt, splitAtPlayhead } from '../../src/editor/actions';
import { undoRound } from '../../src/editor/agentWatch';
import { replaceLayerMedia } from '../../src/editor/FloatingStrip';
import { cancelGestureRecording, startGestureRecording, useGestureRec } from '../../src/editor/GestureRecorder';
import { newImageLayer, newProject, newShapeLayer } from '../../src/model/project';
import { notifyLocked, setLockNotice, useEditor } from '../../src/state/store';

const S = () => useEditor.getState();
const notice = vi.fn();

/** a project with one rect "box" (0–2 s) in the first scene, the playhead at 1 s */
function withBox() {
  const p = newProject();
  const l = newShapeLayer(p, p.scenes[0], 'rect');
  l.id = 'box';
  l.start = 0;
  l.duration = 2;
  p.scenes[0].layers.push(l);
  S().loadProject(p, null, null);
  S().setTime(1);
}

/** an image layer "pic" (100×100) pointing at asset as1 */
function withPicture() {
  S().commit((d) => {
    const pic = newImageLayer(d, d.scenes[0], 'as1', 'pic', 100, 100);
    pic.id = 'pic';
    d.assets.push({ id: 'as1', type: 'image', relativePath: 'assets/a.png', originalName: 'a.png', hash: 'h1', width: 100, height: 100 } as never);
    d.scenes[0].layers.push(pic);
  });
}

// imageSize() in node: an <img> that "loads" with the size the test uploads (200×100)
vi.stubGlobal('Image', class {
  naturalWidth = 200;
  naturalHeight = 100;
  onload: (() => void) | null = null;
  set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
});

beforeEach(() => {
  vi.clearAllMocks();
  cancelGestureRecording();
  S().setAgentLock(null);
  S().resetUnlock();
  setLockNotice(notice);
  withBox();
});

describe('commit/live dizem se a edição entrou', () => {
  it('true quando mudou; false quando nada mudou ou a trava barrou', () => {
    expect(S().commit((p) => { p.name = 'a'; })).toBe(true);
    expect(S().commit((p) => { p.name = 'a'; })).toBe(false);
    expect(S().live((p) => { p.name = 'b'; })).toBe(true);
    expect(S().live((p) => { p.name = 'b'; })).toBe(false);
    S().setAgentLock('agent');
    expect(S().commit((p) => { p.name = 'c'; })).toBe(false);
    expect(S().live((p) => { p.name = 'c'; })).toBe(false);
    expect(S().project.name).toBe('b');
  });
  it('notifyLocked chama o aviso instalado', () => {
    notifyLocked();
    expect(notice).toHaveBeenCalledTimes(1);
  });
});

describe('ações com a trava ligada', () => {
  it('splitAt devolve null (nada de "fora da camada"); splitAtPlayhead não mexe na seleção nem no status', () => {
    S().selectLayers(['box']);
    S().setStatus('antes');
    S().setAgentLock('agent');
    expect(splitAt(1, ['box'])).toBeNull();
    splitAtPlayhead();
    expect(S().selectedLayerIds).toEqual(['box']);
    expect(S().status).toBe('antes');
    expect(S().project.scenes[0].layers).toHaveLength(1);
    S().setAgentLock(null);
    expect(splitAt(1, ['box'])!.second).toHaveLength(1);
  });
  it('addLayer barrado não seleciona um id que não existe', () => {
    S().selectLayers(['box']);
    S().setAgentLock('agent');
    addLayer('text');
    expect(S().selectedLayerIds).toEqual(['box']);
  });
  it('importFiles não sobe nada e avisa', async () => {
    S().setAgentLock('agent');
    const out = await importFiles([new File(['x'], 'a.png')]);
    expect(out).toEqual([]);
    expect(api.uploadAsset).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalled();
  });
  it('trocar mídia: travado não sobe; livre vira UM passo do desfazer (asset + camada juntos)', async () => {
    withPicture();
    S().setAgentLock('agent');
    expect(await replaceLayerMedia('pic', new File(['x'], 'b.png'))).toBe(false);
    expect(api.uploadAsset).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalled();
    S().setAgentLock(null);
    api.uploadAsset.mockResolvedValueOnce({ type: 'image', relativePath: 'assets/b.png', originalName: 'b.png', hash: 'h2', width: 200, height: 100 });
    const past = S().past.length;
    expect(await replaceLayerMedia('pic', new File(['x'], 'b.png'))).toBe(true);
    expect(S().past.length).toBe(past + 1);
    const asset = S().project.assets.find((a) => a.hash === 'h2')!;
    const pic = S().project.scenes[0].layers.find((l) => l.id === 'pic') as { props: { assetId: string; width: number; height: number } };
    expect(pic.props.assetId).toBe(asset.id);
    expect(pic.props.height).toBe(Math.round(pic.props.width / 2));
  });
  it('trocar mídia: a trava ligou durante o envio → a camada e os assets ficam como estavam', async () => {
    withPicture();
    api.uploadAsset.mockImplementationOnce(async () => {
      S().setAgentLock('agent');
      return { type: 'image', relativePath: 'assets/b.png', originalName: 'b.png', hash: 'h2', width: 200, height: 100 };
    });
    expect(await replaceLayerMedia('pic', new File(['x'], 'b.png'))).toBe(false);
    expect(S().project.assets.map((a) => a.hash)).toEqual(['h1']);
  });
  it('salvar por cima com o agente gravando pergunta antes; "não" não grava', async () => {
    useEditor.setState({ savedDir: 'C:/proj', workDir: 'C:/proj' });
    S().setAgentLock('agent');
    expect(await saveProject()).toBe(false);
    expect(dialog.confirm).toHaveBeenCalledTimes(1);
    expect(api.save).not.toHaveBeenCalled();
    dialog.confirm.mockResolvedValueOnce(true);
    expect(await saveProject()).toBe(true);
    expect(api.save).toHaveBeenCalledTimes(1);
    S().setAgentLock(null);
    dialog.confirm.mockClear();
    expect(await saveProject()).toBe(true);
    expect(dialog.confirm).not.toHaveBeenCalled();
  });
  it('desfazer rodada sem ponto de restauração: travado não diz "desfiz"', async () => {
    useEditor.setState({ savedDir: 'C:/proj' });
    api.history.mockResolvedValue({ entries: [] });
    S().commit((p) => { p.name = 'x'; });
    S().setAgentLock('agent');
    await undoRound();
    expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('desfiz'), expect.anything());
    expect(notice).toHaveBeenCalled();
    expect(S().project.name).toBe('x');
  });
});

describe('gravar movimento e a trava', () => {
  it('não começa com a trava ligada', () => {
    S().setAgentLock('agent');
    startGestureRecording('box');
    expect(useGestureRec.getState().phase).toBe('idle');
    expect(notice).toHaveBeenCalled();
  });
  it('a trava ligando no meio cancela, com um aviso que explica', () => {
    vi.useFakeTimers();
    try {
      startGestureRecording('box');
      expect(useGestureRec.getState().phase).toBe('countdown');
      S().setAgentLock('agent');
      expect(useGestureRec.getState().phase).toBe('idle');
      expect(toast).toHaveBeenCalledWith(expect.stringContaining('agente'), 'info');
    } finally {
      vi.useRealTimers();
    }
  });
});
