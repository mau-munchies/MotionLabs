import { frameCount, totalDuration } from '../model/project';
import { useEditor } from '../state/store';
import { Icon } from './Icon';
import { markedRange, setPlayback, togglePlay, usePlayer } from './player';
import { ForwardButton, FullscreenButton, InOutChip, MuteButton, ReverseButton, SpeedLabel, useInOutPersistence } from './PlayerControls';
import { QUALITY_LABELS, setPreviewQuality, usePreviewPerf, type PreviewQuality } from './previewPerf';
import { useShortcutKey } from './shortcutPrefs';

/** "Label (key)", or just the label when the shortcut has no key */
const withKey = (label: string, key: string) => (key ? `${label} (${key})` : label);

export function formatTime(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function PlaybackBar() {
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const loop = useEditor((s) => s.loop);
  const project = useEditor((s) => s.project);
  const status = useEditor((s) => s.status);
  const { setTime, setPlaying, setLoop } = useEditor.getState();
  const perf = usePreviewPerf();
  useInOutPersistence();
  const hasRange = usePlayer((p) => markedRange(p, totalDuration(project), project.settings.fps) !== null);
  const loopTitle = hasRange ? 'Repetir só o trecho (entrada → saída)' : 'Repetir em loop';
  const fps = project.settings.fps;
  const frame = Math.round(time * fps);
  const step = (d: number) => {
    setPlaying(false);
    setTime((frame + d) / fps);
  };
  const kHome = useShortcutKey('home'), kBack = useShortcutKey('frame-back'), kPlay = useShortcutKey('play'), kForward = useShortcutKey('frame-forward');

  return (
    <div className="playback">
      <button className="icon" title={withKey('Ir para o início', kHome)} onClick={() => setTime(0)}><Icon name="previous" size={15} /></button>
      <button className="icon" title={withKey('Frame anterior', kBack)} onClick={() => step(-1)}><Icon name="chevron" size={15} style={{ transform: 'rotate(180deg)' }} /></button>
      <ReverseButton />
      <button className="icon play" title={withKey('Play / pause', kPlay)} aria-label={playing ? 'Pausar' : 'Reproduzir'} onClick={togglePlay} data-testid="play">
        <Icon name={playing ? 'pause' : 'play'} size={17} />
      </button>
      <ForwardButton />
      <SpeedLabel />
      <button className="icon" title={withKey('Próximo frame', kForward)} onClick={() => step(1)}><Icon name="chevron" size={15} /></button>
      <button
        className="icon"
        title="Replay: volta ao início e toca"
        onClick={() => {
          setTime(0);
          setPlayback(true);
        }}
      >
        <Icon name="replay" size={15} />
      </button>
      <button className={`icon ${loop ? 'on' : ''}`} title={loopTitle} aria-pressed={loop} onClick={() => setLoop(!loop)}><Icon name="loop" size={15} /></button>
      <MuteButton />
      <FullscreenButton />
      <div className="timecode" data-testid="timecode">
        {formatTime(time)} <span className="muted">· frame {frame} / {frameCount(project)}</span>
      </div>
      <InOutChip />
      {playing && perf.fps !== null && (
        <span
          className={`preview-fps ${perf.fps < fps * 0.85 ? 'slow' : ''}`}
          data-testid="preview-fps"
          title={`Quadros desenhados por segundo na prévia (o vídeo tem ${fps}). Abaixo disso, a prévia pula quadros mas o tempo segue real; o MP4 nunca pula.${perf.scale < 1 ? ` Resolução da prévia: ${Math.round(perf.scale * 100)}%.` : ''}`}
        >
          {perf.fps} fps{perf.scale < 1 ? ` · ${Math.round(perf.scale * 100)}%` : ''}
        </span>
      )}
      <label className="preview-quality" title="Qualidade da prévia ao tocar/arrastar o tempo (parado, é sempre resolução completa; o export não muda)">
        <span className="muted">Prévia</span>
        <select value={perf.quality} onChange={(e) => setPreviewQuality(e.target.value as PreviewQuality)} data-testid="preview-quality">
          {(Object.keys(QUALITY_LABELS) as PreviewQuality[]).map((q) => <option key={q} value={q}>{QUALITY_LABELS[q]}</option>)}
        </select>
      </label>
      <div className="status" title={status}>{status}</div>
    </div>
  );
}
