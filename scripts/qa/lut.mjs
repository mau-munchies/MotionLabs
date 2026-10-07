// QA: LUTs (.cube) — importação de arquivos variados, settings.grade (exposure/contrast/saturation/temperature/lut/lutAmount),
// efeito 'lut' por camada, referência a asset que não é LUT. Base: cópia de projects/lut-demo.motion.
// Uso: node scripts/qa/lut.mjs <pastaComOsCube> <pastaSaida>
import { readFileSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [LUTS, OUT] = process.argv.slice(2);
const sh = (args) => { const r = spawnSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 900000 }); return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const DIR = 'projects/qa-lut.motion';
rmSync(DIR, { recursive: true, force: true });
cpSync('projects/lut-demo.motion', DIR, { recursive: true });
console.log('## importação (motionlabs assets)');
for (const f of ['quente-17', 'invertido-17', 'dominio-0a2', 'grande-65', 'curva-1d', 'contagem-errada', 'lixo']) {
  const t0 = Date.now();
  const r = sh(['assets', DIR, `${LUTS}/${f}.cube`]);
  console.log(`  ${f}.cube → ${r.ok ? 'ok' : 'ERRO'} (${Date.now() - t0} ms): ${r.out.split('\n').slice(-1)[0].slice(0, 200)}`);
}
const p0 = JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8'));
const lutId = (n) => p0.assets.find((a) => a.originalName === `${n}.cube`)?.id;
const nonLut = p0.assets.find((a) => a.type !== 'lut')?.id;
console.log('  assets lut no projeto:', p0.assets.filter((a) => a.type === 'lut').map((a) => a.originalName).join(', '), '| um asset não-LUT:', nonLut || '(nenhum)');
const variants = {
  'grade original do demo': (p) => p,
  'sem grade': (p) => { delete p.settings.grade; return p; },
  'invertido 100%': (p) => { p.settings.grade = { lut: lutId('invertido-17'), lutAmount: 1 }; return p; },
  'invertido 50%': (p) => { p.settings.grade = { lut: lutId('invertido-17'), lutAmount: 0.5 }; return p; },
  'grande 65³': (p) => { p.settings.grade = { lut: lutId('grande-65'), lutAmount: 1 }; return p; },
  'domínio 0..2': (p) => { p.settings.grade = { lut: lutId('dominio-0a2'), lutAmount: 1 }; return p; },
  'curva 1D': (p) => { p.settings.grade = { lut: lutId('curva-1d'), lutAmount: 1 }; return p; },
  'extremos (exp 4, contraste 3, sat 0, temp -1)': (p) => { p.settings.grade = { exposure: 4, contrast: 3, saturation: 0, temperature: -1 }; return p; },
  'lut inexistente': (p) => { p.settings.grade = { lut: 'as_nao_existe' }; return p; },
  'lut aponta para asset que não é LUT': (p) => { p.settings.grade = { lut: nonLut || 'as_x' }; return p; },
  'efeito lut com asset não-LUT': (p) => { const l = p.scenes[0].layers.find((x) => (x.effects || []).some((e) => e.type === 'lut')); if (l) l.effects = l.effects.map((e) => (e.type === 'lut' ? { ...e, assetId: nonLut || 'as_x' } : e)); return p; },
};
const times = [];
for (const [name, fn] of Object.entries(variants)) {
  const p = fn(JSON.parse(readFileSync(`${DIR}/project.json`, 'utf8').replace(/"settings"/, '"settings"')));
  const d = `projects/qa-lut-${name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '')}.motion`;
  rmSync(d, { recursive: true, force: true });
  cpSync(DIR, d, { recursive: true });
  writeFileSync(`${d}/project.json`, JSON.stringify(p, null, 1));
  const v = sh(['validate', d]);
  const t0 = Date.now();
  const png = `${OUT}/lut-${name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '')}.png`;
  const st = v.ok ? sh(['stills', d, png, '--times', '1', '--columns', '1', '--width', '360']) : { ok: false, out: '' };
  times.push(name);
  console.log(`## ${name}\n   validate: ${v.out.split('\n').slice(0, 3).join(' / ').slice(0, 300)}\n   stills: ${st.ok ? 'ok' : 'ERRO ' + st.out.split('\n').slice(-2).join(' / ').slice(0, 200)} (${Date.now() - t0} ms)`);
}
