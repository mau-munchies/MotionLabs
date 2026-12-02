import { memo, useEffect, useState } from 'react';
import type { AudioClip } from '../model/schema';
import { useEditor } from '../state/store';
import { peakSlice } from './timelineMath';
import { loadWaveform, waveformUrl, type WaveformData } from './waveformClient';

/** the drawing is laid out for widths in steps of this many px, so zooming does not redraw it on every pixel */
const WIDTH_STEP = 32;
/** inner height of the bar (px), as the SVG viewBox */
const H = 20;

/**
 * Waveform behind the name of a soundtrack bar: one mirrored vertical bar per 2 px column, from the peaks of the part
 * of the file the clip plays (`offset`, `length` seconds). Nothing is drawn until the peaks arrive, or when they fail.
 */
export const Waveform = memo(function Waveform({ clip, length, width }: { clip: AudioClip; length: number; width: number }) {
  const workDir = useEditor((s) => s.workDir);
  const assetId = clip.assetId;
  const asset = useEditor((s) => s.project.assets.find((a) => a.id === assetId));
  const hash = asset?.hash;
  const offset = clip.offset;
  const w = Math.max(WIDTH_STEP, Math.round(width / WIDTH_STEP) * WIDTH_STEP);
  const [data, setData] = useState<WaveformData | null>(null);

  useEffect(() => {
    if (!asset || !workDir) return;
    let live = true;
    void loadWaveform(waveformUrl(workDir, asset)).then((d) => live && setData(d));
    return () => {
      live = false;
    };
    // `asset` is only read through the primitives below (its URL parts are id and hash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workDir, assetId, hash]);

  if (!data) return null;
  const columns = Math.max(1, Math.floor(w / 2));
  const cols = peakSlice(data.peaks, data.duration, offset, length, columns);
  return (
    <svg className="waveform" data-testid="waveform" data-points={columns} viewBox={`0 0 ${columns * 2} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {cols.map((p, i) => {
        if (p <= 0) return null;
        const h = Math.max(1, p * H);
        return <rect key={i} x={i * 2} y={(H - h) / 2} width={1.2} height={h} />;
      })}
    </svg>
  );
});
