/**
 * The `html` layer (plano v1.1, item 5): HTML/CSS rasterized by the browser through an SVG <foreignObject> image.
 * Deterministic: the markup is a pure function of (props, vars) — no scripts, CSS animations/transitions off, fonts
 * and images embedded as data URLs (an SVG image cannot load anything). Raster is async like video frames: the
 * registry counts a miss and renderLoaded re-renders once it is decoded, so the exported pixels only depend on
 * (project, time).
 */
import type { HtmlProps, Project } from '../model/schema';
import type { AssetRegistry, UsedText } from './assets';
import { expandIcons } from '../vector/icons';

const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent}';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** identity of the raster: everything that changes the pixels (k = raster scale) */
export function htmlKey(layerId: string, p: HtmlProps, k: number): string {
  return `${layerId}|${k}|${p.width}x${p.height}|${p.html}|${p.css}|${JSON.stringify(p.vars)}`;
}

/**
 * `{{name}}` → the var (escaped); `{{asset:id}}` → data URL (resolved by `asset`); in the markup, `{{icon:bolt}}` /
 * `{{icon:bolt:solid}}` → a built-in vector icon, inline <svg> 1em across in currentColor (before the vars: an
 * unknown icon name stays as written)
 */
export async function substitute(text: string, vars: HtmlProps['vars'], asset: (id: string) => Promise<string>, escape: boolean): Promise<string> {
  const ids = [...text.matchAll(/\{\{\s*asset:([\w-]+)\s*\}\}/g)].map((m) => m[1]);
  const urls = new Map<string, string>();
  for (const id of new Set(ids)) urls.set(id, await asset(id));
  return (escape ? expandIcons(text) : text)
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

/**
 * the layer's DOM (a detached `.ml-html` box with its <style>: fonts, frozen animations, the layer's css, vars
 * substituted) — what the raster draws, and what the review measures for text cut inside the box (html-overflow)
 */
export async function htmlRoot(p: HtmlProps, project: Project, registry: AssetRegistry): Promise<Element> {
  const asset = (id: string) => registry.assetDataUrl(project, id);
  const html = await substitute(p.html, p.vars, asset, true);
  const css = await substitute(p.css, p.vars, asset, false);
  const varCss = Object.entries(p.vars).map(([n, v]) => `--${n}:${typeof v === 'number' ? String(v) : v};`).join('');
  // XHTML: parse as HTML, serialize as XML (foreignObject content must be well-formed)
  const doc = new DOMParser().parseFromString(`<div class="ml-html">${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  root.setAttribute('style', `width:${p.width}px;height:${p.height}px;overflow:hidden;position:relative;${varCss}`);
  const style = doc.createElement('style');
  const rest = `${FREEZE}\n.ml-html{box-sizing:border-box}\n${css}`;
  style.textContent = rest;
  root.insertBefore(style, root.firstChild);
  // only the font faces the text really uses go in (see fontFacesFor, QA v1.1 R-11); CSS `content` strings count too
  const fonts = await registry.fontFacesFor(project, `${p.html}\n${p.css}`, usedText(root, css));
  style.textContent = `${fonts}\n${rest}`;
  return root;
}

let probe: HTMLIFrameElement | null = null;

/**
 * What the layer's text draws — font-family list, weight, style and characters per text run — read from the computed
 * style of a copy laid out in a hidden iframe (its own document: the layer's css never touches the page). null outside
 * a browser (every face is embedded then).
 */
function usedText(root: Element, extraChars: string): UsedText[] | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!probe || !probe.isConnected) {
    probe = document.createElement('iframe');
    probe.setAttribute('aria-hidden', 'true');
    probe.tabIndex = -1;
    probe.style.cssText = 'position:fixed;left:-20000px;top:0;width:10px;height:10px;border:0;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
  }
  const d = probe.contentDocument, win = probe.contentWindow;
  if (!d?.body || !win) return null;
  const copy = d.importNode(root, true) as Element;
  d.body.appendChild(copy);
  try {
    const runs = new Map<string, UsedText>();
    const add = (el: Element, chars: string) => {
      const cs = win.getComputedStyle(el);
      const key = `${cs.fontFamily}|${cs.fontWeight}|${cs.fontStyle}`;
      if (!runs.has(key)) runs.set(key, { family: cs.fontFamily, weight: Number(cs.fontWeight) || 400, italic: cs.fontStyle !== 'normal', chars: '' });
      runs.get(key)!.chars += chars;
    };
    add(copy, '');
    const walk = d.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (el && el.tagName !== 'STYLE' && n.nodeValue) add(el, n.nodeValue);
    }
    // ::before/::after content is not a text node: its characters ride on every run
    for (const r of runs.values()) r.chars += extraChars;
    return [...runs.values()];
  } finally {
    copy.remove();
  }
}

/** the SVG (as a data URL) of the layer at raster scale k */
export async function htmlSvg(p: HtmlProps, k: number, project: Project, registry: AssetRegistry): Promise<string> {
  const root = await htmlRoot(p, project, registry);
  const xhtml = new XMLSerializer().serializeToString(root);
  const W = Math.ceil(p.width * k), H = Math.ceil(p.height * k);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${p.width} ${p.height}"><foreignObject x="0" y="0" width="${p.width}" height="${p.height}">${xhtml}</foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
