/**
 * Procedural layers: code that draws (canvas) or generates (vector items) as a pure function of (time, params, seed).
 *
 *   layer.procedural('particles.confetti', { x: 540, y: 960, width: 1080, height: 1920, params: { mode: 'cannons' } })
 *
 *   const pulse = defineProcedural('meu.pulso', {
 *     params: { color: { type: 'color', default: '#FBC751' } },
 *     code: {
 *       draw(ctx, a) {
 *         const r = (Math.min(a.w, a.h) / 2) * (0.6 + 0.4 * a.wave('sine', a.t));
 *         ctx.fillStyle = a.params.color;
 *         ctx.beginPath(); ctx.arc(a.w / 2, a.h / 2, r, 0, a.TAU); ctx.fill();
 *       },
 *     },
 *   });
 *   project({ …, procedurals: [pulse] })  ·  layer.procedural(pulse, { … })
 *
 * Built-ins: see src/procedural/library (names "family.variant"). Inside the code there is no clock, DOM or
 * Math.random — randomness and noise come from the `api` argument (a.rand, a.noise, a.stagger…).
 */
import type { Keyframe, ParamSpec, ProceduralDef } from '../model/schema';
import { compileProcedural, type ProceduralApi, type ProceduralModule } from '../procedural/runtime';
import type { Ctx } from '../procedural/runtime';

export type { Ctx, ProceduralApi };
import { checkDeterminism } from '../procedural/testing';
import { checkOptions, PROCEDURAL_KEYS } from './options';
import { layer, mergeKeys, type LayerOptions, type LayerSpec } from './index';

export interface ProceduralLayerOptions extends LayerOptions {
  /** drawing area (the code draws in 0..width × 0..height, centered on the layer position) */
  width: number;
  height: number;
  /** parameter values; missing ones take the procedural's defaults. Animate numbers/colors with "props.params.<name>" */
  params?: Record<string, unknown>;
  /** random seed (default 1): same seed, same result */
  seed?: number;
  /** clip drawing to the area (default false) */
  clip?: boolean;
  /** time speed (default 1); ignored while `timeRemap` is set */
  speed?: number;
  /** time remap: keyframes of the procedural time in seconds (freeze, slow motion, reverse) */
  timeRemap?: Keyframe[];
}

/** A procedural layer from a built-in name ("chart.line") or a definition from `defineProcedural`. */
export function procedural(fn: string | ProceduralDef, o: ProceduralLayerOptions): LayerSpec {
  const name = typeof fn === 'string' ? fn : fn.name;
  checkOptions('layer.procedural', o, PROCEDURAL_KEYS);
  const { width, height, params, seed, clip, speed, timeRemap, ...rest } = o;
  if (!(width > 0) || !(height > 0)) throw new Error(`layer.procedural(${name}): informe width e height (a área de desenho)`);
  const keys = timeRemap ? mergeKeys(rest.keys, { 'props.time': timeRemap }) : rest.keys;
  const base = layer.null({ ...rest, keys, name: rest.name ?? name });
  return {
    ...base,
    type: 'procedural',
    props: { fn: name, seed: Math.round(seed ?? 1), width, height, params: params ?? {}, clip: clip ?? false, time: 0, speed: speed ?? 1 },
  } as LayerSpec;
}

/**
 * Draw function. Declared through a method so its parameter is bivariant: an untyped `(ctx, a) => …` gets
 * `ctx: Ctx`, and a function typed with `ctx: CanvasRenderingContext2D` is accepted too.
 */
export type DrawFn = { bivarianceHack(ctx: Ctx, api: ProceduralApi): void }['bivarianceHack'];
export type GenerateFn = ProceduralModule['generate'];

export interface ProceduralDefinition {
  description?: string;
  params?: Record<string, ParamSpec>;
  /**
   * The code: a JS source string (an expression evaluating to { draw } / { generate }), a function (= draw),
   * or an object with `draw(ctx, a)` / `generate(a)` methods. Functions are serialized with toString(), so
   * they must not use variables from outside (pass values through params).
   */
  code: string | DrawFn | { draw?: DrawFn; generate?: GenerateFn; description?: string; params?: Record<string, ParamSpec> };
}

/** Source of one function as an object property (handles methods, arrows and function expressions). */
function member(key: 'draw' | 'generate', f: (...args: never[]) => unknown): string {
  const src = f.toString().trim();
  // method shorthand: "draw(ctx, a) {…}" / "async draw(…) {…}" → valid as-is inside an object literal
  if (new RegExp(`^(async\\s+)?${key}\\s*\\(`).test(src)) return src;
  return `${key}: ${src}`;
}

function toSource(code: ProceduralDefinition['code']): string {
  if (typeof code === 'string') return code;
  let body: string;
  if (typeof code === 'function') body = `({ ${member('draw', code)} })`;
  else {
    const parts: string[] = [];
    if (typeof code.draw === 'function') parts.push(member('draw', code.draw));
    if (typeof code.generate === 'function') parts.push(member('generate', code.generate));
    body = `({ ${parts.join(', ')} })`;
  }
  // bundlers (esbuild/tsx keepNames) inject __name(...) into serialized functions
  return body.includes('__name(') ? `(() => { const __name = (f) => f; return ${body}; })()` : body;
}

/**
 * Defines a project procedural (goes into `project({ procedurals })`). The code is compiled and run through the
 * determinism check right away, so mistakes (Math.random, Date, state kept between frames, outside variables)
 * fail here with a readable message instead of at render time.
 */
export function defineProcedural(name: string, def: ProceduralDefinition): ProceduralDef {
  if (!/^[a-zA-Z][\w.-]*$/.test(name)) throw new Error(`defineProcedural: nome inválido "${name}" (letras, números, ".", "-" e "_", começando por letra)`);
  const fromObject = typeof def.code === 'object' ? def.code : undefined;
  const params = def.params ?? fromObject?.params ?? {};
  const description = def.description ?? fromObject?.description;
  const code = toSource(def.code);
  let mod: ProceduralModule;
  try {
    mod = compileProcedural(code);
  } catch (e) {
    throw new Error(`defineProcedural("${name}"): ${(e as Error).message}`);
  }
  const report = checkDeterminism({ ...mod, params: { ...mod.params, ...params } });
  if (!report.ok) throw new Error(`defineProcedural("${name}"): ${report.problem}`);
  return { name, ...(description ? { description } : {}), params, code };
}
