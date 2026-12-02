import type { RenderResult } from './engine';

/** "quadros reaproveitados: 12 de 30 (trechos parados)" — the line the CLI and MCP add after a render that reused frames; null when none were */
export function reusedLine(r: Pick<RenderResult, 'reused' | 'sourceFrames'>): string | null {
  return r.reused > 0 ? `quadros reaproveitados: ${r.reused} de ${r.sourceFrames} (trechos parados)` : null;
}
