import { ease, kf, layer, motion } from '../../sdk';
import type { ComponentModule } from '../runtime';

const S = 600;

/** A number that counts up inside a ring that fills to `percent`, with a label below. */
export const statCounter: ComponentModule = {
  description: 'Número que conta até o valor dentro de um anel que preenche até a porcentagem, com legenda embaixo (prova social, métricas).',
  tags: ['dados', 'número', 'prova social', 'entrada'],
  width: S,
  height: S,
  duration: 3,
  protectIn: 1.8,
  protectOut: 0.4,
  params: {
    value: { type: 'number', default: 98, label: 'Valor' },
    prefix: { type: 'string', default: '', label: 'Prefixo' },
    suffix: { type: 'string', default: '%', label: 'Sufixo' },
    decimals: { type: 'number', default: 0, min: 0, max: 3, step: 1, label: 'Casas decimais' },
    percent: { type: 'number', default: 98, min: 0, max: 100, label: 'Anel (%)' },
    label: { type: 'string', default: 'clientes felizes', label: 'Legenda' },
    accent: { type: 'color', default: '#7BDCB5', label: 'Cor de destaque' },
    text: { type: 'color', default: '#ffffff', label: 'Cor do texto' },
    track: { type: 'color', default: '#ffffff22', label: 'Cor do trilho' },
  },
  build(p) {
    // everything shrinks and fades in the protected tail
    const exit = { scale: [kf(2.6, 1, ease.expoIn), kf(3, 0.85)], opacity: [kf(2.6, 1, ease.expoIn), kf(3, 0)] };
    const ring = (name: string, color: string, end: number, keys = {}) =>
      layer.vector(
        [
          { type: 'ellipse', name: 'anel', x: 0, y: 0, width: 440, height: 440 },
          { type: 'trim', name: 'progresso', start: 0, end, offset: 0, mode: 'simultaneous' },
          { type: 'stroke', name: 'traço', color, opacity: 1, width: 34, cap: 'round', join: 'round', miterLimit: 4, dash: [], dashOffset: 0 },
        ],
        { name, x: S / 2, y: S / 2 - 30, keys },
      );
    return [
      ring('trilho', p.track, 100, { ...motion.fadeIn(0, 0.4), ...exit }),
      ring('anel', p.accent, p.percent, {
        'props.items.progresso.end': [kf(0.1, 0, ease.expoOut), kf(1.7, p.percent)],
        rotation: [kf(0.1, -90, ease.expoOut), kf(1.7, 0)],
        ...exit,
      }),
      {
        ...layer.null({ name: 'contador', x: S / 2, y: S / 2 - 30, keys: exit }),
        type: 'procedural',
        props: {
          fn: 'chart.counter', seed: 1, width: 400, height: 200, clip: false, time: 0, speed: 1,
          params: { from: 0, to: p.value, duration: 1.6, delay: 0.1, decimals: p.decimals, prefix: p.prefix, suffix: p.suffix, size: 120, weight: 800, color: p.text },
        },
      },
      layer.text(p.label, {
        name: 'legenda', x: S / 2, y: S - 40, size: 40, weight: 600, color: p.text,
        keys: { ...motion.slideIn(S / 2, S - 40, 0, 30, 0.6, 0.6), opacity: [kf(0.6, 0, ease.expoOut), kf(1.1, 1), kf(2.6, 1, ease.expoIn), kf(3, 0)] },
      }),
    ];
  },
};
