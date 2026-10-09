// ui-panel-3d com html (pedido do cf): 9:16, valida, lint e folha de stills. Uso:
//   node bin/motionlabs.mjs run scripts/qa/v11-f1-panel-html.ts <pasta-de-saida>
import path from 'node:path';
import { applyRecipe } from '../../src/catalog';
import { lintProject } from '../../src/node/lint';
import { createProject, writeProject, writeStills } from '../../src/node';
import { project, scene } from '../../src/sdk';

const out = path.resolve(process.argv[2] ?? 'exports/qa-f1-panel-html');
const html = `<div class="app"><header><b>Lumen</b><span>Hoje</span></header>
<div class="kpi"><small>Tarefas feitas</small><strong>128</strong><em>+24% na semana</em></div>
<ul><li class="ok">Revisar proposta</li><li class="ok">Enviar contrato</li><li>Reunião às 15h</li></ul></div>`;
const css = `.app{width:100%;height:100%;box-sizing:border-box;padding:48px;font-family:Inter;color:#F4F6FB;background:linear-gradient(160deg,#151a26,#0d1018)}
header{display:flex;justify-content:space-between;font-size:44px;margin-bottom:48px}header span{opacity:.6}
.kpi{background:#1d2333;border-radius:28px;padding:36px;margin-bottom:40px}.kpi small{font-size:34px;opacity:.7;display:block}
.kpi strong{font-size:140px;font-weight:800;display:block}.kpi em{font-style:normal;color:#3EC5FF;font-size:36px}
ul{list-style:none;padding:0;margin:0;font-size:40px}li{padding:22px 0;border-bottom:2px solid #ffffff14}li.ok:before{content:"✓ ";color:#3EC5FF}`;
const dir = path.join(out, 'painel.motion');
createProject(dir, { aspect: '9:16', overwrite: true });
const p = project({ name: 'painel html', aspect: '9:16', scenes: [scene('Painel', 4, [])] });
const r = applyRecipe(p, 'ui-panel-3d', { html, css }, { scene: 0 });
console.log(r.notes.join('\n'));
console.log(lintProject(p).filter((i) => i.severity === 'warn').map((i) => `${i.rule}: ${i.message}`).join('\n') || 'lint: sem avisos');
writeProject(dir, p);
await writeStills(dir, path.join(out, 'painel-html-stills.png'), { times: [0, 0.3, 0.9, 2, 3.9], columns: 5, thumbWidth: 360 });
console.log('stills em', out);
