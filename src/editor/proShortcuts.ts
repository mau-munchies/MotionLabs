import { clearIn, clearOut, jkl, markInAtPlayhead, markOutAtPlayhead, toggleMute, toggleStageFullscreen } from './player';

/**
 * Atalhos de player/linha do tempo que não moram no switch do App. true = tratou (o App faz preventDefault e retorna).
 * Cada bloco da v1.5 soma seus `case` aqui; o que não é conhecido devolve false.
 */
export function runProShortcut(id: string): boolean {
  switch (id) {
    case 'play-reverse':
      jkl('J');
      return true;
    case 'pause':
      jkl('K');
      return true;
    case 'play-forward':
      jkl('L');
      return true;
    case 'mark-in':
      markInAtPlayhead();
      return true;
    case 'mark-out':
      markOutAtPlayhead();
      return true;
    case 'clear-in':
      clearIn();
      return true;
    case 'clear-out':
      clearOut();
      return true;
    case 'mute':
      toggleMute();
      return true;
    case 'fullscreen':
      toggleStageFullscreen();
      return true;
    default:
      return false;
  }
}
