// QA etapa 1 (v1.1): gera projects/qa-e1-*.motion para planos 3D, autoMotionBlur, texto vivo e efeitos de luz,
// com casos de borda e casos ruins (que o validate deve recusar). Só escreve JSON e roda `validate`.
// Uso: node scripts/qa/etapa1-projects.mjs [prefixo]
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const ONLY = process.argv[2];
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 600000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const lin = { type: 'linear' };
const io = { type: 'easeInOut' };
let n = 0;
const k = (time, value, easing = lin) => ({ id: `k${n++}`, time, value, easing });
const base = (id, dur, extra = {}) => ({ id, name: id, visible: true, locked: false, start: 0, duration: dur, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, ...extra });
const rect = (id, x, y, w, h, color, dur, extra = {}) => ({ ...base(id, dur, extra), type: 'shape', x, y, props: { shape: 'rect', width: w, height: h, color, cornerRadius: 24, strokeColor: '#000000', strokeWidth: 0 } });
const ellipse = (id, x, y, d, color, dur, extra = {}) => ({ ...base(id, dur, extra), type: 'shape', x, y, props: { shape: 'ellipse', width: d, height: d, color, cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } });
const text = (id, x, y, content, size, color, dur, extra = {}, props = {}) => ({ ...base(id, dur, extra), type: 'text', x, y, props: { content, fontFamily: 'Inter', fontSize: size, fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color, ...props } });
const nul = (id, x, y, dur, extra = {}) => ({ ...base(id, dur, extra), type: 'null', x, y, props: { size: 120 } });
const anim = (extra) => ({ unit: 'letter', order: 'forward', seed: 7, clip: false, in: null, out: null, ...extra });
const proj = (name, dur, scenes, settings = {}, comps = []) => ({ version: 1, name, settings: { durationSec: dur, aspect: '16:9', width: 1920, height: 1080, fps: 30, background: '#0d1017', ...settings }, assets: [], comps,
  scenes: scenes.map(([sname, sdur, layers], i, all) => ({ id: `s${i}`, name: sname, start: all.slice(0, i).reduce((s, x) => s + x[1], 0), duration: sdur, layers })) });
const write = (name, p, expectInvalid = false) => {
  if (ONLY && !name.startsWith(ONLY)) return;
  const dir = `projects/qa-e1-${name}.motion`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 1));
  const v = sh(['validate', dir]);
  const first = v.out.split('\n').slice(0, expectInvalid ? 3 : 1).join(' / ').slice(0, 300);
  console.log(`${expectInvalid ? (v.ok ? '!! ACEITO (devia recusar)' : 'recusado ok') : v.ok ? 'ok' : '!! INVÁLIDO'} · ${name}: ${first}`);
};
const BG = (dur, c = '#0d1017') => rect('fundo', 960, 540, 1920, 1080, c, dur, { props: undefined });
const bg = (dur, c = '#0d1017') => ({ ...rect('fundo', 960, 540, 1920, 1080, c, dur), props: { shape: 'rect', width: 1920, height: 1080, color: c, cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } });
void BG;

// ---------- 3D ----------
const COLORS = ['#3A5FA8', '#0A8266', '#B4552F', '#74409A', '#A8770A'];
const planes = (count, flat = false, dur = 3) => Array.from({ length: count }, (_, i) => rect(`plano${i + 1}`, 360 + i * 300, 540, 520, 300, COLORS[i % 5], dur, flat ? {} : {
  rotationX: 10 * (i % 2 ? 1 : -1), z: (i - 2) * 250,
  keyframes: { rotationY: [k(0, -55, io), k(dur, 55)] },
  effects: i === 1 ? [{ type: 'dropShadow', name: 'sombra', color: '#000000', opacity: 0.6, angle: 90, distance: 30, softness: 40 }] : i === 3 ? [{ type: 'edgeGlow', name: 'neon', width: 14, color: '#7CF7FF', angle: 0, intensity: 1, inner: 0.35, outer: 1 }] : [],
}));
const planeTexts = (count, flat = false, dur = 3) => Array.from({ length: count }, (_, i) => text(`texto${i + 1}`, 0, 0, `Plano ${i + 1}`, 64, '#ffffff', dur, { parent: `plano${i + 1}` }));
write('3d-planos', proj('3D planos', 3, [['A', 3, [bg(3), ...planes(5), ...planeTexts(5), text('hud', 960, 980, 'HUD 2D por cima', 40, '#ffffff', 3)]]]));
write('3d-plano-flat', proj('3D flat (controle)', 3, [['A', 3, [bg(3), ...planes(5, true), ...planeTexts(5, true)]]]));
write('3d-camera', proj('3D + câmera 2D', 3, [['A', 3, [bg(3), ...planes(5), ...planeTexts(5),
  { ...base('cam', 3), type: 'camera', x: 960, y: 540, props: { centerX: 960, centerY: 540 }, keyframes: { scale: [k(0, 1, io), k(3, 1.6)], x: [k(0, 960, io), k(3, 1200)] } }]]]));
