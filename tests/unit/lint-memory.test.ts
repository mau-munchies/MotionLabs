import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Project } from '../../src/model/schema';
import { snapshotBeforeWrite } from '../../src/node/history';
import { writeProject } from '../../src/node';
import { formatLint, lintProject } from '../../src/node/lint';
import { formatLintDelta, formatLintGrouped, issueKey, lintScope, lintWithMemory } from '../../src/node/lintMemory';
import { layer, project, scene } from '../../src/sdk';

const dirs: string[] = [];
function tmpDir(p: Project) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-lintmem-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  writeProject(dir, p);
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const lintTiny = (p: Project) => lintProject(p).filter((i) => i.rule === 'tiny-text');
const base = () => project({ name: 'm', aspect: '9:16', scenes: [scene('Abre', 3, [layer.text('Oi', { id: 'T', x: 540, y: 960, size: 20 })])] });

describe('lint com memória', () => {
  it('chave sem números e sem índices', () => {
    const p = base();
    const [i] = lintTiny(p);
    expect(issueKey(p, i)).toBe(`tiny-text|scenes#${p.scenes[0].id}.layers#T|${i.message.replace(/[-−]?\d+(?:[.,]\d+)?/g, '#')}`);
  });

  it('primeira, inalterado e RESOLVED', () => {
    const p = base();
    const dir = tmpDir(p);
    expect(lintWithMemory(dir, p, lintTiny(p), 's', lintTiny).previous).toBe('none');
    const d2 = lintWithMemory(dir, p, lintTiny(p), 's', lintTiny);
    expect([d2.added.length, d2.unchanged.length]).toEqual([0, 1]);
    const big = base();
    (big.scenes[0].layers[0].props as { fontSize: number }).fontSize = 90;
    const d3 = lintWithMemory(dir, big, lintTiny(big), 's', lintTiny);
    expect(d3.resolved).toEqual([{ rule: 'tiny-text', count: 1, targets: [`cena "Abre" · "${p.scenes[0].layers[0].name}"`] }]);
    expect(formatLintDelta(d3)).toMatch(/^RESOLVED tiny-text: 1 \[cena "Abre" · ".+"\]$/m);
    expect(formatLintDelta(d3)).toMatch(/^Desde a última checagem: 0 novos, 0 inalterados, 1 resolvidos$/m);
  });

  it('escopo diferente e arquivo corrompido: não compara, não lança', () => {
    const p = base();
    const dir = tmpDir(p);
    lintWithMemory(dir, p, lintTiny(p), 's', lintTiny);
    expect(lintWithMemory(dir, p, lintTiny(p), 'outro', lintTiny).previous).toBe('other-scope');
    fs.writeFileSync(path.join(dir, '.motionlabs', 'lint-last.json'), '{x');
    const d = lintWithMemory(dir, p, lintTiny(p), 'outro', lintTiny);
    expect(d.previous).toBe('unreadable');
    expect(formatLintDelta(d)).toContain('Memória do lint ilegível: recomeçada.');
    expect(lintWithMemory(dir, p, lintTiny(p), 'outro', lintTiny).previous).toBe('ok');
  });

  it('rodada: adicionou 1; 0 já existiam', () => {
    const clean = base();
    (clean.scenes[0].layers[0].props as { fontSize: number }).fontSize = 90;
    const dir = tmpDir(clean);
    snapshotBeforeWrite(dir, 'project_write');
    writeProject(dir, base()); // a rodada piorou o texto
    const d = lintWithMemory(dir, base(), lintTiny(base()), 's', lintTiny);
    expect(d.round).toEqual({ added: 1, before: 0 });
    expect(formatLintDelta(d)).toContain('Esta rodada adicionou 1 aviso(s); 0 já existiam antes dela.');
  });

  it('sem rodada no histórico: novo ou antigo desconhecido', () => {
    const p = base();
    const d = lintWithMemory(tmpDir(p), p, lintTiny(p), 's', lintTiny);
    expect(d.round).toBeNull();
    const text = formatLintDelta(d);
    expect(text).toContain('Primeira checagem deste projeto: nada a comparar.');
    expect(text).toContain('Novo ou antigo: desconhecido (nenhuma rodada no histórico).');
  });

  it('lintScope ordena as regras', () => {
    expect(lintScope({ rules: { b: 'off', a: 'warn' } })).toBe(lintScope({ rules: { a: 'warn', b: 'off' } }));
    expect(lintScope({ pixels: true })).not.toBe(lintScope({}));
  });

  it('agrupado: um bloco por regra, começa com a linha de contagem de hoje', () => {
    const p = base();
    const issues = lintTiny(p);
    const g = formatLintGrouped(p, issues, null);
    expect(g.split('\n')[0]).toBe(formatLint(issues).split('\n')[0]);
    expect(g).toMatch(/^warn\s+tiny-text ×1: cena "Abre" · ".+" 0\.00s$/m);
  });

  it('agrupado com memória: novos e inalterados no cabeçalho do bloco', () => {
    const p = base();
    const dir = tmpDir(p);
    lintWithMemory(dir, p, lintTiny(p), 's', lintTiny);
    const d = lintWithMemory(dir, p, lintTiny(p), 's', lintTiny);
    expect(formatLintGrouped(p, lintTiny(p), d)).toMatch(/^warn\s+tiny-text ×1 \(1 inalterado\):/m);
  });
});
