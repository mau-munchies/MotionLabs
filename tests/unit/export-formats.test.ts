import { describe, expect, it } from 'vitest';
import { EXPORT_FORMATS, draftSettings, ffmpegArgs, frameSize, outputFrameCount } from '../../server/formats';

const S = { width: 1080, height: 1920, fps: 30, durationSec: 4, transparent: false };
const mix = { inputs: ['-i', 'a.wav'], filter: '[1:a]anull[a0];[a0]apad[aout]', clips: [], files: ['a.wav'], envelopes: [] };

describe('export formats', () => {
  it('MP4: exactly the command it always was (with and without audio)', () => {
    const bt = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
    const head = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', '1080x1920', '-r', '30', ...bt, '-i', 'pipe:0'];
    const enc = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', ...bt];
    expect(ffmpegArgs('mp4', S, null, 'o.mp4')).toEqual([...head, ...enc, '-movflags', '+faststart', 'o.mp4']);
    expect(ffmpegArgs('mp4', S, mix, 'o.mp4')).toEqual([
      ...head, '-i', 'a.wav', '-filter_complex', mix.filter, ...enc,
      '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-t', '4', '-movflags', '+faststart', 'o.mp4',
    ]);
  });

  it('alpha formats read RGBA and keep the alpha plane', () => {
    const webm = ffmpegArgs('webm-alpha', S, mix, 'o.webm');
    expect(webm.join(' ')).toContain('-pix_fmt rgba -s 1080x1920');
    expect(webm.join(' ')).toContain('-c:v libvpx-vp9 -pix_fmt yuva420p');
    expect(webm.join(' ')).toContain('-auto-alt-ref 0');
    expect(webm.join(' ')).toContain('-c:a libopus');
    const mov = ffmpegArgs('mov-alpha', S, mix, 'o.mov').join(' ');
    expect(mov).toContain('-c:v prores_ks -profile:v 4 -pix_fmt yuva444p10le');
    expect(mov).toContain('-c:a pcm_s16le');
  });

  it('png keeps alpha only when asked; gif scales down with one palette and no audio', () => {
    expect(ffmpegArgs('png', S, mix, 'f_%05d.png')).toContain('rgb24');
    expect(ffmpegArgs('png', { ...S, transparent: true }, mix, 'f_%05d.png')).toContain('rgba');
    expect(ffmpegArgs('png', S, mix, 'x').join(' ')).not.toContain('a.wav');
    const gif = ffmpegArgs('gif', S, mix, 'o.gif').join(' ');
    expect(gif).toContain('fps=15,scale=480:-2');
    expect(gif).toContain('palettegen=stats_mode=diff');
    expect(gif).not.toContain('a.wav');
    expect(ffmpegArgs('gif', { ...S, gif: { fps: 60, width: 5000 } }, null, 'o.gif').join(' ')).toContain('fps=30,scale=1080:-2'); // never above the source
    expect(outputFrameCount('gif', S)).toBe(60);
    expect(outputFrameCount('png', S)).toBe(120);
  });

  it('frame sizes per pixel format', () => {
    expect(frameSize('mp4', 4, 2)).toBe(12);
    expect(frameSize('gif', 4, 2)).toBe(12);
    for (const f of ['webm-alpha', 'mov-alpha', 'png'] as const) expect(frameSize(f, 4, 2)).toBe(32);
    expect(EXPORT_FORMATS).toHaveLength(5);
  });
});

describe('QA P3-69: the render summary reports the file, not the project', async () => {
  const { outputVideo } = await import('../../server/formats');
  it('a GIF: its own width (height even, as ffmpeg scale=w:-2) and its own frame rate', () => {
    expect(outputVideo('gif', { width: 1080, height: 1920, fps: 30, durationSec: 7 })).toEqual({ width: 480, height: 854, fps: 15, frames: 105 });
    expect(outputVideo('gif', { width: 1080, height: 1920, fps: 30, durationSec: 7, gif: { fps: 10, width: 320 } })).toEqual({ width: 320, height: 568, fps: 10, frames: 70 });
    expect(outputVideo('mp4', { width: 1080, height: 1920, fps: 30, durationSec: 7 })).toEqual({ width: 1080, height: 1920, fps: 30, frames: 210 });
  });
});

describe('draft: rascunho', () => {
  it('metade da resolução (par), metade do fps (mín. 12), crf 28', () => {
    expect(draftSettings({ width: 1920, height: 1080, fps: 30 })).toEqual({ width: 960, height: 540, fps: 15, scale: 0.5 });
    expect(draftSettings({ width: 1080, height: 1350, fps: 24 })).toEqual({ width: 540, height: 676, fps: 12, scale: 0.5 });
    const a = ffmpegArgs('mp4', { width: 960, height: 540, fps: 15, durationSec: 1, transparent: false, draft: true }, null, 'o.mp4');
    expect(a.join(' ')).toContain('-crf 28 -preset veryfast');
    expect(a.join(' ')).not.toContain('-crf 16');
  });
  it('o fps do rascunho nunca passa do fps do projeto', () => {
    expect(draftSettings({ width: 100, height: 100, fps: 8 }).fps).toBe(8);
    expect(draftSettings({ width: 100, height: 100, fps: 60 }).fps).toBe(30);
    expect(draftSettings({ width: 100, height: 100, fps: 12 }).fps).toBe(12);
  });
  it('sem draft o comando do mp4 é o mesmo de sempre', () => {
    const plain = ffmpegArgs('mp4', S, null, 'o.mp4');
    expect(ffmpegArgs('mp4', { ...S, draft: false }, null, 'o.mp4')).toEqual(plain);
    expect(plain.join(' ')).toContain('-crf 16 -preset medium');
  });
});
