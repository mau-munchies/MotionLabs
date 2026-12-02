import { jkl } from './player';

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
    default:
      return false;
  }
}
