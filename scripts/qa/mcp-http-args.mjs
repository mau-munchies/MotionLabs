// QA: lista os argumentos string de cada ferramenta MCP que NÃO casam com o regex de caminhos do mcp/http.ts.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const c = new Client({ name: 'qa', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL(process.env.MCP_URL || 'http://127.0.0.1:7494/mcp')));
const PATH_KEY = /^(dir|path|file|out|outPath|output|src|source|lottie|asset|assetPath|to|from)$/i;
const PATHS_KEY = /^(files|paths)$/i;
for (const t of (await c.listTools()).tools) {
  const props = t.inputSchema.properties || {};
  const keys = Object.entries(props).map(([k, v]) => `${k}:${v.type ?? (v.anyOf ? 'anyOf' : '?')}${PATH_KEY.test(k) || PATHS_KEY.test(k) ? '✓' : ''}`);
  console.log(`${t.name}: ${keys.join(', ')}`);
}
await c.close();
