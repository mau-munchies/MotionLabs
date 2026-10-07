// Where "at the back" goes in a scene that already has content: right above the full-frame background(s) at the bottom
// of the stack (camera and null layers there are skipped), never below them — a recipe's layers inserted under the
// user's background would be covered by it (QA: testimonial-rich, zoom-through-screen).
import type { Layer, Scene } from '../model/schema';

/**
 * does this layer cover the whole frame like a background: a full-size shape, image, video or procedural, unparented,
 * there for (almost) the whole scene, with no mask and no animated scale/opacity — a transition panel is not one
 */
export function isBackdrop(l: Layer, W: number, H: number, sceneDuration = Infinity): boolean {
  if (l.parent || !(l.type === 'shape' || l.type === 'procedural' || l.type === 'image' || l.type === 'video')) return false;
  if (l.masks?.length || l.keyframes.scale?.length || l.keyframes.opacity?.length) return false;
  if (Number.isFinite(sceneDuration) && (l.start > 0.05 || l.start + l.duration < sceneDuration * 0.9)) return false;
  const p = l.props as { width?: number; height?: number };
  return (p.width ?? 0) * l.scale >= W - 1 && (p.height ?? 0) * l.scale >= H - 1 && Math.abs(l.x - W / 2) < 1 && Math.abs(l.y - H / 2) < 1;
}

/** index right above the run of backgrounds (and cameras/nulls) at the bottom of the scene */
export function aboveBackdrops(scene: Scene, W: number, H: number): number {
  let at = 0;
  for (let i = 0; i < scene.layers.length; i++) {
    const l = scene.layers[i];
    if (l.type === 'camera' || l.type === 'null') continue;
    if (!isBackdrop(l, W, H, scene.duration)) break;
    at = i + 1;
  }
  return at;
}
