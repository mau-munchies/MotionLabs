import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ComponentDef } from '../../src/model/schema';
import { addComponent, componentDefProblems, componentLayer, formatComponents, listComponents } from '../../src/node/component';
import { createProject, readProject, validateProject } from '../../src/node/io';
import { project, scene } from '../../src/sdk';

const SELO: ComponentDef = {
  name: 'selo', width: 300, height: 300, duration: 2, protectIn: 0.6, protectOut: 0,
  params: { label: { type: 'string', default: 'NOVO' }, color: { type: 'color', default: '#FF7A45' }, logo: { type: 'asset', default: '' } },
  layers: [
    { type: 'shape', name: 'disco', x: 150, y: 150, props: { shape: 'ellipse', width: 260, height: 260, color: '{{params.color}}', cornerRadius: 0, strokeColor: '#ffffff', strokeWidth: 6 } },
    { type: 'text', name: 'texto', x: 150, y: 150, props: { content: 'Só {{params.label}}', fontFamily: 'Inter', fontSize: 72, fontWeight: 800, lineHeight: 1, letterSpacing: 0, align: 'center', color: '#ffffff' } },
  ],
};

describe('components: listing and definition checks', () => {
  it('lists built-ins and the project ones, with protected segments', () => {
    const all = listComponents({ components: [SELO] });
    expect(all[0]).toMatchObject({ name: 'selo', source: 'project', width: 300, protectIn: 0.6 });
    expect(all.some((c) => c.name === 'lower-third' && c.source === 'builtin')).toBe(true);
    expect(formatComponents(all)).toMatch(/selo {2}\[do projeto · 300×300 · 2s · protege 0\.6s no início/);
    expect(formatComponents(all)).toMatch(/logo \(asset \(id de imagem\)/);
  });

  it('flags undeclared placeholders, layers that do not expand and protected segments longer than the component', () => {
    expect(componentDefProblems(SELO, 'c')).toEqual([]);
    const undeclared = { ...SELO, layers: [...SELO.layers, { type: 'text', props: { content: '{{params.nada}}' } }] };
    expect(componentDefProblems(undeclared, 'c')[0]).toMatchObject({ path: 'c.layers', message: expect.stringMatching(/\{\{params\.nada\}\}/) });
    const broken = { ...SELO, params: { ...SELO.params, w: { type: 'string' as const, default: 'largo' } },
      layers: [{ ...SELO.layers[0], props: { ...(SELO.layers[0].props as object), width: '{{params.w}}' } }] };
    expect(componentDefProblems(broken, 'c')[0].message).toMatch(/camada inválida.*com os parâmetros padrão/);
    expect(componentDefProblems({ ...SELO, protectIn: 1.5, protectOut: 1 }, 'c')[0].message).toMatch(/passa da duração/);
  });
});

describe('validateProject: component definitions and instances', () => {
  const build = (o: { components?: ComponentDef[]; ref?: string; params?: Record<string, unknown> }) => {
    const p = project({ name: 'v', aspect: '9:16', scenes: [scene('a', 3, [])] }) as unknown as Record<string, unknown> & { scenes: { layers: unknown[] }[] };
    p.components = o.components ?? [];
    p.scenes[0].layers.push(componentLayer(o.ref ?? 'lower-third', { width: 900, height: 220, duration: 3 }, { x: 540, y: 960, params: o.params }));
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    return r.ok ? [] : r.issues;
  };

  it('accepts built-ins and project components', () => {
    expect(build({ params: { name: 'Ana' } })).toEqual([]);
    expect(build({ ref: 'selo', components: [SELO], params: { label: 'v2' } })).toEqual([]);
  });

  it('reports unknown refs, bad params, missing assets, duplicate and broken definitions', () => {
    expect(build({ ref: 'nada' })[0]).toMatchObject({ path: 'scenes[0].layers[0].props.ref', message: expect.stringMatching(/componente inexistente: nada \(existem: .*lower-third/) });
    expect(build({ params: { accent: 'azul', zz: 1 } }).map((i) => i.path)).toEqual(['scenes[0].layers[0].props.params.accent', 'scenes[0].layers[0].props.params.zz']);
    expect(build({ ref: 'selo', components: [SELO], params: { logo: 'as_nao' } })).toEqual([
      { path: 'scenes[0].layers[0].props.params.logo', message: 'asset inexistente: as_nao' },
    ]);
    const dup = build({ ref: 'selo', components: [SELO, SELO] });
    expect(dup).toEqual([{ path: 'components[1].name', message: 'componente duplicado: selo' }]);
    const undeclared = { ...SELO, layers: [{ type: 'text', props: { content: '{{params.nada}}' } }] };
    expect(build({ ref: 'selo', components: [undeclared as ComponentDef] }).map((i) => i.path)).toContain('components[0].layers');
  });
});

describe('addComponent', () => {
  it('saves a definition, places an instance, refuses duplicates and broken definitions (nothing written)', () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-comp-')), 'p.motion');
    createProject(dir, { aspect: '9:16', duration: 3 });
    const r = addComponent(dir, SELO, { place: { params: { label: 'QA' }, y: 400 } });
    expect(r.layer).toMatchObject({ type: 'component', y: 400, duration: 2, props: { ref: 'selo', params: { label: 'QA' }, width: 300, height: 300 } });
    expect(readProject(dir).components.map((c) => c.name)).toEqual(['selo']);
    expect(() => addComponent(dir, SELO)).toThrow(/já existe/);
    expect(() => addComponent(dir, { ...SELO, name: 'ruim', layers: [{ type: 'text', props: { content: '{{params.zz}}' } }] })).toThrow(/nada foi gravado/);
    expect(readProject(dir).components).toHaveLength(1);
    addComponent(dir, { ...SELO, duration: 3 }, { replace: true });
    expect(readProject(dir).components[0].duration).toBe(3);
  });
});

describe('QA batches 3–4', () => {
  const withComponents = (components: unknown[], layers: unknown[] = []) => {
    const p = project({ name: 'q', aspect: '9:16', scenes: [scene('a', 3, [])] }) as unknown as Record<string, unknown> & { scenes: { layers: unknown[] }[] };
    p.components = components;
    p.scenes[0].layers.push(...layers);
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    return r.ok ? [] : r.issues;
  };
  const inst = (ref: string) => ({ type: 'component', name: 'eu', x: 150, y: 100, props: { ref, params: {}, width: 300, height: 200 } });
  const rect = (o: Record<string, unknown> = {}) => ({ type: 'shape', x: 150, y: 100, props: { shape: 'rect', width: 100, height: 100, color: '#ffffff', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 }, ...o });
  const def = (name: string, layers: unknown[]) => ({ name, width: 300, height: 200, duration: 2, protectIn: 0, protectOut: 0, params: {}, layers });

  it('component recursion, direct and mutual (P2-8)', () => {
    expect(withComponents([def('qa.loop', [rect(), inst('qa.loop')])])).toEqual([
      { path: 'components[0].layers[1].props.ref', message: 'componente qa.loop contém a si mesmo (qa.loop → qa.loop)' },
    ]);
    expect(withComponents([def('qa.a', [inst('qa.b')]), def('qa.b', [inst('qa.a')])]).map((i) => i.message)).toEqual([
      'componente qa.a contém a si mesmo (qa.a → qa.b → qa.a)', 'componente qa.b contém a si mesmo (qa.b → qa.a → qa.b)',
    ]);
  });

  it('template references: cycles and targets outside the template (P2-9, P3-13)', () => {
    expect(withComponents([def('qa.c', [rect({ id: 'p1', parent: 'p2' }), rect({ id: 'p2', parent: 'p1' })])]).map((i) => [i.path, i.message])).toEqual([
      ['components[0].layers[0].parent', 'ciclo de parenting: p1 → p2 → p1'], ['components[0].layers[1].parent', 'ciclo de parenting: p2 → p1 → p2'],
    ]);
    const out = withComponents([def('qa.c', [rect({ expressions: { x: { type: 'link', layer: 'fundo', prop: 'x' } } }), rect({ parent: 'zz' })])]);
    expect(out.map((i) => i.path)).toEqual(['components[0].layers[0].expressions["x"]', 'components[0].layers[1].parent']);
    expect(out[0].message).toMatch(/não é uma camada deste componente/);
  });

  it('keyframes on a default param are accepted; bad ones list props.params.* (P2-7)', () => {
    const lt = componentLayer('lower-third', { width: 900, height: 220, duration: 3 }, { x: 540, y: 960 }) as unknown as { keyframes: Record<string, unknown> };
    lt.keyframes['props.params.accent'] = [{ id: 'k', time: 0, value: '#ff0000', easing: { type: 'linear' } }, { id: 'k2', time: 1, value: '#00ff00', easing: { type: 'linear' } }];
    expect(withComponents([], [lt])).toEqual([]);
    lt.keyframes = { 'props.params.nada': [{ id: 'k', time: 0, value: 1, easing: { type: 'linear' } }] };
    expect(withComponents([], [lt])[0].message).toMatch(/Animáveis: .*props\.params\.accent/);
  });

  it('the studio save refuses what validate refuses (P2-7)', async () => {
    const { writeProject: serverWrite } = await import('../../server/files');
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-save-')), 'p.motion');
    const p = project({ name: 'q', aspect: '9:16', scenes: [scene('a', 2, [])] }) as unknown as { components: unknown[] };
    p.components = [def('qa.loop', [inst('qa.loop')])];
    expect(() => serverWrite(dir, p as never)).toThrow(/contém a si mesmo/);
    expect(fs.existsSync(path.join(dir, 'project.json'))).toBe(false);
  });
});
