// Nomes que não podem aparecer no repositório: só hashes (sha256), nunca os nomes. Usado pelo build do plugin e pelos testes.
import { createHash } from 'node:crypto';

/** só hashes: os nomes não ficam em arquivo nenhum do repositório */
export type ForbiddenWord = { sha256: string; prefixLen?: number };

export const FORBIDDEN_WORDS: ForbiddenWord[] = [
  { sha256: '7a4fe812407a369f32d3b42283a86b96aa0c734fd5a60438ed6ed58e5a695217' },
  { sha256: 'cdb3390c4459e96f53175a272d3a94fcd327bf1333154add3b18757a0ac54030' },
  { sha256: '4199648a2a1ebbd3cc30ff4fb12cc3a18f14ed41394da8e5e1ba83f972d5fd2e', prefixLen: 4 },
  { sha256: '790bc4bd0bbdad00bf16865b0464ff01fcab7411f37f2447be01c71e614a7b87' },
  { sha256: '5ffdc8c7e252fc2893c10408d011555bcf5ebc17ecad8ac6d5c317466401af7e' },
];

const hashCache = new Map<string, string>();
const sha256 = (s: string) => {
  let h = hashCache.get(s);
  if (h === undefined) {
    h = createHash('sha256').update(s).digest('hex');
    hashCache.set(s, h);
  }
  return h;
};

/**
 * Índices (em `words`) das entradas que o texto contém: compara o hash de cada palavra (`[a-z0-9]+`, minúsculas, sem
 * acento), de cada par de palavras vizinhas juntado e, com `prefixLen`, dos primeiros caracteres de cada palavra.
 */
export function wordHits(text: string, words: ForbiddenWord[] = FORBIDDEN_WORDS): number[] {
  const toks = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const wanted = new Map<string, number[]>();
  words.forEach((w, i) => wanted.set(w.sha256, [...(wanted.get(w.sha256) ?? []), i]));
  const hit = new Set<number>();
  const test = (s: string, idx?: number) => {
    for (const i of wanted.get(sha256(s)) ?? []) if (idx === undefined ? true : words[i].prefixLen === idx) hit.add(i);
  };
  const prefixLens = [...new Set(words.map((w) => w.prefixLen).filter((n): n is number => !!n))];
  for (let k = 0; k < toks.length; k++) {
    test(toks[k]);
    if (k + 1 < toks.length) test(toks[k] + toks[k + 1]);
    for (const n of prefixLens) if (toks[k].length > n) test(toks[k].slice(0, n), n);
  }
  return [...hit].sort((a, b) => a - b);
}
