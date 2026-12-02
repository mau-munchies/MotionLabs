// v1.5 C3: busca pura da paleta Ctrl+K (sem pacote npm).
import { describe, expect, it } from 'vitest';
import { bestIndex, comboToKeyInit, fuzzyMatch, relativeDay, searchCommands } from '../../src/editor/commandSearch';

describe('command search', () => {
  it('prefixo > início de palavra > meio > subsequência, sem acento e sem caixa', () => {
    expect(fuzzyMatch('leg', 'Legenda')).toEqual({ score: 2993, ranges: [[0, 3]] });
    expect(fuzzyMatch('leg', 'Adicionar legenda no playhead')).toEqual({ score: 1990, ranges: [[10, 13]] });
    expect(fuzzyMatch('regua', 'Réguas')).toEqual({ score: 2994, ranges: [[0, 5]] });
    expect(fuzzyMatch('adlg', 'Adicionar legenda')).toEqual({ score: 491, ranges: [[0, 2], [10, 11], [12, 13]] });
    expect(fuzzyMatch('xyz', 'Legenda')).toBeNull();
    expect(fuzzyMatch('  ', 'Legenda')).toEqual({ score: 0, ranges: [] });
  });
  it('ranking dentro do grupo e grupos na ordem fixa', () => {
    const items = [
      { group: 'Ações', label: 'Adicionar legenda no playhead' }, { group: 'Projetos', label: 'Lançamento com legendas' },
      { group: 'Camadas', label: 'Fundo' }, { group: 'Camadas', label: 'Legenda' }, { group: 'Ações', label: 'Selecionar' },
    ] as const;
    const r = searchCommands([...items], 'leg');
    expect(r.map((g) => g.group)).toEqual(['Camadas', 'Ações', 'Projetos']);
    expect(r[0].hits.map((h) => h.item.label)).toEqual(['Legenda']);
    expect(r[1].hits.map((h) => h.item.label)).toEqual(['Adicionar legenda no playhead']);
  });
  it('limita por grupo; consulta vazia mostra na ordem de entrada', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ group: 'Camadas' as const, label: `Legenda ${i}` }));
    expect(searchCommands(many, 'leg')[0].hits).toHaveLength(6);
    expect(searchCommands(many, '')[0].hits.map((h) => h.item.label)).toEqual(many.slice(0, 6).map((m) => m.label));
  });
  it('o destaque começa no melhor acerto, não no primeiro grupo', () => {
    const g = searchCommands([{ group: 'Ações', label: 'Remover grupo da área' }, { group: 'Vista', label: 'Réguas' }], 'regua');
    expect(g[0].hits[0].match.score).toBe(489); // subsequência r-e-g-u-a
    expect(bestIndex(g)).toBe(1);
    expect(bestIndex([])).toBe(-1);
  });
  it('combo vira evento de teclado; datas relativas', () => {
    expect(comboToKeyInit('Ctrl+Shift+D')).toEqual({ key: 'D', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, bubbles: true });
    expect(comboToKeyInit('T').key).toBe('t');
    expect(comboToKeyInit('Space').key).toBe(' ');
    const now = new Date(2026, 11, 2, 10).getTime();
    expect(relativeDay(new Date(2026, 11, 2, 1).getTime(), now)).toBe('hoje');
    expect(relativeDay(new Date(2026, 11, 1, 23).getTime(), now)).toBe('ontem');
    expect(relativeDay(new Date(2026, 10, 28, 12).getTime(), now)).toBe('há 4 dias');
  });
});
