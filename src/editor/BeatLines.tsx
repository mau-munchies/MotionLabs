import { Icon } from './Icon';
import { Waveform } from './Waveform';
// Beat grid, markers and soundtrack row on the timeline (kept out of Timeline.tsx; mounted with one line each).
import { useSyncExternalStore } from 'react';
import { beatLines } from '../audio/beat';
import { useEditor } from '../state/store';

// ---------- beat magnet (on/off, remembered per browser) ----------
let magnet = (() => {
  try {
    return localStorage.getItem('ml.beatSnap') !== '0';
  } catch {
    return true;
  }
})();
const listeners = new Set<() => void>();

/** Is the beat magnet on? (read by the timeline drags through snapTime) */
export const isBeatMagnetOn = () => magnet;

export function setBeatMagnet(on: boolean) {
  magnet = on;
  try {
    localStorage.setItem('ml.beatSnap', on ? '1' : '0');
  } catch {
    /* storage blocked */
  }
  for (const l of listeners) l();
}

export function useBeatMagnet(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => magnet,
  );
}

/** Toolbar toggle "♩ 124 BPM" (only when the project has a beat grid). */
export function BeatMagnetToggle() {
  const grid = useEditor((s) => s.project.settings.beat);
  const on = useBeatMagnet();
  if (!grid) return null;
  return (
    <button
      className={`small ${on ? 'active' : ''}`}
      onClick={() => setBeatMagnet(!on)}
      title="Ímã na batida: keyframes e camadas grudam nas batidas da trilha (settings.beat) quando chegam perto"
      data-testid="beat-snap"
    >
      {'♩'} {grid.bpm} BPM
    </button>
  );
}

/** Beat/bar ticks and markers inside the ruler track. `x(t)` = position inside a track. */
export function RulerBeats({ x, pps, total }: { x: (t: number) => number; pps: number; total: number }) {
  const grid = useEditor((s) => s.project.settings.beat);
  const markers = useEditor((s) => s.project.markers);
  return (
    <>
      {beatLines(grid, total, pps).map((b) => (
        <div key={`b${b.t}`} className={`beat-tick ${b.bar ? 'bar' : ''}`} style={{ left: x(b.t) }} data-testid={b.bar ? 'bar-tick' : 'beat-tick'} />
      ))}
      {(markers ?? []).map((m) => (
        <div key={m.id} className="marker" style={{ left: x(m.time) }} title={m.label || `${m.time.toFixed(2)}s`}>
          <span>{m.label}</span>
        </div>
      ))}
    </>
  );
}

/** Full-height beat lines behind the rows. `left(t)` = position inside the scrolling content. */
export function BeatOverlay({ left, pps, total }: { left: (t: number) => number; pps: number; total: number }) {
  const grid = useEditor((s) => s.project.settings.beat);
  const lines = beatLines(grid, total, pps);
  if (!lines.length) return null;
  return (
    <div className="tl-beats" aria-hidden>
      {lines.map((b) => (
        <div key={`l${b.t}`} className={`beat-line ${b.bar ? 'bar' : ''}`} style={{ left: left(b.t) }} />
      ))}
    </div>
  );
}

/** "Trilha" row with the soundtrack clips (project.audio). */
export function SoundtrackRow({ x, w, total }: { x: (t: number) => number; w: (d: number) => number; total: number }) {
  const audio = useEditor((s) => s.project.audio);
  const assets = useEditor((s) => s.project.assets);
  if (!audio?.length) return null;
  return (
    <div className="tl-row audio-row">
      <div className="tl-name">Trilha</div>
      <div className="tl-track">
        {audio.map((c) => {
          const asset = assets.find((a) => a.id === c.assetId);
          const len = Math.max(0.05, Math.min(c.duration ?? Infinity, asset?.duration !== undefined ? asset.duration - c.offset : Infinity, total - c.start));
          const name = asset?.originalName ?? c.assetId;
          return (
            <div
              key={c.id}
              className={`audio-block ${c.muted ? 'muted' : ''}`}
              style={{ left: x(c.start), width: w(len) }}
              title={`${name} — ${len.toFixed(2)}s · volume ${c.volume}`}
              data-testid="audio-block"
            >
              <Waveform clip={c} length={len} width={w(len)} />
              <span className="ellipsis"><Icon name="music" size={14} /> {name}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
