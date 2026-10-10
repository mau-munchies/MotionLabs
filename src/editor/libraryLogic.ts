// Pure logic of the library and review panels (no React): form fields from a recipe's params, whether a recipe can go
// on the playhead, where a lint issue points, and the text copied "for the agent".
import { getRecipe, type ParamInfo } from '../catalog';
import type { Layer, Project } from '../model/schema';

export type FieldKind = 'text' | 'number' | 'color' | 'boolean' | 'enum';
export interface ParamField {
  name: string;
  kind: FieldKind;
  label: string;
  description?: string;
  default?: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

const HEX = /^#[0-9a-f]{3,8}$/i;
const COLOR_NAME = /(^|[^a-z])(color|colour|cor|background|bg|fundo|tint)([^a-z]|$)|Color$|Colour$/;

/** "swapAt" → "Swap at": a readable label when the schema has no short description. */
export function humanize(name: string): string {
  const t = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/** the schema's `.describe(...)` is the label when it fits; a long sentence stays as the hint */
const labelOf = (p: ParamInfo) => (p.description && p.description.length <= 90 ? p.description.charAt(0).toUpperCase() + p.description.slice(1) : humanize(p.name));

/** Form fields for a recipe's params; arrays/objects are left out (they keep the recipe's default). */
export function fieldsFor(params: ParamInfo[]): ParamField[] {
  const out: ParamField[] = [];
  for (const p of params) {
    const base = { name: p.name, label: labelOf(p), ...(p.description ? { description: p.description } : {}) };
    const d = p.default;
    if (p.type === 'enum' && p.options?.length) out.push({ ...base, kind: 'enum', options: p.options, ...(typeof d === 'string' ? { default: d } : {}) });
    else if (p.type === 'boolean') out.push({ ...base, kind: 'boolean', default: typeof d === 'boolean' ? d : false });
    else if (p.type === 'number' || p.type === 'integer')
      out.push({ ...base, kind: 'number', ...(typeof d === 'number' ? { default: d } : {}), ...(p.min !== undefined ? { min: p.min } : {}), ...(p.max !== undefined ? { max: p.max } : {}), step: p.type === 'integer' ? 1 : 0.05 });
    else if (p.type === 'string') {
      const isColor = (typeof d === 'string' && HEX.test(d)) || (COLOR_NAME.test(p.name) && (d === undefined || typeof d === 'string' && HEX.test(d)));
      out.push({ ...base, kind: isColor ? 'color' : 'text', ...(typeof d === 'string' ? { default: d } : {}) });
    }
  }
  return out;
}

/** Only what differs from the default (empty text and unset numbers are not sent): the recipe fills in the rest. */
export function paramsFromForm(fields: ParamField[], values: Record<string, string | number | boolean | undefined>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.name];
    if (v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))) continue;
    if (v === f.default) continue;
    out[f.name] = v;
  }
  return out;
}

export const TAG_AWARDED = 'momento premiado';
export const TAG_MOBILE = 'anúncio mobile';
export const TAG_TWO_PART = 'duas partes';

export interface Availability {
  ok: boolean;
  /** why it cannot be added now (shown next to the disabled button) */
  reason?: string;
  /** the layer a "layer" recipe goes on */
  layerId?: string;
}

/** Whether a recipe can be added at the playhead: layer recipes need a compatible selected layer, two-part ones a next scene. */
export function availability(project: Project, recipeId: string, sceneIndex: number, selectedIds: string[]): Availability {
  const r = getRecipe(recipeId);
  if (!r) return { ok: false, reason: 'Receita não encontrada.' };
  const scene = project.scenes[sceneIndex];
  if (!scene) return { ok: false, reason: 'O projeto não tem cena.' };
  if (r.tags.includes(TAG_TWO_PART) && !project.scenes[sceneIndex + 1])
    return { ok: false, reason: 'Transição de duas partes: precisa de uma cena seguinte. Crie outra cena depois desta.' };
  if (r.target === 'layer') {
    const layer = scene.layers.find((l) => selectedIds.includes(l.id));
    if (!layer) return { ok: false, reason: 'Esta receita anima uma camada: selecione uma camada da cena atual.' };
    if (r.accepts && !r.accepts.includes(layer.type))
      return { ok: false, reason: `Só funciona em camadas ${r.accepts.join(' / ')}; a selecionada é ${layer.type}.` };
    return { ok: true, layerId: layer.id };
  }
  return { ok: true };
}

export interface IssueLike {
  rule: string;
  severity: 'error' | 'warn' | 'info';
  path: string;
  layer?: string;
  time?: number;
  message: string;
  fix: string;
}

/** Where a lint issue points: the project time and, when its path is `scenes[i].layers[j]`, that layer. */
export function issueTarget(project: Project, issue: IssueLike): { time?: number; layer?: Layer } {
  const m = /^scenes\[(\d+)\]\.layers\[(\d+)\]/.exec(issue.path);
  const scene = m ? project.scenes[Number(m[1])] : undefined;
  const layer = scene?.layers[Number(m?.[2])];
  const time = issue.time ?? (scene ? scene.start + (layer?.start ?? 0) : undefined);
  return { time, layer: layer && (!issue.layer || layer.name === issue.layer) ? layer : undefined };
}

const SEVERITY_LABEL = { error: 'erro', warn: 'aviso', info: 'info' } as const;
export const severityLabel = (s: IssueLike['severity']) => SEVERITY_LABEL[s];
export const formatTime = (t: number) => `${t.toFixed(2).replace('.', ',')} s`;

/** Ready-to-paste text for an agent: numbered list with rule, time, layer, message and the suggested fix. */
export function reviewForAgent(name: string, issues: IssueLike[], score?: number, ready?: boolean): string {
  const head = [`Revisão do projeto "${name}"${score !== undefined ? ` — nota do crítico automático: ${score.toFixed(1).replace('.', ',')}/10` : ''}${ready !== undefined ? ` (${ready ? 'pronto' : 'ainda não está pronto'})` : ''}.`];
  if (!issues.length) return `${head[0]}\nO lint não encontrou avisos.`;
  const lines = issues.map((i, n) => {
    const where = [i.time !== undefined ? `em ${formatTime(i.time)}` : '', i.layer ? `camada "${i.layer}"` : ''].filter(Boolean).join(', ');
    return `${n + 1}. [${SEVERITY_LABEL[i.severity]}] ${i.rule}${where ? ` — ${where}` : ''}\n   ${i.message}${i.fix ? `\n   Correção sugerida: ${i.fix}` : ''}`;
  });
  return `${head[0]}\nCorrija os ${issues.length} avisos abaixo e rode o lint de novo:\n\n${lines.join('\n')}`;
}
