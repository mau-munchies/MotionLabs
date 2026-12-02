import { totalDuration } from '../model/project';
import { useEditor } from '../state/store';
import { markedRange, usePlayer } from './player';

function useMarkedRange() {
  const inPoint = usePlayer((p) => p.inPoint);
  const outPoint = usePlayer((p) => p.outPoint);
  const end = useEditor((s) => totalDuration(s.project));
  const fps = useEditor((s) => s.project.settings.fps);
  return markedRange({ inPoint, outPoint }, end, fps);
}

/** Faixa de 6 px na régua mostrando o trecho marcado (I/O). */
export function InOutRulerBand({ x }: { x: (t: number) => number }) {
  const range = useMarkedRange();
  if (!range) return null;
  return <div className="io-band" data-testid="io-band" style={{ left: x(range.from), width: Math.max(0, x(range.to) - x(range.from)) }} aria-hidden />;
}

/** Bordas do trecho marcado descendo pela linha do tempo toda; não captura o mouse. */
export function InOutOverlay({ left }: { left: (t: number) => number }) {
  const range = useMarkedRange();
  if (!range) return null;
  return <div className="tl-io" style={{ left: left(range.from), width: Math.max(0, left(range.to) - left(range.from)) }} aria-hidden />;
}
