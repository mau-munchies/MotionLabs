// QA v1.1 — receita phone-3d-hero (celular 3D com a tela viva, dono e2): 9:16 escuro/claro, tela própria em HTML,
// 16:9 de controle; lint de cada uma e determinismo (folha 2× com o mesmo md5).
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-phone3d.ts [saída]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { applyRecipe } from '../../src/catalog';
import { createProject, writeProject, writeStills } from '../../src/node';
import { lintProject } from '../../src/node/lint';
import { comp, kf, layer, project, scene } from '../../src/sdk';

const out = path.resolve(process.argv[2] ?? 'exports/qa-v11-release/phone3d');
const D = 5;
const md5 = (f: string) => createHash('md5').update(readFileSync(f)).digest('hex');

// tela própria: HTML 564×1204 com um número que sobe e uma barra (o que um agente faria para "tela do app")
const telaHtml = () => comp('Tela HTML', { width: 564, height: 1204, duration: D, id: 'cp_tela_qa' }, [
  layer.html(`<div style="width:564px;height:1204px;background:#101828;color:#fff;font-family:Inter;padding:56px 44px;box-sizing:border-box">
  <div style="font-size:26px;opacity:.7">9:41</div>
  <div style="font-size:44px;font-weight:800;margin-top:60px">Olá, Bia</div>
  <div style="margin-top:40px;background:#7C5CFF;border-radius:32px;padding:36px">
    <div style="font-size:26px;opacity:.8">Saldo</div>
    <div style="font-size:64px;font-weight:800">R$ {{saldo:0:pt-BR}}</div>
  </div>
  <div style="margin-top:40px;height:16px;border-radius:8px;background:#26324A"><div style="height:16px;border-radius:8px;background:#3EE0A0;width:calc(var(--meta) * 1%)"></div></div>
  <div style="margin-top:12px;font-size:24px">Meta {{meta:0}}%</div>
</div>`, { x: 282, y: 602, width: 564, height: 1204, vars: { saldo: 0, meta: 0 }, keys: { 'props.vars.saldo': [kf(0.3, 0), kf(2.5, 3840)], 'props.vars.meta': [kf(0.3, 0), kf(2.5, 72)] } }),
]);

const CASES: { id: string; aspect: '9:16' | '16:9'; params: Record<string, unknown>; ownScreen?: boolean }[] = [
  { id: 'escuro-916', aspect: '9:16', params: { title: 'Cofrinho', subtitle: 'Guarde sem pensar' } },
  { id: 'claro-916', aspect: '9:16', params: { title: 'Cofrinho', subtitle: 'Guarde sem pensar', background: '#F4F1EA', textColor: '#1D1B4C', rimColor: '#FFB27A', bodyColor: '#E9E6EF' } },
  { id: 'html-916', aspect: '9:16', params: { title: 'Bia', screen: 'cp_tela_qa' }, ownScreen: true },
  { id: 'escuro-169', aspect: '16:9', params: { title: 'Cofrinho' } },
];
const times = [0, 0.3, 0.6, 1.2, 2.5, 4.9];
const report: Record<string, unknown>[] = [];
for (const c of CASES) {
  const p = project({ name: `phone-${c.id}`, aspect: c.aspect, background: '#0E1016', comps: c.ownScreen ? [telaHtml()] : [], scenes: [scene('a', D, [])] });
  applyRecipe(p, 'phone-3d-hero', c.params, { scene: 0 });
  const dir = path.join(out, `${c.id}.motion`);
  createProject(dir, { aspect: c.aspect, overwrite: true });
  writeProject(dir, p);
  const lint = lintProject(p).filter((i) => i.severity !== 'info').map((i) => `${i.rule} ${i.time ?? ''} ${i.message}`);
  const a = path.join(out, `${c.id}.png`), b = path.join(out, `${c.id}-2.png`);
  const t0 = Date.now();
  await writeStills(dir, a, { times, columns: times.length, thumbWidth: c.aspect === '9:16' ? 300 : 420 });
  const ms = Date.now() - t0;
  await writeStills(dir, b, { times, columns: times.length, thumbWidth: c.aspect === '9:16' ? 300 : 420 });
  report.push({ id: c.id, deterministic: md5(a) === md5(b), stillsSeconds: Math.round(ms / 100) / 10, lint });
}
console.log(JSON.stringify(report, null, 2));