// grupo 3D (null) com filhos; card com efeitos e blur dentro do plano; texto 3D direto
write('3d-grupo', proj('3D grupo', 3, [['A', 3, [bg(3),
  nul('grp', 960, 540, 3, { keyframes: { rotationY: [k(0, -40, io), k(3, 40)], rotationX: [k(0, 20, io), k(3, -20)] } }),
  rect('painel', 0, 0, 900, 520, '#1d2b4f', 3, { parent: 'grp', effects: [{ type: 'glow', name: 'g', radius: 40, intensity: 0.8, color: '#6F93E0' }] }),
  text('titulo', 0, -100, 'Texto dentro do plano', 72, '#ffffff', 3, { parent: 'grp', effects: [{ type: 'blur', name: 'b', radius: 2 }] }),
  text('texto3d', 960, 950, 'Texto 3D direto', 80, '#FBC751', 3, { keyframes: { rotationX: [k(0, 70, io), k(1.5, 0)] } })]]]));
// extremos: de perfil, de costas, z perto/atrás do olho, perspectiva extrema
const ext = (name, extra, settings = {}) => write(`3d-x-${name}`, proj(name, 1, [['A', 1, [bg(1), rect('p', 960, 540, 800, 450, '#3A5FA8', 1, extra), text('t', 0, 0, 'ABC', 120, '#fff', 1, { parent: 'p' })]]], settings));
ext('perfil', { rotationY: 90 });
ext('costas', { rotationY: 180 });
ext('z-no-olho', { z: -2667 });
ext('z-atras', { z: -4000 });
ext('z-quase-olho', { z: -2600 });
ext('persp-50', { rotationY: 45 }, { perspective: 50 });
ext('persp-1e6', { rotationY: 45 }, { perspective: 1e6 });
ext('escala-10', { rotationX: 60, scale: 10 });
write('3d-x-persp-0', proj('persp 0', 1, [['A', 1, [bg(1)]]], { perspective: 0 }), true);
// comp com camadas 3D, instanciada também girando em 3D
const comp3d = { id: 'c3d', name: 'comp 3D', width: 1920, height: 1080, duration: 3, layers: [{ ...bg(3, '#141a26'), id: 'fundoc' }, ...planes(3), ...planeTexts(3)] };
write('3d-comp', proj('3D comp', 3, [['A', 3, [bg(3), { ...base('inst', 3), type: 'comp', x: 960, y: 540, scale: 0.8, keyframes: { rotationY: [k(0, -30, io), k(3, 30)] }, props: { compId: 'c3d', width: 1920, height: 1080, time: 0, speed: 1, loop: true } }]]], {}, [comp3d]));

