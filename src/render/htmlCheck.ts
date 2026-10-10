/**
 * Text cut inside an html layer (lint `html-overflow`, run by `review` on the render page — Node cannot lay out HTML).
 * The layer's DOM (htmlRoot: the same markup the raster draws) is laid out on the page for a moment and every text node
 * is measured: past the clip of an ancestor with overflow ≠ visible or of the layer box ("cortado"), shown with an
 * ellipsis, or covered by an opaque element of the normal flow drawn over it (blind revalidation: "rótulo 'sem o app'
 * truncado" — the bars of the chart were drawn over it; absolute/fixed overlays are deliberate). Browser only.
 */
export interface HtmlProblem {
  text: string;
  kind: 'cut' | 'ellipsis' | 'covered' | 'ghost';
  /** cut: which side; covered: what covers it (tag.class); ghost: the other text fused with it */
  where?: string;
}

const alphaOf = (color: string) => {
  const m = /rgba?\(([^)]+)\)/.exec(color);
  if (!m) return color === 'transparent' ? 0 : 1;
  const parts = m[1].split(/[,/\s]+/).filter(Boolean);
  return parts.length >= 4 ? Number(parts[3]) : 1;
};

/** marks an overlap as deliberate: the text under it (or the element over it) is not "covered" */
const OVERLAP_OK = '[data-ml-overlap], .ml-allow-overlap';

/** an element that hides what is under it: an opaque background, an image, a canvas/svg/video (opacity up to `stop`) */
function opaque(el: Element, stop: Element): boolean {
  let op = 1;
  for (let a: Element | null = el; a && a !== stop; a = a.parentElement) op *= Number(getComputedStyle(a).opacity) || 0;
  if (op < 0.5) return false;
  if (/^(IMG|CANVAS|VIDEO|svg)$/i.test(el.tagName)) return true;
  const cs = getComputedStyle(el);
  return alphaOf(cs.backgroundColor) >= 0.5 || cs.backgroundImage !== 'none';
}

