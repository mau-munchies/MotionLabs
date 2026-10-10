import type { Asset, Project } from '../model/schema';
import { bundledFamiliesIn, fontFace } from './bundledFonts';
import { cleanFontFamily } from '../model/project';
import { resolveVariables } from '../model/variables';
import { parseCube, type Lut3D } from '../model/lut';
import { loadModel, modelDepsKey, type LoadedModel } from './modelAssets';

export type ImageEntry = { status: 'loading' | 'ok' | 'missing'; img: HTMLImageElement; key: string };

export function assetUrl(dir: string, asset: Asset): string {
  return `/api/file?dir=${encodeURIComponent(dir)}&rel=${encodeURIComponent(asset.relativePath)}&h=${asset.hash}`;
}

/** One frame of a video asset's frame cache (the server extracts it; the asset is named by id, never by path). */
export function videoFrameUrl(dir: string, asset: Asset, index: number): string {
  return `/api/video-frame?dir=${encodeURIComponent(dir)}&asset=${encodeURIComponent(asset.id)}&i=${index}&h=${asset.hash}`;
}

/** Decoded video frames kept at once (a 1080p frame is ~8 MB decoded); frames used by the current render are never evicted. */
const VIDEO_FRAME_CACHE = 48;

export type VideoFrame = { img: HTMLImageElement | null; status: 'ok' | 'loading' | 'missing' };

/**
 * Loaded images and fonts for the current project. renderFrame reads from it; it never
 * triggers loading itself, so the drawn output only depends on (project, time).
 */
export class AssetRegistry {
  images = new Map<string, ImageEntry>();
  fonts = new Map<string, { key: string; status: 'loading' | 'ok' | 'missing' }>();
  /** parsed `.cube` LUTs (settings.grade / lut effect) */
  luts = new Map<string, { key: string; status: 'loading' | 'ok' | 'missing'; lut: Lut3D | null; error?: string }>();
  /** parsed 3D models (model layers): mesh + decoded textures */
  models = new Map<string, { key: string; status: 'loading' | 'ok' | 'missing'; data: LoadedModel | null; error?: string }>();
  version = 0;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private bump() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  getLut(assetId: string): Lut3D | null {
    const e = this.luts.get(assetId);
    return e?.status === 'ok' ? e.lut : null;
  }

  /** a loaded model, or null while loading / when it failed */
  getModel(assetId: string): LoadedModel | null {
    const e = this.models.get(assetId);
    return e?.status === 'ok' ? e.data : null;
  }

  /** a model for drawing: while it is not loaded a miss is counted (renderLoaded renders again once it is) */
  model(assetId: string): { status: 'loading' | 'ok' | 'missing'; data: LoadedModel | null; error?: string } {
    const e = this.models.get(assetId);
    if (e && e.status !== 'loading') return e;
    this.misses++;
    const p = this.modelLoads.get(assetId);
    if (p && !this.inflight.has(`m|${assetId}`)) this.inflight.set(`m|${assetId}`, p.finally(() => this.inflight.delete(`m|${assetId}`)));
    return e ?? { status: 'loading', data: null };
  }
  private modelLoads = new Map<string, Promise<void>>();

  getImage(assetId: string): ImageEntry | undefined {
    return this.images.get(assetId);
  }

  // ---------- html layers (rasterized by the browser, async like video frames) ----------
  /** html raster key → decoded image (LRU) */
  private html = new Map<string, ImageEntry>();
  /** last raster drawn per layer: shown while the next one decodes (editor preview) */
  private htmlLast = new Map<string, HTMLImageElement>();
  private dataUrls = new Map<string, Promise<string>>();

