// QA: cancelar um job JÁ concluído e depois exportar de novo — o 2º export quebra?
import { readFileSync } from 'node:fs';
const PORT = process.env.E2E_PORT || 5194;
const dir = process.argv[2] || 'D:/Motionlabs/projects/qa-audio-longo-20-s-em-v-deo-de-4-s.motion';
const api = (p, body) => fetch(`http://127.0.0.1:${PORT}/api${p}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then((r) => r.json());
const project = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
const run = async () => { const { id } = await api('/export', { project, dir }); let j; for (let i = 0; i < 600; i++) { j = await api(`/jobs/${id}`); if (['done', 'error', 'cancelled'].includes(j.state)) break; await new Promise((r) => setTimeout(r, 1000)); } return { id, j }; };
const a = await run();
console.log('export 1:', a.j.state, `${a.j.frame}/${a.j.total}`);
console.log('cancelar job concluído:', JSON.stringify(await api(`/jobs/${a.id}/cancel`, {})).slice(0, 120));
const b = await run();
console.log('export 2:', b.j.state, `${b.j.frame}/${b.j.total}`, b.j.error ?? '');
const c = await run();
console.log('export 3:', c.j.state, `${c.j.frame}/${c.j.total}`, c.j.error ?? '');
