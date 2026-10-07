import { describe, expect, it } from 'vitest';
import { applyDefinitionEdit, componentInstances, defProblems, deleteDefinition, renameParam, renameTemplateParams } from '../../src/components/defEdit';
import { comp, defineComponent, kf, layer, project, scene } from '../../src/sdk';
import type { ComponentDef, Project } from '../../src/model/schema';

const card = () =>
  defineComponent('cartao', {
    description: 'título + cor',
    width: 600, height: 300, duration: 3, protectIn: 0.5, protectOut: 0.5,
    params: {
      titulo: { type: 'string', default: 'Olá', label: 'Título' },
      cor: { type: 'color', default: '#FBC751' },
      tam: { type: 'number', default: 60, min: 10, max: 200 },
    },
    layers: [
      layer.rect({ x: 300, y: 150, width: 600, height: 300, color: '{{params.cor}}' as string }),
      layer.text('{{params.titulo}}', { x: 300, y: 120, size: '{{params.tam}}' as unknown as number }),
      layer.text('Assinado: {{params.titulo}}!', { x: 300, y: 250, size: 24 }),
    ],
  });

function fixture(): Project {
  const def = card();
  const inner = comp('Caixa', { id: 'caixa', width: 600, height: 300, duration: 3 }, [layer.component(def, { params: { titulo: 'Dentro', cor: '#ff0000' } })]);
  return project({
    name: 'p', aspect: '16:9', components: [def], comps: [inner],
    scenes: [scene('s', 3, [
      layer.component(def, { id: 'a', params: { titulo: 'A', tam: 80 }, keys: { 'props.params.tam': [kf(0, 40), kf(1, 80)] } }),
      layer.component(def, { id: 'b', duration: 6 }),
      layer.comp(inner, { id: 'c' }),
    ])],
  });
}

describe('component definitions: pure edits', () => {
  it('renaming a param rewrites the template placeholders and every instance (params + keyframes)', () => {
    const p = fixture();
    renameParam(p, 'cartao', 'titulo', 'headline');
    const def = p.components[0];
    expect(Object.keys(def.params)).toEqual(['headline', 'cor', 'tam']); // keeps the order
    const json = JSON.stringify(def.layers);
    expect(json).toContain('{{params.headline}}');
    expect(json).toContain('Assinado: {{params.headline}}!');
    expect(json).not.toContain('params.titulo');
    const [a, , inner] = componentInstances(p, 'cartao');
    expect(a.props.params).toEqual({ headline: 'A', tam: 80 });
    expect(inner.props.params).toEqual({ headline: 'Dentro', cor: '#ff0000' }); // instance inside a comp too
    renameParam(p, 'cartao', 'tam', 'size');
    expect(Object.keys(a.keyframes)).toEqual(['props.params.size']);
  });

  it('validation: names, protect window, param keys and defaults, undeclared placeholders', () => {
    const p = fixture();
    const d = (o: Partial<ComponentDef>): ComponentDef => ({ ...p.components[0], ...o });
    expect(defProblems(d({}), p, 'cartao')).toEqual([]);
    expect(defProblems(d({ name: 'lower-third' }), p, 'cartao')[0].message).toMatch(/biblioteca/);
    expect(defProblems(d({ name: 'outro' }), { components: [...p.components, d({ name: 'outro' })] }, 'cartao')[0].message).toMatch(/já existe/);
    expect(defProblems(d({ protectIn: 2, protectOut: 1.5 }), p, 'cartao')[0]).toMatchObject({ field: 'protect' });
    expect(defProblems(d({ params: { ...p.components[0].params, 'meu-param': { type: 'string', default: '' } } }), p, 'cartao')[0].field).toBe('params.meu-param');
    expect(defProblems(d({ params: { ...p.components[0].params, modo: { type: 'enum', default: 'x', options: ['a', 'b'] } } }), p, 'cartao')[0].message).toMatch(/não está nas opções/);
    expect(defProblems(d({ params: { ...p.components[0].params, tam: { type: 'number', default: 500, min: 10, max: 200 } } }), p, 'cartao')[0].message).toMatch(/fora da faixa/);
    const { titulo: _, ...rest } = p.components[0].params;
    expect(defProblems(d({ params: rest }), p, 'cartao').map((x) => x.field)).toContain('template');
  });

  it('saving an edit: removed params leave the instances, wrong-typed values reset, sizes follow', () => {
    const p = fixture();
    const next: ComponentDef = { ...structuredClone(p.components[0]), width: 800, height: 400, params: { ...p.components[0].params, tam: { type: 'color', default: '#000000' } } };
    delete (next.params as Record<string, unknown>).cor;
    next.layers = JSON.parse(JSON.stringify(next.layers).replaceAll('{{params.cor}}', '#123456'));
    applyDefinitionEdit(p, 'cartao', next);
    const [a, b, inner] = componentInstances(p, 'cartao');
    expect(a.props.params).toEqual({ titulo: 'A' }); // tam (now a color) had a number → back to the default
    expect(a.keyframes['props.params.tam']).toBeDefined(); // still a param: its animation stays
    expect(inner.props.params).toEqual({ titulo: 'Dentro' }); // cor was removed
    expect([b.props.width, b.props.height]).toEqual([800, 400]);
  });

  it('renaming the definition through an edit points the instances at the new name', () => {
    const p = fixture();
    // the dialog's draft: params already renamed, template untouched
    const draft = structuredClone(p.components[0]);
    draft.params = Object.fromEntries(Object.entries(draft.params).map(([k, v]) => [k === 'titulo' ? 'texto' : k, v]));
    applyDefinitionEdit(p, 'cartao', { ...draft, name: 'cartao2' }, [['titulo', 'texto']]);
    expect(componentInstances(p, 'cartao')).toHaveLength(0);
    const list = componentInstances(p, 'cartao2');
    expect(list).toHaveLength(3);
    expect(list[0].props.params).toMatchObject({ texto: 'A' });
    expect(JSON.stringify(p.components[0].layers)).toContain('{{params.texto}}');
  });

  it('deleting: refused while there are instances, or every instance becomes a precomp with the same timing', async () => {
    const p = fixture();
    expect(deleteDefinition(p, 'cartao')).toEqual({ removed: false, instances: 3, comps: [] });
    expect(p.components).toHaveLength(1);
    const r = deleteDefinition(p, 'cartao', 'precomp');
    expect(r).toMatchObject({ removed: true, instances: 3 });
    expect(r.comps).toHaveLength(3); // three different param sets
    expect(p.components).toHaveLength(0);
    const b = p.scenes[0].layers.find((l) => l.id === 'b')!;
    expect(b.type).toBe('comp');
    // 6 s instance of a 3 s component, protect 0.5/0.5: in/out keep speed, the middle is stretched
    expect(b.keyframes['props.time'].map((k) => [k.time, k.value])).toEqual([[0, 0], [0.5, 0.5], [5.5, 2.5], [6, 3]]);
    const { validateProject } = await import('../../src/node/io');
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? [] : v.issues).toEqual([]);
  }, 30_000);

  it('a draft with a renamed key carries the renamed placeholders (no "undeclared param" before saving)', () => {
    const layers = [{ props: { content: 'Oi {{params.texto1}}!', color: '{{ params.cor1 }}' } }];
    const out = renameTemplateParams(layers, [['cor1', 'titulo']]);
    expect(out[0].props).toEqual({ content: 'Oi {{params.texto1}}!', color: '{{ params.titulo }}' });
    expect(layers[0].props.color).toBe('{{ params.cor1 }}'); // the original is untouched
  });
});
