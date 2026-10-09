// QA release v1.1 — repros dos P2 da bateria "agente novo" B: (1) glifo sem cobertura ("✦") num chip HTML;
// (2) texto HUD (parallax 0, acima na timeline) com câmera 3D e painel 3D chegando perto da câmera.
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-agentb-repro.ts → projects/qa-b-{glifo,hud}.motion
import { project, scene, layer, kf, ease } from '../../src/sdk';
import { writeProject } from '../../src/node';
const W = 1080, H = 1920;
const bg = () => layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#0E1116' });
const chip = (id: string, y: number, markup: string) => layer.html(markup, { id, x: W / 2, y, width: 700, height: 140,
  css: '.ml-html{font:700 56px Inter;color:#0E1116;background:#FFC845;border-radius:70px;display:flex;align-items:center;justify-content:center}' });
writeProject('projects/qa-b-glifo.motion', project({ name: 'qa b glifo', aspect: '9:16', scenes: [scene('A', 2, [bg(),
  chip('sem', 500, 'IA ativa'), chip('estrela', 800, '✦ IA ativa'), chip('span', 1100, '<span>✦</span> IA ativa'), chip('emoji', 1400, '⚡ IA ativa')])] }));
writeProject('projects/qa-b-hud.motion', project({ name: 'qa b hud', aspect: '9:16', scenes: [scene('A', 3, [bg(),
  layer.camera({ mode: '3d', fov: 40, keys: { dolly: [kf(0, 0, ease.inOut), kf(3, 900)] } }),
  layer.null({ id: 'g', x: W / 2, y: 960, rotationY: -15 }),
  layer.rect({ id: 'painel', x: 0, y: 0, width: 800, height: 1200, radius: 40, color: '#2A3142', parent: 'g' }),
  layer.text('TÍTULO HUD', { id: 'hud', x: W / 2, y: 960, size: 110, weight: 900, color: '#FFC845', parallax: 0 }),
])] }));
console.log('ok');
// (2b) igual ao (2), mas o painel é HTML com edgeGlow + bloom (como no projeto do agente B) e o HUD tem rise + sheen
import { fx, textAnim } from '../../src/sdk';
writeProject('projects/qa-b-hud2.motion', project({ name: 'qa b hud2', aspect: '9:16', scenes: [scene('A', 3, [bg(),
  layer.camera({ mode: '3d', fov: 40, keys: { dolly: [kf(0, -160, ease.inOut), kf(3, 900)], orbitY: [kf(0, -18), kf(3, 8)] } }),
  layer.null({ id: 'g2', x: W / 2, y: 1100, rotationY: -16, rotationX: 10, keys: { z: [kf(0, 1600, ease.expoOut), kf(2, 0)] } }),
  layer.html('<h1>Hoje</h1>', { id: 'ui2', parent: 'g2', x: 0, y: 0, width: 820, height: 1180, css: '.ml-html{background:#151A26;color:#fff;font:800 80px Inter;border-radius:40px}',
    effects: [fx.edgeGlow({ color: '#FFC845', width: 26 }), fx.bloom({ threshold: 0.55, radius: 70 })] }),
  layer.text(['Zero\n', { text: 'caos.', color: '#FFC845' }], { id: 'hud2', x: W / 2, y: 900, size: 210, weight: 900, color: '#FFFFFF', parallax: 0,
    animate: textAnim.rise(), effects: [fx.sheen({ at: 0.9, duration: 0.8 })] }),
])] }));
