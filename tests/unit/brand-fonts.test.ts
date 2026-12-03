// Fontes do kit na tela de marcas: cada arquivo é carregado uma vez e quem pede durante a carga espera a mesma carga.
import { describe, expect, it, vi } from 'vitest';
import { createKitFontRegistry } from '../../src/editor/brandFonts';

const kit = { id: 'kit-f', name: 'Kit F', files: { fonts: [{ file: 'a.ttf', family: 'Anton', weight: 400 }, { file: 'b.ttf', family: 'Inter', weight: 700 }] } };

describe('registro das fontes do kit', () => {
  it('um segundo pedido durante a carga espera a carga, em vez de achar que já acabou', async () => {
    const finish: Array<() => void> = [];
    const load = vi.fn(() => new Promise<void>((res) => { finish.push(res); }));
    const register = createKitFontRegistry(load);
    let first = false, second = false;
    const p1 = register(kit).then(() => { first = true; });
    const p2 = register(kit).then(() => { second = true; });
    await Promise.resolve(); await Promise.resolve();
    expect(first || second).toBe(false); // nada resolve com a carga pendente
    expect(load).toHaveBeenCalledTimes(2); // uma carga por arquivo, não por pedido
    finish.forEach((f) => f());
    await Promise.all([p1, p2]);
    expect(first && second).toBe(true);
  });

  it('carrega cada arquivo uma vez e não repete uma fonte que falhou', async () => {
    const load = vi.fn(async (_id: string, f: { file: string }) => { if (f.file === 'b.ttf') throw new Error('404'); });
    const register = createKitFontRegistry(load);
    await register(kit);
    await register(kit);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('kit sem fontes próprias resolve na hora', async () => {
    const load = vi.fn();
    await createKitFontRegistry(load)({ id: 'k', name: 'K' });
    expect(load).not.toHaveBeenCalled();
  });
});
