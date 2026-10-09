// The agent guide in two layers (v1.1): a core read whole (docs/AGENT_GUIDE.md) and per-topic references
// (docs/guide/*.md) opened by name from the core's index — `motionlabs guide <nome>` / MCP motion_guide { ref }.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { guideRefs, readGuide } from '../../cli/paths';
import { CATALOG } from '../../src/catalog';

const core = fs.readFileSync(path.resolve('docs/AGENT_GUIDE.md'), 'utf8');
/** ≈ tokens: characters / 4 */
const tokens = (s: string) => Math.round(s.length / 4);

describe('agent guide: core + references', () => {
  it('the core stays readable in one go (≤ 15 thousand tokens) and keeps the mandatory parts', () => {
    expect(tokens(core)).toBeLessThanOrEqual(15000);
    for (const h of ['## Fluxo de trabalho (siga sempre)', '## Qualidade para Reels', '## Direção de arte', '## Estilos prontos', '## Kits de marca',
      '## Formato do `project.json`', '### Tipos', '## Receitas prontas por tipo de cena', '## Lint e revisão', '## Checklist de QA', '## Índice de referências'])
      expect(core, h).toContain(h);
    expect(core).toContain('settings.hook');
  });

  it('the index lists every reference file and every listed reference exists', () => {
    const files = guideRefs();
    expect(files.length).toBeGreaterThanOrEqual(10);
    const index = core.slice(core.indexOf('## Índice de referências'));
    const listed = [...index.matchAll(/^\| `([a-z0-9-]+)` \|/gm)].map((m) => m[1]).sort();
    expect(listed).toEqual(files);
    for (const n of files) {
      const ref = readGuide(n);
      // self-contained: titled, says when to read it and how to open it
      expect(ref.startsWith('# Motionlabs — '), n).toBe(true);
      expect(ref, n).toContain(`motionlabs guide ${n}`);
      expect(tokens(ref), n).toBeLessThan(15000);
    }
  });

  it('every recipe the core suggests exists in the catalog', () => {
    const ids = new Set(CATALOG.map((r) => r.id));
    // the table rows only (the text around them names CLI commands like `beat-cuts`)
    const table = core.slice(core.indexOf('## Receitas prontas por tipo de cena'), core.indexOf('## Lint e revisão'))
      .split('\n').filter((l) => l.startsWith('| ')).join('\n');
    const named = [...table.matchAll(/`\*?([a-z0-9]+(?:-[a-z0-9]+)+)`/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(20);
    for (const n of named) expect(ids.has(n), n).toBe(true);
  });

  it('readGuide: no name = the core; names are forgiving; an unknown one lists the references', () => {
    expect(readGuide()).toBe(core);
    expect(readGuide('Texto')).toBe(readGuide('texto'));
    expect(readGuide('guide/composicao.md')).toBe(readGuide('composicao'));
    expect(readGuide('composição')).toBe(readGuide('composicao'));
    expect(() => readGuide('nada')).toThrow(/Disponíveis: .*texto/);
  });

  it('cross references point at files that exist', () => {
    const all = [core, ...guideRefs().map((n) => readGuide(n))].join('\n');
    for (const m of all.matchAll(/referência `([a-z0-9-]+)`/g)) expect(guideRefs(), m[1]).toContain(m[1]);
  });
});
