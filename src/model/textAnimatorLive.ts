/**
 * "Texto vivo": rich text runs (props.spans) and the typing / scramble / swap animators. Pure: everything depends only on
 * the props, the animator seed and the time, so the editor, the export and the lint agree frame by frame.
 */
import { easingFn } from './easing';
import { rand } from './ml';
import type { Easing, TextAnimator, TextProps, TextSpan } from './schema';

type Typing = NonNullable<TextAnimator['typing']>;
type Scramble = NonNullable<TextAnimator['scramble']>;
type Swap = NonNullable<TextAnimator['swap']>;

// ---------- rich text ----------

/** The spans that are drawn: present and their joined text equals `content` (else the plain content is drawn). */
export function activeSpans(p: Pick<TextProps, 'content' | 'spans'>): TextSpan[] | null {
  const s = p.spans;
  if (!s || !s.length) return null;
  return s.map((x) => x.text).join('') === p.content ? s : null;
}

/** Spans cut at the line breaks: the segments of each line, in order (an empty line has none). */
export function spanLines(spans: TextSpan[]): TextSpan[][] {
  const lines: TextSpan[][] = [[]];
  for (const s of spans) {
    s.text.split('\n').forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ ...s, text: part });
    });
  }
  return lines;
}

// ---------- typing ----------

const DEFAULT_CPS = 16;

/** Characters that take typing time: everything but spaces and line breaks. */
export function typedTotal(content: string): number {
  let n = 0;
  for (const ch of content) if (ch.trim()) n++;
  return n;
}

/** Characters per second: `cps`, or the total spread over `duration`, or 16. */
export function typingRate(ty: Typing, content: string): number {
  if (ty.cps) return ty.cps;
  if (ty.duration) return Math.max(1, typedTotal(content)) / ty.duration;
  return DEFAULT_CPS;
}

/** How many (non-space) characters are visible at `t` (layer time): the k-th appears at delay + k / cps. */
export function typedCount(ty: Typing, content: string, t: number): number {
  if (t < ty.delay) return 0;
  return Math.min(typedTotal(content), Math.floor((t - ty.delay) * typingRate(ty, content) + 1e-6) + 1);
}

/** When the last character appears (layer time). */
export function typingEnd(ty: Typing, content: string): number {
  return ty.delay + Math.max(0, typedTotal(content) - 1) / typingRate(ty, content);
}

/** The caret shows solid while typing and blinks (half period on, half off) before and after. */
export function caretVisible(ty: Typing, content: string, t: number): boolean {
  if (!ty.caret) return false;
  const end = typingEnd(ty, content) + 1 / typingRate(ty, content);
  const blink = ty.caret.blink;
  if ((t >= ty.delay && t < end) || blink <= 0) return true;
  const x = t < ty.delay ? t : t - end;
  return Math.floor(x / (blink / 2) + 1e-6) % 2 === 0;
}

// ---------- scramble ----------

/** When letter `rank` starts scrambling and when it settles on its real character. */
export function scrambleWindow(sc: Scramble, rank: number): [number, number] {
  const settle = sc.delay + rank * sc.stagger + sc.duration;
  return [sc.together ? sc.delay : sc.delay + rank * sc.stagger, settle];
}

/**
 * What letter `index` (text order) shows at `t`: null before it starts, a random glyph from the charset while it
 * scrambles (a new one every duration / glyphs seconds, seeded), then the real character. Keeps the case of the real
 * letter.
 */
export function scrambleGlyph(sc: Scramble, seed: number, rank: number, index: number, t: number, real: string): { ch: string | null; settled: boolean } {
  const [start, settle] = scrambleWindow(sc, rank);
  if (t < start) return { ch: null, settled: false };
  if (t >= settle - 1e-9) return { ch: real, settled: true };
  const step = Math.floor(((t - start) * sc.glyphs) / sc.duration + 1e-6);
  const chars = [...sc.charset];
  const g = chars[Math.floor(rand(seed + 7919, index * 1009 + step) * chars.length)] ?? real;
  return { ch: real !== real.toUpperCase() ? g.toLowerCase() : g, settled: false };
}

/** When the last letter settles. */
export function scrambleEnd(sc: Scramble, steps: number): number {
  return sc.delay + Math.max(0, steps - 1) * sc.stagger + sc.duration;
}

// ---------- swap ----------

/** the new text's letters start this fraction of `duration` after the old ones start leaving */
export const SWAP_IN_LAG = 0.35;

function progress(t: number, start: number, duration: number, easing: Easing): number {
  const p = (t - start) / duration;
  if (p <= 1e-9) return 0;
  if (p >= 1 - 1e-9) return 1;
  return easingFn(easing)(p);
}

/** Offset (line heights) and opacity of a letter of the old (`out`) or new (`in`) text during a swap. */
export function swapState(sw: Swap, rank: number, t: number, which: 'out' | 'in'): { dy: number; opacity: number } {
  if (which === 'out') {
    const e = progress(t, sw.at + rank * sw.stagger, sw.duration, sw.easing);
    return { dy: -sw.y * e, opacity: Math.max(0, Math.min(1, 1 - e)) };
  }
  const e = progress(t, sw.at + sw.duration * SWAP_IN_LAG + rank * sw.stagger, sw.duration, sw.easing);
  return { dy: sw.y * (1 - e), opacity: Math.max(0, Math.min(1, e)) };
}

/** The words a swap goes to, in order (`to` is one word or a list). */
export function swapTargets(sw: Pick<Swap, 'to'>): string[] {
  return Array.isArray(sw.to) ? sw.to : [sw.to];
}

/** Seconds between two swaps of a list. */
export function swapEvery(sw: Pick<Swap, 'every' | 'duration'>): number {
  return sw.every ?? Math.max(1.2, sw.duration * 2);
}

/**
 * The swap at layer time `t`: from which text to which, starting when (the first one starts from the layer's own
 * text; after the last, it stays on the last word). null before the first swap.
 */
export function swapStep(sw: Swap, content: string, t: number): { from: string; to: string; at: number; index: number } | null {
  if (t < sw.at) return null;
  const words = [content, ...swapTargets(sw)];
  const every = swapEvery(sw);
  const k = Math.min(words.length - 2, Math.floor((t - sw.at) / every + 1e-9));
  return { from: words[k], to: words[k + 1], at: sw.at + k * every, index: k };
}

/** When the (last) swap is over (both texts at rest). */
export function swapEnd(sw: Swap, stepsOut: number, stepsIn: number): number {
  const at = sw.at + (swapTargets(sw).length - 1) * swapEvery(sw);
  return Math.max(
    at + Math.max(0, stepsOut - 1) * sw.stagger + sw.duration,
    at + sw.duration * SWAP_IN_LAG + Math.max(0, stepsIn - 1) * sw.stagger + sw.duration,
  );
}

/** Any of the "live" animators, or the classic in/out/selector: the text is drawn unit by unit. */
export function animatorActive(a: TextAnimator | null | undefined): a is TextAnimator {
  return !!a && !!(a.in || a.out || a.selector || a.typing || a.scramble || a.swap);
}
