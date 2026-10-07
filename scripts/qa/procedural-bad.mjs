// QA: procedurais ruins em project.procedurals e parâmetros-limite de built-ins → validate + stills (com timeout).
// Uso: node scripts/qa/procedural-bad.mjs <pastaSaidaPng> [soCaso]
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [S, only] = process.argv.slice(2);
const proc = (fn, params = {}, extra = {}) => ({ id: 'p', name: fn, type: 'procedural', visible: true, locked: false, start: 0, duration: 2, x: 540, y: 960,
  anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, props: { fn, seed: 1, width: 800, height: 800, params, ...extra } });
const after = { id: 'after', name: 'depois', type: 'shape', visible: true, locked: false, start: 0, duration: 2, x: 540, y: 1700, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1,
  rotation: 0, opacity: 1, keyframes: {}, props: { shape: 'rect', width: 400, height: 100, color: '#7FD6B5', cornerRadius: 0, strokeColor: '#000000', strokeWidth: 0 } };
const def = (code, params = {}) => [{ name: 'qa.x', params, code }];
const cases = {
  'syntax error': { procedurals: def('{ draw(ctx, api) { ctx.fillRect(0,0, }'), layer: proc('qa.x') },
  'not a module': { procedurals: def('42'), layer: proc('qa.x') },
  'Math.random': { procedurals: def('{ draw(ctx, api) { ctx.fillStyle="#f00"; ctx.fillRect(Math.random()*700,0,100,100) } }'), layer: proc('qa.x') },
  'throws in draw': { procedurals: def('{ draw(ctx, api) { if (api.t > 0.5) throw new Error("boom no frame") ; ctx.fillStyle="#f00"; ctx.fillRect(0,0,100,100) } }'), layer: proc('qa.x') },
  'infinite loop': { procedurals: def('{ draw(ctx, api) { while (true) {} } }'), layer: proc('qa.x') },
  'huge count': { procedurals: def('{ draw(ctx, api) { ctx.fillStyle="#f80"; for (let i=0;i<5e6;i++){ ctx.beginPath(); ctx.arc(api.rand(i)*800, api.rand(i,1)*800, 2, 0, 6.3); ctx.fill(); } } }'), layer: proc('qa.x') },
  'state across frames': { procedurals: def('{ n: 0, draw(ctx, api) { this.n++; ctx.fillStyle="#f00"; ctx.fillRect((this.n*37)%700, 0, 100, 100) } }'), layer: proc('qa.x') },
  'closure state': { procedurals: def('(() => { let n = 0; return { draw(ctx, api) { n++; ctx.fillStyle="#0f0"; ctx.fillRect((n*53)%700, 200, 100, 100) } } })()'), layer: proc('qa.x') },
  'Date via eval': { procedurals: def('{ draw(ctx, api) { const D = (0, eval)("Date"); ctx.fillStyle="#ff0"; ctx.fillRect(D.now()%700, 400, 100, 100) } }'), layer: proc('qa.x') },
  'Date via constructor': { procedurals: def('{ draw(ctx, api) { const g = ({}).constructor.constructor("return globalThis")(); ctx.fillStyle="#0ff"; ctx.fillRect(g.Date.now()%700, 600, 100, 100) } }'), layer: proc('qa.x') },
  'extra restore leaks': { procedurals: def('{ draw(ctx, api) { ctx.restore(); ctx.restore(); ctx.restore(); ctx.globalAlpha = 0.1; ctx.translate(300, 300); ctx.fillStyle="#f0f"; ctx.fillRect(0,0,200,200) } }'), layer: proc('qa.x'), more: [after] },
  'generate string': { procedurals: def('{ generate(api) { return "abc" } }'), layer: proc('qa.x') },
  'generate junk items': { procedurals: def('{ generate(api) { return [{ type: "blob" }, null, 5] } }'), layer: proc('qa.x') },
  'generate NaN geometry': { procedurals: def('{ generate(api) { return [{ type: "ellipse", width: NaN, height: 100 }, { type: "fill", color: "#f00" }] } }'), layer: proc('qa.x') },
  'generate huge': { procedurals: def('{ generate(api) { return Array.from({length: 200000}, (_, i) => ({ type: "rect", x: i % 800, y: (i / 800 | 0) * 3, width: 2, height: 2 })).concat([{ type: "fill", color: "#fff" }]) } }'), layer: proc('qa.x') },
  'unknown fn': { layer: proc('nao.existe') },
  'bad def name': { procedurals: [{ name: '1bad name', code: '{ draw(){} }' }], layer: proc('1bad name') },
  'dup def name': { procedurals: [{ name: 'qa.x', code: '{ draw(ctx){ ctx.fillStyle="#f00"; ctx.fillRect(0,0,400,400) } }' }, { name: 'qa.x', code: '{ draw(ctx){ ctx.fillStyle="#00f"; ctx.fillRect(0,0,400,400) } }' }], layer: proc('qa.x') },
  'shadows builtin': { procedurals: [{ name: 'particles.burst', code: '{ draw(ctx){ ctx.fillStyle="#f00"; ctx.fillRect(0,0,800,800) } }' }], layer: proc('particles.burst') },
  'param wrong type': { procedurals: def('{ draw(ctx, api) { ctx.fillStyle = api.params.c; ctx.fillRect(0, 0, api.params.n, 100) } }', { n: { type: 'number', default: 300, min: 0, max: 800 }, c: { type: 'color', default: '#f00' } }), layer: proc('qa.x', { n: 'abc', c: 42 }) },
  'speed 0 / negative time': { procedurals: def('{ draw(ctx, api) { ctx.fillStyle="#fff"; ctx.fillRect(api.t*100 + 300, 300, 50, 50) } }'), layer: proc('qa.x', {}, { speed: -3 }) },
  'size 1e5': { procedurals: def('{ draw(ctx, api) { ctx.fillStyle="#fff"; ctx.fillRect(0, 0, api.w, api.h) } }'), layer: proc('qa.x', {}, { width: 1e5, height: 1e5 }) },
};
const run = (args, timeout) => { const t0 = Date.now(); try { const o = execFileSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout }); return `exit0 ${Date.now() - t0}ms: ${o.trim().split('\n')[0]}`; } catch (e) { return `exit${e.status ?? 'KILLED'} ${Date.now() - t0}ms: ${((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 3).join(' / ').slice(0, 400)}`; } };
for (const [name, c] of Object.entries(cases)) {
  if (only && name !== only) continue;
  const slug = name.replace(/[^a-z0-9]+/gi, '-');
  const p = { version: 1, name: 'qa proc', settings: { durationSec: 2, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' },
    scenes: [{ id: 'sc', name: 'A', start: 0, duration: 2, layers: [c.layer, ...(c.more || [])] }], assets: [], ...(c.procedurals ? { procedurals: c.procedurals } : {}) };
  const dir = `projects/qa-proc-${slug}.motion`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
  console.log(`## ${name}\n  validate: ${run(['validate', dir], 60000)}`);
  if (S) console.log(`  stills:   ${run(['stills', dir, `${S}/proc-${slug}.png`, '--times', '0,0.4,1,1.6', '--width', '270'], 90000)}`);
}
