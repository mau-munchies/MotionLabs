// QA: aplica cada receita do catálogo (padrões) num projeto 9:16 e renderiza uma folha de 4 frames.
// Grava <out>/sweep.json (resumo) e <out>/rc-<id>.png. Uso: node scripts/qa/recipe-sweep.mjs <out> [filtro-regex] [concorrência]
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const [OUT, filter, conc = '2'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const cli = async (args, timeout = 300000) => { try { const r = await run('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout, maxBuffer: 64e6 }); return { ok: true, out: r.stdout.trim() }; } catch (e) { return { ok: false, out: ((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 4).join(' / ').slice(0, 400) }; } };
const catalog = JSON.parse((await cli(['catalog', '--json'])).out);
// filtro: lista de categorias e/ou ids separados por vírgula (vazio = todas)
const want = (filter || '').split(',').filter(Boolean);
const recipes = (Array.isArray(catalog) ? catalog : catalog.recipes).filter((r) => !want.length || want.includes(r.id) || want.includes(r.category));
const base = (id, withTitle = true) => ({ version: 1, name: `rc ${id}`, settings: { durationSec: 4, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' },
  scenes: [{ id: 'sc', name: 'A', start: 0, duration: 4, layers: withTitle ? [{ id: 't', name: 'Título', type: 'text', visible: true, locked: false, start: 0, duration: 4, x: 540, y: 960, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
    props: { content: 'Motionlabs', fontFamily: 'Inter', fontSize: 120, fontWeight: 800, lineHeight: 1.1, letterSpacing: 0, align: 'center', color: '#ffffff' } }] : [] }], assets: [] });
const results = [];
const work = async (r) => {
  const dir = `projects/qa-rc-${r.id}.motion`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(base(r.id, r.target === 'layer'), null, 1));
  const ap = await cli(['apply', dir, r.id, ...(r.target === 'layer' ? ['--layer', 't'] : [])]);
  let p = null; try { p = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8')); } catch {}
  const dur = p?.settings.durationSec ?? 4;
  const types = p ? p.scenes.flatMap((s) => s.layers.map((l) => l.type + (l.type === 'component' ? `:${l.props.ref}` : l.type === 'procedural' ? `:${l.props.fn}` : ''))) : [];
  const v = await cli(['validate', dir]);
  const lint = await cli(['lint', dir]);
  // entradas: começo; saídas: fim; o resto: espalhado
  const fr = r.category === 'entrada' ? [0.02, 0.06, 0.1, 0.25] : r.category === 'saida' ? [0.82, 0.88, 0.94, 0.99] : [0.12, 0.38, 0.65, 0.95];
  const times = fr.map((f) => Math.min(dur - 1 / 30, f * dur).toFixed(2)).join(',');
  const st = ap.ok && v.ok ? await cli(['stills', dir, `${OUT}/rc-${r.id}.png`, '--times', times, '--columns', '4', '--width', '240']) : { ok: false, out: 'pulado' };
  const res = { id: r.id, category: r.category, target: r.target, apply: ap.ok ? 'ok' : ap.out, validate: v.ok ? 'ok' : v.out, lint: (lint.out.match(/\d+ erros, \d+ avisos/) || [lint.out.slice(0, 80)])[0], dur, times, types, stills: st.ok ? 'ok' : st.out };
  results.push(res);
  console.log(`${results.length}/${recipes.length} ${r.id} [${r.category}/${r.target}] apply:${res.apply === 'ok' ? 'ok' : 'ERRO'} validate:${res.validate === 'ok' ? 'ok' : 'ERRO'} ${res.lint} stills:${res.stills === 'ok' ? 'ok' : 'ERRO'} ${types.filter((t) => t !== 'text').join(' ')}`);
  writeFileSync(`${OUT}/sweep.json`, JSON.stringify(results, null, 1));
};
const queue = [...recipes];
await Promise.all(Array.from({ length: Number(conc) }, async () => { while (queue.length) await work(queue.shift()); }));
console.log('FIM', results.length);
