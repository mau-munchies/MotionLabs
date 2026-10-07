import { parseProject, type Project } from '../../src/model/schema';

/** 3-second 1080p project with text, shapes, a spring and a color animation. */
export function exportFixture(): Project {
  // parsed so defaults (e.g. scaleX/scaleY) are filled in, like a project loaded from disk
  return parseProject({
    version: 1,
    name: 'export-test',
    settings: { durationSec: 3, aspect: '16:9', width: 1920, height: 1080, fps: 30, background: '#101218' },
    scenes: [
      {
        id: 's1', name: 'Cena 1', start: 0, duration: 3,
        layers: [
          {
            id: 'r1', name: 'Card', type: 'shape', visible: true, locked: false, start: 0, duration: 3,
            anchorX: 0.5, anchorY: 0.5, x: 960, y: 600, scale: 1, rotation: 0, opacity: 1,
            keyframes: {
              x: [
                { id: 'k1', time: 0, value: 400, easing: { type: 'spring', stiffness: 180, damping: 22, mass: 1 } },
                { id: 'k2', time: 2, value: 1500, easing: { type: 'linear' } },
              ],
              color: [
                { id: 'k5', time: 0, value: '#4f7cff', easing: { type: 'easeInOut' } },
                { id: 'k6', time: 3, value: '#ff7a45', easing: { type: 'linear' } },
              ],
            },
            props: { shape: 'rect', width: 520, height: 320, color: '#4f7cff', cornerRadius: 32, strokeColor: '#ffffff', strokeWidth: 4 },
          },
          {
            id: 'e1', name: 'Dot', type: 'shape', visible: true, locked: false, start: 0, duration: 3,
            anchorX: 0.5, anchorY: 0.5, x: 1500, y: 250, scale: 1, rotation: 0, opacity: 1,
            keyframes: { rotation: [
              { id: 'k7', time: 0, value: 0, easing: { type: 'linear' } },
              { id: 'k8', time: 3, value: 180, easing: { type: 'linear' } },
            ] },
            props: { shape: 'ellipse', width: 200, height: 120, color: '#2ec27e', cornerRadius: 0, strokeColor: '#ffffff', strokeWidth: 0 },
          },
          {
            id: 't1', name: 'Título', type: 'text', visible: true, locked: false, start: 0, duration: 3,
            anchorX: 0.5, anchorY: 0.5, x: 960, y: 200, scale: 1, rotation: 0, opacity: 1,
            keyframes: { opacity: [
              { id: 'k3', time: 0, value: 0.2, easing: { type: 'easeOut' } },
              { id: 'k4', time: 1, value: 1, easing: { type: 'linear' } },
            ] },
            props: { content: 'One clear view.', fontFamily: 'Inter', fontSize: 96, fontWeight: 800, lineHeight: 1.1, letterSpacing: -1, align: 'center', color: '#ffffff' },
          },
        ],
      },
    ],
    assets: [],
  });
}