  /**
   * The raster of an html layer. When it is not decoded yet: counts a miss (renderLoaded re-renders), starts it and
   * returns the layer's previous raster meanwhile.
   */
  htmlImage(layerId: string, key: string, build: () => Promise<string>): HTMLImageElement | null {
    const e = this.html.get(key);
    if (e?.status === 'ok') {
      this.html.delete(key);
      this.html.set(key, e);
      this.used.add(`h|${key}`);
      this.htmlLast.set(layerId, e.img);
      return e.img;
    }
    if (e?.status === 'missing') return null;
    this.misses++;
    const fkey = `h|${key}`;
    if (!this.inflight.has(fkey)) {
      const p = build()
        .then(async (url) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          this.html.set(key, { status: 'ok', img, key });
        })
        .catch((err) => {
          console.error(`camada html ${layerId}: ${(err as Error).message ?? err}`);
          this.html.set(key, { status: 'missing', img: new Image(), key });
        })
        .finally(() => {
          this.inflight.delete(fkey);
          // keep the 64 most recent rasters (and every one drawn in the current pass)
          for (const k of this.html.keys()) {
            if (this.html.size <= 64) break;
            if (!this.used.has(`h|${k}`)) this.html.delete(k);
          }
          this.bump();
        });
      this.inflight.set(fkey, p);
    }
    return this.htmlLast.get(layerId) ?? null;
  }

  private dataUrl(url: string): Promise<string> {
    let p = this.dataUrls.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`${r.status} ${url}`);
          return r.blob();
        })
        .then((b) => new Promise<string>((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result));
          fr.onerror = () => rej(fr.error);
          fr.readAsDataURL(b);
        }));
      this.dataUrls.set(url, p);
    }
    return p;
  }

  /** an asset's bytes as a data URL (images inside html layers) */
  assetDataUrl(project: Project, id: string): Promise<string> {
    const a = project.assets.find((x) => x.id === id);
    if (!a || !this.dir) return Promise.resolve('');
    return this.dataUrl(assetUrl(this.dir, a)).catch(() => '');
  }

  /**
   * @font-face rules with embedded data for an html layer: every font asset of the project, plus the bundled faces
   * (the page's own @font-face rules) whose family is named in `text`. With `used` (what the layer's text really
   * draws: family, weight, style, characters), only the faces the browser would pick for it go in — the matched weight
   * and style, and of a family split by unicode-range (latin, latin-ext, cyrillic…) only the subsets covering its
   * characters (a ~1 MB SVG per raster became ~30 KB). Every face is also loaded once in the page first: an SVG image's
   * decode() does not wait for its own embedded fonts the first time, and a character the font lacks (an emoji "⚡")
   * made the text come out blank (QA v1.1 R-11); with the face already decoded in the page the image draws it at once.
   */
  async fontFacesFor(project: Project, text: string, used?: UsedText[] | null): Promise<string> {
    const out: string[] = [];
    if (this.dir) {
      for (const a of project.assets) {
        if (a.type !== 'font') continue;
        const data = await this.dataUrl(assetUrl(this.dir, a)).catch(() => '');
        if (!data) continue;
        const fam = (a.fontFamily ?? a.id).replace(/"/g, '');
        await this.preloadFace(`a|${a.id}|${a.relativePath}|${a.hash}`, fam, String(a.fontWeight ?? 400), 'normal', '', data);
        out.push(`@font-face{font-family:"${fam}";font-weight:${a.fontWeight ?? 400};src:url(${data})}`);
      }
    }
    if (typeof document !== 'undefined') {
      const faces: { r: CSSFontFaceRule; base: string; fam: string; weight: [number, number]; italic: boolean; range: string }[] = [];
      for (const sheet of [...document.styleSheets]) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const r of [...rules]) {
          if (!(r instanceof CSSFontFaceRule)) continue;
          const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
          if (!fam || !text.includes(fam)) continue;
          const w = (r.style.getPropertyValue('font-weight') || '400').split(/\s+/).map((x) => (x === 'bold' ? 700 : x === 'normal' ? 400 : Number(x) || 400));
          faces.push({ r, base: sheet.href ?? location.href, fam, weight: [w[0], w[1] ?? w[0]], italic: /italic|oblique/.test(r.style.getPropertyValue('font-style')), range: r.style.getPropertyValue('unicode-range') });
        }
      }
      const wanted = (f: (typeof faces)[number]) => {
        if (!used) return true;
        return used.some((u) => {
          if (!familyList(u.family).includes(f.fam.toLowerCase())) return false;
          const same = faces.filter((g) => g.fam === f.fam);
          // italic asked and the family has italics → italic faces; otherwise the upright ones (synthesized slant)
          const italic = u.italic && same.some((g) => g.italic);
          if (f.italic !== italic) return false;
          const pick = matchWeight(u.weight, same.filter((g) => g.italic === italic).map((g) => g.weight));
          if (!pick || pick[0] !== f.weight[0] || pick[1] !== f.weight[1]) return false;
          return !f.range || Array.from(u.chars).some((c) => inUnicodeRange(f.range, c.codePointAt(0)!));
        });
      };
      for (const f of faces) {
        if (!wanted(f)) continue;
        const m = /url\(["']?([^"')]+)["']?\)/.exec(f.r.style.getPropertyValue('src'));
        if (!m) continue;
        const url = new URL(m[1], f.base).href;
        const data = await this.dataUrl(url).catch(() => '');
        if (!data) continue;
        const st = f.r.style;
        await this.preloadFace(url, f.fam, st.getPropertyValue('font-weight') || '400', st.getPropertyValue('font-style') || 'normal', f.range, data);
        out.push(`@font-face{font-family:"${f.fam}";font-weight:${st.getPropertyValue('font-weight') || 400};font-style:${st.getPropertyValue('font-style') || 'normal'};${
          f.range ? `unicode-range:${f.range};` : ''}src:url(${data})}`);
      }
    }
    return out.join('\n');
  }

  private faceLoads = new Map<string, Promise<void>>();
  /** loads a font face (data URL) in the page once, so an SVG image embedding it draws with it from its first decode */
  private preloadFace(key: string, family: string, weight: string, style: string, range: string, data: string): Promise<void> {
    if (typeof FontFace === 'undefined') return Promise.resolve();
    let p = this.faceLoads.get(key);
    if (!p) {
      p = new FontFace(family, `url(${data})`, { weight, style, ...(range ? { unicodeRange: range } : {}) }).load().then(() => undefined, () => undefined);
      this.faceLoads.set(key, p);
    }
    return p;
  }

  // ---------- video frames (loaded on demand) ----------
  /** "<assetId>|<frame>" → decoded frame; Map order = least recently used first */
  frames = new Map<string, ImageEntry>();
  private dir: string | null = null;
  private inflight = new Map<string, Promise<void>>();
  /** frames drawn / missed since beginPass() */
  private used = new Set<string>();
  private misses = 0;

  /** Starts a render pass (see renderLoaded): counts misses and protects the frames it draws from eviction. */
  beginPass() {
    this.used.clear();
    this.misses = 0;
  }

  passMisses(): number {
    return this.misses;
  }

  /** Resolves when every requested frame has loaded (or failed). */
  async idle(): Promise<void> {
    while (this.inflight.size) await Promise.all([...this.inflight.values()]);
  }

  /**
   * Frame `index` of a video asset. When it is not decoded yet, its loading starts and the nearest decoded frame of
   * the same clip is returned meanwhile (editor preview); renderLoaded re-renders until nothing is missing, so the
   * exported pixels only depend on (project, time).
   */
  videoFrame(asset: Asset, index: number): VideoFrame {
    const key = `${asset.id}|${index}`;
    const e = this.frames.get(key);
    if (e?.status === 'ok') {
      this.frames.delete(key);
      this.frames.set(key, e);
      this.used.add(key);
      return { img: e.img, status: 'ok' };
    }
    if (e?.status === 'missing') return { img: null, status: 'missing' };
    this.misses++;
    this.used.add(key);
    this.requestFrame(asset, index, key);
    return { img: this.nearestFrame(asset.id, index), status: 'loading' };
  }

  private nearestFrame(assetId: string, index: number): HTMLImageElement | null {
    let best: HTMLImageElement | null = null;
    let dist = Infinity;
    for (const [key, e] of this.frames) {
      if (e.status !== 'ok' || !key.startsWith(`${assetId}|`)) continue;
      const d = Math.abs(Number(key.slice(assetId.length + 1)) - index);
      if (d < dist) [best, dist] = [e.img, d];
    }
    return best;
  }

  private requestFrame(asset: Asset, index: number, key: string) {
    if (!this.dir || this.inflight.has(key) || this.frames.has(key)) return;
    const img = new Image();
    const entry: ImageEntry = { status: 'loading', img, key };
    this.frames.set(key, entry);
    img.src = videoFrameUrl(this.dir, asset, index);
    const done = img.decode().then(
      () => {
        entry.status = 'ok';
      },
      () => {
        entry.status = 'missing';
      },
    ).then(() => {
      this.inflight.delete(key);
      this.evictFrames();
      this.bump();
    });
    this.inflight.set(key, done);
  }

  private evictFrames() {
    for (const [key, e] of this.frames) {
      if (this.frames.size <= VIDEO_FRAME_CACHE) break;
      if (e.status === 'loading' || this.used.has(key)) continue;
      this.frames.delete(key);
    }
  }

  isMissing(assetId: string): boolean {
    return this.images.get(assetId)?.status === 'missing' || this.fonts.get(assetId)?.status === 'missing' || this.luts.get(assetId)?.status === 'missing'
      || this.models.get(assetId)?.status === 'missing';
  }

  /** Starts loading anything new or changed; resolves when everything settled. */
  sync(project: Project, dir: string | null): Promise<void> {
    const pending: Promise<unknown>[] = [];
    if (dir !== this.dir) this.frames.clear();
    this.dir = dir;
    for (const asset of project.assets) {
      if (!dir) continue;
      const key = `${dir}|${asset.relativePath}|${asset.hash}`;
      if (asset.type === 'audio') continue; // played by the editor / muxed on export, never drawn
      if (asset.type === 'video') continue; // frames load on demand (videoFrame)
      if (asset.type === 'material') continue; // read by the models that use it
      if (asset.type === 'model') {
        const mkey = `${key}|${modelDepsKey(project, asset)}`;
        const cur = this.models.get(asset.id);
        if (cur?.key === mkey) {
          if (cur.status === 'loading' && this.modelLoads.has(asset.id)) pending.push(this.modelLoads.get(asset.id)!);
          continue;
        }
        const entry = { key: mkey, status: 'loading' as 'loading' | 'ok' | 'missing', data: null as LoadedModel | null, error: undefined as string | undefined };
        this.models.set(asset.id, entry);
        const fetchBytes = (a: Asset) => fetch(assetUrl(dir, a)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status} (${a.originalName})`)))).then((b) => new Uint8Array(b));
        const load = loadModel(project, asset, fetchBytes)
          .then((data) => {
            for (const w of data.warnings) console.warn(`modelo ${asset.originalName}: ${w}`);
            entry.data = data;
            entry.status = 'ok';
          })
          .catch((e: Error) => {
            entry.status = 'missing';
            entry.error = e.message;
          })
          .then(() => {
            this.modelLoads.delete(asset.id);
            this.bump();
          });
        this.modelLoads.set(asset.id, load);
        pending.push(load);
        continue;
      }
      if (asset.type === 'lut') {
        const cur = this.luts.get(asset.id);
        if (cur?.key === key) continue;
        const entry = { key, status: 'loading' as 'loading' | 'ok' | 'missing', lut: null as Lut3D | null, error: undefined as string | undefined };
        this.luts.set(asset.id, entry);
        pending.push(
          fetch(assetUrl(dir, asset))
            .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
            .then((text) => {
              entry.lut = parseCube(text);
              entry.status = 'ok';
            })
            .catch((e: Error) => {
              entry.status = 'missing';
              entry.error = e.message;
            })
            .then(() => this.bump()),
        );
        continue;
      }
      if (asset.type === 'font') {
        const cur = this.fonts.get(asset.id);
        if (cur?.key === key) continue;
        const entry = { key, status: 'loading' as const };
        this.fonts.set(asset.id, entry);
        const face = new FontFace(asset.fontFamily ?? asset.id, `url("${assetUrl(dir, asset)}")`, {
          weight: String(asset.fontWeight ?? 400),
        });
        pending.push(
          face.load().then(
            (f) => {
              document.fonts.add(f);
              this.fonts.set(asset.id, { key, status: 'ok' });
              this.bump();
            },
            () => {
              this.fonts.set(asset.id, { key, status: 'missing' });
              this.bump();
            },
          ),
        );
        continue;
      }
      const cur = this.images.get(asset.id);
      if (cur?.key === key) {
        if (cur.status === 'loading') pending.push(cur.img.decode().catch(() => undefined));
        continue;
      }
      const img = new Image();
      const entry: ImageEntry = { status: 'loading', img, key };
      this.images.set(asset.id, entry);
      img.src = assetUrl(dir, asset);
      pending.push(
        img.decode().then(
          () => {
            if (this.images.get(asset.id) === entry) entry.status = 'ok';
            this.bump();
          },
          () => {
            if (this.images.get(asset.id) === entry) entry.status = 'missing';
            this.bump();
          },
        ),
      );
    }
    // drop removed assets
    const ids = new Set(project.assets.map((a) => a.id));
    for (const id of [...this.images.keys()]) if (!ids.has(id)) this.images.delete(id);
    for (const id of [...this.luts.keys()]) if (!ids.has(id)) this.luts.delete(id);
    for (const id of [...this.models.keys()]) if (!ids.has(id)) this.models.delete(id);
    const hashes = new Map(project.assets.map((a) => [a.id, a.hash]));
    for (const key of [...this.frames.keys()]) {
      const id = key.slice(0, key.lastIndexOf('|'));
      if (!hashes.has(id) || !this.frames.get(key)!.img.src.includes(`h=${hashes.get(id)}`)) this.frames.delete(key);
    }
    return Promise.all(pending).then(() => undefined);
  }
}

export const assets = new AssetRegistry();

/**
 * Renders until every video frame it needs is decoded: render → load the frames it missed → render again. The last
 * pass draws only frames of the requested times, so the result depends only on (project, time). Used by the export,
 * stills and pixel tests; the editor simply re-renders when the registry bumps.
 */
export async function renderLoaded(registry: AssetRegistry, render: () => void): Promise<void> {
  for (let pass = 0; pass < 6; pass++) {
    registry.beginPass();
    render();
    if (!registry.passMisses()) return;
    await registry.idle();
  }
}

/** what an html layer's text draws: one entry per (font-family list, weight, style), with its characters */
export interface UsedText { family: string; weight: number; italic: boolean; chars: string }

/** "\"Inter\", sans-serif" → ['inter', 'sans-serif'] */
function familyList(css: string): string[] {
  return css.split(',').map((f) => f.replace(/["']/g, '').trim().toLowerCase()).filter(Boolean);
}

/** the face weight (range) the CSS font matching picks for `want` among `avail` (CSS Fonts 4 §5.2) */
export function matchWeight(want: number, avail: [number, number][]): [number, number] | null {
  if (!avail.length) return null;
  const inside = avail.find(([lo, hi]) => want >= lo && want <= hi);
  if (inside) return inside;
  const above = avail.filter(([lo]) => lo > want).sort((a, b) => a[0] - b[0]);
  const below = avail.filter(([, hi]) => hi < want).sort((a, b) => b[1] - a[1]);
  if (want >= 400 && want <= 500) {
    const upTo500 = above.filter(([lo]) => lo <= 500);
    return upTo500[0] ?? below[0] ?? above[0];
  }
  return want < 400 ? below[0] ?? above[0] : above[0] ?? below[0];
}

/** is code point `cp` inside a CSS unicode-range ("U+0000-00FF, U+0131, U+4??") */
export function inUnicodeRange(range: string, cp: number): boolean {
  return range.split(',').some((part) => {
    const m = /U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/i.exec(part.trim());
    if (!m) return false;
    const lo = parseInt(m[1].replace(/\?/g, '0'), 16);
    const hi = parseInt(m[2] ?? m[1].replace(/\?/g, 'f'), 16);
    return cp >= lo && cp <= hi;
  });
}

export function fontFamilyCss(family: string): string {
  const generic = ['serif', 'sans-serif', 'monospace', 'cursive', 'system-ui'];
  // a CSS-style list ('"Anton", sans-serif') that skipped normalizeProject: its first family
  const f = cleanFontFamily(family);
  return generic.includes(f) ? f : `"${f.replace(/"/g, '')}", sans-serif`;
}

