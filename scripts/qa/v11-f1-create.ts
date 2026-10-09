// QA release v1.1 — f1: createProject({ overwrite }) atômico. Modo pelo argumento:
//   seed  → cria projects/qa-f1-create.motion com uma camada "ORIGINAL"
//   fail  → createProject(overwrite) e lança erro antes do writeProject (deve voltar o ORIGINAL)
//   sigint→ createProject(overwrite) e emite SIGINT (deve voltar o ORIGINAL)
//   ok    → createProject(overwrite) + writeProject com "NOVO" (deve ficar o NOVO)
//   empty → createProject(overwrite) e termina limpo sem writeProject (doc: saída limpa mantém o novo)
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-f1-create.ts <modo>
import { createProject, writeProject, project, scene, layer } from '../../src/node';
const DIR = 'projects/qa-f1-create.motion';
const mode = process.argv[2];
const mk = (t: string) => project({ name: t, aspect: '9:16', scenes: [scene('A', 2, [layer.text(t, { x: 540, y: 960, size: 100 })])] });
if (mode === 'seed') { createProject(DIR, { overwrite: true }); writeProject(DIR, mk('ORIGINAL')); }
else {
  createProject(DIR, { overwrite: true, aspect: '16:9' });
  if (mode === 'fail') throw new Error('receita recusada (simulado)');
  if (mode === 'sigint') { process.emit('SIGINT'); await new Promise((r) => setTimeout(r, 2000)); }
  if (mode === 'ok') writeProject(DIR, mk('NOVO'));
}
