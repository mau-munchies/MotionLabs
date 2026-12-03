// v1.5 C3: busca da paleta Ctrl+K, escrita à mão e pura (sem React, sem stores, sem pacote npm).

export type CommandGroup = 'Camadas' | 'Cenas' | 'Ações' | 'Projetos' | 'Vista';
export const GROUP_ORDER: CommandGroup[] = ['Camadas', 'Cenas', 'Ações', 'Projetos', 'Vista'];

export interface Match {
  score: number;
  /** intervalos `[início, fim)` no texto original */
  ranges: [number, number][];
}

export interface Searchable {
  group: CommandGroup;
  label: string;
}

/** Dobra um caractere sem acento e sem caixa, mantendo o índice 1:1 com o original. */
const foldChar = (c: string): string => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()[0] ?? c;
const fold = (s: string): string => Array.from({ length: s.length }, (_, i) => foldChar(s[i])).join('');
const isWordChar = (c: string): boolean => /[\p{L}\p{N}]/u.test(c);

export function fuzzyMatch(query: string, text: string): Match | null {
  const q = fold(query.trim());
  if (!q) return { score: 0, ranges: [] };
  const t = fold(text);
  const idx = t.indexOf(q);
  if (idx >= 0) {
    const score = idx === 0 ? 3000 - text.length : !isWordChar(t[idx - 1]) ? 2000 - idx : 1000 - idx;
    return { score, ranges: [[idx, idx + q.length]] };
  }
  // Subsequência gulosa, da esquerda para a direita.
  const positions: number[] = [];
  let from = 0;
  for (let i = 0; i < q.length; i++) {
    const at = t.indexOf(q[i], from);
    if (at < 0) return null;
    positions.push(at);
    from = at + 1;
  }
  const start = positions[0];
  const end = positions[positions.length - 1] + 1;
  const ranges: [number, number][] = [];
  for (const p of positions) {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === p) last[1] = p + 1;
    else ranges.push([p, p + 1]);
  }
  return { score: 500 - (end - start - q.length) - start, ranges };
}

export interface CommandHit<T> {
  item: T;
  match: Match;
}
export interface CommandGroupHits<T> {
  group: CommandGroup;
  hits: CommandHit<T>[];
}

export function searchCommands<T extends Searchable>(items: T[], query: string, perGroup = 6): CommandGroupHits<T>[] {
  const empty = !query.trim();
  const out: CommandGroupHits<T>[] = [];
  for (const group of GROUP_ORDER) {
    const hits: (CommandHit<T> & { order: number })[] = [];
    items.forEach((item, order) => {
      if (item.group !== group) return;
      const match = fuzzyMatch(query, item.label);
      if (match) hits.push({ item, match, order });
    });
    if (!empty) hits.sort((a, b) => b.match.score - a.match.score || a.item.label.length - b.item.label.length || a.order - b.order);
    if (hits.length) out.push({ group, hits: hits.slice(0, perGroup).map(({ item, match }) => ({ item, match })) });
  }
  return out;
}

/** Índice, na lista achatada (ordem de exibição), do acerto de maior nota (empate → o primeiro); -1 sem acertos. */
export function bestIndex(groups: { hits: { match: Match }[] }[]): number {
  let best = -1;
  let bestScore = -Infinity;
  let i = 0;
  for (const g of groups)
    for (const h of g.hits) {
      if (h.match.score > bestScore) {
        bestScore = h.match.score;
        best = i;
      }
      i++;
    }
  return best;
}

/** 'Ctrl+Shift+D' → init de KeyboardEvent; letra sem Shift em minúscula; 'Space' → ' '. Meta conta como Ctrl. */
export function comboToKeyInit(combo: string): KeyboardEventInit {
  const plus = combo.endsWith('+') ? combo.length - 1 : -1; // a própria tecla '+' ("Ctrl++")
  const parts = (plus >= 0 ? combo.slice(0, plus) : combo).split('+').filter(Boolean);
  const raw = plus >= 0 ? '+' : (parts.pop() ?? '');
  const mods = new Set(parts);
  const shiftKey = mods.has('Shift');
  const key = raw === 'Space' ? ' ' : raw.length === 1 && !shiftKey ? raw.toLowerCase() : raw;
  return { key, ctrlKey: mods.has('Ctrl'), shiftKey, altKey: mods.has('Alt'), metaKey: false, bubbles: true };
}

/** Dia de calendário local: 'hoje', 'ontem', 'há N dias'. */
export function relativeDay(modified: number, now: number): string {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  const n = Math.max(0, Math.round(day(now) - day(modified)));
  return n === 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`;
}
