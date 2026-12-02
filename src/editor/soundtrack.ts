// Plays project.audio in the editor, following the playhead (the rAF clock in App.tsx stays the master).
import { useEffect } from 'react';
import { assetUrl } from '../render/assets';
import { useEditor } from '../state/store';
import { soundtrackRate, usePlayer } from './player';
import type { AudioClip, Project } from '../model/schema';
import { clipVolumeAt, duckGain, duckingOf, isMusic, triggersDucking, type Ducking, type Span } from '../audio/envelope';

/** Seek only when the element drifts more than this from the playhead (avoids stutter). */
const DRIFT = 0.12;

interface Voice {
  el: HTMLAudioElement;
  src: string;
}

/**
 * Gain of a clip at clip time `local` (0 = clip start), fades included; 0 outside the clip. Animated volume and
 * ducking (music under voice/sfx) come from src/audio/envelope — the same curve the export mixes.
 */
export function clipGain(clip: AudioClip, local: number, length: number, duck?: { spans: Span[]; ducking: Ducking; start: number }): number {
  if (local < 0 || local > length || clip.muted) return 0;
  let g = clipVolumeAt(clip, local);
  if (duck && isMusic(clip)) g *= duckGain(duck.start + local, duck.spans, duck.ducking);
  if (clip.fadeIn > 0) g *= Math.min(1, local / clip.fadeIn);
  if (clip.fadeOut > 0) g *= Math.min(1, (length - local) / clip.fadeOut);
  return Math.max(0, g);
}

function clipLength(p: Project, clip: AudioClip): number {
  const asset = p.assets.find((a) => a.id === clip.assetId);
  const total = p.settings.durationSec;
  return Math.max(0, Math.min(clip.duration ?? Infinity, asset?.duration !== undefined ? asset.duration - clip.offset : Infinity, total - clip.start));
}

export function useSoundtrack() {
  useEffect(() => {
    const voices = new Map<string, Voice>();
    const sync = () => {
      const s = useEditor.getState();
      const rate = soundtrackRate(usePlayer.getState());
      const p = s.project;
      const dir = s.workDir;
      const live = new Set<string>();
      const ducking = duckingOf(p);
      const spans: Span[] = ducking
        ? (p.audio ?? []).filter((c) => !c.muted && triggersDucking(c)).map((c) => [c.start, c.start + clipLength(p, c)])
        : [];
      for (const clip of p.audio ?? []) {
        const asset = p.assets.find((a) => a.id === clip.assetId && a.type === 'audio');
        if (!asset || !dir) continue;
        live.add(clip.id);
        const src = assetUrl(dir, asset);
        let v = voices.get(clip.id);
        if (!v || v.src !== src) {
          v?.el.pause();
          const el = new Audio(src);
          el.preload = 'auto';
          v = { el, src };
          voices.set(clip.id, v);
        }
        const len = clipLength(p, clip);
        const local = s.time - clip.start;
        const gain = clipGain(clip, local, len, ducking ? { spans, ducking, start: clip.start } : undefined);
        if (s.playing && gain > 0 && rate !== null) {
          v.el.playbackRate = rate;
          v.el.volume = Math.min(1, gain); // HTMLAudio caps at 1; the export applies the full gain
          const want = clip.offset + local;
          if (Math.abs(v.el.currentTime - want) > DRIFT) v.el.currentTime = want;
          if (v.el.paused) void v.el.play().catch(() => undefined);
        } else if (!v.el.paused) v.el.pause();
      }
      for (const [id, v] of voices)
        if (!live.has(id)) {
          v.el.pause();
          voices.delete(id);
        }
    };
    const unsubEditor = useEditor.subscribe(sync);
    const unsubPlayer = usePlayer.subscribe(sync); // mudo e velocidade mudam sem o editor mudar
    return () => {
      unsubEditor();
      unsubPlayer();
      for (const v of voices.values()) v.el.pause();
    };
  }, []);
}
