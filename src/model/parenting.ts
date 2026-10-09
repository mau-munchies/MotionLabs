import type { Layer } from './schema';

/** Sample the parent's entire pose earlier; the child's own clock and scene camera stay current.
 * Delays accumulate through the chain. Negative local times retain normal keyframe/expression semantics. */
export function parentLocalTime(child: Layer, parent: Layer, localT: number): number {
  return localT + child.start - parent.start - (child.lag ?? 0);
}
