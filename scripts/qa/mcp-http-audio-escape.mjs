// QA: asset de ÁUDIO com relativePath para fora do --root, mixado pelo render_video (ffmpeg no node).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const c = new Client({ name: 'qa', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:7494/mcp')));
const t = async (name, args) => { const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 600000 }); console.log(`${r.isError ? 'RECUSADO' : 'ACEITO'} ${name}: ${(r.content || []).map((x) => x.text ?? `[${x.type}]`).join(' ').replace(/\s+/g, ' ').slice(0, 300)}`); return r; };
await t('project_create', { dir: 'a.motion', name: 'a', aspect: '1:1', duration: 2, overwrite: true });
const r = await c.callTool({ name: 'project_read', arguments: { dir: 'a.motion' } });
const p = JSON.parse((r.content[0].text.match(/\{[\s\S]*\}$/) || [r.content[0].text])[0]);
p.assets = [{ id: 'as_snd', originalName: 'som.wav', relativePath: '../../qa-mcp-outside/som-secreto.wav', type: 'audio', hash: 'x', duration: 3 },
            { id: 'as_abs', originalName: 'win.ini', relativePath: 'C:/Windows/win.ini', type: 'audio', hash: 'y', duration: 3 }];
p.audio = [{ id: 'au1', assetId: 'as_snd', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 }];
await t('project_write', { dir: 'a.motion', project: p });
await t('render_video', { dir: 'a.motion', out: 'a.mp4' });
await c.close();
