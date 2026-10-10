// v1.3 B5: variables — the video as a template. Resolution, lint, CSV and the batch of variations.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { resolveVariables, variableRefs } from '../../src/model/variables';
import { lintProject } from '../../src/node/lint';
import { applyVariables, makeVariants, parseCsv, readVariantTable } from '../../src/node/variants';
import { readProject, validateProject, writeProject } from '../../src/node/io';
import { layer, project, scene, variable, vref } from '../../src/sdk';

const make = () =>
  project({
    name: 'Anúncio',
    aspect: '9:16',
    assets: [{ id: 'img-a', originalName: 'a.png', relativePath: 'assets/a.png', type: 'image', hash: 'h', width: 10, height: 10 }],
    variables: [
      variable('produto', { type: 'text', value: 'Café', label: 'Produto' }),
      variable('preco', { type: 'text', value: 'R$ 49' }),
      variable('cor', { type: 'color', value: '#C28A0A' }),
      variable('foto', { type: 'image', value: 'img-a' }),
      variable('n', { type: 'number', value: 3 }),
    ],
    scenes: [
      scene('A', 3, [
        layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: vref('cor') }),
        layer.text(`${vref('produto')} por ${vref('preco')}`, { name: 'Título', x: 540, y: 900, size: 80 }),
        layer.text(`${vref('n')} sabores`, { name: 'Sabores', x: 540, y: 1100, size: 60 }),
        layer.html(`<b>{{var.produto}}</b>`, { name: 'Html', x: 540, y: 400, width: 600, height: 200, css: 'b{color:{{var.cor}}}' }),
        layer.image(vref('foto'), { name: 'Foto', x: 540, y: 1500, width: 300, height: 300 }),
      ]),
    ],
  });

const texts = (p: ReturnType<typeof make>) => p.scenes[0].layers.map((l) => (l.type === 'text' ? l.props.content : ''));

describe('resolveVariables', () => {
  it('fills text, html, color and image id; numbers interpolate in texts', () => {
    const r = resolveVariables(make());
    const ls = r.scenes[0].layers;
    expect(texts(r)).toContain('Café por R$ 49');
    expect(texts(r)).toContain('3 sabores');
    expect(JSON.stringify(ls[0])).toContain('"#C28A0A"');
    expect(ls[3].type === 'html' && ls[3].props.html).toBe('<b>Café</b>');
    expect(ls[3].type === 'html' && ls[3].props.css).toBe('b{color:#C28A0A}');
    expect(ls[4].type === 'image' && ls[4].props.assetId).toBe('img-a');
  });
  it('overrides replace the declared value; the input is never mutated', () => {
    const p = make();
    const before = JSON.stringify(p);
    const r = resolveVariables(p, { produto: 'Tea', cor: '#112233', n: 5 });
    expect(texts(r)).toContain('Tea por R$ 49');
    expect(texts(r)).toContain('5 sabores');
    expect(JSON.stringify(p)).toBe(before);
  });
  it('no variables → the very same object (nothing changes for old projects)', () => {
    const p = project({ name: 'x', scenes: [scene('a', 1, [layer.text('{{var.x}}', {})])] });
    expect(resolveVariables(p)).toBe(p);
  });
  it('html values are escaped so a text cannot break the markup', () => {
    const r = resolveVariables(make(), { produto: '<i>A&B</i>' });
    const h = r.scenes[0].layers[3];
    expect(h.type === 'html' && h.props.html).toBe('<b>&lt;i&gt;A&amp;B&lt;/i&gt;</b>');
  });
  it('validates with the placeholders in place (color and image id)', () => {
    const v = validateProject(JSON.parse(JSON.stringify(make())));
    expect(v.ok).toBe(true);
  });
});

