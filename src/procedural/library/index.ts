/**
 * Built-in procedural library (closed — part of the product). Each entry is a ProceduralModule:
 * `draw(ctx, api)` paints, `generate(api)` returns vector items. Names are "family.variant".
 * Every entry must pass the determinism test (tests/unit/procedural.test.ts runs it for the whole library).
 */
import type { ProceduralModule } from '../runtime';
import { burst, confetti, field, sparkle } from './particles';
import { bars, counter, line, pie } from './charts';
import { flowField, gradientMesh, starfield } from './fields';
import { waveform, waveLines } from './waves';
import { ascii, codeTyping, halftone } from './texture';
import { blob, dotGrid, ripple, route } from './shapes';
import { captions, ticker } from './text';
import { glitch, gradientNoise, grain, halftoneOverlay, lightLeaks, paper } from './finish';

export const BUILTIN_PROCEDURALS: Record<string, ProceduralModule> = {
  'particles.burst': burst,
  'particles.confetti': confetti,
  'particles.field': field,
  'particles.sparkle': sparkle,
  'flow.field': flowField,
  'space.starfield': starfield,
  'gradient.mesh': gradientMesh,
  'waves.lines': waveLines,
  'audio.waveform': waveform,
  'grid.dots': dotGrid,
  'shape.blob': blob,
  'shape.ripple': ripple,
  'map.route': route,
  'chart.bars': bars,
  'chart.line': line,
  'chart.pie': pie,
  'chart.counter': counter,
  'texture.halftone': halftone,
  'texture.ascii': ascii,
  'code.typing': codeTyping,
  'text.captions': captions,
  'text.ticker': ticker,
  // finishing layers (on top of everything, with a blend mode) and a banding-free background
  'texture.grain': grain,
  'light.leaks': lightLeaks,
  'fx.glitch': glitch,
  'texture.paper': paper,
  'texture.halftone-overlay': halftoneOverlay,
  'bg.gradient-noise': gradientNoise,
};
