// v1.5 C9: the fonts a kit ships are registered with the browser once, for good. The load is kept as a promise so a second
// draw while the first load is still running waits for the same load (instead of drawing the fallback and never redrawing).
import type { Brand } from '../styles/types';
import { brandApi } from './brandApi';

export type KitFont = NonNullable<NonNullable<Brand['files']>['fonts']>[number];

/** registers one font file with the browser; rejects when it does not load */
async function loadFontFace(kitId: string, f: KitFont): Promise<void> {
  const face = new FontFace(f.family, `url("${brandApi.fileUrl(kitId, f.file)}")`, { weight: String(f.weight) });
  await face.load();
  document.fonts.add(face);
}

/** a registry that loads each (kit, file, family, weight) once; a font that fails keeps its fallback and is not retried */
export function createKitFontRegistry(load: (kitId: string, f: KitFont) => Promise<void> = loadFontFace) {
  const loads = new Map<string, Promise<void>>();
  return (kit: Brand): Promise<void> => Promise.all((kit.files?.fonts ?? []).map((f) => {
    const key = `${kit.id}/${f.file}/${f.family}/${f.weight}`;
    let p = loads.get(key);
    if (!p) { p = load(kit.id, f).catch(() => undefined); loads.set(key, p); }
    return p;
  })).then(() => undefined);
}

export const registerKitFonts = createKitFontRegistry();
