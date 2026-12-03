// The editor's colors live in one place: the token block at the top of src/editor/styles.css, each color written once
// as light-dark(light, dark). Content colors (what a new effect or stroke starts with) live in contentDefaults.ts.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = path.resolve('src/editor');
const css = fs.readFileSync(path.join(DIR, 'styles.css'), 'utf8');
// the token block ends where the first rule that is not about :root starts
const split = css.indexOf('\n* {');
const block = css.slice(0, split);
const rules = css.slice(split);
/** every stylesheet of the editor (styles.css, agent.css, ...): the same rules hold for all of them */
const sheets = fs.readdirSync(DIR, { recursive: true }).map(String).filter((f) => f.endsWith('.css'));
const sources = fs.readdirSync(DIR, { recursive: true }).map(String).filter((f) => /\.(ts|tsx)$/.test(f) && f !== 'contentDefaults.ts');
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*\d/g;
/** custom properties the TSX sets at runtime (style objects), not in the token block */
const RUNTIME = ['--tl-h', '--second-width', '--names-w', '--zk', '--zpx', '--zcx', '--pl'];

/** token → [light, dark] (#rrggbb); a fixed color gives the same value twice */
function tokens(): Map<string, [string, string]> {
  const out = new Map<string, [string, string]>();
  for (const m of block.matchAll(/(--[\w-]+):\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/g)) out.set(m[1], [m[2], m[3]]);
  for (const m of block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6});/g)) out.set(m[1], [m[2], m[2]]);
  return out;
}
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('editor tokens', () => {
  it('no color outside the token block of styles.css (and none at all in the other stylesheets)', () => {
    const found: string[] = [];
    for (const f of sheets) {
      // in styles.css only the rules after the token block count; the first of them is on the line the block ends at
      const [text, first] = f === 'styles.css' ? [rules, block.split('\n').length] : [fs.readFileSync(path.join(DIR, f), 'utf8'), 1];
      text.split('\n').forEach((l, i) => {
        COLOR.lastIndex = 0;
        if (COLOR.test(l)) found.push(`${f}:${i + first} ${l.trim().slice(0, 120)}`);
      });
    }
    expect(found).toEqual([]);
  });

  it('no color written in the editor code (content colors go in contentDefaults.ts)', () => {
    const found: string[] = [];
    for (const f of sources) {
      const src = fs.readFileSync(path.join(DIR, f), 'utf8');
      src.split('\n').forEach((l, i) => {
        // a color is a quoted #hex or an rgb()/hsl() call; a regex like /^#([0-9a-f])/ is not one
        if (/['"`]#[0-9a-fA-F]{3,8}['"`]/.test(l) || /\b(?:rgba?|hsla?)\(\s*\d/.test(l)) found.push(`${f}:${i + 1} ${l.trim().slice(0, 120)}`);
      });
    }
    expect(found).toEqual([]);
  });

  it('every var(--x) used by the editor is defined (a typo would paint nothing, or its fallback)', () => {
    const read = (f: string) => fs.readFileSync(path.join(DIR, f), 'utf8');
    const defined = new Set(sheets.flatMap((f) => [...read(f).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])));
    const used = new Set<string>();
    for (const f of [...sheets, ...sources]) for (const m of read(f).matchAll(/var\((--[\w-]+)/g)) used.add(m[1]);
    expect([...used].filter((v) => !defined.has(v) && !RUNTIME.includes(v))).toEqual([]);
    // and no fallback hiding a missing token (only the runtime ones may fall back, before the TSX sets them)
    const fallbacks = sheets.flatMap((f) => [...read(f).matchAll(/var\((--[\w-]+),/g)].map((m) => `${f} ${m[1]}`)).filter((v) => !RUNTIME.includes(v.split(' ')[1]));
    expect(fallbacks).toEqual([]);
  });

  it('one source for both themes: the dark theme only switches color-scheme', () => {
    expect(css.match(/[^\n]*\[data-theme="dark"\][^{]*\{[^}]*\}/g)).toEqual([':root[data-theme="dark"] { color-scheme: dark; }']);
  });

  it('the old token names are gone (use --shell/--surface/--inset/--border/--accent-hover/--danger-soft/--stage)', () => {
    const OLD = ['--bg', '--panel', '--panel-2', '--input-bg', '--line', '--accent-2', '--danger-bg', '--canvas'];
    const used: string[] = [];
    for (const f of ['styles.css', ...sources])
      fs.readFileSync(path.join(DIR, f), 'utf8').split('\n').forEach((l, i) => {
        for (const o of OLD) if (new RegExp(`${o}(?![\\w-])`).test(l)) used.push(`${f}:${i + 1} ${o}`);
      });
    expect(used).toEqual([]);
  });

  it('contrast (WCAG 2) in both themes: text ≥ 4.5:1, disabled text, marks and icons ≥ 3:1', () => {
    const T = tokens();
    const pairs: [string, string, number][] = [
      ['--text', '--surface', 4.5], ['--text', '--shell', 4.5], ['--text', '--raised', 4.5], ['--text', '--stage', 4.5],
      ['--text-2', '--surface', 4.5], ['--text-2', '--inset', 4.5],
      ['--muted', '--surface', 4.5], ['--muted', '--shell', 4.5], ['--muted', '--inset', 4.5],
      ['--off', '--surface', 3], ['--off', '--inset', 3],
      ['--on-accent', '--accent', 4.5], ['--on-accent', '--accent-hover', 4.5],
      ['--accent-ink', '--surface', 4.5], ['--accent-ink', '--accent-soft', 4.5], ['--accent-ink', '--shell', 4.5],
      ['--accent', '--surface', 3], ['--accent', '--shell', 3],
      ['--kf', '--surface', 3], ['--kf', '--inset', 3], ['--on-kf', '--kf', 4.5],
      ['--marker', '--surface', 4.5], ['--audio', '--surface', 4.5],
      ['--ok', '--surface', 4.5], ['--warn', '--surface', 4.5], ['--danger', '--surface', 4.5],
      ['--protect-mid-ink', '--protect-mid', 4.5], ['--over-light', '--protect', 4.5],
    ];
    const low: string[] = [];
    for (const [fg, bg, min] of pairs)
      for (const [k, theme] of ['claro', 'escuro'].entries()) {
        expect(T.has(fg) && T.has(bg), `${fg} / ${bg}`).toBe(true);
        const r = ratio(T.get(fg)![k], T.get(bg)![k]);
        if (r < min) low.push(`${theme}: ${fg} sobre ${bg} = ${r.toFixed(2)}:1 (mínimo ${min})`);
      }
    expect(low).toEqual([]);
  });
});
