// Amostras do Brand Kit: quatro projetos pequenos e puros, desenhados com renderFrame na tela de marcas.
import { describe, expect, it } from 'vitest';
import { validateProject } from '../../src/node/io';
import { brandSamples, SAMPLE_LABELS } from '../../src/editor/brandSamples';

const kit = { id: 'kit-s', name: 'Kit S', palette: { signature: '#FF3366', background: '#101010' }, fonts: { display: { family: 'Anton', weight: 400, caps: true, tracking: 0 } } };

describe('amostras do kit', () => {
  it('quatro amostras válidas, na ordem', () => {
    const r = brandSamples(kit);
    expect(r.map((x) => x.kind)).toEqual(['title', 'lower-third', 'caption', 'end-card']);
    for (const x of r) expect(validateProject(JSON.parse(JSON.stringify(x.project))).ok).toBe(true);
  });
  it('usam as cores e fontes do kit', () => {
    const [title, lower, , end] = brandSamples(kit);
    expect(title.project.settings.background).toBe('#101010');
    const t = title.project.scenes[0].layers[0];
    expect(t.type === 'text' && [t.props.fontFamily, t.props.content]).toEqual(['Anton', 'KIT S']);
    expect(lower.project.scenes[0].layers[0].props).toMatchObject({ color: '#FF3366' });
    expect(end.project.settings.background).toBe('#FF3366');
  });
  it('são estáticas: 640×360, 30 fps, 1 s, uma cena, sem keyframes nem assets', () => {
    for (const { project } of brandSamples(kit)) {
      expect(project.settings).toMatchObject({ width: 640, height: 360, fps: 30, durationSec: 1 });
      expect(project.scenes).toHaveLength(1);
      expect(project.assets).toEqual([]);
      for (const l of project.scenes[0].layers) expect(l.keyframes).toEqual({});
    }
  });
  it('lower-third e chamada final seguem as medidas do kit', () => {
    const [, lower, caption, end] = brandSamples(kit);
    const box = lower.project.scenes[0].layers[0];
    expect(box.type === 'shape' && [box.x - box.props.width / 2, box.x + box.props.width / 2, box.y - box.props.height / 2, box.y + box.props.height / 2]).toEqual([40, 380, 250, 318]);
    const cap = caption.project.scenes[0].layers[0];
    expect(cap.opacity).toBe(0.85);
    expect(end.project.scenes[0].layers.some((l) => l.type === 'shape' && l.props.cornerRadius === 22)).toBe(true);
  });
  it('rótulos em português', () => {
    expect(SAMPLE_LABELS).toEqual({ title: 'Título', 'lower-third': 'Lower-third', caption: 'Legenda', 'end-card': 'Chamada final' });
  });
});
