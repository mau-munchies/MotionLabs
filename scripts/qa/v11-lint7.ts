// QA release v1.1, item 7: as 4 regras da variação do agente (hook-missing, number-mismatch, cursor-on-phone,
// final-frame-fade) — um projeto que deve disparar e um que não deve — + gancho com camada 3D e com camada HTML.
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-lint7.ts  → depois `motionlabs lint` em cada projects/qa-l7-*.motion
import { project, scene, layer, kf, ease, textAnim } from '../../src/sdk';
import { writeProject } from '../../src/node';

const W = 1080, H = 1920;
const bg = () => layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#0E1116' });
const big = (t: string, o: Record<string, unknown> = {}) => layer.text(t, { x: W / 2, y: H / 2, size: 120, weight: 800, color: '#F5F1E8', ...o });
const save = (name: string, p: ReturnType<typeof project>) => { writeProject(`projects/qa-l7-${name}.motion`, p); console.log(`projects/qa-l7-${name}.motion`); };

// hook-missing: o título só entra em 2,5 s (ruim) × em 0 s (bom)
for (const [n, start] of [['hook-ruim', 2.5], ['hook-bom', 0]] as const)
  save(n, project({ name: n, aspect: '9:16', hook: { mustShow: ['Título'] }, scenes: [scene('A', 4, [bg(), big('Lumen', { name: 'Título', start, animate: textAnim.rise() }), big('apoio', { y: 1400, size: 80 })])] }));
// hook com camada 3D vindo de z alto (pequena e longe até ~1 s) e com camada HTML presente desde 0 s
save('hook-3d', project({ name: 'hook-3d', aspect: '9:16', hook: { mustShow: ['Painel'] }, scenes: [scene('A', 4, [bg(),
  layer.rect({ name: 'Painel', x: W / 2, y: 900, width: 800, height: 1000, radius: 40, color: '#2A3142', rotationY: -20, keys: { z: [kf(0, 6000, ease.expoOut), kf(3, 0)] } })])] }));
save('hook-html', project({ name: 'hook-html', aspect: '9:16', hook: { mustShow: ['UI'] }, scenes: [scene('A', 4, [bg(),
  layer.html('<h1>Hoje</h1>', { name: 'UI', x: W / 2, y: 900, width: 800, height: 1000, css: '.ml-html{background:#151A26;color:#fff;font:800 80px Inter}' }),
  big('mexe', { y: 1600, size: 90, keys: { x: [kf(0, 300, ease.inOut), kf(4, 780)] } })])] }));
// number-mismatch: "Saldo R$ 2.480" × "Saldo R$ 4.820"
save('num-ruim', project({ name: 'num-ruim', aspect: '9:16', scenes: [scene('A', 3, [bg(), big('Saldo R$ 2.480', { size: 90 })]), scene('B', 3, [bg(), big('Saldo R$ 4.820', { size: 90 })])] }));
save('num-bom', project({ name: 'num-bom', aspect: '9:16', scenes: [scene('A', 3, [bg(), big('Saldo R$ 2.480', { size: 90 })]), scene('B', 3, [bg(), big('Saldo R$ 2.480', { size: 90 })])] }));
// cursor-on-phone: seta × toque
for (const [n, style] of [['cursor-ruim', 'arrow'], ['cursor-bom', 'touch']] as const)
  save(n, project({ name: n, aspect: '9:16', scenes: [scene('A', 3, [bg(), big('Toque'), layer.cursor({ style, points: [{ time: 0, x: 200, y: 1500 }, { time: 1.5, x: 540, y: 960 }], clicks: [1.6] })])] }));
// final-frame-fade: título some no fim × fica
save('fade-ruim', project({ name: 'fade-ruim', aspect: '9:16', scenes: [scene('A', 3, [bg(), big('Baixe já', { keys: { opacity: [kf(0, 1), kf(2.6, 1, ease.inOut), kf(3.2, 0)] } })])] }));
save('fade-bom', project({ name: 'fade-bom', aspect: '9:16', scenes: [scene('A', 3, [bg(), big('Baixe já', { animate: textAnim.rise() })])] }));
