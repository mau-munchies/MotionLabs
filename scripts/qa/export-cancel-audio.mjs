// QA: exportar (API do studio) um projeto com trilha, cancelar no meio e conferir: estado, arquivo parcial,
// processos ffmpeg órfãos e se um export seguinte funciona. Uso: node export-cancel-audio.mjs [pasta.motion]
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
const PORT = process.env.E2E_PORT || 5194;
const dir = process.argv[2] || 'D:/Motionlabs/projects/qa-audio-longo-20-s-em-v-deo-de-4-s.motion';
const api = (p, body) => fetch(`http://127.0.0.1:${PORT}/api${p}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then((r) => r.json());
const ffmpegs = () => { try { return execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'ffmpeg.exe\'\\" | ForEach-Object { $_.ProcessId }"', { encoding: 'utf8' }).split(/\s+/).filter(Boolean).map(Number); } catch { return []; } };
const exportsDir = 'D:/Motionlabs/projects/exports';
const listExports = () => (existsSync(exportsDir) ? readdirSync(exportsDir) : []);
const project = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
const ff0 = new Set(ffmpegs());
const ex0 = new Set(listExports());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { id, error } = await api('/export', { project, dir });
if (!id) { console.log('export não iniciou:', error); process.exit(1); }
let job;
for (let i = 0; i < 240; i++) { job = await api(`/jobs/${id}`); if (job.state === 'rendering' && job.frame / job.total > 0.2) break; if (['done', 'error'].includes(job.state)) break; await wait(500); }
console.log('antes de cancelar:', JSON.stringify(job).slice(0, 200));
const mine = ffmpegs().filter((p) => !ff0.has(p));
console.log('ffmpeg do job rodando:', mine.join(',') || 'nenhum ainda');
console.log('cancel:', JSON.stringify(await api(`/jobs/${id}/cancel`, {})).slice(0, 160));
await wait(4000);
job = await api(`/jobs/${id}`);
console.log('depois de cancelar:', JSON.stringify(job).slice(0, 200));
const left = mine.filter((p) => ffmpegs().includes(p));
console.log('ffmpeg do job ainda vivo após 4 s:', left.join(',') || 'nenhum');
const newFiles = listExports().filter((f) => !ex0.has(f));
console.log('arquivos novos em exports/:', newFiles.map((f) => `${f} (${statSync(`${exportsDir}/${f}`).size} B)`).join(', ') || 'nenhum');
// export seguinte funciona?
const second = await api('/export', { project, dir });
let j2;
for (let i = 0; i < 600; i++) { j2 = await api(`/jobs/${second.id}`); if (['done', 'error', 'cancelled'].includes(j2.state)) break; await wait(1000); }
console.log('export seguinte:', JSON.stringify(j2).slice(0, 220));
