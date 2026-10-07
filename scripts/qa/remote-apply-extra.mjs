// QA: completa o fluxo remoto aplicando receitas de câmera e de texto em caminho via MCP HTTP (token).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const c = new Client({ name: 'qa-remoto', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:7494/mcp'), { requestInit: { headers: { Authorization: 'Bearer qa-segredo-123' } } }));
const call = async (name, args) => { const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 600000 }); console.log(`${r.isError ? 'ERRO' : 'ok  '} ${name} ${JSON.stringify(args).slice(0, 90)}\n     ${(r.content || []).map((x) => x.text ?? `[${x.type}]`).join(' ').replace(/\s+/g, ' ').slice(0, 260)}`); return r; };
for (const q of ['texto em curva', 'arco', 'onda', 'texto circular']) await call('motion_catalog_search', { query: q });
await call('motion_apply', { dir: 'remoto.motion', id: 'camera-push-in' });
await call('motion_apply', { dir: 'remoto.motion', id: 'text-on-arc-reveal', at: 1 });
await call('motion_apply', { dir: 'remoto.motion', id: 'cta-button-click', at: 8 });
await call('project_validate', { dir: 'remoto.motion' });
await call('project_lint', { dir: 'remoto.motion' });
await c.close();
