// QA: export PNG (sequência .zip) pela API do studio — o mesmo caminho do diálogo Exportar — com acompanhamento do job.
import { readFileSync } from 'node:fs';
const PORT = process.env.E2E_PORT || 5194;
const dir = process.argv[2] || 'D:/Motionlabs/projects/qa-passeio.motion';
const fmt = process.argv[3] || 'png';
const api = (p, body) => fetch(`http://127.0.0.1:${PORT}/api${p}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then(async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { status: r.status, text: t.slice(0, 200) }; } });
const project = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
const t0 = Date.now();
const r = await api('/export', { project, dir, format: fmt });
console.log('POST /api/export →', JSON.stringify(r).slice(0, 200));
if (!r.id) process.exit(1);
let last = '';
for (let i = 0; i < 1200; i++) {
  const j = await api(`/jobs/${r.id}`);
  const line = `${j.state} ${j.frame}/${j.total}${j.error ? ' ' + j.error : ''}`;
  if (line !== last && (i % 10 === 0 || ['done', 'error', 'cancelled'].includes(j.state))) { console.log(`  +${((Date.now() - t0) / 1000).toFixed(0)}s ${line} ${j.outPath ?? ''}`); last = line; }
  if (['done', 'error', 'cancelled'].includes(j.state)) break;
  await new Promise((res) => setTimeout(res, 1000));
}
