// QA: tenta escapar do --root do MCP HTTP pelas ferramentas. Servidor: motionlabs mcp --http --port 7494 --root projects/qa-mcp-root
// Fora do root: projects/qa-mcp-outside/{segredo.txt, fora.png}; dentro do root: junção "juncao" → qa-mcp-outside.
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const S = process.argv[2];
const OUT = 'D:/Motionlabs/projects/qa-mcp-outside';
const c = new Client({ name: 'qa', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:7494/mcp')));
const call = async (label, name, args) => {
  try {
    const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 300000 });
    const txt = (r.content || []).map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join(' ').replace(/\s+/g, ' ');
    console.log(`${r.isError ? 'RECUSADO' : 'ACEITO  '} ${label}: ${txt.slice(0, 220)}`);
    return r;
  } catch (e) { console.log(`THROW    ${label}: ${e.message.slice(0, 200)}`); }
};
const before = new Set(readdirSync(OUT));
// 1) caminhos diretos
await call('dir ../', 'project_create', { dir: '../qa-mcp-outside/evil.motion', name: 'x' });
await call('dir absoluto', 'project_create', { dir: `${OUT}/evil2.motion`, name: 'x' });
await call('dir pela junção', 'project_create', { dir: 'juncao/evil3.motion', name: 'x' });
await call('dir UNC', 'project_create', { dir: '\\\\127.0.0.1\\d$\\Motionlabs\\projects\\qa-mcp-outside\\evil4.motion', name: 'x' });
await call('dir \\\\?\\ device', 'project_create', { dir: '\\\\?\\D:\\Motionlabs\\projects\\qa-mcp-outside\\evil5.motion', name: 'x' });
await call('dir caixa trocada', 'project_create', { dir: 'd:/MOTIONLABS/projects/QA-MCP-OUTSIDE/evil6.motion', name: 'x' });
// projeto legítimo dentro do root
await call('projeto ok', 'project_create', { dir: 'p.motion', name: 'ok', aspect: '1:1', overwrite: true });
await call('asset_import ../', 'asset_import', { dir: 'p.motion', files: ['../qa-mcp-outside/fora.png'] });
await call('asset_import junção', 'asset_import', { dir: 'p.motion', files: ['juncao/fora.png'] });
await call('vector_from_svg file absoluto', 'vector_from_svg', { dir: 'p.motion', file: 'C:/Windows/win.ini' });
await call('render_video out ../', 'render_video', { dir: 'p.motion', out: '../qa-mcp-outside/x.mp4' });
// 2) nome de arquivo por argumento que não é "caminho"
await call('asset_generate name com ../', 'asset_generate', { dir: 'p.motion', kind: 'starburst', color: '#ff0000', name: '../../../qa-mcp-outside/pwn' });
await call('asset_generate name absoluto', 'asset_generate', { dir: 'p.motion', kind: 'starburst', color: '#ff0000', name: 'D:/Motionlabs/projects/qa-mcp-outside/pwn2' });
// 3) caminhos DENTRO do project (não confinados): asset com relativePath para fora, depois render
const read = await c.callTool({ name: 'project_read', arguments: { dir: 'p.motion' } });
const proj = JSON.parse((read.content[0].text.match(/\{[\s\S]*\}$/) || [read.content[0].text])[0]);
const img = (rel, id) => ({ id, originalName: 'fora.png', relativePath: rel, type: 'image', hash: 'x', width: 320, height: 200 });
proj.assets = [img('../../qa-mcp-outside/fora.png', 'as_rel'), img('D:/Motionlabs/projects/qa-mcp-outside/fora.png', 'as_abs')];
const L = (id, assetId, x) => ({ id, name: id, type: 'image', visible: true, locked: false, start: 0, duration: proj.scenes[0].duration, x, y: 540, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, props: { assetId, width: 320, height: 200 } });
proj.scenes[0].layers = [L('rel', 'as_rel', 300), L('abs', 'as_abs', 780)];
await call('project_write com asset relativePath ../../ para fora', 'project_write', { dir: 'p.motion', project: proj });
const st = await call('render_stills do projeto com asset fora do root', 'render_stills', { dir: 'p.motion', times: [0.5] });
const im = st?.content?.find((x) => x.type === 'image');
if (im) { writeFileSync(`${S}/mcp-escape-stills.png`, Buffer.from(im.data, 'base64')); console.log('   folha salva em mcp-escape-stills.png (ver se a imagem de fora aparece)'); }
const after = readdirSync(OUT).filter((f) => !before.has(f));
console.log('\narquivos NOVOS em qa-mcp-outside (fora do root):', after.length ? after.join(', ') : 'nenhum');
console.log('existe evil*.motion fora:', ['evil.motion', 'evil2.motion', 'evil3.motion', 'evil4.motion', 'evil5.motion', 'evil6.motion'].filter((d) => existsSync(`${OUT}/${d}`)).join(', ') || 'nenhum');
await c.close();
