/**
 * Export formats: what the render page sends (yuv420p or RGBA), and the ffmpeg command for each output.
 * Pure (no I/O) so the commands are unit-tested; the MP4 command must stay exactly what it always was.
 */
import { audioOutputArgs, type AudioMix } from '../src/audio/mix';

export const EXPORT_FORMATS = ['mp4', 'webm-alpha', 'mov-alpha', 'png', 'gif'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface FormatInfo {
  label: string;
  /** file extension of the output ('.zip' for the PNG sequence; a folder when the path has no .zip) */
  ext: string;
  /** what each frame carries from the render page: planar yuv420p (opaque) or RGBA (alpha or lossless) */
  pixels: 'yuv' | 'rgba';
  /** transparency: always (the background is not painted), optional (png: --transparent) or never */
  alpha: 'always' | 'optional' | 'never';
  /** the soundtrack goes into this format */
  audio: boolean;
}

export const FORMAT_INFO: Record<ExportFormat, FormatInfo> = {
  mp4: { label: 'MP4 (H.264)', ext: '.mp4', pixels: 'yuv', alpha: 'never', audio: true },
  'webm-alpha': { label: 'WebM VP9 com transparência', ext: '.webm', pixels: 'rgba', alpha: 'always', audio: true },
  'mov-alpha': { label: 'MOV ProRes 4444 com transparência', ext: '.mov', pixels: 'rgba', alpha: 'always', audio: true },
  png: { label: 'Sequência PNG (zip)', ext: '.zip', pixels: 'rgba', alpha: 'optional', audio: false },
  gif: { label: 'GIF otimizado', ext: '.gif', pixels: 'yuv', alpha: 'never', audio: false },
};

/** GIF defaults: light enough for social posts and chats (15 fps, 480 px wide). */
export const GIF_DEFAULTS = { fps: 15, width: 480 };

export function isExportFormat(f: unknown): f is ExportFormat {
  return typeof f === 'string' && (EXPORT_FORMATS as readonly string[]).includes(f);
}

export interface EncodeSettings {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  /** png only: keep the alpha channel (the other formats decide by themselves) */
  transparent: boolean;
  gif?: { fps?: number; width?: number };
  /** mp4 only: the draft preset (faster, smaller encode: crf 28, veryfast) */
  draft?: boolean;
}

/** The draft preset: half the resolution (even sides), half the fps (at least 12, never more than the project's). */
export function draftSettings(s: { width: number; height: number; fps: number }): { width: number; height: number; fps: number; scale: number } {
  const width = 2 * Math.round(s.width / 4);
  const scale = width / s.width;
  const height = 2 * Math.round((s.height * scale) / 2);
  return { width, height, fps: Math.min(s.fps, Math.max(12, Math.round(s.fps / 2))), scale };
}

const BT709_TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

/** Bytes of one frame message body (after the 4-byte index). */
export function frameSize(format: ExportFormat, width: number, height: number): number {
  return FORMAT_INFO[format].pixels === 'rgba' ? width * height * 4 : width * height * 1.5;
}

/**
 * ffmpeg arguments for a format. Input 0 is the raw frame pipe; `mix` adds the soundtrack inputs (formats without
 * audio ignore it); `out` is the file (or, for png, the frame pattern inside the folder being written).
 */
export function ffmpegArgs(format: ExportFormat, s: EncodeSettings, mix: AudioMix | null, out: string): string[] {
  const { width, height, fps, durationSec } = s;
  const info = FORMAT_INFO[format];
  const input =
    info.pixels === 'yuv'
      ? // frames arrive already converted to yuv420p (BT.709, limited range) by the render page
        ['-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${width}x${height}`, '-r', String(fps), ...BT709_TAGS, '-i', 'pipe:0']
      : ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0'];
  const audioIn = info.audio && mix ? [...mix.inputs, '-filter_complex', mix.filter] : [];
  const audioOut = (codec: 'aac' | 'opus' | 'pcm') => (info.audio && mix ? audioOutputArgs(durationSec, codec) : []);
  // RGBA → YUV with the BT.709 matrix the file is tagged with (ffmpeg's default would be BT.601)
  const toYuv = (pix: string) => ['-vf', `scale=out_color_matrix=bt709:out_range=tv,format=${pix}`];
  switch (format) {
    case 'mp4':
      return [
        '-y', '-loglevel', 'error', ...input, ...audioIn,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(s.draft ? ['-crf', '28', '-preset', 'veryfast'] : ['-crf', '16', '-preset', 'medium']), ...BT709_TAGS,
        ...audioOut('aac'), '-movflags', '+faststart', out,
      ];
    case 'webm-alpha':
      return [
        '-y', '-loglevel', 'error', ...input, ...audioIn,
        // VP9 with an alpha plane: alt-ref frames must be off for alpha; crf with b:v 0 = constant quality
        ...toYuv('yuva420p'), '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '24', '-b:v', '0', '-auto-alt-ref', '0',
        '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', ...BT709_TAGS,
        ...audioOut('opus'), out,
      ];
    case 'mov-alpha':
      return [
        '-y', '-loglevel', 'error', ...input, ...audioIn,
        // ProRes 4444 (profile 4) keeps a 16-bit alpha channel — what NLEs expect for overlays
        ...toYuv('yuva444p10le'), '-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0',
        ...BT709_TAGS, ...audioOut('pcm'), out,
      ];
    case 'png':
      return ['-y', '-loglevel', 'error', ...input, '-pix_fmt', s.transparent ? 'rgba' : 'rgb24', '-start_number', '0', out];
    case 'gif': {
      const gfps = gifFps(s);
      const gw = gifWidth(s);
      // one palette for the whole clip (stats on the changing pixels), ordered dither: small and without banding
      const vf = `fps=${gfps},scale=${gw}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
      return ['-y', '-loglevel', 'error', ...input, '-vf', vf, '-loop', '0', out];
    }
  }
}

const gifFps = (s: Pick<EncodeSettings, 'fps' | 'gif'>) => Math.max(1, Math.min(s.fps, s.gif?.fps ?? GIF_DEFAULTS.fps));
const gifWidth = (s: Pick<EncodeSettings, 'width' | 'gif'>) => Math.max(16, Math.min(s.width, Math.round(s.gif?.width ?? GIF_DEFAULTS.width)));

/** Frames of the final file (GIF has its own frame rate). */
export function outputFrameCount(format: ExportFormat, s: Pick<EncodeSettings, 'fps' | 'durationSec' | 'gif'>): number {
  const fps = format === 'gif' ? gifFps(s) : s.fps;
  return Math.max(1, Math.round(s.durationSec * fps));
}

/** Size, frame rate and frame count of the final file: a GIF is scaled to its own width (height even, `scale=w:-2`). */
export function outputVideo(format: ExportFormat, s: Pick<EncodeSettings, 'width' | 'height' | 'fps' | 'durationSec' | 'gif'>): { width: number; height: number; fps: number; frames: number } {
  if (format !== 'gif') return { width: s.width, height: s.height, fps: s.fps, frames: outputFrameCount(format, s) };
  const width = gifWidth(s);
  const height = Math.max(2, Math.round((s.height * width) / s.width / 2) * 2);
  return { width, height, fps: gifFps(s), frames: outputFrameCount(format, s) };
}

const BYTES_PER_PIXEL: Record<ExportFormat, number> = { mp4: 0.12, 'webm-alpha': 0.15, 'mov-alpha': 1.2, png: 3, gif: 0.3 };

/** Rough size of the output, to check the disk before rendering (png: the folder and the zip coexist; draft mp4 is lighter). */
export function estimateRenderBytes(
  format: ExportFormat,
  s: Pick<EncodeSettings, 'width' | 'height' | 'fps' | 'durationSec' | 'gif'> & { draft?: boolean },
): number {
  const o = outputVideo(format, s);
  const bpp = format === 'mp4' && s.draft ? 0.04 : BYTES_PER_PIXEL[format];
  return Math.round(o.width * o.height * o.frames * bpp);
}
