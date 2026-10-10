// Ready-made styles — dev2's surfaces: CLI/MCP text, createProject { style }, lint off-style / style-never.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { formatStyle, formatStyleList, requireStyle } from '../../src/node/styles';
import { STYLE_IDS, STYLES } from '../../src/styles';
import { styleDemo } from '../../src/styles/demo';
import { layer, project, scene } from '../../src/sdk';

const styled = (style: string, layers: unknown[]) => {
  const p = project({ name: 's', aspect: '9:16', scenes: [scene('a', 3, layers as never[])] });
  return { ...p, settings: { ...p.settings, style } } as typeof p;
};
const rules = (p: ReturnType<typeof styled>, rule: string) => lintProject(p).filter((i) => i.rule === rule);

describe('styles: list, detail, createProject', () => {
  it('the list has every style with "quando usar"; the detail has fonts, palette and the "Nunca"', () => {
    const list = formatStyleList();
    for (const id of STYLE_IDS) expect(list).toContain(`${id}`);
    const d = formatStyle(STYLES['premium-suave']);
    expect(d).toMatch(/título\s+DM Serif Display/);
    expect(d).toMatch(/Paleta: fundo #F7F2EA/);
    expect(d).toMatch(/Nunca: /);
    expect(() => requireStyle('nope')).toThrow(/estilo inexistente: nope \(existem: tech-ousado/);
  });

  it('createProject { style } records the style and starts on its background; an unknown id is refused', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-style-'));
    try {
      const { project: p } = createProject(path.join(dir, 'a.motion'), { style: 'tech-ousado', aspect: '9:16' });
      expect(p.settings.style).toBe('tech-ousado');
      expect(p.settings.background).toBe(STYLES['tech-ousado'].palette.background);
      expect(() => createProject(path.join(dir, 'b.motion'), { style: 'nope' })).toThrow(/estilo inexistente/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('lint: off-style (info)', () => {
  const t = STYLES['tech-ousado'];
  it('a font outside the style and a color outside the palette, once each; palette colors with alpha pass', () => {
    const p = styled('tech-ousado', [
      layer.text('Título', { x: 540, y: 600, size: 140, font: 'Playfair Display', color: t.palette.ink }),
      layer.text('Outro', { x: 540, y: 900, size: 140, font: 'Playfair Display', color: '#FF0088' }),
      layer.rect({ x: 540, y: 1300, width: 600, height: 200, color: `${t.palette.signature}55` }),
    ]);
    const off = rules(p, 'off-style');
    expect(off.filter((i) => /fonte "Playfair Display"/.test(i.message))).toHaveLength(1);
    expect(off.filter((i) => /cor #FF0088/.test(i.message))).toHaveLength(1);
    expect(off.every((i) => i.severity === 'info')).toBe(true);
    expect(off.some((i) => /55/.test(i.message))).toBe(false);
  });
  it('without settings.style nothing is checked', () => {
    const p = project({ name: 'n', aspect: '9:16', scenes: [scene('a', 3, [layer.text('x', { font: 'Playfair Display', color: '#FF0088' })] as never[])] });
    expect(lintProject(p).filter((i) => i.rule === 'off-style' || i.rule === 'style-never')).toEqual([]);
  });
});

describe('lint: style-never (warn)', () => {
  it('tech-ousado: every headline in Inter/Space Grotesk alone; one headline in the display font is enough', () => {
    const generic = styled('tech-ousado', [layer.text('Seu app', { x: 540, y: 700, size: 160, font: 'Inter' })]);
    expect(rules(generic, 'style-never')).toEqual([expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/todos os títulos/) })]);
    const ok = styled('tech-ousado', [layer.text('Seu app', { x: 540, y: 700, size: 160, font: 'Inter' }), layer.text('NOVO', { x: 540, y: 400, size: 200, font: 'Unbounded' })]);
    expect(rules(ok, 'style-never')).toEqual([]);
  });
  it('a caps-font rule, a forbidden procedural and too many strong colors', () => {
    const ludico = STYLES['ludico-jovem'].never.rules.find((r) => r.kind === 'caps-font');
    if (ludico && ludico.kind === 'caps-font') {
      const p = styled('ludico-jovem', [layer.text('GRITANDO', { x: 540, y: 700, size: 160, font: ludico.fonts[0] })]);
      expect(rules(p, 'style-never')).toEqual(expect.arrayContaining([expect.objectContaining({ message: expect.stringMatching(/CAIXA ALTA/) })]));
    }
    const premium = styled('premium-suave', [layer.procedural('fx.glitch', { x: 540, y: 960, width: 1080, height: 1920 })]);
    expect(rules(premium, 'style-never')).toEqual(expect.arrayContaining([expect.objectContaining({ message: expect.stringMatching(/procedural fx\.glitch/) })]));
    const varejo = styled('varejo-energetico', ['#FF0000', '#00AA00', '#0044FF', '#AA00FF', '#FF8800'].map((c, i) => layer.rect({ x: 200 + i * 150, y: 960, width: 100, height: 100, color: c })));
    expect(rules(varejo, 'style-never')).toEqual(expect.arrayContaining([expect.objectContaining({ message: expect.stringMatching(/cores fortes/) })]));
  });
});

describe('the demo of every style follows its own style', () => {
  it.each(STYLE_IDS)('%s: no off-style, no style-never', (id) => {
    expect(lintProject(styleDemo(id)).filter((i) => i.rule === 'off-style' || i.rule === 'style-never').map((i) => i.message)).toEqual([]);
  }, 30_000); // a full ~15 s project through the whole lint
});
