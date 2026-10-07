// QA: dois exports seguidos do mesmo projeto pela API do studio, sem cancelar — o 2º falha com "frame inválido ou repetido"?
import { readFileSync } from 'node:fs';
const PORT = process.env.E2E_PORT || 5194;
const dir = process.argv[2] || 'D:/Motionlabs/projects/qa-audio-longo-20-s-em-v-deo-de-4-s.motion';
const api = (p, body) => fetch(`http://127.0.0.1:${PORT}/api${p}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then((r) => r.json());
const project = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
for (const n of [1, 2, 3]) {
  const { id } = await api('/export', { project, dir });
  let j;
  for (let i = 0; i < 600; i++) { j = await api(`/jobs/${id}`); if (['done', 'error', 'cancelled'].includes(j.state)) break; await new Promise((r) => setTimeout(r, 1000)); }
  console.log(`export ${n}: ${j.state} ${j.frame}/${j.total} ${j.error ?? ''} ${j.elapsedSec ?? ''}s`);
}
