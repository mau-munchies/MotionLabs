// QA: rodada do dev3 — cursor toque por aspecto, íris sem quadro morto, screenTime do phone-frame/phone-hand,
// exit:false/digitColor/fit, receitas acima do fundo existente, selo do chart.bars, depoimento sem card vazio,
// hook-kinetic com estilo e cobertura na última cena. Gera projects/qa-d3-*.motion, aplica, valida e faz folhas.
// Uso: node scripts/qa/dev3-round.mjs <pastaSaida> [prefixoDoCaso]
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [OUT, ONLY] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const DIMS = { '9:16': [1080, 1920], '4:5': [1080, 1350], '16:9': [1920, 1080], '1:1': [1080, 1080] };
const base = { visible: true, locked: false, start: 0, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const lin = { type: 'linear' };
const rect = (id, x, y, w, h, color, dur, extra = {}) => ({ ...base, duration: dur, id, name: id, type: 'shape', x, y, props: { shape: 'rect', width: w, height: h, color, cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 }, ...extra });
const text = (id, x, y, content, size, color, dur) => ({ ...base, duration: dur, id, name: id, type: 'text', x, y, props: { content, fontFamily: 'Inter', fontSize: size, fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color } });
// project: scenes = [[dur, layers]], comps opcional, style opcional
const mk = (aspect, scenes, { comps = [], style, bg = '#10171c' } = {}) => {
  const [width, height] = DIMS[aspect];
  let t = 0;
  const sc = scenes.map(([duration, layers], i) => { const s = { id: `s${i}`, name: `Cena ${i + 1}`, start: t, duration, layers }; t += duration; return s; });
  return { version: 1, name: 'd3', settings: { durationSec: t, aspect, width, height, fps: 30, background: bg, ...(style ? { style } : {}) }, scenes: sc, assets: [], comps };
};
const names = (dir, si = 0) => JSON.parse(readFileSync(`${dir}/project.json`, 'utf8')).scenes[si].layers.map((l) => l.name);
const run = (name, proj, recipe, args = [], times = '', { cols = 6, width = 240, order = false } = {}) => {
  if (ONLY && !name.startsWith(ONLY)) return;
  const dir = `projects/qa-d3-${name}.motion`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(proj, null, 1));
  const ap = recipe ? sh(['apply', dir, recipe, ...args]) : { ok: true, out: '(sem receita)' };
  const v = sh(['validate', dir]);
  const st = ap.ok && v.ok && times ? sh(['stills', dir, `${OUT}/${name}.png`, '--times', times, '--columns', String(cols), '--width', String(width)]) : { ok: false };
  const apLines = ap.out.split('\n'); const notes = apLines.filter((l) => /^nota|aviso/i.test(l));
  console.log(`## ${name}\n   apply: ${apLines.slice(0, 2).join(' / ').slice(0, 260)}${notes.length ? `\n   ${notes.join('\n   ').slice(0, 500)}` : ''}\n   validate: ${v.out.split('\n').slice(0, 2).join(' / ').slice(0, 260)}${st.ok ? '\n   stills ok' : ''}`);
  if (order && v.ok) for (let i = 0; i < proj.scenes.length; i++) console.log(`   ordem cena ${i} (fundo→topo): ${names(dir, i).join(' | ')}`);
};

// (1) cursor toque/seta por aspecto
const T_CTA = '0.6,1.0,1.3,1.6,1.9,2.3,3.0,3.5';
for (const a of ['9:16', '4:5', '16:9']) run(`cur-cta-${a.replace(':', 'x')}`, mk(a, [[3.6, []]]), 'cta-button-click', [], T_CTA, { cols: 8, width: 200 });
run('cur-cta-9x16-seta', mk('9:16', [[3.6, []]]), 'cta-button-click', ['--params', '{"pointer":"arrow"}'], T_CTA, { cols: 8, width: 200 });
run('cur-cta-16x9-toque', mk('16:9', [[3.6, []]]), 'cta-button-click', ['--params', '{"pointer":"touch"}'], T_CTA, { cols: 8, width: 200 });
run('cur-cta-9x16-borda', mk('9:16', [[3.6, []]]), 'cta-button-click', ['--params', '{"posX":0.95,"posY":0.95}'], T_CTA, { cols: 8, width: 200 });
run('cur-cta-ruim', mk('9:16', [[3.6, []]]), 'cta-button-click', ['--params', '{"pointer":"pé"}']);
for (const a of ['9:16', '4:5', '16:9']) run(`cur-tour-${a.replace(':', 'x')}`, mk(a, [[4, []]]), 'demo-cursor-tour', [], '0.5,1.0,1.5,2.0,2.5,3.0,3.5', { cols: 7, width: 220 });
run('cur-tour-9x16-seta', mk('9:16', [[4, []]]), 'demo-cursor-tour', ['--params', '{"style":"arrow"}'], '1.0,2.0,3.0', { cols: 3, width: 260 });
run('cur-tour-9x16-dot', mk('9:16', [[4, []]]), 'demo-cursor-tour', ['--params', '{"style":"dot"}'], '1.0,2.0,3.0', { cols: 3, width: 260 });
run('cur-tour-ruim', mk('9:16', [[4, []]]), 'demo-cursor-tour', ['--params', '{"style":"mão"}']);
for (const a of ['9:16', '4:5', '16:9']) run(`cur-click-${a.replace(':', 'x')}`, mk(a, [[3, []]]), 'cursor-click', [], '0.6,1.0,1.2,1.4,1.8,2.8', { cols: 6, width: 220 });
run('cur-click-9x16-longo', mk('9:16', [[3, []]]), 'cursor-click', ['--params', '{"label":"Começar meu teste grátis de 30 dias agora"}'], '1.0,1.2,1.4,2.8', { cols: 4, width: 260 });

