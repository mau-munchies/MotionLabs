import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseMotionSpec, type MotionSpec } from '../../src/model/motionSpec';
import { checkMotionSpec, lintProject } from '../../src/node/lint';
import { ease, kf, layer, project, scene } from '../../src/sdk';

const proj = (...scenes: ReturnType<typeof scene>[]) => project({ name: 't', aspect: '9:16', scenes });
const logo = (start: number) => layer.rect({ id: 'logo', name: 'Logo', x: 540, y: 960, width: 300, height: 300, start, color: '#fff' });
const p = proj(scene('a', 4, [logo(2.1), layer.text('CTA', { id: 'cta', x: 540, y: 1500, size: 90 })]));
/** a spec já no formato de saída do parse (maxStill preenchido) */
const spec = (checks: unknown[]) => ({ checks }) as MotionSpec;

const dirs: string[] = [];
const tmpDir = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-spec-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('motion-spec: schema', () => {
  it('exatamente uma chave por item; padrões; mensagens em pt-BR', () => {
    expect(parseMotionSpec({ checks: [{ keepsMoving: { start: 0, end: 3 } }] })).toMatchObject({ spec: { checks: [{ keepsMoving: { maxStill: 1 } }] } });
    expect(parseMotionSpec({ checks: [{ appearsBy: { layer: 'a', t: 1 }, before: { layer: 'a', other: 'b' } }] })).toEqual({ error: expect.stringMatching(/exatamente uma/) });
    expect(parseMotionSpec({ checks: [{}] })).toEqual({ error: expect.stringMatching(/exatamente uma/) });
    expect(parseMotionSpec({ checks: [{ appearsBy: {} }] })).toEqual({ error: 'checks[0].appearsBy.layer: falta' });
    expect(parseMotionSpec({ checks: [{ appearsBy: { layer: 'a', t: 1 }, nada: 1 }] })).toEqual({ error: expect.stringMatching(/chave desconhecida: nada/) });
    expect(parseMotionSpec({ checks: [{ keepsMoving: { start: 3, end: 1 } }] })).toEqual({ error: expect.stringMatching(/end precisa ser maior/) });
    expect(parseMotionSpec({ checks: Array.from({ length: 51 }, () => ({ appearsBy: { layer: 'a', t: 1 } })) })).toHaveProperty('error');
  });
});

