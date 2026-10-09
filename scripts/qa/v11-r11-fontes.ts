// QA release v1.1 — R-11 (fontes/glifos na camada HTML): pesos 400/800, itálico, cirílico, emoji e símbolo, em Inter e
// numa fonte embutida display (Unbounded), mais o caso do agente B ("✦" num chip). Uso: node bin/motionlabs.mjs run scripts/qa/v11-r11-fontes.ts
import { project, scene, layer } from '../../src/sdk';
import { writeProject } from '../../src/node';
const W = 1080, H = 1920;
const css = `.ml-html{font-family:Inter;color:#F5F1E8;background:#151A26;border-radius:32px;padding:36px;box-sizing:border-box}
p{margin:0 0 18px;font-size:46px} .w4{font-weight:400}.w8{font-weight:800}.it{font-style:italic}.un{font-family:Unbounded;font-weight:700}
.chip{display:inline-block;background:#FFC845;color:#0E1116;border-radius:40px;padding:8px 28px;font-weight:700}`;
const markup = `<p class="w4">Peso 400 · Olá, ação!</p><p class="w8">Peso 800 · Olá, ação!</p><p class="w4 it">Itálico · <b>negrito itálico</b></p>
<p class="w4">Кириллица: Привет, мир</p><p class="un">Unbounded · Привет</p><p class="w4">Emoji ⚡🚀 e símbolo ✦ → ✓</p>
<p><span class="chip">✦ IA priorizou</span> <span class="chip">⚡ IA ativa</span></p>`;
writeProject('projects/qa-r11-fontes.motion', project({ name: 'qa r11 fontes', aspect: '9:16', background: '#0E1116', scenes: [scene('A', 2, [
  layer.html(markup, { id: 'ui', x: W / 2, y: 760, width: 960, height: 1100, css }),
  layer.html(markup, { id: 'ui3d', x: W / 2, y: 1560, width: 960, height: 1100, css, rotationY: -20, scale: 0.5 }),
])] }));
console.log('ok');
