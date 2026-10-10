// QA ícones em html: a mesma fileira de ícones como {{icon:…}} numa camada html (em cima) e como icon.* vector (embaixo).
// Uso: node bin/motionlabs.mjs run scripts/qa/icons-html.ts [pastaDoProjeto]  → depois: motionlabs stills <pasta> --times 0
import { icon, layer, project, scene, type IconName } from '../../src/sdk';
import { writeProject } from '../../src/node';

const dir = process.argv[2] ?? 'projects/qa-icons-html.motion';
const W = 1920, H = 1080;
const row: [IconName, 'line' | 'solid'][] = [['check', 'line'], ['bolt', 'solid'], ['heart', 'line'], ['star', 'solid'], ['arrow-right', 'line'], ['wifi', 'line'], ['battery', 'line'], ['bell', 'solid']];
const step = 200, x0 = W / 2 - ((row.length - 1) * step) / 2;
const markup = `<div class="r">${row.map(([n, s]) => `<span>{{icon:${n}${s === 'solid' ? ':solid' : ''}}}</span>`).join('')}</div>
<p>Pronto {{icon:check}} — {{label}} {{icon:arrow-right}} {{icon:rocket}}</p>`;
const css = `.r{display:flex;padding-left:${x0 - step / 2}px}.r span{width:${step}px;display:flex;justify-content:center;align-items:center;height:120px;font-size:96px;color:#FBC751;line-height:1}
.r svg{vertical-align:0!important}p{margin:40px 0 0 ${x0 - 48}px;font:600 56px Inter,sans-serif;color:#F4F6FB}`;
const layers = [
  layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: '#14161C' }),
  layer.html(markup, { x: W / 2, y: 330, width: W, height: 400, css, vars: { label: 'baixe o app' } }),
  ...row.map(([n, s], i) => icon.layer(n, { x: x0 + i * step, y: 760, size: 96, color: '#FBC751', style: s })),
  layer.text('em cima: html {{icon:…}} · embaixo: icon.* vector', { x: W / 2, y: 960, size: 30, color: '#9AA0AE' }),
];
writeProject(dir, project({ name: 'ícones html', aspect: '16:9', scenes: [scene('html × vector', 1, layers)] }));
console.log(`→ ${dir}`);