describe('motion-spec: checkMotionSpec', () => {
  it('appearsBy falha com o número e a folga', () => {
    const [r] = checkMotionSpec(p, spec([{ appearsBy: { layer: 'Logo', t: 1.5 } }]));
    expect(r).toMatchObject({
      state: 'fail', time: 2.1, id: 'appearsBy Logo', kind: 'appearsBy',
      detail: '"Logo" só aparece inteiro em 2.10s (pedido: até 1.50s)',
      fix: expect.stringMatching(/^pouse "Logo" até 1\.40s \(folga 0\.10 s\)/),
    });
    expect(checkMotionSpec(p, spec([{ appearsBy: { layer: 'Logo', t: 2.1 } }]))[0].state).toBe('pass');
  });

  it('before e staysInFrame', () => {
    const out = checkMotionSpec(p, spec([{ before: { layer: 'cta', other: 'Logo' } }, { staysInFrame: { layer: 'Logo' } }]));
    expect(out.map((r) => r.state)).toEqual(['pass', 'pass']);
    const [r] = checkMotionSpec(p, spec([{ before: { layer: 'Logo', other: 'cta' } }]));
    expect(r).toMatchObject({ state: 'fail', detail: expect.stringContaining('"Logo"') });
  });

  it('camada errada sugere; procedural e camada de composição ficam unverified', () => {
    expect(checkMotionSpec(p, spec([{ appearsBy: { layer: 'Lgoo', t: 1 } }]))[0]).toMatchObject({ state: 'fail', detail: expect.stringMatching(/você quis dizer "Logo"/) });
    const q = proj(scene('a', 2, [layer.procedural('chart.bars', { id: 'g', x: 540, y: 960, width: 600, height: 600 })]));
    expect(checkMotionSpec(q, spec([{ appearsBy: { layer: 'g', t: 1 } }]))[0]).toMatchObject({ state: 'unverified', detail: expect.stringMatching(/procedural desenha o próprio conteúdo/) });
    const c = { ...p, comps: [{ id: 'c1', name: 'Tela', width: 100, height: 100, duration: 2, layers: [layer.rect({ id: 'dentro', name: 'Dentro', width: 10, height: 10, color: '#fff' })] }] } as never;
    expect(checkMotionSpec(c, spec([{ appearsBy: { layer: 'Dentro', t: 1 } }]))[0]).toMatchObject({ state: 'unverified', detail: expect.stringMatching(/camada dentro de composição/) });
  });

  it('staysInFrame: tocar a borda passa com o detalhe; sair falha', () => {
    const at = (x: number) => proj(scene('a', 3, [layer.rect({ id: 'r', name: 'R', x, y: 960, width: 200, height: 200, color: '#fff' })]));
    expect(checkMotionSpec(at(540), spec([{ staysInFrame: { layer: 'R' } }]))[0]).toMatchObject({ state: 'pass', detail: expect.not.stringMatching(/borda/) });
    // x = 985 → caixa 885–1085 em 1080 px: 5 px fora
    expect(checkMotionSpec(at(985), spec([{ staysInFrame: { layer: 'R' } }]))[0]).toMatchObject({ state: 'pass', detail: expect.stringMatching(/^toca a borda \(5 px em 0\.00s\)/) });
    // x = 1040 → 60 px fora
    expect(checkMotionSpec(at(1040), spec([{ staysInFrame: { layer: 'R' } }]))[0]).toMatchObject({ state: 'fail', detail: expect.stringMatching(/60 px/) });
  });

  it('keepsMoving mede o maior vão', () => {
    const box = { x: 540, y: 960, width: 600, height: 600, color: '#fff' };
    const q = proj(scene('a', 6, [
      layer.rect({ id: 'r', name: 'R', ...box, keys: { x: [kf(0, 300, ease.expoOut), kf(0.5, 540)] } }),
      layer.rect({ id: 's', name: 'S', ...box, keys: { y: [kf(4, 800, ease.expoOut), kf(4.5, 960)] } }),
    ]));
    const [r, ok, byLayer] = checkMotionSpec(q, spec([
      { keepsMoving: { start: 0, end: 6, maxStill: 1 } },
      { keepsMoving: { start: 0, end: 6, maxStill: 4 } },
      { keepsMoving: { start: 0, end: 2, layer: 'S', maxStill: 1 } },
    ]));
    expect(r.state).toBe('fail');
    expect(r.time).toBeLessThan(0.6);
    expect(r.detail).toMatch(/entre 0\.\d\ds e [34]\.\d\ds \(pedido: até 1 s\)/);
    expect(ok.state).toBe('pass');
    expect(byLayer.state).toBe('fail');
  });
});

describe('motion-spec: lint', () => {
  it('lint lê motion-spec.json do projeto; arquivo inválido é erro', () => {
    const dir = tmpDir();
    expect(lintProject(p, { dir }).filter((i) => i.rule === 'motion-spec')).toEqual([]);
    fs.writeFileSync(path.join(dir, 'motion-spec.json'), JSON.stringify({ checks: [{ id: 'logo-cedo', appearsBy: { layer: 'Logo', t: 1.5 } }] }));
    expect(lintProject(p, { dir }).filter((i) => i.rule === 'motion-spec')).toEqual([expect.objectContaining({ severity: 'warn', path: 'motion-spec.json#logo-cedo', time: 2.1 })]);
    fs.writeFileSync(path.join(dir, 'motion-spec.json'), '{"checks":[{"appearsBy":{}}]}');
    expect(lintProject(p, { dir }).find((i) => i.rule === 'motion-spec')).toMatchObject({ severity: 'error', message: expect.stringMatching(/^motion-spec\.json inválido: /) });
    fs.writeFileSync(path.join(dir, 'motion-spec.json'), '{nope');
    expect(lintProject(p, { dir }).find((i) => i.rule === 'motion-spec')?.severity).toBe('error');
  });

  it('opts.spec tem prioridade sobre o arquivo; null desliga', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'motion-spec.json'), JSON.stringify({ checks: [{ appearsBy: { layer: 'Logo', t: 1.5 } }] }));
    const mine = (t: number) => spec([{ appearsBy: { layer: 'Logo', t } }]);
    expect(lintProject(p, { dir, spec: mine(3) }).filter((i) => i.rule === 'motion-spec')).toEqual([]);
    expect(lintProject(p, { dir, spec: null }).filter((i) => i.rule === 'motion-spec')).toEqual([]);
    expect(lintProject(p, { spec: mine(1) }).filter((i) => i.rule === 'motion-spec')).toHaveLength(1);
  });
});
