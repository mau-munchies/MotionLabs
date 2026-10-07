// QA: receitas zoom-through-screen (phone-frame / phone-hand) e testimonial-rich, com casos ruins.
// Uso: node scripts/qa/recipes-new.mjs <pastaSaida>
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [OUT] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const base = { visible: true, locked: false, start: 0, duration: 4, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const tela = { id: 'tela', name: 'Tela app', width: 564, height: 1204, duration: 4, layers: [
  { ...base, id: 'f', name: 'fundo', type: 'shape', x: 282, y: 602, props: { shape: 'rect', width: 564, height: 1204, color: '#F3EBD5', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } },
  { ...base, id: 't', name: 'titulo', type: 'text', x: 282, y: 500, props: { content: 'Seu app\nem ação', fontFamily: 'Inter', fontSize: 72, fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#14213D' } }] };
const project = (layers, comps = [tela], two = false) => ({ version: 1, name: 'rc', settings: { durationSec: two ? 7 : 4, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' }, scenes: [{ id: 's', name: 'A', start: 0, duration: 4, layers }, ...(two ? [{ id: 's2', name: 'B', start: 4, duration: 3, layers: [] }] : [])], assets: [], comps });
const phone = (ref, params) => ({ ...base, id: 'cel', name: 'celular', type: 'component', x: 540, y: 960, props: { ref, params, width: 1080, height: 1920 } });
const title = { ...base, id: 'txt', name: 'título', type: 'text', x: 540, y: 960, props: { content: 'Não sou celular', fontFamily: 'Inter', fontSize: 90, fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' } };
const ONLY = process.argv[3];
const run = (name, proj, recipe, args = [], stills = '0.5,2.0,3.2,3.9') => {
  if (ONLY && !name.startsWith(ONLY)) return;
  const dir = `projects/qa-nr-${name}.motion`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(proj, null, 1));
  const ap = sh(['apply', dir, recipe, ...args]);
  const v = sh(['validate', dir]);
  const st = ap.ok && v.ok && stills ? sh(['stills', dir, `${OUT}/nr-${name}.png`, '--times', name.startsWith('zoom') && stills === '0.5,2.0,3.2,3.9' ? '1.9,2.3,2.6,3.0,4.0,4.3' : stills, '--columns', '6', '--width', '240']) : { ok: false, out: '' };
  console.log(`## ${name}\n   apply: ${ap.out.split('\n').slice(0, 3).join(' / ').slice(0, 300)}\n   validate: ${v.out.split('\n').slice(0, 3).join(' / ').slice(0, 300)}${st.ok ? '\n   stills ok' : ''}`);
};
// zoom-through-screen
run('zoom-phone-frame', project([phone('phone-frame', { screenComp: 'tela' })], [tela], true), 'zoom-through-screen', ['--layer', 'cel', '--at', '2']);
run('zoom-phone-hand', project([phone('phone-hand', { screenComp: 'tela' })], [tela], true), 'zoom-through-screen', ['--layer', 'cel', '--at', '2']);
run('zoom-sem-tela', project([phone('phone-frame', {})], [tela], true), 'zoom-through-screen', ['--layer', 'cel', '--at', '2']);
run('zoom-componente-nao-celular', project([{ ...phone('lower-third', {}), id: 'cel' }], [tela], true), 'zoom-through-screen', ['--layer', 'cel', '--at', '2'], '');
run('zoom-alvo-nao-celular', project([title], [tela], true), 'zoom-through-screen', ['--layer', 'txt', '--at', '2'], '');
run('zoom-comp-inexistente', project([phone('phone-frame', { screenComp: 'tela' })], [tela], true), 'zoom-through-screen', ['--layer', 'cel', '--at', '2', '--params', '{"comp":"nao-existe"}'], '');
run('zoom-at-no-fim', project([phone('phone-frame', { screenComp: 'tela' })], [tela], true), 'zoom-through-screen', ['--layer', 'cel', '--at', '3.9'], '3.8,3.97,4.1');
// testimonial-rich
const empty = project([], []);
run('depo-padrao', empty, 'testimonial-rich', [], '0.5,1.5,2.5,3.9');
run('depo-highlight-ausente', empty, 'testimonial-rich', ['--params', '{"highlight":"isso não está na frase"}'], '2.5,3.9');
run('depo-rating-0', empty, 'testimonial-rich', ['--params', '{"rating":0}'], '2.5');
run('depo-rating-6', empty, 'testimonial-rich', ['--params', '{"rating":6}'], '2.5');
run('depo-rating-2.5', empty, 'testimonial-rich', ['--params', '{"rating":2.5}'], '2.5');
run('depo-counter-vazio', empty, 'testimonial-rich', ['--params', '{"counter":""}'], '2.5,3.9');
run('depo-counter-sem-numero', empty, 'testimonial-rich', ['--params', '{"counter":"lista de espera aberta"}'], '2.5,3.9');
run('depo-frase-longa', empty, 'testimonial-rich', ['--params', JSON.stringify({ quote: 'Eu nunca tinha conseguido guardar dinheiro de verdade, mas em três meses usando o app separei o suficiente para a viagem dos meus sonhos com a família inteira, sem cortar nada do dia a dia.', highlight: 'sem cortar nada' })], '2.5,3.9');
run('depo-avatar-inexistente', empty, 'testimonial-rich', ['--params', '{"avatar":"as_nao_existe"}'], '2.5');
