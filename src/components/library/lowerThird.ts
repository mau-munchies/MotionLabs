import { ease, kf, layer, motion } from '../../sdk';
import type { ComponentModule } from '../runtime';

const W = 900;
const H = 220;

/** Name + role tag: an accent bar wipes in, the name rises behind a mask, the role follows; everything exits left. */
export const lowerThird: ComponentModule = {
  description: 'Crédito (nome + cargo): barra de destaque entra, nome sobe por trás de uma máscara, cargo em seguida; sai para a esquerda.',
  tags: ['texto', 'crédito', 'entrevista', 'entrada'],
  width: W,
  height: H,
  duration: 4,
  protectIn: 1,
  protectOut: 0.6,
  params: {
    name: { type: 'string', default: 'Seu Nome', label: 'Nome' },
    role: { type: 'string', default: 'Cargo · Empresa', label: 'Cargo' },
    accent: { type: 'color', default: '#FBC751', label: 'Cor de destaque' },
    text: { type: 'color', default: '#ffffff', label: 'Cor do texto' },
    panel: { type: 'color', default: '#101820E6', label: 'Fundo' },
  },
  build(p) {
    const out = 3.4; // exit starts at duration − protectOut
    const exit = (x: number) => ({ x: [kf(out, x, ease.expoIn), kf(out + 0.5, x - W)] });
    return [
      layer.rect({
        name: 'fundo', x: 0, y: H / 2, width: W, height: H, color: p.panel, radius: 18, anchorX: 0, anchorY: 0.5,
        keys: { scaleX: [kf(0.1, 0, ease.expoOut), kf(0.7, 1)], opacity: [kf(out + 0.2, 1), kf(out + 0.6, 0)] },
      }),
      layer.rect({
        name: 'barra', x: 0, y: H / 2, width: 14, height: H, color: p.accent, radius: 7, anchorX: 0, anchorY: 0.5,
        keys: { scaleY: [kf(0, 0, ease.expoOut), kf(0.45, 1)], ...exit(0) },
      }),
      layer.text(p.name, {
        name: 'nome', x: 48, y: 92, size: 72, weight: 800, color: p.text, align: 'left', anchorX: 0, anchorY: 0.5,
        masks: [{ name: 'janela', mode: 'add', inverted: false, feather: 0, opacity: 1, shape: 'rect', x: 400, y: 0, width: 1600, height: 90, roundness: 0 }],
        // the mask lives in the layer's space: move it against the rise so the window stays put on screen
        keys: { y: [kf(0.25, 180, ease.expoOut), kf(0.95, 92)], 'masks.janela.y': [kf(0.25, -88, ease.expoOut), kf(0.95, 0)], ...exit(48) },
      }),
      layer.text(p.role, {
        name: 'cargo', x: 50, y: 160, size: 36, weight: 500, color: p.accent, align: 'left', anchorX: 0, anchorY: 0.5,
        keys: { ...motion.fadeIn(0.55, 0.45), ...exit(50) },
      }),
    ];
  },
};
