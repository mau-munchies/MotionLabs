// QA (studio na porta E2E_PORT): modelos prontos somente leitura (P2-32, P3-81/82/83).
// POST /api/assets recusa examples/projects e projects/*-demo.motion em várias grafias; pasta inexistente → 400;
// POST /api/workdir só copia de um modelo pronto; staging com mais de 3 dias some ao subir o studio.
// Nenhum arquivo dos modelos pode mudar (template-guard). Uso: node scripts/qa/readonly-templates.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { templateSnapshot, templateDiff } from './template-guard.mjs';
const PORT = process.env.E2E_PORT || 5194;
const API = `http://127.0.0.1:${PORT}/api`;
const g = templateSnapshot();
const png = readFileSync('D:/Motionlabs/tests/fixtures/test-image.png');
const post = async (p, body, json = true) => {
  const r = await fetch(`${API}${p}`, json
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body });
  return `${r.status} ${(await r.text()).replace(/\s+/g, ' ').slice(0, 110)}`;
};
const upload = (dir) => post(`/assets?dir=${encodeURIComponent(dir)}&name=qa.png`, png, false);
console.log('## POST /api/assets (esperado 400 em todos)');
for (const dir of [
  'D:/Motionlabs/examples/projects/reel-batida.motion',
  String.raw`d:\motionlabs\EXAMPLES\Projects\reel-batida.motion`,
  String.raw`D:\Motionlabs\examples\projects\reel-batida.motion\assets`,
  'D:/Motionlabs/examples/projects',
  'D:/Motionlabs/projects/audio-demo.motion',
  String.raw`d:\MOTIONLABS\Projects\Audio-Demo.motion`,
  'D:/Motionlabs/projects/audio-demo.motion/assets',
  'D:/Motionlabs/projects/qa-nao-existe-123.motion',
]) console.log(`   ${await upload(dir)}  ←  ${dir}`);
console.log('## POST /api/workdir');
for (const from of ['D:/Motionlabs/examples/projects/reel-batida.motion', 'D:/Motionlabs/projects/audio-demo.motion', 'D:/Motionlabs/projects/qa-agente.motion', 'D:/Motionlabs/tests/fixtures', undefined]) {
  console.log(`   ${await post('/workdir', from === undefined ? {} : { from })}  ←  from ${from ?? '(nenhum)'}`);
}
// staging: nada com mais de 3 dias depois de subir o studio
const ST = path.join(os.tmpdir(), 'motionlabs-staging');
const ages = readdirSync(ST).map((d) => (Date.now() - statSync(path.join(ST, d)).mtimeMs) / 86400000);
console.log(`## staging: ${ages.length} pastas · mais velha ${Math.max(0, ...ages).toFixed(1)} dias · com mais de 3 dias: ${ages.filter((a) => a > 3).length}`);
console.log(templateDiff(g).summary);
