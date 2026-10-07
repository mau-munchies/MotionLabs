import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as sdk from '../../src/sdk';
import { buildReference, INTERNAL, NODE_API } from '../../scripts/sdk-reference';
import { EXAMPLES } from '../../scripts/sdk-examples';
import { NODE_EXAMPLES } from '../../scripts/sdk-node-examples';

const ref = buildReference(sdk as Record<string, unknown>);

/** Every runtime export of the SDK, plus the members of exported objects (layer.text, v.ring…). */
function runtimeNames(): string[] {
  const out: string[] = [];
  for (const [k, val] of Object.entries(sdk)) {
    out.push(k);
    if (val && typeof val === 'object') for (const m of Object.keys(val)) out.push(`${k}.${m}`);
    if (typeof val === 'function') for (const m of Object.keys(val)) out.push(`${k}.${m}`); // path.smooth
  }
  return out;
}

describe('SDK reference (docs/SDK.md)', () => {
  it('documents every export with a description', () => {
    const byName = new Map(ref.entries.map((e) => [e.name, e]));
    const missing = runtimeNames().filter((n) => !byName.get(n)?.doc);
    expect(missing, `sem descrição na referência (adicione JSDoc ou FALLBACK_DOCS em scripts/sdk-reference.ts)`).toEqual([]);
  });

  it('has a runnable example for every function and member', () => {
    const roots = new Set(Object.entries(sdk).filter(([, v]) => v && typeof v === 'object').map(([k]) => k));
    const need = runtimeNames().filter((n) => !INTERNAL.has(n) && !roots.has(n));
    expect(need.filter((n) => !EXAMPLES[n]), 'sem exemplo em scripts/sdk-examples.ts').toEqual([]);
    for (const [name, run] of Object.entries(EXAMPLES)) expect(() => run(), name).not.toThrow();
    expect(Object.keys(EXAMPLES).filter((n) => !need.includes(n)), 'exemplo de algo que não é exportado').toEqual([]);
  });

  it('documents the Node functions agents use (exported, described, with an example)', async () => {
    const node = await import('../../src/node');
    const names = Object.keys(NODE_API);
    expect(names.filter((n) => typeof (node as Record<string, unknown>)[n] !== 'function'), 'não exportado por motionlabs/node').toEqual([]);
    const byName = new Map(ref.entries.filter((e) => e.group === 'node').map((e) => [e.name, e]));
    expect(names.filter((n) => !byName.get(n)?.doc), 'sem JSDoc').toEqual([]);
    expect(names.filter((n) => !NODE_EXAMPLES[n]), 'sem exemplo em scripts/sdk-node-examples.ts').toEqual([]);
    expect(Object.keys(NODE_EXAMPLES).filter((n) => !names.includes(n)), 'exemplo fora de NODE_API').toEqual([]);
  });

  it('docs/SDK.md is up to date (run: node bin/motionlabs.mjs run scripts/sdk-reference.ts)', () => {
    expect(fs.readFileSync('docs/SDK.md', 'utf8')).toBe(ref.markdown);
  });
});
