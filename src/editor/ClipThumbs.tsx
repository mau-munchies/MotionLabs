import { memo, useMemo } from 'react';
import { assetUrl, videoFrameUrl } from '../render/assets';
import type { Layer } from '../model/schema';
import { useEditor } from '../state/store';
import { thumbSlots, videoThumbIndices } from './timelineMath';

/** inner height of a timeline bar (px): the thumbnails fill it */
const THUMB_H = 20;
/** the strip is laid out for widths in steps of this many px, so zooming does not rebuild it on every pixel */
const WIDTH_STEP = 32;

/**
 * Thumbnail strip behind a video or image bar: a video shows frames of its frame cache (the middle of each slice of the
 * clip, as played), an image repeats the file. The URLs are immutable on the server (`h=<hash>` + frame index), so the
 * browser's own cache is the thumbnail cache; the memo only avoids recomputing them while the playhead moves.
 */
export const ClipThumbs = memo(function ClipThumbs({ layer, width }: { layer: Layer; width: number }) {
  const workDir = useEditor((s) => s.workDir);
  const assetId = layer.type === 'video' || layer.type === 'image' ? layer.props.assetId : '';
  const asset = useEditor((s) => s.project.assets.find((a) => a.id === assetId));
  const isVideo = layer.type === 'video';
  const trimIn = layer.type === 'video' ? layer.props.trimIn : 0;
  const rate = layer.type === 'video' ? layer.props.playbackRate : 1;
  const loop = layer.type === 'video' ? layer.props.loop : false;
  const duration = layer.duration;
  const hash = asset?.hash;
  const slotW = Math.max(WIDTH_STEP, Math.ceil(width / WIDTH_STEP) * WIDTH_STEP);

  const strip = useMemo(() => {
    if (!asset || !workDir) return null;
    const aspect = asset.width && asset.height ? asset.width / asset.height : 16 / 9;
    const { count, tileW } = thumbSlots(slotW, THUMB_H, aspect);
    if (!isVideo) return { tileW, urls: Array.from({ length: count }, () => assetUrl(workDir, asset)) };
    if (!asset.duration || !asset.fps) return null;
    const indices = videoThumbIndices({ duration, trimIn, rate, loop, assetDuration: asset.duration, fps: asset.fps }, count);
    return { tileW, urls: indices.map((i) => videoFrameUrl(workDir, asset, i)) };
    // `asset` is only read through the primitives below (its URL parts are id, path and hash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workDir, assetId, hash, isVideo, trimIn, rate, loop, duration, slotW]);

  if (!strip) return null;
  return (
    <div className="clip-thumbs" data-testid="clip-thumbs" data-count={strip.urls.length} aria-hidden="true">
      {strip.urls.map((src, i) => (
        <img key={i} src={src} alt="" decoding="async" draggable={false} style={{ width: strip.tileW }} />
      ))}
    </div>
  );
});
