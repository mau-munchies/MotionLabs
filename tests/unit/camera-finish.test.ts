// v1 last round (dev2): the camera's push in the lint, the push-in note, the style finish and init feedback.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import { lintProject } from '../../src/node/lint';
import { FINISH_PREFIX, applyStyleFinish, styleLine } from '../../src/node/styleFinish';
import { applyFinish, defineBrand, project, scene } from '../../src/sdk';

const reel = (style?: string) => {
  const p = project({ name: 'r', aspect: '9:16', scenes: [scene('Gancho', 5, [] as never[])] });
  if (style) p.settings.style = style as never;
  return p;
};

describe('text-out-of-frame sees the camera push (the "Pauta" case)', () => {
  it('a title that fits at rest but is carried past the edges by its push + the camera push-in is flagged at the end', () => {
    const p = reel('tech-ousado');
    applyRecipe(p, 'hook-kinetic', { line1: 'Conheça o', line2: 'Pauta', line3: 'sua agenda no lugar' });
    const before = lintProject(p).filter((i) => i.rule === 'text-out-of-frame');
    applyRecipe(p, 'camera-push-in', {});
    const after = lintProject(p).filter((i) => i.rule === 'text-out-of-frame' && /no fim do movimento/.test(i.message));
    expect(after.length).toBeGreaterThan(before.length);
    expect(after.some((i) => /"Pauta"/.test(i.message))).toBe(true);
  });

  it('camera-push-in says so when the zoom will carry a title off the frame; a gentle 0.05 does not', () => {
    const p = reel('tech-ousado');
    applyRecipe(p, 'hook-kinetic', { line1: 'Conheça o', line2: 'Pauta', line3: 'sua agenda no lugar' });
    const strong = structuredClone(p);
    expect(applyRecipe(strong, 'camera-push-in', {}).notes.join(' ')).toMatch(/o zoom vai levar o título "Linha 2" para fora do quadro/);
    const calm = reel();
    applyRecipe(calm, 'text-rise-letters', { text: 'Oi' });
    expect(applyRecipe(calm, 'camera-push-in', { amount: 0.05 }).notes.join(' ')).not.toMatch(/o zoom vai levar/);
  });
});

describe('style finish', () => {
  it('adds the style finish on top of the scenes, idempotent; without style/brand it refuses', () => {
    const p = reel('tech-ousado');
    p.scenes.push({ ...scene('Fim', 3, [] as never[]) } as never);
    applyStyleFinish(p);
    applyStyleFinish(p, [0]);
    const names = (i: number) => p.scenes[i].layers.map((l) => l.name).filter((n) => n.startsWith(FINISH_PREFIX));
    expect(names(0)).toEqual(['Acabamento · texture.grain']);
    expect(names(1)).toEqual(['Acabamento · texture.grain']);
    expect(p.scenes[0].layers.at(-1)?.name).toBe('Acabamento · texture.grain'); // on top
    expect(() => applyStyleFinish(reel())).toThrow(/não tem estilo nem marca/);
  });

  it('the critic no longer says "sem acabamento" for a project with its style finish; styleLine tells what was set', async () => {
    const { critique } = await import('../../src/node/critic');
    const p = reel('tech-ousado');
    applyRecipe(p, 'hook-kinetic', {});
    expect(JSON.stringify(critique(p, lintProject(p)))).toMatch(/sem acabamento/);
    applyStyleFinish(p, [0]);
    expect(JSON.stringify(critique(p, lintProject(p)))).not.toMatch(/sem acabamento/);
    expect(styleLine(p)).toMatch(/^Estilo: Tech ousado · fundo #[0-9A-Fa-f]{6} · fontes Unbounded \/ Inter \/ JetBrains Mono · acabamento texture\.grain$/);
  });
});

describe('applyFinish (SDK): the finish on a project() already built (agent report v1.1)', () => {
  it('style or brand, every scene or some; the same layers the CLI adds; idempotent', () => {
    const p = project({ name: 'r', aspect: '9:16', style: 'tech-ousado', scenes: [scene('A', 3, [] as never[]), scene('B', 4, [] as never[])] });
    expect(applyFinish(p)).toEqual([{ scene: 0, layers: ['Acabamento · texture.grain'] }, { scene: 1, layers: ['Acabamento · texture.grain'] }]);
    applyFinish(p, [1]);
    expect(p.scenes[1].layers.filter((l) => l.name.startsWith(FINISH_PREFIX))).toHaveLength(1);
    const grain = p.scenes[1].layers.at(-1)!;
    expect([grain.start, grain.duration]).toEqual([0, 4]); // the whole scene
    // the CLI's apply finish is the same function
    const q = structuredClone(p);
    applyStyleFinish(q);
    expect(q.scenes.map((s) => s.layers.map((l) => l.name))).toEqual(p.scenes.map((s) => s.layers.map((l) => l.name)));
    // a brand: its base style's finish
    const marca = defineBrand({ id: 'cafe', name: 'Café', base: 'editorial-elegante', palette: { signature: '#7A3E1D' } });
    const b = project({ name: 'b', aspect: '9:16', brand: marca, scenes: [scene('A', 3, [] as never[])] });
    expect(applyFinish(b)[0].layers.length).toBeGreaterThan(0);
    expect(() => applyFinish(project({ name: 'x', aspect: '9:16', scenes: [scene('A', 3, [] as never[])] }))).toThrow(/não tem estilo nem marca/);
    expect(() => applyFinish(p, [5])).toThrow(/cena inexistente: 5/);
  });
});
