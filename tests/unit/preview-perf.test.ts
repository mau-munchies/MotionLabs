import { describe, expect, it } from 'vitest';
import { previewScale, reportRenderTime, setPreviewQuality } from '../../src/editor/previewPerf';

describe('editor preview quality (never the export)', () => {
  it('stopped: always full resolution, whatever the quality', () => {
    for (const q of ['auto', 'draft', 'full'] as const) {
      setPreviewQuality(q);
      expect(previewScale(false)).toBe(1);
    }
  });

  it('draft halves the resolution while playing/scrubbing; full never reduces', () => {
    setPreviewQuality('draft');
    expect(previewScale(true)).toBe(0.5);
    setPreviewQuality('full');
    for (let i = 0; i < 10; i++) reportRenderTime(200, 33);
    expect(previewScale(true)).toBe(1);
  });

  it('auto steps down after slow frames and back up after many fast ones (hysteresis)', () => {
    setPreviewQuality('auto');
    const budget = 1000 / 30;
    for (let i = 0; i < 40; i++) reportRenderTime(1, budget); // settle at full
    expect(previewScale(true)).toBe(1);
    reportRenderTime(40, budget);
    expect(previewScale(true)).toBe(1); // one slow frame is not enough
    reportRenderTime(40, budget);
    expect(previewScale(true)).toBe(0.5);
    reportRenderTime(40, budget);
    reportRenderTime(40, budget);
    expect(previewScale(true)).toBe(0.35);
    for (let i = 0; i < 29; i++) reportRenderTime(5, budget);
    expect(previewScale(true)).toBe(0.35);
    reportRenderTime(5, budget);
    expect(previewScale(true)).toBe(0.5);
    // in between (neither slow nor clearly fast) nothing changes
    for (let i = 0; i < 50; i++) reportRenderTime(20, budget);
    expect(previewScale(true)).toBe(0.5);
  });
});
