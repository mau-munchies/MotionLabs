// QA: respostas do MCP HTTP sem caminhos do disco do servidor (P2-19/P3-33), sem renderizar vídeo.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const c = new Client({ name: 'qa-remoto', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:7494/mcp'), { requestInit: { headers: { Authorization: 'Bearer qa-segredo-123' } } }));
const LOCAL = /[A-Za-z]:\[^\s"']+|\/(Users|home)\/[^\s"']+/g;
const call = async (name, args) => {
  const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 300000 });
  const txt = (r.content || []).map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join(' ').replace(/\s+/g, ' ');
  const locals = [...new Set(txt.match(LOCAL) || [])];
  console.log(`${r.isError ? 'ERRO' : 'ok  '} ${name}: ${txt.slice(0, 200)}\n     caminhos locais: ${locals.length ? locals.slice(0, 2).join(' , ') : 'nenhum'}`);
};
await call('project_create', { dir: 'paths.motion', name: 'paths', aspect: '1:1', duration: 2, overwrite: true });
await call('motion_catalog_search', { query: 'arco' });
await call('motion_apply', { dir: 'paths.motion', id: 'starfield-warp', at: 1 });
await call('asset_generate', { dir: 'paths.motion', kind: 'starburst', color: '#ff0000' });
await call('project_read', { dir: 'paths.motion' });
await c.close();
