/** Pure checks of component definitions (no I/O). */
import { expandComponent, resolveComponent, templateParams } from '../components/runtime';
import type { ComponentDef } from '../model/schema';

/**
 * Problems of a component definition: placeholders not declared as params, and expansion with the default params
 * (layers that do not validate once filled). Returns [] when fine. `at` prefixes the paths.
 */
export function componentDefProblems(def: ComponentDef, at: string): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  const undeclared = [...templateParams(def.layers)].filter((p) => !(p in def.params));
  if (undeclared.length)
    out.push({ path: `${at}.layers`, message: `placeholder sem parâmetro declarado: ${undeclared.map((p) => `{{params.${p}}}`).join(', ')} (declare em params)` });
  // an undeclared placeholder is the cause: the expansion error it triggers would only repeat it
  const mod = undeclared.length ? null : resolveComponent({ components: [def] }, def.name);
  try {
    if (mod) expandComponent(mod, def.name, {});
  } catch (e) {
    out.push({ path: `${at}.layers`, message: `${(e as Error).message} (com os parâmetros padrão)` });
  }
  if (def.protectIn + def.protectOut > def.duration + 1e-6)
    out.push({ path: `${at}.protectIn`, message: `protectIn + protectOut (${def.protectIn + def.protectOut}s) passa da duração (${def.duration}s)` });
  return out;
}