export function fontCss(weight: number, size: number, family: string): string {
  // bundled families: a weight they have, or their variable face at the exact weight (fontFace); single-weight display
  // fonts snap (no synthetic bold)
  const face = fontFace(family, weight);
  return `${face.weight} ${size}px ${face.family ? `"${face.family}", ${fontFamilyCss(family)}` : fontFamilyCss(family)}`;
}

/** Waits until every font used by text layers is loaded (or known missing). */
export async function ensureFonts(raw: Project): Promise<void> {
  const project = resolveVariables(raw); // a font can come from a variable
  // every bundled Inter weight: procedurals set ctx.font in code (no text layer tells us which weight they need),
  // and a canvas draw never waits for a face to load
  const specs = new Set<string>([400, 500, 600, 700, 800].map((w) => fontCss(w, 32, 'Inter')));
  for (const list of [...project.scenes.map((sc) => sc.layers), ...(project.comps ?? []).map((c) => c.layers)])
    for (const l of list) if (l.type === 'text') specs.add(fontCss(l.props.fontWeight, 32, l.props.fontFamily));
  // bundled display families mentioned anywhere (procedural/component params set fonts in code): every weight
  for (const f of bundledFamiliesIn(JSON.stringify(project))) {
    for (const w of f.weights) specs.add(fontCss(w, 32, f.family));
    // the variable face too (in-between / animated weights use it)
    if (f.variable) specs.add(`450 32px "${f.variable}"`);
  }
  await Promise.all([...specs].map((s) => document.fonts.load(s).catch(() => [])));
  await document.fonts.ready;
}