describe('lint of variables', () => {
  it('an undeclared reference warns; a declared one nobody uses is info', () => {
    const p = make();
    p.variables!.sobra = { type: 'text', value: 'x' };
    const l = p.scenes[0].layers[1];
    if (l.type === 'text') l.props.content = '{{var.produto}} {{var.Preco}} {{var.fantasma}}';
    const issues = lintProject(p);
    const unknown = issues.filter((i) => i.rule === 'variable-unknown');
    expect(unknown.map((i) => i.message).join('|')).toMatch(/Preco/);
    expect(unknown.every((i) => i.severity === 'warn')).toBe(true);
    expect(unknown.find((i) => /Preco/.test(i.message))!.fix).toMatch(/preco/);
    expect(issues.find((i) => i.rule === 'variable-unused' && i.path === 'variables.sobra')).toMatchObject({ severity: 'info', path: 'variables.sobra' });
    expect(variableRefs(p).get('produto')).toBeGreaterThan(0);
  });
  it('lints the text as it will be drawn: a very long value leaves the frame', () => {
    const p = make();
    const issues = lintProject(applyVariables(p, { produto: 'Cafeteira italiana de alumínio com tampa de vidro temperado e cabo ergonômico' }, { keep: true }));
    expect(issues.some((i) => i.rule === 'text-out-of-frame')).toBe(true);
    expect(lintProject(p).some((i) => i.rule === 'text-out-of-frame')).toBe(false);
  });
});

describe('table and batch', () => {
  it('parses CSV with quotes, commas, line breaks, accents, semicolons and BOM', () => {
    const rows = parseCsv('﻿nome,produto,preco\r\npt,"Café, moído","R$ 49,90"\r\nes,"""Café"" de la casa","1\n2"\r\n');
    expect(rows).toEqual([
      { nome: 'pt', produto: 'Café, moído', preco: 'R$ 49,90' },
      { nome: 'es', produto: '"Café" de la casa', preco: '1\n2' },
    ]);
    expect(parseCsv('nome;produto\nfr;Café crème')).toEqual([{ nome: 'fr', produto: 'Café crème' }]);
  });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-variants-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('makeVariants: 2 rows → 2 valid projects, each linted; a bad row reports its own error', () => {
    const src = path.join(tmp, 'modelo.motion');
    fs.mkdirSync(src, { recursive: true });
    writeProject(src, make());
    const csv = path.join(tmp, 'tabela.csv');
    fs.writeFileSync(csv, 'nome,produto,preco,n\nportugues,Café,"R$ 49,90",2\ningles,"Tea, loose leaf",$12,\nruim,x,y,muitos\n');
    const r = makeVariants(src, readVariantTable(csv), { outDir: path.join(tmp, 'out') });
    expect(r.variants.map((v) => v.name)).toEqual(['portugues', 'ingles', 'ruim']);
    expect(r.variants[2].error).toMatch(/"n" é número/);
    for (const v of r.variants.slice(0, 2)) {
      expect(v.error).toBeUndefined();
      const written = readProject(v.dir);
      expect(validateProject(JSON.parse(fs.readFileSync(path.join(v.dir, 'project.json'), 'utf8'))).ok).toBe(true);
      expect(written.name).toBe(v.name);
    }
    const pt = resolveVariables(readProject(r.variants[0].dir));
    expect(texts(pt)).toContain('Café por R$ 49,90');
    expect(texts(pt)).toContain('2 sabores');
    expect(texts(resolveVariables(readProject(r.variants[1].dir)))).toContain('Tea, loose leaf por $12');
    // the source is untouched, and a variation can be re-run only with force
    expect(readProject(src).variables!.produto.value).toBe('Café');
    expect(makeVariants(src, [{ nome: 'portugues' }], { outDir: path.join(tmp, 'out') }).variants[0].error).toMatch(/já existe/);
  });

  it('applyVariables resolves fully by default and rejects unknown names', () => {
    const r = applyVariables(make(), { produto: 'Chá' });
    expect(r.variables).toBeUndefined();
    expect(JSON.stringify(r)).not.toContain('{{var.');
    expect(() => applyVariables(make(), { nada: 'x' })).toThrow(/desconhecidas/);
  });
});
