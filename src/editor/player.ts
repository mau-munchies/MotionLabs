/**
 * Base do player: velocidade J/K/L, relógio com sentido e trecho, entrada/saída (I/O). Guarda o estado no store `usePlayer`
 * e comanda o `playing` do editor, mas não toca em DOM nem em requestAnimationFrame — quem toca (playbackClock) só soma o tempo decorrido.
 */
import { create } from 'zustand';
import { snapToFrame } from '../model/project';
import { useEditor } from '../state/store';
import { toast } from './ui/Toast';

export type Speed = 1 | 2 | 4;
export interface InOut { inPoint: number | null; outPoint: number | null }
export interface Span { from: number; to: number }
export interface PlayerState extends InOut { direction: 1 | -1; rate: Speed; muted: boolean }

const MUTED_KEY = 'ml.previewMuted';

function readMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export const usePlayer = create<PlayerState>(() => ({ direction: 1, rate: 1, inPoint: null, outPoint: null, muted: readMuted() }));
if (typeof window !== 'undefined') (window as unknown as { __player: typeof usePlayer }).__player = usePlayer;

export interface JklState { playing: boolean; direction: 1 | -1; rate: Speed }

/** K pausa e volta a 1× para frente; L/J no mesmo sentido tocando dobram até 4×; sentido trocado ou parado começam a 1×. */
export function jklStep(cur: JklState, key: 'J' | 'K' | 'L'): JklState {
  if (key === 'K') return { playing: false, direction: 1, rate: 1 };
  const direction = key === 'L' ? 1 : -1;
  if (cur.playing && cur.direction === direction) return { playing: true, direction, rate: cur.rate === 1 ? 2 : 4 };
  return { playing: true, direction, rate: 1 };
}

export interface ClockInput {
  t0: number; elapsed: number; direction: 1 | -1; rate: number; end: number; fps: number; loop: boolean; range: Span | null;
}

/** Um trecho menor que um quadro não pode repetir (daria a volta a cada tick): vale como "sem trecho". */
function usableRange(range: Span | null, fps: number): Span | null {
  return range && range.to - range.from >= 1 / fps ? range : null;
}

/** Onde o relógio está depois de `elapsed` segundos a partir de `t0`. O trecho só vale com repetição ligada. */
export function advanceClock(i: ClockInput): { t: number; stop: boolean; wrapped: boolean } {
  const frame = 1 / i.fps;
  const range = usableRange(i.range, i.fps);
  const lo = i.loop && range ? range.from : 0;
  const hi = i.loop && range ? range.to : i.end;
  const t = i.t0 + i.direction * i.rate * i.elapsed;
  if (i.direction > 0 && t >= hi - frame / 2) return i.loop ? { t: lo, stop: false, wrapped: true } : { t: hi, stop: true, wrapped: false };
  if (i.direction < 0 && t <= lo) return i.loop ? { t: hi - frame, stop: false, wrapped: true } : { t: lo, stop: true, wrapped: false };
  return { t, stop: false, wrapped: false };
}

/** Ao dar play com repetição de trecho, quem está fora do trecho entra por uma ponta. */
export function enterRange(t: number, direction: 1 | -1, span: Span | null, loop: boolean, fps: number): number {
  const range = usableRange(span, fps);
  if (!loop || !range) return t;
  const frame = 1 / fps;
  if (t >= range.from && t < range.to - frame / 2) return t;
  return direction > 0 ? range.from : range.to - frame;
}

/** Marcar uma ponta do lado errado da outra descarta a outra. */
export function markIn(io: InOut, t: number): InOut {
  return { inPoint: t, outPoint: io.outPoint !== null && io.outPoint <= t ? null : io.outPoint };
}
export function markOut(io: InOut, t: number): InOut {
  return { inPoint: io.inPoint !== null && io.inPoint >= t ? null : io.inPoint, outPoint: t };
}

export function activeRange(io: InOut, end: number): Span | null {
  if (io.inPoint === null && io.outPoint === null) return null;
  return { from: io.inPoint ?? 0, to: io.outPoint ?? end };
}

/** O trecho marcado que vale mostrar e repetir: nada de invertido nem menor que um quadro. */
export function markedRange(io: InOut, end: number, fps: number): Span | null {
  return usableRange(activeRange(io, end), fps);
}

/**
 * Que marcas valem quando a pasta salva muda. O mesmo projeto salvo pela 1ª vez (ou em Salvar como) leva as marcas junto;
 * outro projeto aberto carrega o que a pasta lembra (sem pasta: nada).
 */