// ---------- autoMotionBlur ----------
const mb = (on) => proj(`mblur ${on}`, 2, [['A', 2, [bg(2, '#F3EBD5'),
  rect('rapido', 200, 200, 160, 160, '#3A5FA8', 2, { keyframes: { x: [k(0.5, 200, lin), k(0.8, 1700)] } }),
  rect('lento', 200, 420, 160, 160, '#0A8266', 2, { keyframes: { x: [k(0, 200, lin), k(2, 500)] } }),
  rect('rapido-sem', 200, 640, 160, 160, '#B4552F', 2, { motionBlur: false, keyframes: { x: [k(0.5, 200, lin), k(0.8, 1700)] } }),
  rect('gira', 1500, 860, 300, 60, '#74409A', 2, { keyframes: { rotation: [k(0.5, 0, lin), k(0.8, 360)] } }),
  text('zoom', 700, 880, 'ZOOM', 90, '#14213D', 2, { keyframes: { scale: [k(0.5, 0.3, lin), k(0.8, 2)] } })]]], on === null ? {} : { autoMotionBlur: on });
write('mblur-on', mb(true));
write('mblur-off', mb(false));

// ---------- texto vivo ----------
const T = 4;
write('texto', proj('texto vivo', T, [['A', T, [bg(T),
  text('spans', 960, 120, 'Cor peso e itálico', 80, '#ffffff', T, {}, { spans: [{ text: 'Cor ', color: '#FBC751' }, { text: 'peso', weight: 400 }, { text: ' e ' }, { text: 'itálico', italic: true, color: '#7CF7FF' }] }),
  text('spans-quebra', 960, 300, 'linha um\nlinha dois', 60, '#ffffff', T, {}, { spans: [{ text: 'linha ', color: '#B4552F' }, { text: 'um\nlinha', color: '#0A8266' }, { text: ' dois' }] }),
  text('typing', 200, 470, 'Digitando com cursor…', 60, '#ffffff', T, { anchorX: 0 }, { align: 'left', animator: anim({ typing: { delay: 0.3, cps: 12, caret: { blink: 0.8 } } }) }),
  text('typing-spans', 200, 570, 'Prompt: faça um app', 60, '#ffffff', T, { anchorX: 0 }, { align: 'left', spans: [{ text: 'Prompt: ', color: '#888888' }, { text: 'faça um app', color: '#7CF7FF' }], animator: anim({ typing: { delay: 0.2, duration: 2, caret: { color: '#FBC751' } } }) }),
  text('scramble', 960, 690, 'DECODIFICANDO', 70, '#ffffff', T, {}, { animator: anim({ scramble: { delay: 0.3, duration: 0.8, stagger: 0.05, color: '#0A8266' } }) }),
  text('scramble-junto', 960, 790, 'JUNTOS 2026', 70, '#ffffff', T, {}, { animator: anim({ scramble: { together: true, duration: 1.2, charset: '01' } }) }),
  text('swap', 600, 900, 'rápido', 70, '#FBC751', T, { anchorX: 0 }, { align: 'left', animator: anim({ swap: { to: 'consistente demais', at: 1.5 } }) }),
  text('swap-dir', 1700, 900, 'longo demais', 70, '#7CF7FF', T, { anchorX: 1 }, { align: 'right', animator: anim({ swap: { to: 'curto', at: 1.5 } }) }),
  text('ink', 100, 1010, 'gjpqy ink', 60, '#ffffff', T, { anchorX: 0, anchorY: 0.5 }, { align: 'left', box: 'ink' }),
  text('line', 700, 1010, 'gjpqy line', 60, '#ffffff', T, { anchorX: 0, anchorY: 0.5 }, { align: 'left', box: 'line' }),
  rect('guia', 100, 1010, 2, 120, '#B4552F', T), rect('guia2', 700, 1010, 2, 120, '#B4552F', T)]]]));
