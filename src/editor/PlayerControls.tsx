import { useEditor } from '../state/store';
import { totalDuration } from '../model/project';
import { formatSec } from '../model/timeRange';
import { Icon } from './Icon';
import { clearIn, clearOut, jkl, markedRange, marksOnDirChange, saveInOut, toggleMute, toggleStageFullscreen, usePlayer } from './player';
import { useEffect, useRef, useState } from 'react';
import { SHORTCUTS_CHANGED_EVENT, effectiveShortcuts, formatCombo } from './shortcuts';
import { useViewport } from './viewportStore';

/** A tecla atual do atalho (respeita o que o usuário remapeou); some da dica se estiver sem tecla. */
function useKeyOf(id: string): string {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener(SHORTCUTS_CHANGED_EVENT, on);
    return () => window.removeEventListener(SHORTCUTS_CHANGED_EVENT, on);
  }, []);
  const k = effectiveShortcuts().find((s) => s.id === id)?.keys[0];
  return k ? formatCombo(k) : '';
}

export function ReverseButton() {
  const key = useKeyOf('play-reverse');
  return (
    <button className="icon" title={key ? `Voltar (${key})` : 'Voltar'} aria-label={key ? `Voltar (${key})` : 'Voltar'} onClick={() => jkl('J')} data-testid="play-reverse">
      <Icon name="next" size={15} style={{ transform: 'rotate(180deg)' }} />
    </button>
  );
}

export function ForwardButton() {
  const key = useKeyOf('play-forward');
  return (
    <button className="icon" title={key ? `Avançar (${key})` : 'Avançar'} aria-label={key ? `Avançar (${key})` : 'Avançar'} onClick={() => jkl('L')} data-testid="play-forward">
      <Icon name="next" size={15} />
    </button>
  );
}

/** "1×", "2×", "4×"; para trás ganha o sinal ("-2×"). */
export function SpeedLabel() {
  const rate = usePlayer((p) => p.rate);
  const direction = usePlayer((p) => p.direction);
  const playing = useEditor((s) => s.playing);
  return (
    <span className={`speed ${playing && rate !== 1 ? 'fast' : ''}`} data-testid="speed" title="Velocidade da reprodução (J/K/L)">
      {direction < 0 ? '-' : ''}{rate}×
    </span>
  );
}

/** Mostra o trecho marcado (entrada → saída) e limpa as duas pontas; some sem trecho utilizável. */
export function InOutChip() {
  const inPoint = usePlayer((p) => p.inPoint);
  const outPoint = usePlayer((p) => p.outPoint);
  const end = useEditor((s) => totalDuration(s.project));
  const fps = useEditor((s) => s.project.settings.fps);
  const kIn = useKeyOf('mark-in');
  const kOut = useKeyOf('mark-out');
  const kClearIn = useKeyOf('clear-in');
  const kClearOut = useKeyOf('clear-out');
  const range = markedRange({ inPoint, outPoint }, end, fps);
  if (!range) return null;
  const hint = [kIn && `${kIn} marca a entrada`, kOut && `${kOut} a saída`, (kClearIn || kClearOut) && `${[kClearIn, kClearOut].filter(Boolean).join(' / ')} limpam`].filter(Boolean).join('; ');
  return (
    <span className="inout" data-testid="inout" title={hint ? `Trecho marcado: ${hint}` : 'Trecho marcado'}>
      <Icon name="markIn" size={12} />
      {formatSec(range.from)} → {formatSec(range.to)}
      <Icon name="markOut" size={12} />
      <button className="inout-clear" aria-label="Limpar entrada e saída" onClick={() => { clearIn(); clearOut(); }}>
        <Icon name="close" size={10} />
      </button>
    </span>
  );
}

/** Entrada/saída são lembradas por projeto salvo (localStorage), nunca no project.json. */
export function useInOutPersistence() {
  const savedDir = useEditor((s) => s.savedDir);
  const project = useEditor((s) => s.project);
  const inPoint = usePlayer((p) => p.inPoint);
  const outPoint = usePlayer((p) => p.outPoint);
  // a que pasta/projeto as marcas atuais pertencem (undefined = ainda não carregou nada)
  const owner = useRef<{ dir: string | null; project: unknown } | undefined>(undefined);
  useEffect(() => {
    const prev = owner.current;
    if (!prev || prev.dir !== savedDir) {
      owner.current = { dir: savedDir, project };
      const next = marksOnDirChange({ dir: savedDir, duration: totalDuration(project), current: { inPoint, outPoint }, sameProject: prev?.project === project });
      if (next.inPoint !== inPoint || next.outPoint !== outPoint) usePlayer.setState(next);
      if (savedDir) saveInOut(savedDir, next);
      return;
    }
    owner.current = { dir: savedDir, project };
    if (savedDir) saveInOut(savedDir, { inPoint, outPoint });
  }, [savedDir, project, inPoint, outPoint]);
}

export function MuteButton() {
  const muted = usePlayer((p) => p.muted);
  const key = useKeyOf('mute');
  const label = `Som da prévia: ${muted ? 'mudo' : 'ligado'}${key ? ` (${key})` : ''}`;
  return (
    <button className={`icon ${muted ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={muted} onClick={toggleMute} data-testid="mute">
      <Icon name={muted ? 'volumeOff' : 'volume'} size={15} />
    </button>
  );
}

const isStageFullscreen = () => document.fullscreenElement?.getAttribute('data-testid') === 'preview-area';

export function FullscreenButton() {
  const [on, setOn] = useState(isStageFullscreen);
  const key = useKeyOf('fullscreen');
  useEffect(() => {
    const onChange = () => {
      setOn(isStageFullscreen());
      useViewport.getState().fit(); // o palco muda de tamanho: reenquadra
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const label = `Palco em tela cheia${key ? ` (${key})` : ''}`;
  return (
    <button className={`icon ${on ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={on} onClick={toggleStageFullscreen} data-testid="fullscreen">
      <Icon name="fullscreen" size={15} />
    </button>
  );
}
