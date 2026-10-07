// QA: fluxo de "agente remoto" pelo MCP HTTP com token, ponta a ponta. Marca respostas que trazem caminhos de disco
// local (D:\…, C:\…, /Users/…) que um agente remoto não consegue usar, e baixa o MP4/prévias por HTTP.
// Servidor: motionlabs mcp --http --port 7494 --host 127.0.0.1 --token qa-segredo-123 --root projects/qa-remote-root
import { writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const S = process.argv[2];
const BASE = 'http://127.0.0.1:7494';
const TOKEN = 'qa-segredo-123';
const c = new Client({ name: 'qa-remoto', version: '0' });
await c.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } } }));
const LOCAL = /[A-Za-z]:\\[^\s"']+|\/(Users|home)\/[^\s"']+/g;
const notes = [];
const call = async (name, args, show = 300) => {
  const t0 = Date.now();
  try {
    const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 900000 });
    const txt = (r.content || []).map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join(' ');
    const locals = [...new Set(txt.match(LOCAL) || [])];
    if (locals.length) notes.push(`${name}: devolve caminho local ${locals.slice(0, 2).join(' , ')}`);
    console.log(`\n## ${name} ${JSON.stringify(args).slice(0, 120)} (${((Date.now() - t0) / 1000).toFixed(1)}s) ${r.isError ? 'ERRO' : 'ok'}\n   ${txt.replace(/\s+/g, ' ').slice(0, show)}`);
    return { r, txt };
  } catch (e) { console.log(`\n## ${name} THROW ${e.message.slice(0, 300)}`); notes.push(`${name}: exceção ${e.message.slice(0, 120)}`); return { txt: '' }; }
};
const dir = 'remoto.motion';
await call('motion_guide', {}, 120);
await call('project_create', { dir, name: 'Remoto', aspect: '9:16', duration: 12, overwrite: true });
const cat = await call('motion_catalog_search', { query: '' }, 600);
const ids = [...new Set((cat.txt.match(/\b[a-z][a-z0-9]*(?:[-.][a-z0-9]+)+\b/g) || []))];
console.log('   ids candidatos no texto do catálogo:', ids.length, ids.slice(0, 40).join(' '));
const pick = async (q) => { const r = await call('motion_catalog_search', { query: q }, 400); return (r.txt.match(/\b[a-z][a-z0-9]*(?:[-.][a-z0-9]+)+\b/g) || []).filter((x) => !/^(motion|props|params)\b/.test(x)); };
const chosen = {};
for (const q of ['câmera', 'componente', 'caminho', 'entrada texto', 'transição']) { const r = await pick(q); chosen[q] = r[0]; }
console.log('\nescolhidos:', JSON.stringify(chosen));
let at = 0;
for (const [q, id] of Object.entries(chosen)) { if (!id) { notes.push(`busca "${q}" não devolveu id utilizável`); continue; } await call('motion_apply', { dir, id, at }); at += 2; }
await call('component_add', { dir, def: { name: 'remoto.selo', width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4, params: { texto: { type: 'string', default: 'NOVO' }, cor: { type: 'color', default: '#FBC751' } },
  layers: [{ type: 'shape', name: 'pilula', x: 200, y: 70, props: { shape: 'rect', width: 380, height: 120, color: '{{params.cor}}', cornerRadius: 60, strokeColor: '#000000', strokeWidth: 0 } },
    { type: 'text', name: 'rotulo', x: 200, y: 70, props: { content: '{{params.texto}}', fontFamily: 'Inter', fontSize: 64, fontWeight: 800, lineHeight: 1, letterSpacing: 0, align: 'center', color: '#14213D' } }] }, place: { x: 540, y: 1650, start: 10 } });
await call('procedural_add', { dir, name: 'remoto.pontos', code: '{ draw(ctx, a) { for (let i = 0; i < 40; i++) { ctx.fillStyle = a.mix("#FBC751", "#7FD6B5", a.rand(i)); ctx.beginPath(); ctx.arc(a.rand(i, 1) * a.w, (a.rand(i, 2) * a.h + a.t * 60) % a.h, 6, 0, a.TAU); ctx.fill(); } } }', place: true });
await call('project_lint', { dir }, 500);
const st = await call('render_stills', { dir, every: 1.5 }, 200);
const img = st.r?.content?.find((x) => x.type === 'image');
if (img) writeFileSync(`${S}/remote-stills.png`, Buffer.from(img.data, 'base64'));
const rv = await call('render_video', { dir, out: 'remoto.mp4' }, 400);
// o agente remoto precisa baixar o MP4: qual URL/caminho a resposta oferece?
const fileHint = (rv.txt.match(/\/files\/[^\s"']+/) || [])[0];
console.log('\nresposta do render_video sugere URL /files?', fileHint || 'NÃO (só caminho local?)');
for (const u of [fileHint, `/files/${dir}/remoto.mp4`, '/files/remoto.mp4'].filter(Boolean)) {
  const res = await fetch(`${BASE}${u}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  const buf = Buffer.from(await res.arrayBuffer());
  console.log(`GET ${u} → ${res.status} ${res.headers.get('content-type')} ${buf.length} B`);
  if (res.ok && buf.length > 1000) writeFileSync(`${S}/remote.mp4`, buf);
}
const noTok = await fetch(`${BASE}/files/${dir}/remoto.mp4`);
console.log('GET /files sem token →', noTok.status);
for (const id of Object.values(chosen).filter(Boolean).slice(0, 3)) {
  const res = await fetch(`${BASE}/catalog/${id}.webp`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  console.log(`GET /catalog/${id}.webp → ${res.status} ${res.headers.get('content-type')} ${(await res.arrayBuffer()).byteLength} B`);
}
console.log('\nNOTAS PARA AGENTE REMOTO:\n - ' + (notes.join('\n - ') || 'nenhuma'));
await c.close();
