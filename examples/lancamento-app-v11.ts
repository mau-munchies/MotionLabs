/**
 * Reference model v1.1 — a 15 s 9:16 app launch built with the SDK, the way the guide asks for it. Fictional brand
 * ("Rota", a group-running app). Copy the structure — not the copy, not the look (create your own identity):
 *   - ready-made style (tech-ousado) for fonts, palette and finish; settings.hook filled from the brief;
 *   - hook readable by 0.8 s, with live text (word swap) and a slow push-in;
 *   - hero: the phone itself (phone-frame — an illustrated hand read as clip-art) ≥ 45% of the width, with the app
 *     screen in HTML (a comp on screenComp);
 *   - metric: bars with a reference ("sozinho") and a closing label (endLabel + trend);
 *   - one transition family, never the same twice: each one born from a free point or an element that leaves (the
 *     space under the words, the phone screen, the highlighted bar) — never over text that stays; a whoosh per cut;
 *   - CTA alive to the last frame; synthesized music + sfx (never silent).
 *
 *   node bin/motionlabs.mjs run examples/lancamento-app-v11.ts [out-dir]
 *   node bin/motionlabs.mjs review <out-dir>   →   node bin/motionlabs.mjs render <out-dir>
 * In your own project, import the same names from 'motionlabs/node' (this file lives in the repo, so '../src/node').
 * Checked: review with 0 warnings and no strong signal, sound at −14 LUFS. The critic's number is not the goal: look at the frames.
 */
import path from 'node:path';
import {
  applyFinish, applyRecipe, beatCuts, comp, createProject, ease, frameSize, kf, layer, musicAsset, project, readProject, scene, sfxAsset, sfxForTransitions,
  style, textAnim, transitions, writeProject,
} from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'examples/out/lancamento-app-v11.motion');
const { width: W, height: H } = frameSize('9:16');
const s = style('tech-ousado');
// the style's palette
const BG = '#0B0F1A', INK = '#F4F6FB', LIME = '#B6FF3B', VIOLET = '#7C5CFF', NEUTRAL = '#2A3142';

// ---------- 1. Hook: "Correr sozinho?" → "junto." on the signature color ----------
// each word needs its reading time (0.4 s + 0.05 s × letters) before it swaps: one swap fits a 3 s hook;
// between the word's entrance and the swap, a "12 correndo agora" pill pops in at 1 s: no still stretch (hook-static)
const hook = scene('Gancho', 3.0, [
  layer.rect({ name: 'Fundo lima', x: W / 2, y: H / 2, width: W, height: H, color: LIME }),
  s.label('ROTA · CORRIDA EM GRUPO', { name: 'Rótulo', x: W / 2, y: 610, color: BG }),
  // "Correr" is already there on frame 0 (the thumbnail and the first look); only the word that swaps animates
  s.title('Correr', { name: 'Título gancho', x: W / 2, y: 860, size: 190, color: BG,
    animate: null, keys: { scale: [kf(0, 1, ease.linear), kf(3, 1.06)] } }),
  layer.text('sozinho?', { name: 'Palavra que troca', x: W / 2, y: 1070, size: 150, weight: 900, font: 'Unbounded', color: VIOLET,
    animate: textAnim.rise({ duration: 0.35, stagger: 0.02, swap: { to: 'junto.', at: 1.35 } }),
    keys: { scale: [kf(0, 1, ease.linear), kf(3, 1.06)] } }),
  // live proof that you are not alone, popping in on the beat
  layer.rect({ name: 'Pílula ao vivo', x: W / 2, y: 1330, width: 780, height: 150, radius: 75, color: BG, start: 1,
    keys: { scale: [kf(0, 0, ease.backOut), kf(0.45, 1)] } }),
  layer.text('● 12 CORRENDO AGORA', { name: 'Ao vivo', x: W / 2, y: 1330, size: 46, weight: 700, font: 'JetBrains Mono', color: LIME,
    start: 1, keys: { scale: [kf(0, 0, ease.backOut), kf(0.45, 1)] } }),
  // the cover is born from a free point under the pill (over something that stays it reads as a hole)
  transitions.circle({ color: BG, width: W, height: H, cx: W / 2, cy: 1640 }),
]);

