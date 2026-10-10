import { describe, expect, it } from 'vitest';
import { applyRecipe, getRecipe, paramInfo, searchCatalog } from '../../src/catalog';
import { availability, fieldsFor, humanize, issueTarget, paramsFromForm, reviewForAgent } from '../../src/editor/libraryLogic';
import { layer, project, scene } from '../../src/sdk';

describe('biblioteca: campos a partir do schema', () => {
  it('gera text/number/color/boolean/enum com os padrões', () => {
    const r = getRecipe('hook-question-answer')!;
    const fields = fieldsFor(paramInfo(r));
    expect(fields.length).toBeGreaterThan(0);
    for (const f of fields) expect(['text', 'number', 'color', 'boolean', 'enum']).toContain(f.kind);
    expect(fields.some((f) => f.kind === 'text')).toBe(true);
  });

  it('só envia o que mudou em relação ao padrão', () => {
    const fields = fieldsFor([
      { name: 'text', type: 'string', default: 'Oi' },
      { name: 'size', type: 'number', default: 2, min: 1, max: 5 },
      { name: 'color', type: 'string', default: '#ff0000' },
      { name: 'loop', type: 'boolean', default: false },
      { name: 'mode', type: 'enum', options: ['a', 'b'], default: 'a' },
      { name: 'items', type: 'array' },
    ]);
    expect(fields.map((f) => f.kind)).toEqual(['text', 'number', 'color', 'boolean', 'enum']);
    expect(paramsFromForm(fields, { text: 'Oi', size: 3, loop: true, mode: 'a', color: '' })).toEqual({ size: 3, loop: true });
  });

  it('rótulo = descrição do schema (curta) ou o nome humanizado', () => {
    const f = fieldsFor([
      { name: 'question', type: 'string', description: 'a pergunta' },
      { name: 'swapAt', type: 'number', default: 1.4 },
      { name: 'long', type: 'string', description: 'Uma descrição bem longa que explica o parâmetro em detalhe, com muitas e muitas palavras, tantas que não cabe como rótulo de um campo' },
    ]);
    expect(f.map((x) => x.label)).toEqual(['A pergunta', 'Swap at', 'Long']);
    expect(humanize('background_color')).toBe('Background color');
  });

  it('busca "momento premiado" acha as 6 receitas', () => {
    expect(searchCatalog({ query: 'momento premiado' })).toHaveLength(6);
  });
});

describe('biblioteca: disponibilidade', () => {
  const p = project({ name: 't', scenes: [scene('a', 3, [layer.rect({ id: 'r1', width: 100, height: 100 })]), scene('b', 3, [])] });
  it('transição de duas partes precisa de cena seguinte', () => {
    const two = searchCatalog({ query: 'duas partes' })[0];
    expect(availability(p, two.id, 0, []).ok).toBe(two.target !== 'layer' || false);
    expect(availability(p, two.id, 1, []).ok).toBe(false);
  });
  it('receita de camada pede camada selecionada', () => {
    const rec = searchCatalog().find((r) => r.target === 'layer' && !r.accepts)!;
    expect(availability(p, rec.id, 0, []).ok).toBe(false);
    expect(availability(p, rec.id, 0, ['r1'])).toMatchObject({ ok: true, layerId: 'r1' });
  });
  it('adicionar a receita funciona num projeto', () => {
    const res = applyRecipe(p, 'hook-question-answer', {}, { scene: 0, at: 1 });
    expect(res.added.length).toBeGreaterThan(0);
  });
});

describe('revisão: texto para o agente', () => {
  const issue = { rule: 'long-hold', severity: 'warn' as const, path: 'scenes[0].layers[0]', layer: 'Caixa', time: 1.5, message: 'Parado demais.', fix: 'Anime algo.' };
  it('lista numerada com regra, tempo, camada, mensagem e correção', () => {
    const t = reviewForAgent('Teste', [issue], 7.25, false);
    expect(t).toContain('1. [aviso] long-hold — em 1,50 s, camada "Caixa"');
    expect(t).toContain('Correção sugerida: Anime algo.');
    expect(t).toContain('7,3/10');
  });
  it('sem avisos', () => {
    expect(reviewForAgent('T', [])).toContain('não encontrou avisos');
  });
  it('aponta camada e tempo pelo caminho', () => {
    const p = project({ name: 't', scenes: [scene('a', 3, [layer.rect({ id: 'r1', name: 'Caixa', width: 100, height: 100 })])] });
    expect(issueTarget(p, issue).layer?.id).toBe('r1');
    expect(issueTarget(p, { ...issue, time: undefined }).time).toBe(0);
  });
});
