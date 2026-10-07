// QA: cliente MCP real contra `motionlabs mcp` — ferramentas de procedural/componente com entradas boas e ruins.
import { readFileSync, rmSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const t = new StdioClientTransport({ command: 'node', args: ['bin/motionlabs.mjs', 'mcp'], stderr: 'pipe' });
const c = new Client({ name: 'qa', version: '0' });
await c.connect(t);
const tools = (await c.listTools()).tools;
const names = tools.map((x) => x.name);
console.log('TOOLS:', names.join(', '));
for (const n of names.filter((x) => /procedural|component/.test(x))) console.log(`  schema ${n}:`, JSON.stringify(tools.find((x) => x.name === n).inputSchema.properties).slice(0, 300));
const call = async (name, args, timeoutMs = 60000) => {
  const t0 = Date.now();
  try {
    const r = await c.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs });
    const txt = (r.content || []).map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join(' ').replace(/\s+/g, ' ');
    console.log(`\n## ${name} ${JSON.stringify(args).slice(0, 110)} (${Date.now() - t0}ms)\n isError=${!!r.isError} ${txt.slice(0, 360)}`);
  } catch (e) { console.log(`\n## ${name} ${JSON.stringify(args).slice(0, 110)} (${Date.now() - t0}ms) THROW ${e.message.slice(0, 300)}`); }
};
const dir = 'projects/qa-mcp-proc.motion';
rmSync(dir, { recursive: true, force: true });
await call('project_create', { dir, name: 'qa mcp proc', aspect: '1:1' });
const good = readFileSync('scripts/qa/procs/guide-example.js', 'utf8');
await call('procedural_list', {});
await call('procedural_list', { dir });
await call('procedural_test', { code: good, stills: true });
await call('procedural_test', { name: 'particles.burst', params: { count: 50 } });
await call('procedural_test', { code: 'defineProcedural({ draw(ctx,a){ ctx.fillRect(Math.random(),0,1,1) } })' });
await call('procedural_test', { code: '{ n: 0, draw(ctx,a){ this.n++; ctx.fillRect(this.n,0,1,1) } }' });
await call('procedural_test', { code: '{ draw(ctx,a){ ctx.fillRect(0,0, }' });
await call('procedural_test', { code: good, params: { count: 1e6 } });
await call('procedural_test', {});
await call('procedural_add', { dir, name: 'meu.giro', code: good, place: true });
await call('procedural_add', { dir, name: 'meu.giro', code: good });
await call('procedural_add', { dir, name: 'meu.giro', code: good, replace: true });
await call('procedural_add', { dir, name: 'ruim', code: 'defineProcedural({ draw(){ Date.now() } })' });
// loop infinito por último: se travar, o servidor inteiro trava
await call('procedural_test', { code: '{ draw(ctx,a){ while(true){} } }' }, 45000);
await call('procedural_list', {}, 15000);
await c.close().catch(() => {});
process.exit(0);
