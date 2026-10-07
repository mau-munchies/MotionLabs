// Lottie files in and out: plain JSON, or dotLottie (.lottie = zip with manifest.json + the animation JSON).
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const isZip = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif' };

/**
 * The animation JSON of a Lottie file (bytes or path): plain JSON, or the first animation of a dotLottie
 * (v1: animations/<id>.json, v2: a/<id>.json). Images stored in the zip are inlined as data URIs.
 */
export function readLottieFile(input: Buffer | string): { json: J; name: string; warnings: string[] } {
  const buf = typeof input === 'string' ? fs.readFileSync(input) : input;
  const warnings: string[] = [];
  if (!isZip(buf)) {
    const json = JSON.parse(buf.toString('utf8').replace(/^﻿/, ''));
    if (!json || typeof json !== 'object' || !Array.isArray(json.layers)) throw new Error('não é uma animação Lottie (falta "layers")');
    return { json, name: String(json.nm ?? 'Lottie'), warnings };
  }
  const zip = new AdmZip(buf);
  const text = (name: string) => zip.getEntry(name)?.getData().toString('utf8');
  const manifest = JSON.parse(text('manifest.json') ?? '{}');
  const anims: J[] = Array.isArray(manifest.animations) ? manifest.animations : [];
  if (anims.length > 1) warnings.push(`o .lottie tem ${anims.length} animações — importada só a primeira (${anims[0].id})`);
  const id = anims[0]?.id;
  const candidates = id ? [`animations/${id}.json`, `a/${id}.json`] : [];
  const entry =
    candidates.map((c) => zip.getEntry(c)).find(Boolean) ??
    zip.getEntries().find((e) => /^(animations|a)\/[^/]+\.json$/.test(e.entryName));
  if (!entry) throw new Error('.lottie sem animação (esperado animations/<id>.json ou a/<id>.json)');
  const json = JSON.parse(entry.getData().toString('utf8'));
  // images kept as files in the zip (u: "/images/" or "/i/") → data URIs, so the animation is self-contained
  for (const a of json.assets ?? []) {
    if (!a || a.layers || a.e === 1 || typeof a.p !== 'string') continue;
    const dir = String(a.u ?? '').replace(/^\/+/, '');
    const file = zip.getEntry(`${dir}${a.p}`) ?? zip.getEntry(`images/${a.p}`) ?? zip.getEntry(`i/${a.p}`);
    if (!file) continue;
    a.p = `data:${MIME[path.extname(a.p).toLowerCase()] ?? 'image/png'};base64,${file.getData().toString('base64')}`;
    a.u = '';
    a.e = 1;
  }
  return { json, name: String(json.nm ?? id ?? 'Lottie'), warnings };
}

/** dotLottie (v1 layout, read by every player) with one animation; images/fonts stay embedded in the JSON. */
export function dotLottieBytes(json: J, id = 'animation'): Buffer {
  const safeId = id.replace(/[^\w-]/g, '_') || 'animation';
  const zip = new AdmZip();
  const manifest = {
    version: '1', generator: 'Motionlabs', revision: 1,
    animations: [{ id: safeId, speed: 1, loop: true, autoplay: true, direction: 1, playMode: 'normal' }],
  };
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)));
  zip.addFile(`animations/${safeId}.json`, Buffer.from(JSON.stringify(json)));
  return zip.toBuffer();
}
