// QA: junção dentro de <projeto>/assets apontando para fora do root (assets/j/…) e hardlink (assets/hard.wav).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const c = new Client({ name: 'qa', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:7494/mcp')));
const t = async (name, args) => { const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 600000 }); console.log(`${r.isError ? 'RECUSADO' : 'ACEITO'} ${name}: ${(r.content || []).map((x) => x.text ?? `[${x.type}]`).join(' ').replace(/\s+/g, ' ').slice(0, 260)}`); return r; };
const r = await c.callTool({ name: 'project_read', arguments: { dir: 'a.motion' } });
const p = JSON.parse((r.content[0].text.match(/\{[\s\S]*\}$/) || [r.content[0].text])[0]);
const which = process.argv[2] || 'j';
const rel = which === 'j' ? 'assets/j/som-secreto.wav' : 'assets/hard.wav';
p.assets = [{ id: 'as_snd', originalName: 'som.wav', relativePath: rel, type: 'audio', hash: 'x', duration: 3 }];
p.audio = [{ id: 'au1', assetId: 'as_snd', start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 }];
await t('project_write', { dir: 'a.motion', project: p });
await t('render_video', { dir: 'a.motion', out: `a-${which}.mp4` });
await c.close();