/** a visible line of text (the part its clipping ancestors leave), in layer px from the box's top-left */
export interface HtmlLine {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}`;

/**
 * lays `root` (a detached .ml-html box of w × h px) out on the page and measures its texts; with `lines`, also collects
 * every visible line of text (review places them in the frame: text cut by the frame edge)
 */
export async function htmlOverflow(root: Element, w: number, h: number, lines?: HtmlLine[]): Promise<HtmlProblem[]> {
  const s = Math.min(1, (innerWidth - 2) / w, (innerHeight - 2) / h);
  const host = document.createElement('div');
  // on top of everything (hit testing), nearly invisible, scaled to fit the viewport (elementFromPoint needs it there)
  host.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;transform-origin:0 0;transform:scale(${s});opacity:0.002;z-index:2147483647;pointer-events:auto`;
  host.appendChild(document.importNode(root, true));
  document.body.appendChild(host);
  try {
    const box = host.firstElementChild!;
    // the @font-face rules of the layer's <style> only load when a text uses them, and fonts.ready does not wait for
    // fonts nobody asked for yet: ask for every face the texts use, then wait (else a fallback face measures narrower)
    const faces = new Set<string>();
    for (const e of box.querySelectorAll('*')) {
      const cs = getComputedStyle(e);
      if (e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) faces.add(`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`);
    }
    await Promise.all([...faces].map((f) => document.fonts.load(f).catch(() => undefined)));
    await document.fonts.ready;
    const boxRect = box.getBoundingClientRect();
    const tol = 2 * s;
    const out: HtmlProblem[] = [];
    const seen = new Set<string>();
    // occluders: opaque elements of the normal flow — a layout collision (chart bars over their label). Overlays placed
    // on purpose (position absolute/fixed: a cursor on the button, a tooltip, a floating toolbar) are design, not a cut.
    // Inline boxes run with the text (a highlighted span in a paragraph) and never collide with it.
    const flow = (e: Element) => {
      const cs = getComputedStyle(e);
      return !/^(absolute|fixed)$/.test(cs.position) && cs.display !== 'inline' && cs.display !== 'contents';
    };
    const opaques = [...box.querySelectorAll('*')].filter((e) => e.tagName !== 'STYLE' && opaque(e, host) && flow(e));
    const ghosts: { text: string; rects: DOMRect[] }[] = [];
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const text = node.data.replace(/\s+/g, ' ').trim();
      const el = node.parentElement;
      if (!text || !el || el.tagName === 'STYLE') continue;
      const cs = getComputedStyle(el);
      if (cs.visibility !== 'visible' || cs.display === 'none') continue;
      let op = 1;
      for (let a: Element | null = el; a && a !== host; a = a.parentElement) op *= Number(getComputedStyle(a).opacity) || 0;
      if (op < 0.1) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!rects.length) continue;
      // half-faded (a crossfade between two states in place): kept to pair with another one over it
      if (op >= 0.25 && op <= 0.75) ghosts.push({ text, rects });
      // the visible area: the layer box ∩ every ancestor that clips (per axis)
      const clip = { x0: boxRect.left, y0: boxRect.top, x1: boxRect.right, y1: boxRect.bottom };
      for (let a: Element | null = el; a && a !== host; a = a.parentElement) {
        const c = getComputedStyle(a);
        const r = a.getBoundingClientRect();
        if (c.overflowX !== 'visible') {
          clip.x0 = Math.max(clip.x0, r.left);
          clip.x1 = Math.min(clip.x1, r.right);
        }
        if (c.overflowY !== 'visible') {
          clip.y0 = Math.max(clip.y0, r.top);
          clip.y1 = Math.min(clip.y1, r.bottom);
        }
      }
      if (lines)
        for (const r of rects) {
          const x0 = Math.max(r.left, clip.x0), x1 = Math.min(r.right, clip.x1);
          const y0 = Math.max(r.top, clip.y0), y1 = Math.min(r.bottom, clip.y1);
          if (x1 - x0 > 0.5 * s && y1 - y0 > 0.5 * s) lines.push({ text, x: (x0 - boxRect.left) / s, y: (y0 - boxRect.top) / s, w: (x1 - x0) / s, h: (y1 - y0) / s });
        }
      if (seen.has(text)) continue; // one problem per text
      // cut = crossing the clip edge (partly shown). Entirely outside is hidden on purpose (letters a typing effect has
      // not revealed yet, content scrolled away) — not a cut.
      let side = '';
      for (const r of rects) {
        const inside = r.right > clip.x0 + tol && r.left < clip.x1 - tol && r.bottom > clip.y0 + tol && r.top < clip.y1 - tol;
        if (!inside) continue;
        side = r.left < clip.x0 - tol ? 'esquerda' : r.right > clip.x1 + tol ? 'direita' : r.top < clip.y0 - tol ? 'topo' : r.bottom > clip.y1 + tol ? 'base' : '';
        if (side) break;
      }
      if (side) {
        out.push({ text, kind: 'cut', where: side });
        seen.add(text);
        continue;
      }
      if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
        out.push({ text, kind: 'ellipsis' });
        seen.add(text);
        continue;
      }
      // covered: an opaque element painted over part of the text — by area (≥ 3% of the line, or reaching one of its
      // ends: a word cut by a bar is as truncated as a word cut by overflow). Paint order is read from the whole stack
      // at the overlap (elementsFromPoint): transparent wrappers on top (flex columns) do not hide the bar under them.
      // An overlap marked as deliberate (data-ml-overlap / .ml-allow-overlap on the covering element, on the text or
      // an ancestor of either — cards piled up on purpose, QA saas round 2) is design.
      if (el.closest(OVERLAP_OK)) continue;
      let by: Element | null = null;
      for (const r of rects) {
        const area = r.width * r.height;
        let covered = 0;
        for (const o of opaques) {
          if (o === el || el.contains(o) || o.contains(el) || o.closest(OVERLAP_OK)) continue;
          const q = o.getBoundingClientRect();
          const x0 = Math.max(r.left, q.left, clip.x0), x1 = Math.min(r.right, q.right, clip.x1);
          const y0 = Math.max(r.top, q.top, clip.y0), y1 = Math.min(r.bottom, q.bottom, clip.y1);
          if (x1 - x0 <= 0.5 * s || y1 - y0 <= 0.5 * s) continue;
          const stack = document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
          const io = stack.indexOf(o);
          const ie = stack.findIndex((e) => e === el || el.contains(e));
          if (io < 0 || (ie >= 0 && io > ie)) continue; // under the text
          covered += (x1 - x0) * (y1 - y0);
          const end = x0 <= r.left + 0.06 * r.width || x1 >= r.right - 0.06 * r.width;
          if (end && (y1 - y0) >= 0.4 * r.height) covered = Math.max(covered, 0.03 * area);
          by = o;
        }
        if (by && covered >= 0.03 * area) break;
        by = null;
      }
      if (by) {
        out.push({ text, kind: 'covered', where: describe(by) });
        seen.add(text);
      }
    }
    // ghost (blind round 3: "texto-fantasma no crossfade"): two different texts, both half-faded, one over the other —
    // the two states of a crossfade fused in the same place
    const area = (r: DOMRect) => r.width * r.height;
    const inter = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const paired = new Set<string>();
    for (let i = 0; i < ghosts.length; i++)
      for (let j = i + 1; j < ghosts.length; j++) {
        const a = ghosts[i];
        const b = ghosts[j];
        if (a.text === b.text || paired.has(a.text) || paired.has(b.text)) continue;
        if (!a.rects.some((p) => b.rects.some((q) => inter(p, q) >= 0.25 * Math.min(area(p), area(q))))) continue;
        out.push({ text: a.text, kind: 'ghost', where: b.text });
        paired.add(a.text);
        paired.add(b.text);
      }
    return out;
  } finally {
    host.remove();
  }
}
