import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RenderError,
  classifyRenderFailure,
  diskPreflight,
  freeBytes,
  renderNeedBytes,
  stallSeconds,
  watchStall,
} from '../../src/node/renderFailure';
import { installHint } from '../../src/node/doctor';
import { estimateRenderBytes } from '../../server/formats';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('falhas de render classificadas', () => {
  it('classifica erros de fs e stderr do ffmpeg', () => {
    expect(classifyRenderFailure({ message: 'ffmpeg falhou (código 1): ... No space left on device' }).code).toBe('disk_full');
    expect(classifyRenderFailure({ message: "EPERM: operation not permitted, rename 'a.partial.mp4' -> 'a.mp4'", code: 'EPERM' }).code).toBe('file_locked');
    expect(classifyRenderFailure({ message: 'EACCES: permission denied, mkdir', code: 'EACCES' }).code).toBe('no_permission');
    expect(classifyRenderFailure({ message: 'ffmpeg falhou (código 1): x', log: 'Unknown encoder libx264' }).code).toBe('encoder_missing');
    expect(classifyRenderFailure({ message: 'ffmpeg falhou (código 1): x', log: 'Unknown encoder libx264' }).action).toContain(installHint('ffmpeg'));
    expect(classifyRenderFailure({ message: 'ffmpeg não conseguiu ler o áudio voz.wav: ...' }).code).toBe('bad_audio');
    const u = classifyRenderFailure({ message: 'algo estranho\nlinha 2' });
    expect(u).toMatchObject({ code: 'unknown', phrase: 'o render falhou: algo estranho' });
    expect(u.detail).toContain('linha 2');
  });

  it('cobre o resto da tabela, na ordem', () => {
    const c = (message: string, extra: { code?: string; log?: string } = {}) => classifyRenderFailure({ message, ...extra });
    expect(c('x', { code: 'EBUSY' }).code).toBe('file_locked');
    expect(c('o processo não pode acessar o arquivo: The process cannot access, being used by another process').code).toBe('file_locked');
    expect(c('EPERM: x', { code: 'EPERM' }).code).toBe('no_permission');
    expect(c('ffmpeg não foi encontrado no PATH.\nInstale com: x')).toMatchObject({ code: 'ffmpeg_missing', phrase: 'ffmpeg não foi encontrado no PATH.' });
    expect(c('ffmpeg não foi encontrado no PATH.').action).toContain(installHint('ffmpeg'));
    expect(c('ffmpeg não foi encontrado no PATH.').action).toMatch(/doctor/);
    expect(c('x', { log: 'Encoder libvpx-vp9 not found' }).code).toBe('encoder_missing');
    expect(c("ENOENT: no such file or directory, open 'a.png'", { code: 'ENOENT' })).toMatchObject({ code: 'missing_file', phrase: 'um arquivo que o render usa sumiu' });
    expect(c('Não foi possível abrir um Chromium headless.\nx').code).toBe('browser_missing');
    expect(c('Não foi possível abrir um Chromium headless.\nx').action).toMatch(/doctor/);
    expect(c('Erro na página de render: boom\nstack').code).toBe('page_error');
    expect(c('A página de render recarregou no meio').code).toBe('page_error');
    expect(c('travou: sem progresso há 120 s no quadro 40')).toMatchObject({ code: 'stalled', phrase: 'travou: sem progresso há 120 s no quadro 40' });
    expect(c('cancelled').code).toBe('cancelled');
    expect(c('width e height precisam ser números pares').code).toBe('invalid_project');
    expect(c('formato desconhecido: avi').code).toBe('invalid_project');
    expect(c('draft só vale para mp4').code).toBe('invalid_project');
  });

  it('RenderError monta a mensagem com a ação e, em unknown/encoder_missing, o detalhe', () => {
    const f = classifyRenderFailure({ message: 'cancelled' });
    const e = new RenderError(f);
    expect(e).toBeInstanceOf(Error);
    expect(e.failure).toBe(f);
    expect(e.message).toBe(`Render falhou (cancelled): o render foi cancelado\n→ ${f.action}`);
    const u = new RenderError(classifyRenderFailure({ message: 'algo\nlinha 2' }));
    expect(u.message).toContain('Render falhou (unknown): o render falhou: algo\n→ ');
    expect(u.message.endsWith('algo\nlinha 2')).toBe(true);
    expect(new RenderError(classifyRenderFailure({ message: 'x', log: 'Unknown encoder y' })).message).toContain('Unknown encoder y');
  });

  it('detail guarda só os últimos 400 caracteres', () => {
    const f = classifyRenderFailure({ message: 'a'.repeat(1000), log: 'fim' });
    expect(f.detail.length).toBe(400);
    expect(f.detail.endsWith('fim')).toBe(true);
  });
});

