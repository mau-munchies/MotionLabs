import { memo, useEffect, useMemo, useState } from 'react';
import type { AudioClip } from '../model/schema';
import { useEditor } from '../state/store';
import { peakSlice, waveformColumns } from './timelineMath';
import { loadWaveform, waveformUrl, type WaveformData } from './waveformClient';

/** the drawing is laid out for widths in steps of this many px, so zooming does not redraw it on every pixel */
const WIDTH_STEP = 32;
/** height of the clip (px), the 48 px row − 2·3 inset, as the SVG viewBox: the drawing is laid out in real pixels */
const H = 42;
const stepped = (width: number) => Math.max(WIDTH_STEP, Math.round(width / WIDTH_STEP) * WIDTH_STEP);

/**
 * Waveform behind the name of a soundtrack bar: one mirrored vertical bar per column (2 px, at most one per peak), drawn
 * as a single path, from the peaks of the part of the file the clip plays (`offset`, `length` seconds). Nothing is drawn until the peaks arrive, or when they fail.
 */
export const Waveform = memo(Waveform_, (a, b) => a.clip === b.clip && a.length === b.length && stepped(a.width) === stepped(b.width));

function Waveform_({ clip, length, width }: { clip: AudioClip; length: number; width: number }) {
  const workDir = useEditor((s) => s.workDir);
  const assetId = clip.assetId;
  const asset = useEditor((s) => s.project.assets.find((a) => a.id === assetId));
  const hash = asset?.hash;
  const offset = clip.offset;
  const w = stepped(width);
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

  // the slice and the path only change with the data, the part of the file or the (stepped) number of columns
  const shape = useMemo(() => {
    if (!data) return null;
    const columns = waveformColumns(w, data.peaks.length, data.duration, length);
    const d = peakSlice(data.peaks, data.duration, offset, length, columns)
      .map((p, i) => {
        if (p <= 0) return '';
        const h = Math.max(1, p * H);
        return `M${i * 2} ${Math.round(((H - h) / 2) * 10) / 10}h1.2v${Math.round(h * 10) / 10}h-1.2z`;
      })
      .join('');
    return { columns, d };
  }, [data, w, offset, length]);

  if (!shape) return null;
  return (
    <svg className="waveform" data-testid="waveform" data-points={shape.columns} viewBox={`0 0 ${shape.columns * 2} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={shape.d} />
    </svg>
  );
}
