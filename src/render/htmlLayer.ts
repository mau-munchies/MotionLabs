/**
 * The `html` layer (plano v1.1, item 5): HTML/CSS rasterized by the browser through an SVG <foreignObject> image.
 * Deterministic: the markup is a pure function of (props, vars) — no scripts, CSS animations/transitions off, fonts
 * and images embedded as data URLs (an SVG image cannot load anything). Raster is async like video frames: the
 * registry counts a miss and renderLoaded re-renders once it is decoded, so the exported pixels only depend on
 * (project, time).
 */
import type { HtmlProps, Project } from '../model/schema';
import type { AssetRegistry } from './assets';

const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent}';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** identity of the raster: everything that changes the pixels (k = raster scale) */
export function htmlKey(layerId: string, p: HtmlProps, k: number): string {
  return `${layerId}|${k}|${p.width}x${p.height}|${p.html}|${p.css}|${JSON.stringify(p.vars)}`;
}

/** `{{name}}` → the var (escaped); `{{asset:id}}` → data URL (resolved by `asset`) */
async function substitute(text: string, vars: HtmlProps['vars'], asset: (id: string) => Promise<string>, escape: boolean): Promise<string> {
  const ids = [...text.matchAll(/\{\{\s*asset:([\w-]+)\s*\}\}/g)].map((m) => m[1]);
  const urls = new Map<string, string>();
  for (const id of new Set(ids)) urls.set(id, await asset(id));
  return text
    .replace(/\{\{\s*asset:([\w-]+)\s*\}\}/g, (_, id) => urls.get(id) ?? '')
    .replace(/\{\{\s*([\w-]+)\s*(?::\s*(\d+)\s*)?(?::\s*([A-Za-z]{2,3}(?:-[A-Za-z]{2})?)\s*)?\}\}/g, (all, name: string, dec?: string, locale?: string) => {
      if (!(name in vars)) return all;
      const v = formatVar(vars[name], dec === undefined ? undefined : Number(dec), locale);
      return escape ? esc(v) : v;
    });
}

/**
 * a var as text: numbers with `decimals` places, or by default at most 2 (no trailing zeros); strings as they are.
 * With a `locale` ("pt-BR" in `{{price:2:pt-BR}}`) the number uses that language's separators (10,55 · 4.820).
 */
export function formatVar(v: number | string, decimals?: number, locale?: string): string {
  if (typeof v !== 'number') return v;
  if (locale) {
    try {
      return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals ?? 0, maximumFractionDigits: decimals ?? 2 }).format(v);
    } catch {
      /* unknown locale: plain formatting below */
    }
  }
  if (decimals !== undefined) return v.toFixed(Math.min(decimals, 10));
  return String(Math.round(v * 100) / 100);
}

/** the SVG (as a data URL) of the layer at raster scale k */
export async function htmlSvg(p: HtmlProps, k: number, project: Project, registry: AssetRegistry): Promise<string> {
  const asset = (id: string) => registry.assetDataUrl(project, id);
  const html = await substitute(p.html, p.vars, asset, true);
  const css = await substitute(p.css, p.vars, asset, false);
  const fonts = await registry.fontFacesFor(project, `${p.html}\n${p.css}`);
  const varCss = Object.entries(p.vars).map(([n, v]) => `--${n}:${typeof v === 'number' ? String(v) : v};`).join('');
  // XHTML: parse as HTML, serialize as XML (foreignObject content must be well-formed)
  const doc = new DOMParser().parseFromString(`<div class="ml-html">${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  root.setAttribute('style', `width:${p.width}px;height:${p.height}px;overflow:hidden;position:relative;${varCss}`);
  const style = doc.createElement('style');
  style.textContent = `${fonts}\n${FREEZE}\n.ml-html{box-sizing:border-box}\n${css}`;
  root.insertBefore(style, root.firstChild);
  const xhtml = new XMLSerializer().serializeToString(root);
  const W = Math.ceil(p.width * k), H = Math.ceil(p.height * k);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${p.width} ${p.height}"><foreignObject x="0" y="0" width="${p.width}" height="${p.height}">${xhtml}</foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