describe('estimativa e checagem de disco', () => {
  it('estima, calcula a folga e recusa com a mensagem', () => {
    const s = { width: 1920, height: 1080, fps: 30, durationSec: 10 };
    expect(estimateRenderBytes('mp4', s)).toBe(74_649_600);
    expect(estimateRenderBytes('mp4', { ...s, draft: true })).toBe(24_883_200);
    expect(renderNeedBytes(74_649_600)).toBe(179_083_264);
    expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => 100 * 2 ** 20))
      .toThrow('espaço insuficiente em C:/x: o render precisa de ~171 MB e há 100 MB livres');
    expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => 200 * 2 ** 20)).not.toThrow();
    expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => null)).not.toThrow();
    expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => 1)).toThrow(expect.objectContaining({ code: 'ENOSPC' }));
    expect(classifyRenderFailure({ message: 'espaço insuficiente em C:/x: …', code: 'ENOSPC' }).phrase).toMatch(/^espaço insuficiente/);
  });

  it('formatos: gif usa o próprio tamanho e png/alpha pesam mais', () => {
    const s = { width: 1920, height: 1080, fps: 30, durationSec: 1 };
    expect(estimateRenderBytes('png', s)).toBe(Math.round(1920 * 1080 * 30 * 3));
    expect(estimateRenderBytes('mov-alpha', s)).toBeGreaterThan(estimateRenderBytes('webm-alpha', s));
    expect(estimateRenderBytes('gif', s)).toBeLessThan(estimateRenderBytes('mp4', s));
  });

  it('freeBytes acha o ancestral que existe e devolve null se statfs falha', () => {
    expect(freeBytes(process.cwd() + '/nao/existe/ainda')).toBeGreaterThan(0);
    vi.spyOn(fs, 'statfsSync').mockImplementation(() => {
      throw new Error('boom');
    });
    expect(freeBytes(process.cwd())).toBeNull();
  });
});

describe('vigia de travamento', () => {
  it('dispara só sem progresso', () => {
    vi.useFakeTimers();
    let f = 0;
    const hit = vi.fn();
    const stop = watchStall(() => f, 1000, hit, 250);
    for (let i = 0; i < 8; i++) { f++; vi.advanceTimersByTime(250); }
    expect(hit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(hit).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(hit).toHaveBeenCalledTimes(1);
    stop();
  });

  it('o retorno para o vigia', () => {
    vi.useFakeTimers();
    const hit = vi.fn();
    const stop = watchStall(() => 0, 1000, hit, 250);
    stop();
    vi.advanceTimersByTime(5000);
    expect(hit).not.toHaveBeenCalled();
  });

  it('stallSeconds: MOTIONLABS_STALL_SEC ajusta o vigia (padrão 180; valor inválido ou < 10 é ignorado)', () => {
    expect(stallSeconds({})).toBe(180);
    expect(stallSeconds({ MOTIONLABS_STALL_SEC: '600' })).toBe(600);
    expect(stallSeconds({ MOTIONLABS_STALL_SEC: '2' })).toBe(180);
    expect(stallSeconds({ MOTIONLABS_STALL_SEC: 'abc' })).toBe(180);
  });
});
