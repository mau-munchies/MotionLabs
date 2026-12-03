// Brand Kit screen: id from the typed name and the tidy kit that goes to the server.
import { describe, expect, it } from 'vitest';
import { brandIdFromName, tidyBrand } from '../../src/editor/brandApi';

describe('brandIdFromName', () => {
  it('minúsculas, sem acento, espaços e símbolos viram hífen', () => {
    expect(brandIdFromName('Kit E2E')).toBe('kit-e2e');
    expect(brandIdFromName('  Café & Pão — Ação  ')).toBe('cafe-pao-acao');
  });
  it('até 41 caracteres, sem hífen sobrando no fim', () => {
    const id = brandIdFromName('a'.repeat(40) + ' bbbb');
    expect(id).toBe('a'.repeat(40));
    expect(brandIdFromName('x'.repeat(60))).toHaveLength(41);
  });
  it('só símbolos dá vazio', () => {
    expect(brandIdFromName('***')).toBe('');
  });
});

describe('tidyBrand', () => {
  it('tira papéis, listas e textos vazios e mantém o resto', () => {
    const out = tidyBrand({ id: 'k', name: 'K', palette: {}, fonts: {}, cta: {}, chart: { color: '#fff', trend: true }, files: { fonts: [], logo: '' }, tone: ' ', never: { text: '', rules: [] } });
    expect(out).toEqual({ id: 'k', name: 'K', chart: { color: '#fff', trend: true } });
  });
  it('uma regra ou um texto mantém o "nunca"', () => {
    expect(tidyBrand({ id: 'k', name: 'K', never: { text: 'sem sombra', rules: [] } }).never).toEqual({ text: 'sem sombra', rules: [] });
  });
});
