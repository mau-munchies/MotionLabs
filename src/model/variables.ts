/**
 * Variables: a video as a template. `project.variables` names values; "{{var.<name>}}" anywhere in the project's
 * strings (text content, html markup/css, colors, asset ids, fonts, component params…) is replaced before drawing.
 * Resolution is one pure function: same (project, overrides) → same result; nothing global. Without variables the
 * project comes back untouched (same object).
 *
 * - a string that is exactly "{{var.x}}" becomes the variable's value (color, asset id, font…);
 * - otherwise the value is interpolated into the text (numbers too: "{{var.preco}} por mês");
 * - inside html markup the value is escaped (< > &) so a text variable cannot break the markup.
 * - numeric props cannot hold a reference (the schema keeps them numbers): a `number` variable is for texts.
 */
import type { Project, Variable } from './schema';

export type VariableValues = Record<string, string | number>;

const FULL = /^\s*\{\{\s*var\.([A-Za-z_]\w*)\s*\}\}\s*$/;
const PART = /\{\{\s*var\.([A-Za-z_]\w*)\s*\}\}/g;
const HTML_KEYS = new Set(['html', 'markup']);

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The values in force: declared defaults, then the overrides (only for declared names). */
export function variableValues(project: Pick<Project, 'variables'>, overrides?: VariableValues): VariableValues {
  const out: VariableValues = {};
  for (const [k, v] of Object.entries(project.variables ?? {})) out[k] = v.value;
  if (overrides) for (const [k, v] of Object.entries(overrides)) if (k in out && v !== undefined && v !== null) out[k] = v;
  return out;
}

function fill(value: unknown, vals: VariableValues, key: string | undefined): unknown {
  if (typeof value === 'string') {
    if (!value.includes('{{')) return value;
    const m = FULL.exec(value);
    if (m && m[1] in vals && !(key && HTML_KEYS.has(key))) return String(vals[m[1]]);
    const esc = key && HTML_KEYS.has(key) ? escapeHtml : (s: string) => s;
    return value.replace(PART, (whole, k: string) => (k in vals ? esc(String(vals[k])) : whole));
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, vals, key));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = fill(v, vals, k);
    return out;
  }
  return value;
}

const cache = new WeakMap<object, Project>();

/**
 * The project with every `{{var.x}}` filled in (declared value, or the override). Unknown names stay as written
 * (the lint warns). The `variables` map itself is kept. Cached per project object when there are no overrides.
 */
export function resolveVariables(project: Project, overrides?: VariableValues): Project {
  if (!project.variables || !Object.keys(project.variables).length) return project;
  const useCache = !overrides || !Object.keys(overrides).length;
  if (useCache) {
    const hit = cache.get(project);
    if (hit) return hit;
  }
  const vals = variableValues(project, overrides);
  const { variables, ...rest } = project;
  const out = { ...(fill(rest, vals, undefined) as Omit<Project, 'variables'>), variables } as Project;
  if (overrides && Object.keys(overrides).length) {
    // keep the declared map in sync with what was applied, so the result reads as the project with these values
    out.variables = Object.fromEntries(Object.entries(variables).map(([k, v]) => [k, k in vals ? { ...v, value: vals[k] } : v]));
  }
  if (useCache) cache.set(project, out);
  return out;
}

/** Variable names the project refers to (everywhere except the declarations), with how many times. */
export function variableRefs(project: Project): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      if (v.includes('{{')) for (const m of v.matchAll(PART)) out.set(m[1], (out.get(m[1]) ?? 0) + 1);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  const { variables: _v, ...rest } = project;
  walk(rest);
  return out;
}

/** Reference to a variable, the way layers write it. */
export const varRef = (name: string) => `{{var.${name}}}`;

/** "{{var.x}}" → "x" when the whole string is a reference, else null. */
export function wholeVarRef(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = FULL.exec(value);
  return m ? m[1] : null;
}

/** A value coerced to the variable's type (CSV cells are text); throws a readable message on a bad one. */
export function coerceVariable(name: string, decl: Variable, raw: string | number): string | number {
  if (decl.type === 'number') {
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
    if (!Number.isFinite(n)) throw new Error(`variável "${name}" é número, mas recebeu "${raw}"`);
    return n;
  }
  return String(raw);
}
