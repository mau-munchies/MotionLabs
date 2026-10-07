// QA P2-31: testimonial-rich com frase curta / longa e autor longo, em 9:16, 1:1 e 16:9 — tudo dentro do card e do quadro.
// Gera projects/qa-p231-*.motion, aplica, roda lint (text-out-of-frame) e faz uma folha com o último quadro de cada.
// Uso: node scripts/qa/depo-p231.mjs <pastaSaida>
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [OUT] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const DIMS = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };
const LONGA = 'Eu nunca tinha conseguido guardar dinheiro de verdade, mas em três meses usando o app separei o suficiente para a viagem dos meus sonhos com a família inteira, sem cortar nada.';
const NOME = 'Maria Aparecida dos Santos Albuquerque'; // 38
const CARGO = 'coordenadora de operações logísticas regionais · Belo Horizonte'.slice(0, 60);
const cases = [
  ['amei-9x16', '9:16', 4, { quote: 'Amei.', highlight: '', counter: '' }],
  ['top-1x1', '1:1', 4, { quote: 'Top.', highlight: '' }],
  ['muito-bom-16x9', '16:9', 4, { quote: 'Muito bom!', highlight: '' }],
  ['longa-9x16', '9:16', 11, { quote: LONGA, highlight: 'sem cortar nada' }],
  ['autor-longo-9x16', '9:16', 4, { author: NOME, role: CARGO }],
  ['autor-longo-16x9', '16:9', 4, { author: NOME, role: CARGO }],
  ['curta-autor-longo-1x1', '1:1', 4, { quote: 'Amei.', highlight: '', author: NOME, role: CARGO }],
];
console.log(`(${LONGA.length} caracteres na frase longa; nome ${NOME.length}, cargo ${CARGO.length})`);
for (const [name, aspect, dur, params] of cases) {
  const [width, height] = DIMS[aspect];
  const dir = `projects/qa-p231-${name}.motion`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify({ version: 1, name, settings: { durationSec: dur, aspect, width, height, fps: 30, background: '#10171c' }, scenes: [{ id: 's', name: 'A', start: 0, duration: dur, layers: [] }], assets: [] }));
  const ap = sh(['apply', dir, 'testimonial-rich', '--params', JSON.stringify(params)]);
  const lint = sh(['lint', dir]).out.split('\n').filter((l) => /^(warn|error)/.test(l) && !/pacing|long-hold/.test(l)).map((l) => l.replace(/\s+/g, ' '));
  const st = ap.ok ? sh(['stills', dir, `${OUT}/p231-${name}.png`, '--times', `${dur - 0.1},${(dur * 0.6).toFixed(2)}`, '--columns', '2', '--width', aspect === '16:9' ? '640' : '400']) : { ok: false };
  console.log(`## ${name}  ${ap.ok ? 'aplicada' : 'ERRO: ' + ap.out.split('\n')[0].slice(0, 200)}${st.ok ? ' · stills ok' : ''}\n   lint: ${lint.length ? lint.join(' ; ').slice(0, 400) : 'sem avisos de layout'}`);
}
