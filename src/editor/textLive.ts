/** Pure helpers of the "Texto vivo" inspector (TextLivePanel): which live effect a text has, switching it, rich-text runs. */
import { TextAnimatorSchema, type Layer, type TextAnimator, type TextSpan } from '../model/schema';

export type Effect = 'none' | 'typing' | 'scramble' | 'swap';
type TextLayer = Extract<Layer, { type: 'text' }>;

const BASE: TextAnimator = { unit: 'letter', order: 'forward', seed: 1, clip: false, in: null, out: null };
const parse = <K extends 'typing' | 'scramble' | 'swap'>(k: K, v: unknown) =>
  (TextAnimatorSchema.shape[k] as unknown as { unwrap: () => { unwrap: () => { parse: (x: unknown) => NonNullable<TextAnimator[K]> } } }).unwrap().unwrap().parse(v);
/** a fresh effect with the schema defaults */
export function newEffect(kind: Exclude<Effect, 'none'>): Partial<TextAnimator> {
  if (kind === 'typing') return { typing: parse('typing', { delay: 0.3, cps: 14, caret: { blink: 1 } }) };
  if (kind === 'scramble') return { scramble: parse('scramble', {}) };
  return { swap: parse('swap', { to: ['novo'], at: 1 }), clip: true };
}

/** Which live effect an animator has (the first of typing, scramble, swap). */
export function effectOf(a: TextAnimator | null | undefined): Effect {
  return a?.typing ? 'typing' : a?.scramble ? 'scramble' : a?.swap ? 'swap' : 'none';
}

/** Sets the effect on a text layer's animator: one live effect at a time; "none" keeps the rest of the animator. */
export function setEffect(l: TextLayer, kind: Effect) {
  const a: TextAnimator = l.props.animator ? { ...l.props.animator } : { ...BASE };
  a.typing = null;
  a.scramble = null;
  a.swap = null;
  if (kind !== 'none') Object.assign(a, newEffect(kind));
  const empty = !a.in && !a.out && !a.selector && !a.typing && !a.scramble && !a.swap;
  l.props.animator = empty ? null : a;
}

/** Rich-text runs: splits `content` around the first `word` and gives it `color` (and weight 800). */
export function highlightWord(content: string, word: string, color: string): TextSpan[] | null {
  const i = word ? content.indexOf(word) : -1;
  if (i < 0) return null;
  return [{ text: content.slice(0, i) }, { text: word, color, weight: 800 }, { text: content.slice(i + word.length) }].filter((s) => s.text);
}

/** Writes runs and keeps `content` = their joined text (the runs are only drawn while they match it). */
export function setSpans(l: TextLayer, spans: TextSpan[] | null) {
  if (!spans || !spans.length) {
    l.props.spans = null;
    return;
  }
  l.props.spans = spans;
  l.props.content = spans.map((s) => s.text).join('');
}
