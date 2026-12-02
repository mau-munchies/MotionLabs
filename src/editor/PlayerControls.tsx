import { useEditor } from '../state/store';
import { Icon } from './Icon';
import { jkl, usePlayer } from './player';
import { useEffect, useState } from 'react';
import { SHORTCUTS_CHANGED_EVENT, effectiveShortcuts, formatCombo } from './shortcuts';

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
