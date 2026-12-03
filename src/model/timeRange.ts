/** Tempos para mostrar ao usuário, em pt-BR: uma casa decimal, vírgula. */
export function formatSec(t: number): string {
  return `${t.toFixed(1).replace('.', ',')} s`;
}

/** "6,6–8,2 s": o sufixo vai uma vez só, no fim. */
export function formatSpan(from: number, to: number): string {
  return `${formatSec(from).replace(' s', '')}–${formatSec(to)}`;
}
