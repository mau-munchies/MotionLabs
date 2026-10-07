// QA: SDK layer.procedural / defineProcedural com código string, função, objeto e armadilhas comuns de agentes.
// Uso: node bin/motionlabs.mjs run scripts/qa/sdk-procedural.ts [saida.png]
import { defineProcedural, layer, project, scene } from '../../src/sdk';
import { writeProject, renderStills } from '../../src/node';
import type { ProceduralDef } from '../../src/model/schema';
import type { Ctx, ProceduralApi } from '../../src/procedural/runtime';

const out = process.argv[2];
const results: string[] = [];
const tryDef = (label: string, f: () => ProceduralDef): ProceduralDef | null => {
  try { const d = f(); results.push(`✓ ${label}`); return d; } catch (e) { results.push(`✗ ${label}: ${(e as Error).message.slice(0, 220)}`); return null; }
};
type A = ProceduralApi;
type C = Ctx;

const SIZE = 30;
const helperOutside = (x: number) => x * 2;
const defs = [
  tryDef('string', () => defineProcedural('qa.str', { code: '{ draw(ctx, a) { ctx.fillStyle = "#E8643A"; ctx.fillRect(0, 0, a.w * (0.2 + 0.8 * (a.t % 1)), a.h / 3) } }' })),
  tryDef('função (= draw)', () => defineProcedural('qa.fn', { code: (ctx: C, a: A) => { ctx.fillStyle = '#7FD6B5'; ctx.fillRect(0, a.h / 3, a.w * (a.t % 1), a.h / 3); } })),
  tryDef('objeto método', () => defineProcedural('qa.obj', { code: { draw(ctx: C, a: A) { ctx.fillStyle = '#3A5FA8'; ctx.beginPath(); ctx.arc(a.w / 2, a.h / 2, a.w / 4 + 20 * Math.sin(a.t * a.TAU), 0, a.TAU); ctx.fill(); } } })),
  tryDef('objeto generate', () => defineProcedural('qa.gen', { code: { generate: (a: A) => [{ type: 'rect', name: 'r', width: a.w * 0.5, height: 40, roundness: 20 }, { type: 'fill', name: 'f', color: '#F2C14E' }] as never } })),
  tryDef('TS moderno (?. ?? template, destruct, for..of, default)', () => defineProcedural('qa.ts', {
    params: { cores: { type: 'colors', default: ['#ff0000', '#00ff00', '#0000ff'] } },
    code: (ctx: C, { w, h, params, rand }: A) => {
      const cores: string[] = params?.cores ?? [];
      let i = 0;
      for (const c of cores) { ctx.fillStyle = `${c}`; ctx.fillRect(i * (w / cores.length), h * 0.8, w / cores.length - 4, h * 0.2 * (0.5 + rand(i))); i++; }
    },
  })),
  tryDef('helper interno', () => defineProcedural('qa.helper', { code: (ctx: C, a: A) => { const sq = (n: number) => n * n; ctx.fillStyle = '#fff'; ctx.fillRect(sq(3), sq(3), 20, 20); } })),
  tryDef('ERRO esperado: constante de fora', () => defineProcedural('qa.closure', { code: (ctx: C, a: A) => { ctx.fillRect(0, 0, SIZE, SIZE); } })),
  tryDef('ERRO esperado: função de fora', () => defineProcedural('qa.closurefn', { code: (ctx: C, a: A) => { ctx.fillRect(0, 0, helperOutside(a.w), 5); } })),
  tryDef('ERRO esperado: Math.random', () => defineProcedural('qa.rnd', { code: (ctx: C) => { ctx.fillRect(Math.random() * 10, 0, 1, 1); } })),
  tryDef('ERRO esperado?: async draw', () => defineProcedural('qa.async', { code: { async draw(ctx: C, a: A) { ctx.fillStyle = '#f0f'; ctx.fillRect(0, 0, a.w, a.h); } } as never })),
  tryDef('ERRO esperado: objeto vazio', () => defineProcedural('qa.empty', { code: {} })),
  tryDef('ERRO esperado: nome inválido', () => defineProcedural('1 ruim', { code: '{ draw(){} }' })),
  tryDef('class method (function keyword)', () => defineProcedural('qa.fkw', { code: { draw: function named(ctx: C, a: A) { ctx.fillStyle = '#0ff'; ctx.fillRect(a.w - 40, 0, 40, 40); } } })),
].filter((d): d is ProceduralDef => !!d);

for (const [label, f] of [
  ['layer.procedural sem width', () => layer.procedural('particles.burst', { height: 100 } as never)],
  ['layer.procedural fn inexistente → project()', () => project({ name: 'x', scenes: [scene('A', 1, [layer.procedural('nao.existe', { width: 10, height: 10 })])] })],
  ['layer.procedural def não listado em procedurals', () => project({ name: 'x', scenes: [scene('A', 1, [layer.procedural(defs[0], { width: 10, height: 10 })])] })],
] as [string, () => unknown][]) {
  try { f(); results.push(`? ${label}: não lançou`); } catch (e) { results.push(`✓ ${label} → ${(e as Error).message.slice(0, 160)}`); }
}

const cols = 3;
const layers = defs.map((d, i) => layer.procedural(d, { x: 180 + (i % cols) * 360, y: 180 + Math.floor(i / cols) * 360, width: 300, height: 300, name: d.name }));
const p = project({ name: 'qa sdk proc', aspect: '1:1', procedurals: defs, scenes: [scene('A', 2, layers)] });
const dir = 'projects/qa-sdk-proc.motion';
writeProject(dir, p);
results.push(`projeto gravado com ${defs.length} procedurais`);
void out; void renderStills;
console.log(results.join('\n'));