export function marksOnDirChange(o: { dir: string | null; duration: number; current: InOut; sameProject: boolean }): InOut {
  if (o.sameProject && o.dir) return o.current;
  return o.dir ? loadInOut(o.dir, o.duration) : { inPoint: null, outPoint: null };
}

export function inOutKey(dir: string): string {
  return `ml.inout:${dir}`;
}

export function saveInOut(dir: string, io: InOut): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (io.inPoint === null && io.outPoint === null) localStorage.removeItem(inOutKey(dir));
    else localStorage.setItem(inOutKey(dir), JSON.stringify({ inPoint: io.inPoint, outPoint: io.outPoint }));
  } catch { /* sem storage (modo privado, cota): só não lembra */ }
}

/** Nunca lança: lixo, storage ausente e tempos que não cabem na duração do projeto viram "sem marca". */
export function loadInOut(dir: string, duration: number): InOut {
  const empty: InOut = { inPoint: null, outPoint: null };
  try {
    if (typeof localStorage === 'undefined') return empty;
    const raw = localStorage.getItem(inOutKey(dir));
    if (!raw) return empty;
    const v = JSON.parse(raw) as { inPoint?: unknown; outPoint?: unknown } | null;
    if (!v || typeof v !== 'object') return empty;
    const inPoint = typeof v.inPoint === 'number' && Number.isFinite(v.inPoint) && v.inPoint >= 0 && v.inPoint < duration ? v.inPoint : null;
    let outPoint = typeof v.outPoint === 'number' && Number.isFinite(v.outPoint) && v.outPoint >= 0 && v.outPoint <= duration ? v.outPoint : null;
    if (outPoint !== null && inPoint !== null && outPoint <= inPoint) outPoint = null;
    return { inPoint, outPoint };
  } catch {
    return empty;
  }
}

/** Marca entrada/saída no quadro sob a cabeça (guardadas no `usePlayer`; quem lembra por projeto é a PlaybackBar). */
export function markInAtPlayhead(): void {
  const { time, project } = useEditor.getState();
  usePlayer.setState(markIn(usePlayer.getState(), snapToFrame(time, project.settings.fps)));
}
export function markOutAtPlayhead(): void {
  const { time, project } = useEditor.getState();
  usePlayer.setState(markOut(usePlayer.getState(), snapToFrame(time, project.settings.fps)));
}
export function clearIn(): void {
  usePlayer.setState({ inPoint: null });
}
export function clearOut(): void {
  usePlayer.setState({ outPoint: null });
}

/** Liga/desliga a reprodução já voltando a 1× para frente — não espera o próximo tick do relógio, senão dois Espaços seguidos retomam de ré. */
export function setPlayback(on: boolean): void {
  usePlayer.setState({ direction: 1, rate: 1 });
  useEditor.getState().setPlaying(on);
}
export function togglePlay(): void {
  setPlayback(!useEditor.getState().playing);
}

/** J/K/L: aplica o passo ao estado atual; sentido e velocidade entram no player antes de ligar/desligar o relógio. */
export function jkl(key: 'J' | 'K' | 'L'): void {
  const { playing } = useEditor.getState();
  const { direction, rate } = usePlayer.getState();
  const next = jklStep({ playing, direction, rate }, key);
  usePlayer.setState({ direction: next.direction, rate: next.rate });
  useEditor.getState().setPlaying(next.playing);
}

/** Velocidade do som da prévia: só para frente e sem mudo; `null` = silêncio (ré e mudo não têm áudio). */
export function soundtrackRate(p: Pick<PlayerState, 'muted' | 'direction' | 'rate'>): number | null {
  return p.muted || p.direction < 0 ? null : p.rate;
}

/** Liga/desliga o som da prévia e lembra a escolha neste navegador (nunca no project.json). */
export function toggleMute(): void {
  const muted = !usePlayer.getState().muted;
  usePlayer.setState({ muted });
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch { /* sem storage: só não lembra */ }
}

/** O cartão do palco (`stage-card`) está em tela cheia agora? */
export const isStageFullscreen = (): boolean => document.fullscreenElement?.getAttribute('data-testid') === 'stage-card';

/** O cartão do palco (`stage-card`: quadro, ferramentas e player) em tela cheia; com algo já em tela cheia, sai. Esc também sai, pelo navegador. */
export function toggleStageFullscreen(): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => undefined);
    return;
  }
  const stage = document.querySelector('[data-testid="stage-card"]');
  if (!stage?.requestFullscreen) return;
  stage.requestFullscreen().catch(() => toast('O navegador não deixou abrir em tela cheia.', 'error'));
}
