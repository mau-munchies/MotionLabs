// Arquivos de um kit de marca enviados pelo Studio: nome limpo, reaproveita igual, numera diferente, recusa o que não é do kit.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brandDir, createBrand, storeBrandFile } from '../../src/node/brand';

let root: string;
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-files-'));
  createBrand({ id: 'kit-t', name: 'T' }, { root });
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('storeBrandFile', () => {
  it('guarda, reaproveita igual, numera diferente, recusa extensão', () => {
    expect(storeBrandFile('kit-t', 'logo claro.png', Buffer.from('a'), root)).toBe('logo-claro.png');
    expect(storeBrandFile('kit-t', 'logo claro.png', Buffer.from('a'), root)).toBe('logo-claro.png');
    expect(storeBrandFile('kit-t', 'logo claro.png', Buffer.from('b'), root)).toBe('logo-claro-2.png');
    expect(() => storeBrandFile('kit-t', 'x.exe', Buffer.from('a'), root)).toThrow(/Formato não suportado/);
    expect(() => storeBrandFile('nao-existe', 'a.png', Buffer.from('a'), root)).toThrow(/marca inexistente/);
  });

  it('grava o conteúdo dentro do kit e nunca sai dele', () => {
    expect(fs.readFileSync(path.join(brandDir('kit-t', root), 'logo-claro-2.png'), 'utf8')).toBe('b');
    expect(storeBrandFile('kit-t', '../../fora/Fonte Bold.TTF', Buffer.from('f'), root)).toBe('Fonte-Bold.TTF');
    expect(storeBrandFile('kit-t', '..\\fora\\marca.svg', Buffer.from('s'), root)).toBe('marca.svg');
    expect(fs.existsSync(path.join(root, 'fora'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'marca.svg'))).toBe(false);
  });

  it('recusa id inválido e nomes sem corpo', () => {
    expect(() => storeBrandFile('../kit-t', 'a.png', Buffer.from('a'), root)).toThrow(/id de marca inválido/);
    expect(() => storeBrandFile('kit-t', '.png', Buffer.from('a'), root)).not.toThrow(); // vira "arquivo.png"
    expect(() => storeBrandFile('kit-t', 'brand.json', Buffer.from('{}'), root)).toThrow(/Formato não suportado/);
  });
});
