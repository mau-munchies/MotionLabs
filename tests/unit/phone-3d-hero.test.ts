import { describe, expect, it } from 'vitest';
import { applyRecipe, getRecipe } from '../../src/catalog';
import type { Layer } from '../../src/model/schema';
import { validateProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { MAT, PHONE_SCREEN, builtinMesh, builtinModel } from '../../src/render/model3d/builtin';
import { decodedTexture } from '../../src/render/model3d/mesh';
import { rasterize } from '../../src/render/model3d/raster';
import { comp, layer, project, scene } from '../../src/sdk';

const make = (aspect: '9:16' | '16:9' | '1:1', params: Record<string, unknown> = {}) => {
  const p = project({ name: 'phone', aspect, background: '#0E1016', scenes: [scene('a', getRecipe('phone-3d-hero')!.preview?.duration ?? 4, [])] });
  const r = applyRecipe(p, 'phone-3d-hero', params, { scene: 0 });
  return { p, added: r.added };
};
const valid = (p: unknown) => {
  const r = validateProject(JSON.parse(JSON.stringify(p)));
  return r.ok ? [] : r.issues;
};

describe('celular (built-in shape)', () => {
  it('has a screen panel of the phone-frame screen ratio (564 × 1204) with uv 0..1, on the front face', () => {
    const m = builtinMesh('celular');
    expect(PHONE_SCREEN.w / PHONE_SCREEN.h).toBeCloseTo(564 / 1204, 6);
    const screenTris = [...m.triMaterial.keys()].filter((t) => m.triMaterial[t] === MAT.screen);
    expect(screenTris.length).toBeGreaterThan(10);
    let u0 = 1, u1 = 0, v0 = 1, v1 = 0, zMin = Infinity;
    for (const t of screenTris)
      for (let k = 0; k < 3; k++) {
        const i = m.indices[t * 3 + k];
        u0 = Math.min(u0, m.uvs![i * 2]); u1 = Math.max(u1, m.uvs![i * 2]);
        v0 = Math.min(v0, m.uvs![i * 2 + 1]); v1 = Math.max(v1, m.uvs![i * 2 + 1]);
        zMin = Math.min(zMin, m.positions[i * 3 + 2]);
        expect(m.normals[i * 3 + 2]).toBeCloseTo(1); // faces the viewer
      }
    expect([u0, u1, v0, v1].map((x) => Math.round(x * 1000) / 1000)).toEqual([0, 1, 0, 1]);
    expect(zMin).toBeGreaterThanOrEqual(m.max[2] - 0.051);
    expect(m.indices.length / 3).toBeLessThan(8000);
  });

  it('the screen is unlit: it shows the texture as it is (no light, no rim), glass highlights aside', () => {
    const tex = decodedTexture(2, 2, new Uint8Array([200, 40, 40, 255, 200, 40, 40, 255, 200, 40, 40, 255, 200, 40, 40, 255]), 'clamp', 'clamp');
    const s = 120, Wd = 200, Hd = 320;
    const r = rasterize({
      mesh: builtinModel('celular', { color: '#202020', accentColor: '#cccccc', finish: 'metal' }, 0), textures: [tex],
      modelView: [s, 0, 0, 0, 0, -s, 0, 0, 0, 0, -s, 0, Wd / 2, Hd / 2, 0, 1], f: 2000, cx: Wd / 2, cy: Hd / 2, screen: [1, 0, 0, 1, 0, 0],
      clip: { x0: 0, y0: 0, x1: Wd, y1: Hd }, ss: 2,
      // dark ambient, a strong rim: a lit material would come out dark or tinted, the screen must not
      shade: { sky: [0.02, 0.02, 0.02], ground: [0, 0, 0], up: [0, -1, 0], lights: [], rim: [1, 1, 1], rimPower: 1, specular: 1, exposure: 1, flat: false, cull: true },
    })!;
    const o = ((Hd / 2 - r.y) * r.w + (Wd / 2 - r.x)) * 4;
    expect([...r.rgba.slice(o, o + 4)]).toEqual([200, 40, 40, 255]);
  });

  it('validates the screen reference: a missing composition, or a screen on something that is not the phone shape', () => {
    const ui = comp('Tela', { width: 564, height: 1204, duration: 2, id: 'cp_tela' }, [layer.rect({ x: 282, y: 602, width: 564, height: 1204, color: '#ffffff' })]);
    const ok = project({ name: 'x', aspect: '9:16', comps: [ui], scenes: [scene('s', 2, [layer.model({ shape: 'celular' }, { x: 540, y: 960, screen: ui })])] });
    expect(valid(ok)).toEqual([]);
    const missing = project({ name: 'x', aspect: '9:16', scenes: [scene('s', 2, [layer.model({ shape: 'celular' }, { x: 540, y: 960, screen: 'cp_nada' })])] });
    const msgs = (p: unknown) => valid(p).map((i) => i.message).join(' | ');
    expect(msgs(missing)).toMatch(/composição da tela inexistente: cp_nada/);
    const wrong = project({ name: 'x', aspect: '9:16', comps: [ui], scenes: [scene('s', 2, [layer.model({ shape: 'frasco' }, { x: 540, y: 960, screen: ui })])] });
    expect(msgs(wrong)).toMatch(/só vale para a forma pronta shape: "celular"/);
    // a screen that shows a comp holding the phone itself is a recursion
    const loop = comp('Loop', { width: 564, height: 1204, duration: 2, id: 'cp_loop' }, [layer.model({ shape: 'celular' }, { x: 282, y: 602, screen: 'cp_loop' })]);
    expect(msgs(project({ name: 'x', aspect: '9:16', comps: [loop], scenes: [scene('s', 2, [])] }))).toMatch(/recursão de composições/);
  });
});

describe('phone-3d-hero', () => {
  for (const aspect of ['9:16', '16:9', '1:1'] as const)
    it(`${aspect}: validates and lints clean, still ending and final hold included`, () => {
      const { p } = make(aspect, { subtitle: 'suas finanças num toque' });
      expect(valid(p)).toEqual([]);
      const warnings = lintProject(p, { rules: { 'film-silent': false } }).filter((i) => i.severity !== 'info');
      expect(warnings.map((w) => `${w.rule} ${w.path}: ${w.message}`)).toEqual([]);
    });

  it('a phone with a live example screen (a comp added to the project), turning and drifting to the end, ≥ 45% of the width in 9:16', () => {
    const { p, added } = make('9:16');
    const phone = added.find((l) => l.type === 'model') as Extract<Layer, { type: 'model' }>;
    expect(phone.props).toMatchObject({ shape: 'celular', assetId: '' });
    expect(p.comps.map((c) => c.id)).toContain(phone.props.screen);
    expect(p.comps.find((c) => c.id === phone.props.screen)).toMatchObject({ width: 564, height: 1204 });
    const D = p.scenes[0].duration;
    expect(phone.keyframes.rotationY.at(-1)!.time).toBeGreaterThan(D - 0.1);
    // the screen keeps facing the viewer enough to read: the turn stays within ±70°
    expect(Math.max(...phone.keyframes.rotationY.map((k) => Math.abs(k.value as number)))).toBeLessThanOrEqual(70);
    const m = builtinMesh('celular');
    const ex = m.max[0] - m.min[0], ey = m.max[1] - m.min[1];
    expect((ex * Math.min(phone.props.width / ex, phone.props.height / ey)) / 1080).toBeGreaterThanOrEqual(0.45);
  });

  it('your own screen composition by id: no example comp is added', () => {
    const p = project({ name: 'own', aspect: '9:16', comps: [comp('Minha tela', { width: 564, height: 1204, duration: 4, id: 'cp_minha' }, [])], scenes: [scene('a', 4, [])] });
    const r = applyRecipe(p, 'phone-3d-hero', { screen: 'cp_minha' }, { scene: 0 });
    expect(p.comps).toHaveLength(1);
    expect((r.added.find((l) => l.type === 'model') as Extract<Layer, { type: 'model' }>).props.screen).toBe('cp_minha');
    expect(valid(p)).toEqual([]);
  });
});
