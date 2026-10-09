// QA: audio_generate pelo MCP real (stdio): trilha, efeito com e sem `at`, e entradas ruins.
// Uso: node scripts/qa/mcp-audio.mjs
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const t = new StdioClientTransport({ command: 'node', args: ['bin/motionlabs.mjs', 'mcp'], stderr: 'pipe' });
const c = new Client({ name: 'qa', version: '0' });
await c.connect(t);
const tools = (await c.listTools()).tools;
console.log('audio_generate listada:', tools.some((x) => x.name === 'audio_generate'));
const call = async (name, args) => {
  try {
    const r = await c.callTool({ name, arguments: args });
    const txt = r.content?.[0]?.text ?? '';
    let summary = txt.slice(0, 160).replace(/\s+/g, ' ');
    try { const j = JSON.parse(txt); summary = JSON.stringify({ asset: j.asset?.originalName, clip: j.clip && { role: j.clip.role, start: j.clip.start, alignPeak: j.clip.alignPeak }, bpm: j.music?.bpm, lufs: j.music?.lufs, peakAt: j.sfx?.peakAt, add: j.add?.map((s) => s.kind + '@' + s.at), skipped: j.skipped?.length, cuts: j.cuts?.map((x) => x.from + '→' + x.to), applied: j.applied }); } catch {}
    console.log(`## ${JSON.stringify(args).slice(0, 110)}\n   isError=${!!r.isError} ${summary}`);
  } catch (e) { console.log(`## ${JSON.stringify(args)}\n   EXCEÇÃO ${e.message.slice(0, 160)}`); }
};
const dir = 'projects/qa-mcp-audio.motion';
await call('project_create', { dir, name: 'qa mcp audio', aspect: '9:16', force: true });
await call('audio_generate', { dir, kind: 'music', style: 'corporate', seed: 2, duration: 8 });
await call('audio_generate', { dir, kind: 'sfx', sfx: 'ding', at: 3 });
await call('audio_generate', { dir, kind: 'sfx', sfx: 'riser', duration: 1.5 });
await call('audio_generate', { dir, kind: 'sfx' });
await call('audio_generate', { dir, kind: 'music', style: 'tech', bpm: 300 });
await call('audio_generate', { dir, kind: 'music', style: 'lofi', key: 'H minor' });
await call('audio_generate', { dir, kind: 'music', style: 'jazz' });
// sfx-auto e beat-cuts: um projeto de 2 cenas com uma transição círculo e um clique de cursor
const dir2 = 'projects/qa-mcp-audio2.motion';
await call('project_create', { dir: dir2, name: 'qa mcp sync', aspect: '9:16', force: true });
await call('project_write', { dir: dir2, project: { version: 1, name: 'qa mcp sync', settings: { durationSec: 6, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#111111' }, assets: [],
  scenes: [{ id: 's0', name: 'A', start: 0, duration: 3.1, layers: [] }, { id: 's1', name: 'B', start: 3.1, duration: 2.9, layers: [] }] } });
await call('motion_apply', { dir: dir2, id: 'circle-cover', scene: 0 });
await call('motion_apply', { dir: dir2, id: 'cursor-click', scene: 1 });
await call('audio_generate', { dir: dir2, kind: 'sfx-auto', dryRun: true });
await call('audio_generate', { dir: dir2, kind: 'sfx-auto' });
await call('audio_generate', { dir: dir2, kind: 'sfx-auto' });
await call('audio_generate', { dir: dir2, kind: 'beat-cuts' });
await call('audio_generate', { dir: dir2, kind: 'music', style: 'tech', seed: 1 });
await call('audio_generate', { dir: dir2, kind: 'beat-cuts', apply: true });
await c.close();
