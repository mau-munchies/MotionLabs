/**
 * Video layers: which frame of the clip a layer shows at a given time. Pure — the frames themselves come from the
 * asset registry (frame cache extracted by the server at the clip's native fps).
 */
import type { VideoProps } from '../model/schema';

/**
 * Source time (s) shown at layer time `localT`: a time remap ("props.time" keyframed or driven by an expression)
 * is the absolute source time; otherwise `trimIn + localT × playbackRate`, wrapping inside [trimIn, end) with `loop`.
 * Always inside the clip.
 */
export function videoSourceTime(p: VideoProps, remapped: boolean, localT: number, clipDuration: number): number {
  const end = Math.max(0, clipDuration);
  let t: number;
  if (remapped) t = p.time;
  else {
    const played = Math.max(0, localT) * p.playbackRate;
    const span = end - p.trimIn;
    t = p.loop && span > 0 ? p.trimIn + (played % span) : p.trimIn + played;
  }
  return Math.min(Math.max(0, t), end);
}

/** Frame of the cache shown at source time `t` (frame i covers [i/fps, (i+1)/fps)), clamped to the clip. */
export function videoFrameIndex(t: number, fps: number, frameCount: number): number {
  // the epsilon keeps exact frame times (k/fps computed in floating point) on frame k
  const i = Math.floor(t * fps + 1e-6);
  return Math.min(Math.max(0, i), Math.max(0, frameCount - 1));
}

/** Frames in the cache of a clip of `duration` s at `fps` (what the server extracts). */
export function videoFrameCount(duration: number, fps: number): number {
  return Math.max(1, Math.round(duration * fps));
}
