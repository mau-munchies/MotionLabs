// ui-panel-3d with your own screen in HTML (cf: "ui-panel-3d aceitar html como conteúdo").
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import type { Layer } from '../../src/model/schema';
import { validateProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { project, scene } from '../../src/sdk';

const make = (params: Record<string, unknown>, aspect: '9:16' | '16:9' = '9:16') => {
  const p = project({ name: 't', aspect, scenes: [scene('Painel', 4, [])] });
  const r = applyRecipe(p, 'ui-panel-3d', params, { scene: 0 });
  return { p, r, layers: p.scenes[0].layers };
};

describe('ui-panel-3d · html', () => {
  for (const aspect of ['9:16', '16:9'] as const)
    it(`${aspect}: the markup fills the panel in 3D (child of the group, corners cut), valid and lint-clean`, () => {
      const { p, r, layers } = make({ html: '<div class="s"><b>128</b> tarefas</div>', css: '.s{font:700 64px Inter;color:#fff;padding:40px}' }, aspect);
      const screen = layers.find((l) => l.type === 'html') as Extract<Layer, { type: 'html' }>;
      const panel = layers.find((l) => l.name === 'Painel')!;
      const group = layers.find((l) => l.name === 'Painel 3D')!;
      expect(screen.parent).toBe(group.id);
      expect(panel.type === 'shape' && [screen.props.width, screen.props.height]).toEqual(panel.type === 'shape' ? [Math.round(panel.props.width), Math.round(panel.props.height)] : []);
      expect(layers.indexOf(screen)).toBeGreaterThan(layers.indexOf(panel)); // over the panel (the neon border stays)
      expect(screen.masks?.[0].roundness).toBeGreaterThan(0);
      expect(screen.props.css).toMatch(/Inter/);
      expect(layers.some((l) => l.name === 'Título' || l.name.startsWith('Linha'))).toBe(false);
      expect(r.notes.join(' ')).toMatch(new RegExp(`html ocupa ${screen.props.width}×${screen.props.height} px`));
      const v = validateProject(JSON.parse(JSON.stringify(p)));
      expect(v.ok ? [] : v.issues).toEqual([]);
      expect(lintProject(p, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn').map((i) => `${i.rule}: ${i.message}`)).toEqual([]);
    });

  it('without html: the title and support as before, no html layer and no note', () => {
    const { r, layers } = make({});
    expect(layers.some((l) => l.type === 'html')).toBe(false);
    expect(layers.map((l) => l.name)).toEqual(['Fundo', 'Painel 3D', 'Painel', 'Barra', 'Título', 'Apoio', 'Linha 1', 'Linha 2']);
    expect(r.notes).toEqual([]);
  });
});