// ---------- 2. The app on the phone (HTML screen inside a comp on screenComp) ----------
const screenHtml = `
<div class="app">
  <div class="top"><b>Rota</b><span class="live">● AO VIVO</span></div>
  <div class="group">Grupo da manhã · <b>12</b> correndo</div>
  <svg class="map" viewBox="0 0 480 560">
    <rect width="480" height="560" rx="28" fill="#141A2B"/>
    <path d="M40 500 C 120 420, 90 300, 200 280 S 360 200, 420 70" fill="none" stroke="#2A3142" stroke-width="16" stroke-linecap="round"/>
    <path d="M40 500 C 120 420, 90 300, 200 280 S 360 200, 420 70" fill="none" stroke="#B6FF3B" stroke-width="16" stroke-linecap="round"
      pathLength="100" stroke-dasharray="100" style="stroke-dashoffset: calc(100 - var(--rota))"/>
  </svg>
  <div class="stats">
    <div><small>DISTÂNCIA</small><strong>{{km:1:pt-BR}} km</strong></div>
    <div><small>RITMO</small><strong>5'12"</strong></div>
  </div>
</div>`;
const screenCss = `
  .app { width: 100%; height: 100%; box-sizing: border-box; padding: 64px 42px; background: #0B0F1A; color: #F4F6FB; font-family: Inter; }
  .top { display: flex; justify-content: space-between; align-items: center; font-family: Unbounded; font-size: 40px; }
  .live { font-family: 'JetBrains Mono'; font-size: 22px; color: #B6FF3B; letter-spacing: .08em; }
  .group { margin: 26px 0 30px; font-size: 26px; opacity: .75; }
  .map { width: 100%; display: block; }
  .stats { display: flex; gap: 22px; margin-top: 34px; }
  .stats div { flex: 1; background: #141A2B; border: 1px solid #2A3142; border-radius: 28px; padding: 26px; }
  .stats small { display: block; font-family: 'JetBrains Mono'; font-size: 20px; letter-spacing: .08em; opacity: .6; }
  .stats strong { display: block; margin-top: 10px; font-family: Unbounded; font-size: 46px; font-weight: 800; }`;
const tela = comp('Tela Rota', { width: 564, height: 1204, duration: 6 }, [
  layer.html(screenHtml, { name: 'App Rota', x: 282, y: 602, width: 564, height: 1204, css: screenCss, vars: { rota: 0, km: 0 },
    keys: { 'props.vars.rota': [kf(0.5, 0, ease.inOut), kf(3.2, 100)], 'props.vars.km': [kf(0, 0.2, ease.inOut), kf(3.2, 8.4)] } }), // already running: never a "0 km" on screen
]);
const app = scene('App', 3.6, [
  layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: BG }),
  layer.procedural('grid.dots', { name: 'Grade', x: W / 2, y: H / 2, width: W, height: H, opacity: 0.15 }),
  s.label('SEU GRUPO NO MAPA', { name: 'Rótulo app', x: W / 2, y: 120, color: LIME }),
  s.title('Todo mundo\nno mesmo mapa', { name: 'Título app', x: W / 2, y: 262, size: 96, fit: true, color: INK, animate: textAnim.words({ duration: 0.4, stagger: 0.06 }) }),
  layer.component('phone-frame', { name: 'Celular', x: W / 2, y: H / 2 + 60, width: W, height: H, start: 0,
    params: { screenComp: tela.id, tilt: -5, exit: false, frame: '#C9CCD3' } }), // a light frame: a dark one vanishes on the night background
]);

