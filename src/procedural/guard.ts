/**
 * Loop guards for agent-written code: every `while (…)` and classic `for (…; test; …)` gets a call to a guard
 * in its condition, so an infinite loop (or far too much work) throws a readable error after a time budget
 * instead of freezing validation, the render page or the editor tab. `for…of`/`for…in` iterate finite
 * collections and are left alone.
 *
 * The scanner understands strings, template literals, comments and regex literals well enough for the code
 * agents write; when in doubt it leaves the text unchanged (the compile step fails closed if the result breaks).
 */

const IDENT = /[A-Za-z0-9_$]/;
/** after these, a `/` starts a regex literal rather than a division */
const REGEX_AFTER = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', '']);
const REGEX_AFTER_WORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'yield', 'await']);

/** Index just past the literal/comment starting at i, or i when there is none. */
function skipNonCode(src: string, i: number, prevSig: string, prevWord: string): number {
  const c = src[i];
  const n = src[i + 1];
  if (c === '/' && n === '/') {
    const e = src.indexOf('\n', i);
    return e < 0 ? src.length : e;
  }
  if (c === '/' && n === '*') {
    const e = src.indexOf('*/', i + 2);
    return e < 0 ? src.length : e + 2;
  }
  if (c === '"' || c === "'") {
    let j = i + 1;
    while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
    return j + 1;
  }
  if (c === '`') {
    // template literal, including ${ … } with nested braces/strings
    let j = i + 1;
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') j += 2;
      else if (src[j] === '$' && src[j + 1] === '{') {
        let depth = 1;
        j += 2;
        while (j < src.length && depth > 0) {
          const k = skipNonCode(src, j, '(', '');
          if (k !== j) {
            j = k;
            continue;
          }
          if (src[j] === '{') depth++;
          else if (src[j] === '}') depth--;
          j++;
        }
      } else j++;
    }
    return j + 1;
  }
  if (c === '/' && (REGEX_AFTER.has(prevSig) || REGEX_AFTER_WORDS.has(prevWord))) {
    let j = i + 1;
    let inClass = false;
    while (j < src.length && src[j] !== '\n') {
      if (src[j] === '\\') j += 2;
      else {
        if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
        j++;
      }
    }
    j++;
    while (j < src.length && IDENT.test(src[j])) j++; // flags
    return j;
  }
  return i;
}

/** Index of the `)` matching the `(` at `open`, or -1. */
function matchParen(src: string, open: number): number {
  let depth = 0;
  let prevSig = '(';
  let word = '';
  for (let i = open; i < src.length; ) {
    const k = skipNonCode(src, i, prevSig, word);
    if (k !== i) {
      i = k;
      prevSig = 'x';
      word = '';
      continue;
    }
    const c = src[i];
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
    if (IDENT.test(c)) word = /\s/.test(src[i - 1] ?? ' ') || !IDENT.test(src[i - 1] ?? ' ') ? c : word + c;
    else if (!/\s/.test(c)) {
      prevSig = c;
      word = '';
    }
    i++;
  }
  return -1;
}

/** Splits a for-header at its top-level semicolons. */
function splitFor(header: string): string[] | null {
  const parts: string[] = [];
  let depth = 0;
  let last = 0;
  let prevSig = '(';
  for (let i = 0; i < header.length; ) {
    const k = skipNonCode(header, i, prevSig, '');
    if (k !== i) {
      i = k;
      continue;
    }
    const c = header[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ';' && depth === 0) {
      parts.push(header.slice(last, i));
      last = i + 1;
    }
    if (!/\s/.test(c)) prevSig = c;
    i++;
  }
  parts.push(header.slice(last));
  return parts.length === 3 ? parts : null;
}

/** Returns the code with `guard()` injected into every while/for condition. */
export function injectLoopGuards(src: string, guard: string): string {
  let out = '';
  let i = 0;
  let prevSig = '';
  let prevWord = '';
  while (i < src.length) {
    const k = skipNonCode(src, i, prevSig, prevWord);
    if (k !== i) {
      out += src.slice(i, k);
      i = k;
      prevSig = 'x';
      prevWord = '';
      continue;
    }
    const c = src[i];
    if (IDENT.test(c) && !IDENT.test(src[i - 1] ?? '')) {
      let j = i;
      while (j < src.length && IDENT.test(src[j])) j++;
      const word = src.slice(i, j);
      const before = src.slice(0, i).trimEnd();
      const isMember = before.endsWith('.');
      if (!isMember && (word === 'while' || word === 'for')) {
        let p = j;
        while (p < src.length && /\s/.test(src[p])) p++;
        // `for await (…)` is not used in procedurals; only plain headers
        if (src[p] === '(') {
          const close = matchParen(src, p);
          if (close > 0) {
            const header = src.slice(p + 1, close);
            let next: string | null = null;
            if (word === 'while') next = `(${guard}() && (${header}))`;
            else {
              const parts = splitFor(header);
              if (parts) next = `(${parts[0]};${parts[1].trim() ? `${guard}() && (${parts[1]})` : `${guard}()`};${parts[2]})`;
            }
            if (next) {
              out += src.slice(i, p) + next;
              i = close + 1;
              prevSig = ')';
              prevWord = '';
              continue;
            }
          }
        }
      }
      out += word;
      i = j;
      prevWord = word;
      prevSig = 'x';
      continue;
    }
    out += c;
    if (!/\s/.test(c)) {
      prevSig = c;
      prevWord = '';
    }
    i++;
  }
  return out;
}

// ---------- time budget ----------

export class BudgetError extends Error {}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let deadline = Infinity;
let budgetMs = 0;
let ticks = 0;

/** The guard injected into loops: cheap counter, clock checked every 1024 iterations. */
export function loopGuard(): true {
  if ((++ticks & 1023) === 0 && now() > deadline) {
    throw new BudgetError(`excedeu o tempo de ${budgetMs} ms em um quadro (loop infinito ou trabalho demais?)`);
  }
  return true;
}

/** Runs fn with a time budget for guarded loops (nested calls keep the outer, earlier deadline). */
export function withBudget<T>(ms: number, fn: () => T): T {
  const prev = deadline;
  const prevMs = budgetMs;
  const d = now() + ms;
  if (d < deadline) {
    deadline = d;
    budgetMs = ms;
  }
  try {
    return fn();
  } finally {
    deadline = prev;
    budgetMs = prevMs;
  }
}
