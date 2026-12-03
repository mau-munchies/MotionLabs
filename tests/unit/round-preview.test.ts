// Prévia de rodada: asset que sumiu vira retângulo cinza com o nome; projeto ilegível dá null.
import { describe, expect, it } from 'vitest';
import { previewProject } from '../../src/editor/roundPreview';

/** 1080×1920 com uma imagem (camada `img`, asset `assetId`/`file`) e um texto; o projeto inclui o asset. */
function projectWithImage(assetId: string, file: string) {
  const common = { visible: true, locked: false, start: 0, duration: 3, anchorX: 0.5, anchorY: 0.5, scale: 1, rotation: 0, opacity: 1, keyframes: {} };
  return {
    version: 1,
    name: 'p',
    settings: { durationSec: 3, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#101218' },
    scenes: [
      {
        id: 's1', name: 'Cena 1', start: 0, duration: 3,
        layers: [
          { ...common, id: 'img', name: 'Logo', type: 'image', x: 540, y: 600, props: { assetId, width: 300, height: 200 } },
          { ...common, id: 'tx', name: 'Título', type: 'text', x: 540, y: 200, props: { content: 'Oi', fontFamily: 'Inter', fontSize: 80, fontWeight: 700, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' } },
        ],
      },
    ],
    assets: [{ id: assetId, originalName: file, relativePath: `assets/${file}`, type: 'image', hash: 'abc' }],
  };
}

describe('previewProject', () => {
  it('asset que sumiu vira retângulo cinza com o nome', () => {
    const p = previewProject(projectWithImage('logo', 'logo.png'), new Set())!;
    const layers = p.scenes[0].layers;
    expect(layers.find((l) => l.id === 'img')).toMatchObject({ type: 'shape', x: 540, y: 600, props: { color: '#8a8a8a', width: 300, height: 200 } });
    const label = layers.find((l) => l.type === 'text' && l.props.content === 'logo.png');
    expect(label).toMatchObject({ x: 540, y: 600, props: { color: '#FFFFFF', fontSize: 115 } }); // 6 % de 1920
    expect(layers.findIndex((l) => l === label)).toBe(layers.findIndex((l) => l.id === 'img') + 1); // logo acima
    expect(layers.find((l) => l.id === 'tx')!.type).toBe('text'); // o resto fica
  });

  it('asset que existe fica como está; projeto inválido → null', () => {
    expect(previewProject(projectWithImage('logo', 'logo.png'), new Set(['logo']))!.scenes[0].layers.find((l) => l.id === 'img')!.type).toBe('image');
    expect(previewProject({ nope: 1 }, new Set())).toBeNull();
  });

  it('usa o id do asset quando o projeto do ponto nem o lista; animação de props.* não vai para o retângulo', () => {
    const raw = projectWithImage('x', 'x.png') as any;
    raw.assets = [];
    raw.scenes[0].layers[0].keyframes = { 'props.width': [{ id: 'k', time: 0, value: 10, easing: { type: 'linear' } }], opacity: [{ id: 'k2', time: 0, value: 1, easing: { type: 'linear' } }] };
    const layers = previewProject(raw, new Set())!.scenes[0].layers;
    expect(layers.some((l) => l.type === 'text' && l.props.content === 'x')).toBe(true);
    expect(Object.keys(layers.find((l) => l.id === 'img')!.keyframes)).toEqual(['opacity']);
  });
});
