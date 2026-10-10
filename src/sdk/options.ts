/**
 * Unknown options fail loudly: `layer.text('X', { fontSize: 200 })` → `opção desconhecida "fontSize" (você quis
 * dizer "size"?)`. Each table is checked against its interface with `satisfies`, so adding an option to an
 * interface without listing it here is a type error (no drift).
 */
import type { ComponentLayerOptions } from './components';
import type { CameraOptions, CompLayerOptions, CursorOptions, HtmlOptions, ImageOptions, LayerOptions, ModelOptions, NullOptions, ProjectOptions, ShapeOptions, TextOptions, VideoOptions } from './index';
import type { ProceduralLayerOptions } from './procedural';
import { closestName } from './components';

type Keys<T> = Record<keyof T, 1>;

export const LAYER_KEYS = {
  id: 1, name: 1, x: 1, y: 1, start: 1, duration: 1, fromEnd: 1, anchorX: 1, anchorY: 1, scale: 1, scaleX: 1, scaleY: 1, rotation: 1,
  rotationX: 1, rotationY: 1, z: 1,
  opacity: 1, visible: 1, locked: 1, keys: 1, parent: 1, lag: 1, blend: 1, expressions: 1, motionPath: 1, effects: 1, masks: 1, matte: 1, motionBlur: 1,
  parallax: 1,
} as const satisfies Keys<LayerOptions>;

export const TEXT_KEYS = { ...LAYER_KEYS, size: 1, font: 1, weight: 1, color: 1, lineHeight: 1, letterSpacing: 1, align: 1, animate: 1, onPath: 1, fit: 1, box: 1, anchor: 1 } as const satisfies Keys<TextOptions>;
export const SHAPE_KEYS = { ...LAYER_KEYS, width: 1, height: 1, color: 1, radius: 1, stroke: 1, strokeWidth: 1 } as const satisfies Keys<ShapeOptions>;
export const IMAGE_KEYS = { ...LAYER_KEYS, width: 1, height: 1, cover: 1 } as const satisfies Keys<ImageOptions>;
export const VIDEO_KEYS = { ...IMAGE_KEYS, trimIn: 1, rate: 1, loop: 1, volume: 1, muted: 1, timeRemap: 1 } as const satisfies Keys<VideoOptions>;
export const CURSOR_KEYS = { ...LAYER_KEYS, points: 1, clicks: 1, size: 1, color: 1, rippleColor: 1, style: 1, smoothing: 1 } as const satisfies Keys<CursorOptions>;
export const NULL_KEYS = { ...LAYER_KEYS, size: 1 } as const satisfies Keys<NullOptions>;
export const HTML_KEYS = { ...LAYER_KEYS, width: 1, height: 1, css: 1, vars: 1 } as const satisfies Keys<HtmlOptions>;
export const MODEL_KEYS = {
  ...LAYER_KEYS, width: 1, height: 1, size: 1, fit: 1, ambient: 1, skyColor: 1, groundColor: 1, lights: 1, rim: 1, rimColor: 1, rimPower: 1,
  specular: 1, exposure: 1, cull: 1, flatShading: 1, color: 1, accentColor: 1, finish: 1, screen: 1,
} as const satisfies Keys<ModelOptions>;
export const CAMERA_KEYS = { ...LAYER_KEYS, zoom: 1, mode: 1, fov: 1, orbitX: 1, orbitY: 1, dolly: 1 } as const satisfies Keys<CameraOptions>;
export const COMP_KEYS = { ...LAYER_KEYS, width: 1, height: 1, speed: 1, loop: 1, timeRemap: 1 } as const satisfies Keys<CompLayerOptions>;
export const PROCEDURAL_KEYS = { ...LAYER_KEYS, width: 1, height: 1, params: 1, seed: 1, clip: 1, speed: 1, timeRemap: 1 } as const satisfies Keys<ProceduralLayerOptions>;
export const COMPONENT_KEYS = { ...LAYER_KEYS, params: 1, width: 1, height: 1 } as const satisfies Keys<ComponentLayerOptions>;
export const PROJECT_KEYS = {
  name: 1, aspect: 1, quality: 1, width: 1, height: 1, fps: 1, background: 1, scenes: 1, assets: 1, comps: 1, procedurals: 1, components: 1,
  audio: 1, beat: 1, markers: 1, variables: 1, shutterAngle: 1, motionBlurSamples: 1, autoMotionBlur: 1, perspective: 1, grade: 1, audioMix: 1, loudness: 1, style: 1, brand: 1, hook: 1,
} as const satisfies Keys<ProjectOptions>;

/** Names agents carry over from project.json / CSS / other tools → the SDK option. */
const ALIASES: Record<string, string> = {
  fontSize: 'size', fontWeight: 'weight', fontFamily: 'font', content: 'texto (1º argumento)', text: 'texto (1º argumento)',
  cornerRadius: 'radius', borderRadius: 'radius', strokeColor: 'stroke', fill: 'color', background: 'color',
  keyframes: 'keys', blendMode: 'blend', anchor: 'anchorX/anchorY', position: 'x/y', w: 'width', h: 'height',
  rippleColour: 'rippleColor', colour: 'color', textAlign: 'align', lineSpacing: 'lineHeight', tracking: 'letterSpacing',
  delay: 'start', begin: 'start', end: 'duration', length: 'duration', props: '(passe as opções direto, sem "props")',
  centerX: '(o centro é o do quadro; mova a câmera com x/y)', centerY: '(o centro é o do quadro; mova a câmera com x/y)',
};

/** Throws on the first unknown key of `o`, suggesting the closest valid one. */
export function checkOptions(where: string, o: object | undefined | null, allowed: Record<string, 1>): void {
  if (!o || typeof o !== 'object') return;
  for (const k of Object.keys(o)) {
    if (k in allowed) continue;
    const hint = ALIASES[k] && (ALIASES[k] in allowed || ALIASES[k].includes(' ') || ALIASES[k].includes('/')) ? ALIASES[k] : closestName(k, Object.keys(allowed));
    throw new Error(`${where}: opção desconhecida "${k}"${hint ? ` (você quis dizer "${hint}"?)` : ''}. Opções: ${Object.keys(allowed).join(', ')}`);
  }
}
