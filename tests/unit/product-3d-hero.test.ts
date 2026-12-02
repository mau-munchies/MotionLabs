import { describe, expect, it } from 'vitest';
import { RecipeError, applyRecipe, getRecipe } from '../../src/catalog';
import type { Layer, Project } from '../../src/model/schema';
import { validateProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { builtinMesh } from '../../src/render/model3d/builtin';
import { MODEL_SHAPES } from '../../src/model/schema';
import { project, scene } from '../../src/sdk';
import { apply4, project3, projectPose } from '../../src/render/space3d';

const make = (aspect: '9:16' | '16:9' | '1:1', params: Record<string, unknown> = {}, extra: Partial<Project> = {}) => {
  const p = project({ name: 'hero', aspect, background: '#0E0D12', scenes: [scene('a', getRecipe('product-3d-hero')!.preview?.duration ?? 4, [])] });
  Object.assign(p, extra);
  const r = applyRecipe(p, 'product-3d-hero', params, { scene: 0 });
  return { p, added: r.added };
};
const valid = (p: unknown) => {
  const r = validateProject(JSON.parse(JSON.stringify(p)));
  return r.ok ? [] : r.issues;
};

describe('product-3d-hero', () => {
  for (const aspect of ['9:16', '16:9', '1:1'] as const)
    it(`${aspect}: validates and lints clean — still ending and final hold included`, () => {
      const { p } = make(aspect, { subtitle: 'edição limitada' });
      expect(valid(p)).toEqual([]);
      const warnings = lintProject(p, { rules: { 'film-silent': false } }).filter((i) => i.severity !== 'info');
      expect(warnings.map((w) => `${w.rule} ${w.path}: ${w.message}`)).toEqual([]);
    });

  it('a model under a 3D camera, turning and drifting until the last frame', () => {
    const { p, added } = make('9:16');
    const model = added.find((l) => l.type === 'model' && l.name === 'Produto') as Extract<Layer, { type: 'model' }>;
    const cam = added.find((l) => l.type === 'camera') as Extract<Layer, { type: 'camera' }>;
    expect(model.props).toMatchObject({ assetId: '', shape: 'frasco' });
    expect(model.props.lights.map((l) => l.id)).toContain('recorte');
    expect(cam.props).toMatchObject({ mode: '3d', centerX: 540, centerY: 960 });
    const D = p.scenes[0].duration;
    const last = (keys: { time: number }[]) => keys[keys.length - 1].time;
    for (const k of [model.keyframes.rotationY, cam.keyframes['props.dolly'], cam.keyframes['props.orbitY']]) {
      expect(last(k)).toBeGreaterThan(D - 0.1);
      expect(k.some((x) => (x as { continuous?: boolean }).continuous)).toBe(true);
    }
    expect(added.some((l) => l.name === 'Brilho do chão')).toBe(true); // dark floor: a pool of light, not a black shadow
    expect(make('9:16', { background: '#F2EEE6', textColor: '#1A1612' }).added.some((l) => l.name === 'Sombra')).toBe(true);
    expect(added.some((l) => l.name === 'Reflexo')).toBe(false);
  });

  it('9:16: every built-in shape is at least 45% of the frame width', () => {
    for (const shape of MODEL_SHAPES) {
      const { added } = make('9:16', { shape });
      const model = added.find((l) => l.type === 'model' && l.name === 'Produto') as Extract<Layer, { type: 'model' }>;
      const mesh = builtinMesh(shape);
      // fit contain: the scale that makes the model's bounds fit the layer box
      const ex = mesh.max[0] - mesh.min[0], ey = mesh.max[1] - mesh.min[1];
      const width = ex * Math.min(model.props.width / ex, model.props.height / ey);
      expect(width / 1080, shape).toBeGreaterThanOrEqual(0.45);
    }
  });

  it('an imported model by asset id; a missing or non-model asset is refused with what to do', () => {
    const glb = { id: 'as_joia', originalName: 'joia.glb', relativePath: 'assets/joia.glb', type: 'model' as const, hash: 'h', triangles: 100 };
    const img = { id: 'as_foto', originalName: 'foto.png', relativePath: 'assets/foto.png', type: 'image' as const, hash: 'h2', width: 10, height: 10 };
    const { added } = make('9:16', { asset: 'as_joia', reflection: true }, { assets: [glb, img] });
    const models = added.filter((l) => l.type === 'model') as Extract<Layer, { type: 'model' }>[];
    expect(models.map((m) => m.props.assetId)).toEqual(['as_joia', 'as_joia']);
    expect(models.find((m) => m.name === 'Reflexo')!.scaleY).toBe(-1);
    expect(() => make('9:16', { asset: 'as_nada' })).toThrow(/não existe no projeto/);
    expect(() => make('9:16', { asset: 'as_foto' }, { assets: [img] })).toThrow(/é image, não um modelo 3D/);
    try {
      make('9:16', { asset: 'as_nada' });
    } catch (e) {
      expect(e).toBeInstanceOf(RecipeError);
    }
  });
  it('the product never reaches the name: its projected base stays 2% of the height above the text, to the last frame', () => {
    for (const aspect of ['9:16', '16:9', '1:1'] as const)
      for (const shape of MODEL_SHAPES) {
        const { p, added } = make(aspect, { shape, subtitle: 'edição limitada' });
        const sc = p.scenes[0];
        const { width: W, height: H } = p.settings;
        const model = sc.layers.find((l) => l.type === 'model' && l.name === 'Produto') as Extract<Layer, { type: 'model' }>;
        const name = added.find((l) => l.name === 'Nome') as Extract<Layer, { type: 'text' }>;
        const textTop = name.y - (name.props.fontSize * 1.15 * name.props.content.split('\n').length) / 2;
        const mesh = builtinMesh(shape);
        const c = [0, 1, 2].map((k) => (mesh.min[k] + mesh.max[k]) / 2);
        const s = Math.min(model.props.width / (mesh.max[0] - mesh.min[0]), model.props.height / (mesh.max[1] - mesh.min[1]));
        let lowest = -Infinity;
        for (let t = 0; t <= sc.duration - 0.02; t += 0.1) {
          const { matrix, view } = projectPose(model, t - model.start, sc, { width: W, height: H, perspective: p.settings.perspective });
          // the real vertices (a bounding box's front corners sit much closer to the camera than a sphere's surface)
          const P = mesh.positions;
          for (let i = 0; i < P.length; i += 3) {
            const [, py] = project3(view, apply4(matrix, s * (P[i] - c[0]), -s * (P[i + 1] - c[1]), -s * (P[i + 2] - c[2])));
            lowest = Math.max(lowest, py);
          }
        }
        expect(lowest, `${aspect} ${shape}`).toBeLessThan(textTop - 0.02 * H);
      }
  });
  it('the name: one line when it fits at a headline size, two big lines otherwise (never below titleMin in 9:16)', () => {
    const name = (title: string) => make('9:16', { title }).added.find((l) => l.name === 'Nome') as Extract<Layer, { type: 'text' }>;
    const short = name('Essência');
    expect(short.props.content.split('\n')).toHaveLength(1);
    expect(short.props.fontSize).toBeGreaterThanOrEqual(Math.round(1920 * 0.08));
    const def = name('Seu produto');
    expect(def.props.fontSize).toBeGreaterThanOrEqual(Math.round(1920 * 0.08 * 0.85));
    expect(def.props.content.split('\n').length).toBeLessThanOrEqual(2);
  });
});
