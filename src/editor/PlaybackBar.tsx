import { useEffect, useRef, useState } from 'react';
import { frameCount, snapToFrame, totalDuration } from '../model/project';
import { useEditor } from '../state/store';
import { Icon } from './Icon';
import { markedRange, togglePlay, usePlayer } from './player';
import { ForwardButton, FullscreenButton, InOutChip, MuteButton, ReverseButton, SpeedLabel, useInOutPersistence } from './PlayerControls';
import { QUALITY_LABELS, setPreviewQuality, usePreviewPerf, type PreviewQuality } from './previewPerf';
import { useKeyLabel } from './shortcutPrefs';

export function formatTime(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (f: number) => `${(clamp01(f) * 100).toFixed(3)}%`;
const isStageFullscreen = () => document.fullscreenElement?.getAttribute('data-testid') === 'stage-card';
/** in full screen the bar goes away after this long without the pointer moving (spec §4) */
const IDLE_MS = 2000;

/** The seek rail across the top of the bar: click or drag to move the playhead (to the nearest frame); arrows step a frame. */
export function PlayerScrub() {
  const time = useEditor((s) => s.time);
  const project = useEditor((s) => s.project);
  const inPoint = usePlayer((p) => p.inPoint);
  const outPoint = usePlayer((p) => p.outPoint);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const total = totalDuration(project);
  const fps = project.settings.fps;
  const range = markedRange({ inPoint, outPoint }, total, fps);
  const f = total > 0 ? time / total : 0;
  const seek = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    useEditor.getState().setTime(snapToFrame(clamp01((clientX - r.left) / r.width) * total, fps));
  };
  const step = (frames: number) => {
    const { time: t, setPlaying, setTime } = useEditor.getState();
    setPlaying(false);
    setTime((Math.round(t * fps) + frames) / fps);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const frames = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (frames) step(frames * (e.shiftKey ? 10 : 1));
    else if (e.key === 'Home') useEditor.getState().setTime(0);
    else if (e.key === 'End') useEditor.getState().setTime(total);
    else return;
    e.preventDefault();
    e.stopPropagation(); // the rail owns its keys: the global frame-step must not run on top
  };
  return (
    <div
      ref={ref}
      className="scrub"
      role="slider"
      tabIndex={0}
      data-testid="player-scrub"
      aria-label="Posição da reprodução"
      aria-valuemin={0}
      aria-valuemax={Math.round(total * 100) / 100}
      aria-valuenow={Math.round(time * 100) / 100}
      aria-valuetext={formatTime(time)}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        seek(e.clientX);
      }}
      onPointerMove={(e) => { if (dragging.current) seek(e.clientX); }}
      onPointerUp={() => { dragging.current = false; }}
      onPointerCancel={() => { dragging.current = false; }}
    >
      <div className="track">
        {range && total > 0 && <span className="ioband" data-testid="scrub-range" style={{ left: pct(range.from / total), width: pct((range.to - range.from) / total) }} />}
        <span className="played" style={{ width: pct(f) }} />
        {total > 0 && project.markers.map((m) => <span key={m.id} className="mk" style={{ left: pct(m.time / total) }} />)}
      </div>
      <span className="knob" style={{ left: pct(f) }} />
    </div>
  );
}

/** True while the stage card is full screen and the pointer has been still for IDLE_MS (the bar hides then, and comes back on any move). */
function useBarIdle(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let card: Element | null = null;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    const detach = () => {
      card?.removeEventListener('pointermove', wake);
      card?.removeEventListener('pointerdown', wake);
      card = null;
      clearTimeout(timer);
      setIdle(false);
    };
    const onChange = () => {
      detach();
      if (!isStageFullscreen()) return;
      card = document.fullscreenElement;
      card?.addEventListener('pointermove', wake);
      card?.addEventListener('pointerdown', wake);
      wake();
    };
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      detach();
    };
  }, []);
  return idle;
}

export function PlaybackBar() {
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const loop = useEditor((s) => s.loop);
  const project = useEditor((s) => s.project);
  const status = useEditor((s) => s.status);
  const { setLoop } = useEditor.getState();
  const perf = usePreviewPerf();
  useInOutPersistence();
  const idle = useBarIdle();
  const hasRange = usePlayer((p) => markedRange(p, totalDuration(project), project.settings.fps) !== null);
  const loopTitle = hasRange ? 'Repetir só o trecho (entrada → saída)' : 'Repetir em loop';
  const fps = project.settings.fps;
  const frame = Math.round(time * fps);
  const kPlay = useKeyLabel('play');
  const playLabel = playing ? 'Pausar' : 'Reproduzir';

  return (
    <div className="pbar" data-testid="playback-bar" data-idle={idle || undefined}>
      <PlayerScrub />
      <div className="prow">
        <ReverseButton />
        <button className="icon play" title={kPlay ? `Play / pause (${kPlay})` : 'Play / pause'} aria-label={playLabel} onClick={togglePlay} data-testid="play">
          <Icon name={playing ? 'pause' : 'play'} size={17} />
        </button>
        <ForwardButton />
        <div className="timecode" data-testid="timecode">
          {formatTime(time)} <span className="muted">· frame {frame} / {frameCount(project)}</span>
        </div>
        <InOutChip />
        <span className="spacer" />
        {playing && perf.fps !== null && (
          <span
            className={`preview-fps ${perf.fps < fps * 0.85 ? 'slow' : ''}`}
            data-testid="preview-fps"
            title={`Quadros desenhados por segundo na prévia (o vídeo tem ${fps}). Abaixo disso, a prévia pula quadros mas o tempo segue real; o MP4 nunca pula.${perf.scale < 1 ? ` Resolução da prévia: ${Math.round(perf.scale * 100)}%.` : ''}`}
          >
            {perf.fps} fps{perf.scale < 1 ? ` · ${Math.round(perf.scale * 100)}%` : ''}
          </span>
        )}
        <SpeedLabel />
        <button className={`icon ${loop ? 'on' : ''}`} title={loopTitle} aria-label={loopTitle} aria-pressed={loop} onClick={() => setLoop(!loop)}><Icon name="loop" size={15} /></button>
        <MuteButton />
        <label className="preview-quality" title="Qualidade da prévia ao tocar/arrastar o tempo (parado, é sempre resolução completa; o export não muda)">
          <select value={perf.quality} aria-label="Qualidade da prévia" onChange={(e) => setPreviewQuality(e.target.value as PreviewQuality)} data-testid="preview-quality">
            {(Object.keys(QUALITY_LABELS) as PreviewQuality[]).map((q) => <option key={q} value={q}>{QUALITY_LABELS[q]}</option>)}
          </select>
        </label>
        <FullscreenButton />
        <div className="status" title={status}>{status}</div>
      </div>
    </div>
  );
}