// spans que não batem com o content (deve cair para texto simples, sem quebrar)
write('texto-spans-difere', proj('spans difere', 1, [['A', 1, [bg(1), text('t', 960, 540, 'Texto real', 90, '#fff', 1, {}, { spans: [{ text: 'Outro texto', color: '#f00' }] })]]]));
write('texto-swap-fora', proj('swap fora', 2, [['A', 2, [bg(2), text('t', 960, 540, 'antes', 90, '#fff', 2, {}, { animator: anim({ swap: { to: 'depois', at: 5 } }) })]]]));
write('texto-typing-vazio', proj('typing vazio', 2, [['A', 2, [bg(2), text('t', 960, 540, ' ', 90, '#fff', 2, {}, { animator: anim({ typing: { cps: 10, caret: {} } }) })]]]));
const badText = (name, a) => write(`texto-ruim-${name}`, proj(name, 1, [['A', 1, [bg(1), text('t', 960, 540, 'x', 90, '#fff', 1, {}, { animator: anim(a) })]]]), true);
badText('cps0', { typing: { cps: 0 } });
badText('glyphs0', { scramble: { glyphs: 0 } });
badText('charset-vazio', { scramble: { charset: '' } });
badText('swap-at-neg', { swap: { to: 'a', at: -1 } });
badText('caret-cor', { typing: { cps: 5, caret: { color: 'azul' } } });
write('texto-ruim-box', proj('box', 1, [['A', 1, [bg(1), text('t', 960, 540, 'x', 90, '#fff', 1, {}, { box: 'tinta' })]]]), true);

// ---------- luz ----------
const L = 3;
write('luz', proj('luz', L, [['A', L, [bg(L, '#05060a'),
  ellipse('sol', 300, 300, 200, '#FFE9A8', L, { effects: [{ type: 'bloom', name: 'b', threshold: 0.6, intensity: 1.5, radius: 80, scales: 4 }] }),
  ellipse('sol-lim0', 700, 300, 200, '#3A5FA8', L, { effects: [{ type: 'bloom', name: 'b', threshold: 0, intensity: 1, radius: 60, scales: 2 }] }),
  ellipse('sol-lim1', 1100, 300, 200, '#ffffff', L, { effects: [{ type: 'bloom', name: 'b', threshold: 1, intensity: 1, radius: 60, scales: 5 }] }),
  ellipse('sol-raio500', 1550, 300, 200, '#FF7A45', L, { effects: [{ type: 'bloom', name: 'b', threshold: 0.3, intensity: 2, radius: 500, scales: 5, color: '#FF7A45' }] }),
  text('neon', 500, 620, 'NEON', 150, '#ffffff', L, { effects: [{ type: 'edgeGlow', name: 'e', width: 18, color: '#7CF7FF', color2: '#B06CFF', angle: 0, intensity: 1, inner: 0.35, outer: 1 }] }),
  rect('pilula', 1350, 620, 600, 160, '#1d2b4f', L, { effects: [{ type: 'edgeGlow', name: 'e', width: 0, color: '#7CF7FF', angle: 0, intensity: 1, inner: 0.35, outer: 1 }, { type: 'sheen', name: 's', angle: 20, width: 120, color: '#ffffff', intensity: 0.8, progress: 0 }],
    keyframes: { 'effects.s.progress': [k(0.5, 0, io), k(2, 1)] } }),
  ellipse('R', 760, 880, 260, '#ff0000', L, { blendMode: 'add' }), ellipse('G', 900, 880, 260, '#00ff00', L, { blendMode: 'add' }), ellipse('B', 830, 760, 260, '#0000ff', L, { blendMode: 'add' }),
  ellipse('Rs', 1260, 880, 260, '#ff0000', L, { blendMode: 'screen' }), ellipse('Gs', 1400, 880, 260, '#00ff00', L, { blendMode: 'screen' }), ellipse('Bs', 1330, 760, 260, '#0000ff', L, { blendMode: 'screen' })]]]));
const badFx = (name, fx) => write(`luz-ruim-${name}`, proj(name, 1, [['A', 1, [bg(1), ellipse('e', 960, 540, 200, '#fff', 1, { effects: [fx] })]]]), true);
badFx('bloom-scales1', { type: 'bloom', name: 'b', threshold: 0.5, intensity: 1, radius: 40, scales: 1 });
badFx('bloom-lim2', { type: 'bloom', name: 'b', threshold: 2, intensity: 1, radius: 40, scales: 3 });
badFx('sheen-prog2', { type: 'sheen', name: 's', angle: 0, width: 50, color: '#fff', intensity: 1, progress: 2 });
badFx('edge-cor', { type: 'edgeGlow', name: 'e', width: 10, color: 'neon', angle: 0, intensity: 1, inner: 0.3, outer: 1 });
