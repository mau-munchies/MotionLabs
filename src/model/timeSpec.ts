/**
 * Flexible time notation (PLANO-V2 P8): seconds, frames or beats, so agents can think in the unit of the edit.
 *   2.4 · "2.4" · "2.4s"   seconds
 *   "f72"                  frame 72 (at the project fps)
 *   "b12"                  beat 12 (0-based, on settings.beat: offset + 12·60/bpm)
 *   "bar3"                 bar 3 (0-based: offset + 3·beatsPerBar beats)
 *   "b12+f3" · "bar2-0.1s" sums/differences of the above
 * Pure; throws readable pt-BR errors (the SDK, CLI and MCP show them as they are).
 */
export interface TimeBase {
  fps: number;
  /** beat grid (settings.beat); needed only for "b"/"bar" */
  bpm?: number;
  offset?: number;
  beatsPerBar?: number;
}

export type TimeSpec = number | string;

const TERM = /^([+-]?)\s*(?:(bar)\s*(\d+(?:\.\d+)?)|(b)\s*(\d+(?:\.\d+)?)|(f)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?|\.\d+)\s*(s|ms)?)\s*/i;

export function parseTime(spec: TimeSpec, base: TimeBase): number {
  if (typeof spec === 'number') {
    if (!Number.isFinite(spec)) throw new Error(`tempo inválido: ${spec}`);
    return spec;
  }
  const src = String(spec).trim();
  if (!src) throw new Error('tempo vazio: use segundos (2.4), frames ("f72") ou batidas ("b12")');
  let rest = src;
  let total = 0;
  let first = true;
  while (rest.length) {
    const m = TERM.exec(rest);
    if (!m || (!first && !m[1])) throw new Error(`tempo "${src}" não entendido: use 2.4 / "2.4s" / "f72" / "b12" / "bar3" e somas como "b12+f3"`);
    const sign = m[1] === '-' ? -1 : 1;
    let v: number;
    if (m[2]) v = beats(Number(m[3]) * (base.beatsPerBar ?? 4), base, src, true);
    else if (m[4]) v = beats(Number(m[5]), base, src, false);
    else if (m[6]) {
      if (!(base.fps > 0)) throw new Error(`tempo "${src}": frames precisam do fps do projeto`);
      v = Number(m[7]) / base.fps;
    } else v = Number(m[8]) / (m[9]?.toLowerCase() === 'ms' ? 1000 : 1);
    // the beat offset counts once (b12+b1 = offset + 13 beats, not 2 offsets)
    total += sign * v - (!first && (m[2] || m[4]) ? sign * (base.offset ?? 0) : 0);
    rest = rest.slice(m[0].length);
    first = false;
  }
  return Math.round(total * 1e6) / 1e6;
}

function beats(n: number, base: TimeBase, src: string, bar: boolean): number {
  if (!(base.bpm && base.bpm > 0))
    throw new Error(`tempo "${src}": ${bar ? 'compassos' : 'batidas'} precisam da grade de batidas (settings.beat / project({ beat: { bpm } }) ou motionlabs audio analyze --set-beat)`);
  return (base.offset ?? 0) + (n * 60) / base.bpm;
}
