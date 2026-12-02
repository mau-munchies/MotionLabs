import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/catalog';
import { previewProject } from '../../src/catalog/preview';
import { critique } from '../../src/node/critic';
import { lintProject, type LintRule } from '../../src/node/lint';
import { ease, kf, layer, project, scene } from '../../src/sdk';

/** 9:16, 1080×1920 */
const proj = (...scenes: ReturnType<typeof scene>[]) => project({ name: 't', aspect: '9:16', scenes });
const only = (p: ReturnType<typeof proj>, rule: LintRule) => lintProject(p, { rules: { [rule]: true } }).filter((i) => i.rule === rule);
const R = (o: Partial<Parameters<typeof layer.rect>[0]> = {}) => layer.rect({ x: 540, y: 960, width: 200, height: 200, color: '#fff', ...o });

describe('film-silent', () => {
  it('só sem trilha e sem vídeo com som', () => {
    const p = proj(scene('a', 4, [R()]));
    expect(only(p, 'film-silent')).toEqual([expect.objectContaining({ severity: 'info', path: 'audio', time: 0 })]);
    expect(only({ ...p, audio: [{ id: 'm', assetId: 'm', start: 0, duration: 4 }] } as never, 'film-silent')).toEqual([]);
  });
  it('é só info: não derruba o ready do crítico (overlay, GIF e PNG não levam trilha)', () => {
    const p = proj(scene('a', 4, [R()]));
    const issues = lintProject(p, { rules: { 'film-silent': true } });
    expect(issues.filter((i) => i.severity === 'warn' && i.rule === 'film-silent')).toEqual([]);
    expect(critique(p, issues).priorities.filter((x) => x.source === 'film-silent')).toEqual([]);
  });
  it('vídeo curto (< 3 s) não avisa', () => {
    expect(only(proj(scene('a', 2, [R()])), 'film-silent')).toEqual([]);
  });
});

describe('dead-zone', () => {
  it('marca o vão entre eventos, ignora o fim', () => {
    const p = proj(scene('a', 6, [R({ keys: { x: [kf(0, 300, ease.expoOut), kf(0.5, 540)] } }), R({ keys: { y: [kf(4, 900, ease.expoOut), kf(4.5, 960)] } })]));
    expect(only(p, 'dead-zone')).toEqual([
      expect.objectContaining({ severity: 'info', time: 0.5, message: expect.stringMatching(/sem evento novo por 3\.5 s \(0\.50s–4\.00s\)/) }),
    ]);
  });
  it('corte de cena e 1º segundo de componente contam como evento', () => {
    const p = proj(scene('a', 3, [R({ keys: { x: [kf(0, 300, ease.expoOut), kf(0.5, 540)] } })]), scene('b', 3, [R()]));
    // 2ª cena começa em 3 s: o balde do corte está ativo; sobram 0.5–3.0 (2.5 s) e depois 3.5–…
    const dz = only(p, 'dead-zone');
    expect(dz[0].message).toMatch(/\(0\.50s–3\.00s\)/);
  });
});

describe('tween-pace', () => {
  it('rápido e lento', () => {
    const p = proj(scene('a', 4, [R({ keys: { scale: [kf(0, 0.5, ease.expoOut), kf(3, 1)] } }), R({ keys: { x: [kf(1, 300, ease.expoOut), kf(1.1, 540)] } })]));
    expect(only(p, 'tween-pace').map((i) => [i.time, /lento|rápido/.exec(i.message)![0]])).toEqual([[0, 'lento'], [1, 'rápido']]);
  });
  it('linear e câmera não são lentos', () => {
    expect(only(proj(scene('a', 4, [R({ keys: { scale: [kf(0, 0.5), kf(3, 1)] } })])), 'tween-pace')).toEqual([]);
    expect(only(proj(scene('a', 4, [R(), layer.camera({ keys: { zoom: [kf(0, 1, ease.inOut), kf(3, 1.2)] } })])), 'tween-pace')).toEqual([]);
  });
});

describe('offscreen-most', () => {
  it('camada fora do quadro quase o tempo todo', () => {
    const i = only(proj(scene('a', 2, [R({ x: -500 })])), 'offscreen-most');
    expect(i).toHaveLength(1);
    expect(i[0].message).toBe('fora do quadro em 100% do tempo visível');
    expect(only(proj(scene('a', 2, [R()])), 'offscreen-most')).toEqual([]);
  });
});

describe('stagger-irregular', () => {
  const cards = (starts: number[]) => starts.map((s) => R({ keys: { opacity: [kf(s, 0, ease.expoOut), kf(s + 0.4, 1)] } }));
  it('sugere passo regular; regular não avisa', () => {
    expect(only(proj(scene('a', 3, cards([0, 0.1, 0.2, 0.5]))), 'stagger-irregular')[0].fix).toBe('comece em 0.00, 0.17, 0.33, 0.50 s (passo 0.17 s)');
    expect(only(proj(scene('a', 3, cards([0, 0.1, 0.2, 0.3]))), 'stagger-irregular')).toEqual([]);
  });
});

describe('camera', () => {
  it('3 movimentos, mola e duas câmeras', () => {
    const moves = layer.camera({ keys: { zoom: [kf(0, 1, ease.inOut), kf(1, 1.1)], x: [kf(2, 540, ease.inOut), kf(3, 600)] } });
    (moves.keyframes as Record<string, unknown[]>).scale.push(kf(4, 1.1, ease.inOut), kf(5, 1.2)); // 3º movimento
    const a = only(proj(scene('a', 6, [R(), moves])), 'camera');
    expect(a[0].severity).toBe('warn');
    expect(a[0].message).toMatch(/3 movimentos/);
    expect(a[0].message).toContain('(0.00–1.00 s, 2.00–3.00 s, 4.00–5.00 s)');
    expect(only(proj(scene('a', 2, [R(), layer.camera({ keys: { zoom: [kf(0, 1, ease.bouncy), kf(1, 1.2)] } })])), 'camera')[0].message).toMatch(/mola/);
    expect(only(proj(scene('a', 2, [R(), layer.camera({}), layer.camera({})])), 'camera')[0].message).toMatch(/duas câmeras/);
  });
  it('até 2 movimentos suaves não avisam', () => {
    const c = layer.camera({ keys: { zoom: [kf(0, 1, ease.inOut), kf(1, 1.1)], x: [kf(2, 540, ease.inOut), kf(3, 600)] } });
    expect(only(proj(scene('a', 6, [R(), c])), 'camera')).toEqual([]);
  });
  it('receitas de cena do catálogo: nenhum warn de camera', () => {
    for (const r of CATALOG.filter((x) => x.category === 'cena' && x.target === 'scene' && !x.edit))
      expect(lintProject(previewProject(r).project).filter((i) => i.rule === 'camera'), r.id).toEqual([]);
  });
});
