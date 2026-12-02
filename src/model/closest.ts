/** Closest candidate by a normalized compare ("lowerThird" ~ "lower-third") or small edit distance; '' if none. */
export function closestName(name: string, candidates: string[]): string {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const n = norm(name);
  const same = candidates.find((c) => norm(c) === n);
  if (same) return same;
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  let best = '';
  let bestD = Infinity;
  for (const c of candidates) {
    const k = dist(n, norm(c));
    if (k < bestD) {
      bestD = k;
      best = c;
    }
  }
  return bestD <= Math.max(2, Math.floor(n.length / 4)) ? best : '';
}

/** Sufixo de recusa: ` — você quis dizer "x"?` quando há um nome parecido, senão ''. */
export function didYouMean(name: string, candidates: string[]): string {
  const c = closestName(name, candidates);
  return c ? ` — você quis dizer "${c}"?` : '';
}
