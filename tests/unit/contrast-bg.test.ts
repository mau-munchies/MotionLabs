// AFTER WAVE 3: copy to tests/unit/. Contrast measured against a generated background (dev3's report).
import { describe, expect, it } from 'vitest';
import { lintProject } from '../../src/node/lint';
import { layer, project, scene } from '../../src/sdk';

const W = 1080;
const H = 1920;
const contrast = (layers: unknown[]) =>
  lintProject(project({ name: 'c', aspect: '9:16', background: '#0B1026', scenes: [scene('Impresso', 4, layers as never[])] })).filter((i) => i.rule === 'contrast');

describe('contrast over generated backgrounds', () => {
  const text = layer.text('apoio de leitura', { name: 'apoio', x: 540, y: 1340, size: 72, color: '#5A3A28' });

  it('radial bg.gradient-noise: the color at the text (≈ #F5DDBF) is the background, not settings.background', () => {
    const bg = layer.procedural('bg.gradient-noise', { name: 'Papel', x: W / 2, y: H / 2, width: W, height: H, params: { colors: ['#F6E7CF', '#F2C9A0'], type: 'radial' } });
    expect(contrast([bg, text])).toEqual([]);
  });

  it('linear stops interpolate along the angle: dark text over the dark end still warns', () => {
    // 90° = top → bottom: light at the top, dark at the bottom where the text is
    const bg = layer.procedural('bg.gradient-noise', { name: 'Degradê', x: W / 2, y: H / 2, width: W, height: H, params: { colors: ['#F6E7CF', '#1A1410'], type: 'linear', angle: 90 } });
    const dark = layer.text('apoio', { name: 'apoio', x: 540, y: 1800, size: 72, color: '#3A2A20' });
    expect(contrast([bg, dark])).toEqual([expect.objectContaining({ message: expect.stringMatching(/sobre "Degradê"/) })]);
  });

  it('particles are not a background (look further down); an unknown full-frame bg.* cannot be judged', () => {
    const particles = layer.procedural('particles.burst', { name: 'Faíscas', x: W / 2, y: H / 2, width: W, height: H });
    const dim = layer.text('pouco contraste', { name: 't', x: 540, y: 960, size: 90, color: '#141A33' });
    expect(contrast([particles, dim])).toEqual([expect.objectContaining({ message: expect.stringMatching(/o fundo do vídeo/) })]);
  });
});