// (2) íris: sem quadro morto entre as cenas
const two = (a, d0 = 3) => { const [w, h] = DIMS[a]; return mk(a, [[d0, [rect('fundoA', w / 2, h / 2, w, h, '#14213D', d0), text('A', w / 2, h / 2, 'CENA A', 140, '#F3EBD5', d0)]], [2, [rect('fundoB', w / 2, h / 2, w, h, '#E8643A', 2), text('B', w / 2, h / 2, 'CENA B', 140, '#ffffff', 2)]]]); };
const T_IRIS = '2.4,2.6,2.8,2.9,2.9333,2.9667,3.0,3.0333,3.0667,3.1,3.3,3.6';
run('iris-9x16', two('9:16'), 'iris', ['--scene', '0'], T_IRIS, { cols: 6, width: 200, order: true });
run('iris-16x9-canto', two('16:9'), 'iris', ['--scene', '0', '--params', '{"x":0.05,"y":0.05,"length":0.9}'], T_IRIS, { cols: 6, width: 240 });
run('iris-ultima-cena', mk('9:16', [[3, [rect('fundo', 540, 960, 1080, 1920, '#14213D', 3)]]]), 'iris', ['--scene', '0'], '2.5,2.9,2.9667');
run('iris-ruim', two('9:16'), 'iris', ['--scene', '0', '--params', '{"length":2}']);

// (3) screenTime: tela de 3,3 s numa instância de 3,3 s não volta ao início
const tela = { id: 'tela', name: 'Tela', width: 564, height: 1204, duration: 3.3, layers: [
  rect('fundoTela', 282, 602, 564, 1204, '#F3EBD5', 3.3),
  rect('barra', 282, 602, 120, 1204, '#E8643A', 3.3, { keyframes: { x: [{ id: 'a', time: 0, value: 60, easing: lin }, { id: 'b', time: 3.3, value: 504, easing: lin }] } }),
  text('marca', 282, 200, 'TELA', 90, '#14213D', 3.3)] };
const phone = (ref, extra = {}, dur = 3.3, start = 0) => ({ ...base, start, duration: dur, id: 'cel', name: 'celular', type: 'component', x: 540, y: 960, props: { ref, params: { screenComp: 'tela', ...extra }, width: 1080, height: 1920 } });
const T_SCR = '0.05,0.8,1.65,2.5,3.0,3.2,3.27';
for (const ref of ['phone-frame', 'phone-hand']) {
  run(`tela-${ref}-layer`, mk('9:16', [[3.3, [phone(ref)]]], { comps: [tela] }), null, [], T_SCR, { cols: 7, width: 200 });
  run(`tela-${ref}-component`, mk('9:16', [[3.3, [phone(ref, { screenTime: 'component' })]]], { comps: [tela] }), null, [], T_SCR, { cols: 7, width: 200 });
}
run('tela-instancia-5s', mk('9:16', [[5, [phone('phone-frame', {}, 5)]]], { comps: [tela] }), null, [], '0.05,1.65,3.2,3.5,4.2,4.95', { cols: 6, width: 200 });
run('tela-instancia-start1', mk('9:16', [[4.3, [phone('phone-frame', {}, 3.3, 1)]]], { comps: [tela] }), null, [], '1.05,2.65,4.2,4.27', { cols: 4, width: 200 });
run('tela-ruim', mk('9:16', [[3.3, [phone('phone-frame', { screenTime: 'cena' })]]], { comps: [tela] }), null);

// (4) exit:false, digitColor e fit
run('cta-exit-true', mk('9:16', [[3.6, []]]), 'cta-button-click', [], '3.0,3.4,3.58', { cols: 3, width: 260 });
run('cta-exit-false', mk('9:16', [[3.6, []]]), 'cta-button-click', ['--params', '{"exit":false}'], '3.0,3.4,3.58', { cols: 3, width: 260 });
run('cd-num-exit-false', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"exit":false}'], '4.5,5.5,5.97', { cols: 3, width: 260 });
run('cd-num-exit-false-sem-go', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"exit":false,"go":""}'], '4.5,5.5,5.97', { cols: 3, width: 260 });
run('cd-clock-exit-false', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"mode":"clock","exit":false,"digitColor":"#00E08A"}'], '1.0,5.5,5.97', { cols: 3, width: 260 });
run('cd-clock-fit-07', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"mode":"clock"}'], '2.0', { cols: 1, width: 540 });
run('cd-clock-fit-1', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"mode":"clock","fit":1}'], '2.0', { cols: 1, width: 540 });
run('cd-num-fit-1-16x9', mk('16:9', [[6, []]]), 'countdown-launch', ['--params', '{"fit":1}'], '2.0', { cols: 1, width: 540 });
run('cd-ruim-cor', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"mode":"clock","digitColor":"verde"}']);
run('cd-ruim-fit', mk('9:16', [[6, []]]), 'countdown-launch', ['--params', '{"fit":1.5}']);