// ---------- 3. Result: km per week, with the "alone" reference and a closing label ----------
const result = scene('Resultado', 4.2, [
  layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: BG }),
  s.label('RESULTADO MÉDIO · 6 SEMANAS', { name: 'Rótulo resultado', x: W / 2, y: 420, color: LIME, animate: textAnim.words({ delay: 0.6 }) }),
  s.title('Mais km\npor semana', { name: 'Título resultado', x: W / 2, y: 610, size: 104, color: INK, animate: textAnim.words({ delay: 0.7 }) }),
  // big enough to read "before → after" without the caption: values and labels ≥ ~40 px on screen
  layer.procedural('chart.bars', { name: 'Gráfico', x: W / 2, y: 1250, width: 980, height: 840, params: {
    values: [12, 14, 13, 22, 26, 31], labels: 'S1|S2|S3|S4|S5|S6', color: NEUTRAL, highlight: 5, highlightColor: LIME,
    showValues: true, suffix: ' km', textColor: INK, font: 'Inter', fontSize: 40, labelSize: 40, delay: 0.8, stagger: 0.07, grow: 0.55,
    baseline: 13, baselineLabel: 'sozinho', baselineColor: '#8A93A8', trend: true, trendColor: VIOLET, endLabel: '+138%',
  } }),
]);

// ---------- 4. CTA on the signature color, alive to the last frame ----------
const cta = scene('CTA', 4.2, [
  layer.rect({ name: 'Fundo lima', x: W / 2, y: H / 2, width: W, height: H, color: LIME }),
  s.title('Rota', { name: 'Marca', x: W / 2, y: 720, size: 230, color: BG, animate: textAnim.pop({ delay: 0.12 }),
    keys: { scale: [kf(0.6, 1, ease.inOut), kf(4.2, 1.05)] } }),
  layer.text('Corra em grupo.', { name: 'Frase', x: W / 2, y: 900, size: 72, weight: 600, color: BG, animate: textAnim.words({ delay: 0.45 }) }),
  s.label('APP STORE · GOOGLE PLAY', { name: 'Lojas', x: W / 2, y: 1660, color: BG, animate: textAnim.words({ delay: 1.1 }) }),
]);

const p = project({
  name: 'Lançamento app v1.1 (modelo)', aspect: '9:16', style: 'tech-ousado', background: BG,
  hook: { mustShow: ['Título gancho', 'Palavra que troca'], by: 1.5 },
  comps: [tela],
  scenes: [hook, app, result, cta],
});
// transitions, one family (shapes born from an element), never the same twice in a row:
// hook → app: the circle grows from the free space under the words (above); app → result: the camera dives into the phone screen;
// result → CTA: an iris closes on the highlighted bar and opens on the brand
const celular = p.scenes[1].layers.find((l) => l.name === 'Celular');
// the screen carried into the result scene hands over to the chart: it stays 0.8 s and fades under the title (handoff)
if (celular) applyRecipe(p, 'zoom-through-screen', { duration: 0.7, handoff: 0.8 }, { scene: 1, layer: celular.id });
applyRecipe(p, 'iris', { color: LIME, x: 0.82, y: 0.62, length: 0.5 }, { scene: 2 });
// CTA button: enters with overshoot, gets a touch in the center and lights up (recipe of the catalog)
applyRecipe(p, 'cta-bounce', { label: 'Baixe grátis', click: 1.6, color: BG, text: LIME, glow: LIME }, { scene: 3 });
// …and keeps breathing until the last frame (a still ending reads as a frozen video)
const botao = p.scenes[3].layers.find((l) => l.name === 'Botão');
if (botao) applyRecipe(p, 'pulse-loop', { amount: 0.04, speed: 1.1 }, { scene: 3, layer: botao.id, at: 2.3 });
applyFinish(p); // the style's grain on top of every scene

createProject(dir, { aspect: '9:16', overwrite: true });
writeProject(dir, p);
// Sound, AFTER writeProject (these read the saved project and add to it), in the guide's order:
// music (sets settings.beat) → cuts onto the beat → a whoosh on every cover and a click on every touch
const { music } = musicAsset(dir, { style: 'tech', seed: 11 });
const cuts = beatCuts(dir, { apply: true, keep: ['CTA'] }); // the CTA keeps its length (reading time, final hold)
const sfx = sfxForTransitions(dir);
const saved = readProject(dir);
sfxAsset(dir, 'pop', { at: saved.scenes[3].start + 0.62, volume: 0.6 }); // the brand lands
console.log(JSON.stringify({ dir, bpm: music.bpm, drop: music.drop, resolveAt: music.resolveAt, cuts: saved.scenes.map((sc) => sc.start),
  beatCuts: cuts.applied, sfx: sfx.add.length }));
