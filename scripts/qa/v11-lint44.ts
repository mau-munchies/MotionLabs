// QA release v1.1 — regras novas do lint (44): static-ending, text-effect-long, small-product, name-mismatch, html-overflow
// (só no review). Um projeto "ruim" por regra + o caso bom. Uso: node bin/motionlabs.mjs run scripts/qa/v11-lint44.ts → projects/qa-l44-*.motion
import { project, scene, layer, kf, ease, textAnim } from '../../src/sdk';
import { writeProject } from '../../src/node';
const W = 1080, H = 1920;
const bg = () => layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#0E1116' });
const big = (t: string, o: Record<string, unknown> = {}) => layer.text(t, { x: W / 2, y: H / 2, size: 110, weight: 800, color: '#F5F1E8', ...o });
const save = (n: string, p: ReturnType<typeof project>) => { writeProject(`projects/qa-l44-${n}.motion`, p); console.log(n); };
// static-ending: tudo para em 1 s e a cena vai até 6 s (5 s parado) × para em 4,8 s
save('static-ruim', project({ name: 'static-ruim', aspect: '9:16', scenes: [scene('A', 6, [bg(), big('Fim', { keys: { y: [kf(0, 1300, ease.expoOut), kf(1, 960)] } })])] }));
save('static-bom', project({ name: 'static-bom', aspect: '9:16', scenes: [scene('A', 6, [bg(), big('Fim', { keys: { y: [kf(0, 1300, ease.inOut), kf(4.8, 960)] } })])] }));
// text-effect-long: scramble embaralhando 2 s de 2,5 s na tela × 0,5 s
save('scramble-ruim', project({ name: 'scramble-ruim', aspect: '9:16', scenes: [scene('A', 2.5, [bg(), big('DECODIFICA', { animate: textAnim.scramble({ duration: 1.6, stagger: 0.05 }) })])] }));
save('scramble-bom', project({ name: 'scramble-bom', aspect: '9:16', scenes: [scene('A', 2.5, [bg(), big('DECODIFICA', { animate: textAnim.scramble({ duration: 0.4, stagger: 0.03 }) })])] }));
// small-product: tela HTML com 360 px de largura num 9:16 × 700 px
for (const [n, w] of [['small-ruim', 360], ['small-bom', 700]] as const)
  save(n, project({ name: n, aspect: '9:16', scenes: [scene('A', 3, [bg(), layer.html('<h1>App</h1><p>Lista de tarefas do dia</p>', { x: W / 2, y: 900, width: w, height: w * 1.9, css: '.ml-html{background:#151A26;color:#fff;font:600 40px Inter;padding:24px;box-sizing:border-box}', keys: { y: [kf(0, 1000, ease.inOut), kf(3, 900)] } })])] }));
// name-mismatch: "Oi, Marina" na cena 1, "— Mariana Lopes" na cena 2
save('nome-ruim', project({ name: 'nome-ruim', aspect: '9:16', scenes: [scene('A', 2, [bg(), big('Oi, Marina!')]), scene('B', 2, [bg(), big('“Amei”', { y: 800 }), big('— Mariana Lopes', { y: 1100, size: 70 })])] }));
// html-overflow: texto maior que a caixa com overflow:hidden × cabe
for (const [n, h] of [['overflow-ruim', 90], ['overflow-bom', 400]] as const)
  save(n, project({ name: n, aspect: '9:16', scenes: [scene('A', 3, [bg(), layer.html('<p>Revisar a proposta do cliente e enviar até sexta-feira à tarde sem falta</p>', { x: W / 2, y: 960, width: 800, height: h, css: '.ml-html{background:#151A26;color:#fff;font:600 48px Inter;padding:20px;box-sizing:border-box;overflow:hidden}', keys: { x: [kf(0, 500, ease.inOut), kf(3, 580)] } })])] }));
// static-ending com a correção que a própria regra sugere: câmera aproximando devagar até o fim (zoom 1 → 1.08 em 6 s)
save('static-camera', project({ name: 'static-camera', aspect: '9:16', scenes: [scene('A', 6, [bg(), layer.camera({ keys: { zoom: [kf(0, 1, ease.inOut), kf(6, 1.08)] } }), big('Fim')])] }));
// e com o título em escala lenta (1 → 1.06) até o fim
save('static-escala', project({ name: 'static-escala', aspect: '9:16', scenes: [scene('A', 6, [bg(), big('Fim', { keys: { scale: [kf(0, 1, ease.inOut), kf(6, 1.06)] } })])] }));