// (5) receitas logo acima do fundo existente
const comFundo = (dur, extra = [], id = 'Fundo existente') => [rect(id, 540, 960, 1080, 1920, '#2B2D42', dur), ...extra];
run('acima-depo', mk('9:16', [[4, comFundo(4, [text('Título existente', 540, 200, 'TOPO', 80, '#ffffff', 4)])]]), 'testimonial-rich', [], '2.5,3.9', { cols: 2, width: 300, order: true });
run('acima-zoom', mk('9:16', [[4, comFundo(4, [phone('phone-frame', {}, 4)])], [3, comFundo(3, [], 'Fundo existente B')]], { comps: [{ ...tela, duration: 4 }] }), 'zoom-through-screen', ['--layer', 'cel'], '2.0,3.6,3.97,4.1', { cols: 4, width: 220, order: true });

// (6) chart.bars: selo padrão e "antes" sem colidir
const chart = (id, y, params) => ({ ...base, duration: 3, id, name: id, type: 'procedural', x: 540, y, props: { fn: 'chart.bars', seed: 1, width: 900, height: 400, params: { values: [40, 72, 55, 90, 64], labels: 'Jan|Fev|Mar|Abr|Mai', showValues: true, highlight: 3, endLabel: '+38%', baseline: 40, baselineLabel: 'antes', ...params } } });
run('chart-selo', mk('9:16', [[3, [0, 24, 60, 300].map((ls, i) => chart(`ls${ls}`, 240 + i * 460, { labelSize: ls }))]]), null, [], '2.9', { cols: 1, width: 1080 });
run('chart-selo-casos', mk('9:16', [[3, [
  chart('meta-alta', 240, { baseline: 85, baselineLabel: 'meta do trimestre' }),
  chart('base-ultima', 700, { baseline: 64, highlight: -1 }),
  chart('base-zero-negativo', 1160, { values: [-20, 30, 55, 90, 64], baseline: 30 }),
  chart('selo-longo', 1620, { endLabel: '+38% em quatro meses seguidos' })]]]), null, [], '2.9', { cols: 1, width: 1080 });

// (7) testimonial-rich sem card vazio
run('depo-sem-role-counter', mk('9:16', [[4, []]]), 'testimonial-rich', ['--params', '{"role":"","counter":""}'], '2.5,3.9', { cols: 2, width: 300 });
run('depo-sem-role', mk('9:16', [[4, []]]), 'testimonial-rich', ['--params', '{"role":""}'], '3.9', { cols: 1, width: 300 });
run('depo-curta', mk('9:16', [[4, []]]), 'testimonial-rich', ['--params', '{"quote":"Amei.","highlight":"","counter":""}'], '3.9', { cols: 1, width: 300 });
run('depo-4x5', mk('4:5', [[4, []]]), 'testimonial-rich', [], '3.9', { cols: 1, width: 300 });
run('depo-16x9', mk('16:9', [[4, []]]), 'testimonial-rich', [], '3.9', { cols: 1, width: 480 });

// (8) hook-kinetic com estilo ocupando a largura
for (const st of ['tech-ousado', 'varejo-energetico', 'ludico-jovem', 'editorial-elegante']) {
  run(`hook-${st}`, mk('9:16', [[3, []]], { style: st }), 'hook-kinetic', [], '1.2,2.0,2.9', { cols: 3, width: 360 });
}
run('hook-tech-16x9', mk('16:9', [[3, []]], { style: 'tech-ousado' }), 'hook-kinetic', [], '2.0', { cols: 1, width: 960 });
run('hook-anton-longa', mk('9:16', [[3, []]], { style: 'varejo-energetico' }), 'hook-kinetic', ['--params', '{"line2":"transformação"}'], '2.0', { cols: 1, width: 540 });
run('hook-sem-estilo', mk('9:16', [[3, []]]), 'hook-kinetic', [], '2.0', { cols: 1, width: 540 });

// (9) cobertura na última cena
for (const r of ['circle-cover', 'bar-cover', 'iris']) {
  run(`cob-ultima-${r}`, mk('9:16', [[3, [rect('fundo', 540, 960, 1080, 1920, '#14213D', 3)]]]), r, ['--scene', '0']);
  run(`cob-meio-${r}`, two('9:16'), r, ['--scene', '0']);
}
