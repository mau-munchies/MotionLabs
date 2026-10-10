/**
 * Which compositions a layer draws: a `comp` layer its compId, a `component` layer the values (or defaults) of its
 * `comp`-type params (e.g. phone-frame.screenComp), a phone `model` its live screen (props.screen). Pure — used by validation to find comp → component → comp cycles.
 */
import type { Layer, Project } from '../model/schema';
import { resolveComponent } from './runtime';

export function layerCompRefs(project: Pick<Project, 'components'>, layer: Layer): string[] {
  if (layer.type === 'comp') return [layer.props.compId];
  // a phone model shows a composition live on its screen
  if (layer.type === 'model') return layer.props.screen ? [layer.props.screen] : [];
  if (layer.type !== 'component') return [];
  const mod = resolveComponent(project, layer.props.ref);
  if (!mod) return [];
  const out: string[] = [];
  for (const [k, spec] of Object.entries(mod.params)) {
    if (spec.type !== 'comp') continue;
    const v = (layer.props.params as Record<string, unknown> | undefined)?.[k] ?? spec.default;
    if (typeof v === 'string' && v) out.push(v);
  }
  return out;
}
