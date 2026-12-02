import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../model/schema';

/**
 * Image assets that animate on their own (the export draws them at whatever moment the browser decodes them), so a
 * layer using one changes all its life and its frames are never reused: SVG with SMIL/CSS animation, WebP with an
 * ANIM chunk, APNG (acTL), animated AVIF/HEIF sequences and GIF. A file that cannot be read counts as animated.
 */
const SVG_LIMIT = 8 * 1024 * 1024;

/** Is this file's content animated? `name` decides the format by extension (falling back to the magic bytes). */
export function isAnimatedImage(name: string, head: Buffer): boolean {
  const ext = path.extname(name).toLowerCase();
  const s = head.toString('latin1');
  if (ext === '.svg' || /^\s*(<\?xml|<svg|<!--)/i.test(s.slice(0, 64))) {
    return /<\s*(animate|animateTransform|animateMotion|set)\b/i.test(s) || /@keyframes|animation\s*:|animation-name\s*:|<\s*script\b/i.test(s);
  }
  if (ext === '.gif' || s.startsWith('GIF8')) return true;
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') {
    const vp8x = s.indexOf('VP8X');
    return s.includes('ANIM') || (vp8x === 12 && head.length > 20 && (head[20] & 0x02) !== 0);
  }
  if (head.length > 8 && head[0] === 0x89 && s.slice(1, 4) === 'PNG') {
    // acTL has to come before the first IDAT
    const idat = s.indexOf('IDAT');
    const actl = s.indexOf('acTL');
    return actl >= 0 && (idat < 0 || actl < idat);
  }
  if (s.slice(4, 8) === 'ftyp') return /avis|msf1|hevs/.test(s.slice(8, 64)); // image sequences: the brands sit in the first bytes
  return false;
}

/** Ids of the project's image/svg assets that animate (read from `dir`); unreadable files count as animated. */
export function animatedAssetIds(project: Project, dir: string): Set<string> {
  const out = new Set<string>();
  for (const a of project.assets) {
    if (a.type !== 'image' && a.type !== 'svg') continue;
    try {
      const file = path.join(dir, a.relativePath);
      const isSvg = a.type === 'svg' || /\.svg$/i.test(a.relativePath);
      const fd = fs.openSync(file, 'r');
      try {
        const size = fs.fstatSync(fd).size;
        // svg: the whole file (the animation can sit anywhere); bitmaps: the header chunks are enough
        const want = isSvg ? size : Math.min(size, 256 * 1024);
        if (isSvg && size > SVG_LIMIT) {
          out.add(a.id);
          continue;
        }
        const buf = Buffer.alloc(want);
        fs.readSync(fd, buf, 0, want, 0);
        if (isAnimatedImage(a.relativePath, buf)) out.add(a.id);
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      out.add(a.id);
    }
  }
  return out;
}
