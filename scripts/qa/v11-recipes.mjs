// QA/catálogo v1.1: aplica as 7 receitas novas DENTRO de um vídeo normal (gancho → cena da receita → fim) em 9:16,
// 16:9 e 1:1; roda o lint (só os avisos da cena da receita) e faz uma folha da cena a cada 0,4 s.
// Uso: node scripts/qa/v11-recipes.mjs <pastaSaida> [receita] [aspecto]
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [OUT, ONLY, ONLY_AR] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 600000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const DIMS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] };
const RECIPES = { 'ui-panel-3d': 3.4, 'card-flip-3d': 3.4, 'depth-stack': 4.4, 'title-sheen': 3.2, 'cta-bounce': 2.6, 'word-swap': 4.2, 'prompt-typing': 6 };
const base = (id, dur) => ({ id, name: id, visible: true, locked: false, start: 0, duration: dur, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} });
const bg = (id, w, h, c, dur) => ({ ...base(id, dur), type: 'shape', x: w / 2, y: h / 2, props: { shape: 'rect', width: w, height: h, color: c, cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } });
const title = (id, w, h, t, dur) => ({ ...base(id, dur), type: 'text', x: w / 2, y: h / 2, props: { content: t, fontFamily: 'Inter', fontSize: Math.round(Math.min(w, h) * 0.1), fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#F5F1E8' },
  keyframes: { opacity: [{ id: `${id}a`, time: 0, value: 0, easing: { type: 'easeOut' } }, { id: `${id}b`, time: 0.3, value: 1, easing: { type: 'linear' } }] } });
for (const [rid, dur] of Object.entries(RECIPES)) {
  if (ONLY && rid !== ONLY) continue;
  for (const [ar, [w, h]] of Object.entries(DIMS)) {
    if (ONLY_AR && ar !== ONLY_AR) continue;
    const dir = `projects/qa-v11-${rid}-${ar.replace(':', 'x')}.motion`;
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const scenes = [
      { id: 's0', name: 'Gancho', start: 0, duration: 2, layers: [bg('bg0', w, h, '#101318', 2), title('t0', w, h, 'Um vídeo normal', 2)] },
      { id: 's1', name: 'Receita', start: 2, duration: dur, layers: [] },
      { id: 's2', name: 'Fim', start: 2 + dur, duration: 2, layers: [bg('bg2', w, h, '#101318', 2), title('t2', w, h, 'Obrigado', 2)] },
    ];
    writeFileSync(`${dir}/project.json`, JSON.stringify({ version: 1, name: `${rid} ${ar}`, settings: { durationSec: 4 + dur, aspect: ar, width: w, height: h, fps: 30, background: '#101318' }, scenes, assets: [] }, null, 1));
    const ap = sh(['apply', dir, rid, '--scene', '1']);
    const lint = sh(['lint', dir]).out.split('\n');
    // avisos da cena da receita (scenes[1]) com a linha de detalhe seguinte
    const mine = [];
    lint.forEach((l, i) => { if (/^(warn|error|info)\s/.test(l) && /scenes\[1\]/.test(l)) mine.push(`${l.replace(/\s+/g, ' ')} — ${(lint[i + 1] || '').trim().slice(0, 140)}`); });
    const times = []; for (let t = 2; t < 2 + dur - 0.01; t += 0.4) times.push(t.toFixed(2)); times.push((2 + dur - 0.04).toFixed(2));
    const st = ap.ok ? sh(['stills', dir, `${OUT}/${rid}-${ar.replace(':', 'x')}.png`, '--times', times.join(','), '--columns', String(Math.min(times.length, ar === '9:16' ? 10 : 6)), '--width', ar === '9:16' ? '200' : '300']) : { ok: false, out: '' };
    console.log(`## ${rid} ${ar}: ${ap.ok ? 'aplicada' : 'ERRO ' + ap.out.split('\n')[0].slice(0, 160)}${st.ok ? '' : ' · sem folha ' + st.out.split('\n').pop()?.slice(0, 120)}\n   ${mine.length ? mine.join('\n   ') : 'lint da cena: sem avisos'}`);
  }
}
