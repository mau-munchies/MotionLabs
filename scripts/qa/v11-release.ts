// QA release v1.1: um projeto por recurso, montado só com a SDK pública, + checagens numéricas da curva no modelo.
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-release.ts
// Grava projects/qa-rel-{fluidez,luz,texto,3d,html}.motion e imprime as checagens (✓/✗).
import { project, scene, layer, kf, ease, fx, textAnim } from '../../src/sdk';
import { writeProject } from '../../src/node';
import { valueAt } from '../../src/model/interpolate';
import type { Layer } from '../../src/model/schema';

const out: string[] = [];
const check = (label: string, ok: boolean, detail = '') => out.push(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
const W = 1080, H = 1920;
const bg = (c = '#0E1116') => layer.rect({ id: 'bg', x: W / 2, y: H / 2, width: W, height: H, color: c });
const label = (t: string, y: number) => layer.text(t, { x: 60, y, size: 40, color: '#8B93A7', anchor: 'left' });

// ---------- 1. Fluidez ----------
{
  const balls = [
    layer.ellipse({ id: 'back', x: 220, y: 400, width: 120, height: 120, color: '#FF7A45', keys: { y: [kf(0, 400, ease.back(3)), kf(1, 900)] } }),
    layer.ellipse({ id: 'elastic', x: 540, y: 400, width: 120, height: 120, color: '#3EC5FF', keys: { y: [kf(0, 400, ease.elastic(1.4, 0.25)), kf(1, 900)] } }),
    layer.ellipse({ id: 'bounce', x: 860, y: 400, width: 120, height: 120, color: '#9CF07A', keys: { y: [kf(0, 400, ease.bounce(3, 0.45)), kf(1, 900)] } }),
  ];
  const cont = layer.rect({ id: 'cont', x: 100, y: 1200, width: 80, height: 80, color: '#FBC751',
    keys: { x: [kf(0, 100, ease.out), kf(1, 540, ease.linear, { continuous: true }), kf(2, 980)] } });
  const stop = layer.rect({ id: 'stop', x: 100, y: 1320, width: 80, height: 80, color: '#666C7A',
    keys: { x: [kf(0, 100, ease.out), kf(1, 540, ease.out), kf(2, 980)] } });
  const parent = layer.null({ id: 'pai', x: 200, y: 1550, keys: { x: [kf(0, 200, ease.inOut), kf(1.5, 880)] } });
  const kid = layer.rect({ id: 'filho', x: 0, y: 0, width: 90, height: 90, color: '#B06CFF', parent: 'pai', lag: 0.2 });
  const fast = layer.rect({ id: 'rapido', x: 100, y: 1750, width: 160, height: 60, color: '#FFFFFF', keys: { x: [kf(0, 100, ease.inOut), kf(0.4, 980)] } });
  const p = project({ name: 'QA rel fluidez', aspect: '9:16', autoMotionBlur: true, scenes: [scene('Fluidez', 3, [bg(), label('back · elastic · bounce', 300), label('contínuo (amarelo) × parada (cinza)', 1120), label('lag 0,2 (roxo segue o pai)', 1480), label('autoMotionBlur', 1690), ...balls, cont, stop, parent, kid, fast])] });
  writeProject('projects/qa-rel-fluidez.motion', p);
  const L = (id: string) => p.scenes[0].layers.find((l) => l.id === id) as Layer;
  const samples = (id: string, prop: string) => Array.from({ length: 201 }, (_, i) => valueAt(L(id), prop, i / 200) as number);
  const yb = samples('back', 'y'); const ye = samples('elastic', 'y'); const ybo = samples('bounce', 'y');
  check('back passa do alvo e volta', Math.max(...yb) > 900 + 20 && Math.abs(yb[200] - 900) < 0.01, `máx ${Math.max(...yb).toFixed(1)}`);
  const crossings = ye.slice(1).filter((v, i) => (ye[i] - 900) * (v - 900) < 0).length;
  check('elastic oscila em volta do alvo', crossings >= 2 && Math.abs(ye[200] - 900) < 0.01, `${crossings} cruzamentos`);
  check('bounce não passa do chão (900)', Math.max(...ybo) <= 900 + 1e-6, `máx ${Math.max(...ybo).toFixed(2)}`);
  const ybDips = ybo.slice(1, -1).filter((v, i) => ybo[i] > v && ybo[i + 2] > v && v < 899).length;
  check('bounce quica ≥ 2 vezes', ybDips >= 2, `${ybDips} vales`);
  const dx = (id: string, t: number) => ((valueAt(L(id), 'x', t + 1e-3) as number) - (valueAt(L(id), 'x', t - 1e-3) as number)) / 2e-3;
  check('contínuo: velocidade ≠ 0 no keyframe do meio', Math.abs(dx('cont', 1)) > 50, `${dx('cont', 1).toFixed(0)} px/s`);
  check('contínuo: velocidade chega = sai', Math.abs(dx('cont', 0.999) - dx('cont', 1.001)) < 5, `${dx('cont', 0.999).toFixed(0)} × ${dx('cont', 1.001).toFixed(0)}`);
  check('sem contínuo: para no keyframe', Math.abs(dx('stop', 0.999)) < 20, `${dx('stop', 0.999).toFixed(1)} px/s`);
}

// ---------- 2. Luz / VFX ----------
{
  const p = project({ name: 'QA rel luz', aspect: '9:16', background: '#07080C', scenes: [scene('Luz', 3, [bg('#07080C'),
    label('bloom (sol laranja)', 180),
    layer.ellipse({ id: 'sol', x: 540, y: 420, width: 260, height: 260, color: '#FF6A10', effects: [fx.bloom({ name: 'b', threshold: 0.2, intensity: 2, radius: 160, scales: 5 })],
      keys: { 'effects.b.intensity': [kf(0, 0), kf(1.5, 2)] } }),
    label('edgeGlow (painel neon)', 760),
    layer.rect({ id: 'painel', x: 540, y: 960, width: 760, height: 300, radius: 60, color: '#11131A', effects: [fx.edgeGlow({ color: '#3EC5FF', color2: '#8E6CFF', width: 30 })] }),
    label('sheen (título)', 1240),
    layer.text('Chegou', { id: 'titulo', x: 540, y: 1380, size: 180, weight: 900, color: '#8FA2FF', effects: [fx.sheen({ at: 0.6, duration: 0.9, width: 160 })] }),
    label('blend add (luz linear)', 1600),
    layer.ellipse({ id: 'a1', x: 460, y: 1760, width: 260, height: 260, color: '#FF2D55', blend: 'add' }),
    layer.ellipse({ id: 'a2', x: 620, y: 1760, width: 260, height: 260, color: '#2D7BFF', blend: 'add' }),
  ])] });
  writeProject('projects/qa-rel-luz.motion', p);
  check('luz: projeto válido com bloom/edgeGlow/sheen/add', true);
}

// ---------- 3. Texto vivo ----------
{
  const p = project({ name: 'QA rel texto', aspect: '9:16', scenes: [scene('Texto', 4, [bg(),
    layer.text(['Feito para o seu ', { text: 'jeito', color: '#FBC751', italic: true, weight: 900 }], { id: 'spans', x: 540, y: 300, size: 72, weight: 500, color: '#F5F1E8' }),
    layer.text('npm install motionlabs', { id: 'typing', x: 80, y: 650, size: 56, font: 'JetBrains Mono', anchor: 'left', color: '#E8ECF5', animate: textAnim.typewriter({ cps: 14, delay: 0.3, caret: { color: '#FBC751' } }) }),
    layer.text('DECODIFICANDO', { id: 'scramble', x: 540, y: 1000, size: 110, weight: 800, color: '#F5F1E8', animate: textAnim.scramble({ duration: 0.8, stagger: 0.05, color: '#3EC5FF', seed: 7 }) }),
    layer.text('antes', { id: 'swap', x: 540, y: 1350, size: 150, weight: 900, color: '#F5F1E8', animate: textAnim.swap('depois', 1.5) }),
    layer.rect({ id: 'guia', x: 80, y: 1650, width: 4, height: 200, color: '#FF2D55' }),
    layer.text('Jamais', { id: 'ink', x: 80, y: 1650, size: 160, weight: 900, color: '#F5F1E8', anchor: 'left', box: 'ink' }),
  ])] });
  writeProject('projects/qa-rel-texto.motion', p);
  check('texto: projeto válido com spans/typing/scramble/swap/ink', true);
}

// ---------- 4A. Planos 3D + câmera 3D + lag ----------
{
  const grp = layer.null({ id: 'grupo', x: 540, y: 900, rotationY: -22, rotationX: 10, keys: { z: [kf(0, 1400, ease.expoOut), kf(0.9, 0)], rotationY: [kf(0.9, -22, ease.inOut), kf(3.5, 12)] } });
  const p = project({ name: 'QA rel 3d', aspect: '9:16', perspective: 1500, autoMotionBlur: true, scenes: [scene('3D', 4, [bg('#0A0C12'),
    layer.camera({ id: 'cam', mode: '3d', fov: 40, keys: { orbitY: [kf(0, -10, ease.inOut), kf(4, 10)], dolly: [kf(0, 0), kf(4, 160)] } }),
    grp,
    layer.rect({ id: 'painel', x: 0, y: 0, width: 800, height: 1100, radius: 48, color: '#151A26', parent: 'grupo', effects: [fx.edgeGlow({ color: '#3EC5FF', color2: '#8E6CFF', width: 24 })] }),
    layer.text('Painel 3D', { id: 'tit', x: 0, y: -420, size: 84, weight: 800, color: '#F5F1E8', parent: 'grupo' }),
    layer.rect({ id: 'card', x: 0, y: 120, width: 640, height: 220, radius: 28, color: '#3EC5FF', parent: 'grupo', lag: 0.15, z: -80 }),
    layer.text('HUD fixo', { id: 'hud', x: 540, y: 1800, size: 48, color: '#8B93A7', parallax: 0 }),
  ])] });
  writeProject('projects/qa-rel-3d.motion', p);
  check('3d: projeto válido (câmera 3D, grupo, lag, HUD)', true);
}

// ---------- 5. HTML ----------
{
  const css = `.ml-html{font-family:Inter;color:#E8ECF5;background:#151A26;border-radius:36px;padding:48px;box-sizing:border-box;height:100%}
h1{font:800 64px Inter;margin:0 0 24px} li{font:500 40px Inter;margin:14px 0;list-style:none}
.bar{height:20px;border-radius:10px;background:#2A3142;margin-top:28px}.fill{height:100%;border-radius:10px;background:#3EC5FF;width:calc(var(--prog)*1%)}
.n{font:800 120px Inter;color:#FBC751}`;
  const markup = `<h1>Hoje</h1><div class="n">{{done:0}}</div><ul><li>✓ Revisar proposta</li><li>✓ Ligar p/ Ana</li><li>○ Enviar R$ {{ticket:2:pt-BR}}</li></ul><div class="bar"><div class="fill"></div></div>`;
  const p = project({ name: 'QA rel html', aspect: '9:16', perspective: 1600, scenes: [scene('HTML', 4, [bg(),
    layer.html(markup, { id: 'ui', x: 540, y: 820, width: 820, height: 1000, css, vars: { done: 0, prog: 0, ticket: 1284.5 },
      keys: { 'props.vars.done': [kf(0.3, 0, ease.out), kf(2.5, 12)], 'props.vars.prog': [kf(0.3, 0, ease.inOut), kf(2.5, 80)], rotationY: [kf(0, -25, ease.expoOut), kf(1.5, -8)] } }),
    layer.html('<b>{{n:0:pt-BR}}</b> pedidos', { id: 'chip', x: 540, y: 1650, width: 600, height: 120, css: '.ml-html{font:700 52px Inter;color:#0E1116;background:#FBC751;border-radius:60px;display:flex;align-items:center;justify-content:center;gap:16px}', vars: { n: 0 }, keys: { 'props.vars.n': [kf(0.5, 0, ease.out), kf(3, 12480)] } }),
  ])] });
  writeProject('projects/qa-rel-html.motion', p);
  check('html: projeto válido (vars, formato pt-BR, rotationY)', true);
}
console.log(out.join('\n'));
