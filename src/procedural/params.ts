/** Param values against a spec — pure (shared by the SDK, which must stay browser-safe, and node validation). */
import type { ParamSpec } from '../model/schema';

const HEX = /^#[0-9a-f]{3,8}$/i;

/** Problems of layer param values against the procedural's spec (unknown names, wrong types, out of range). */
export function paramProblems(spec: Record<string, ParamSpec>, values: Record<string, unknown>): { name: string; message: string }[] {
  const out: { name: string; message: string }[] = [];
  for (const [name, v] of Object.entries(values)) {
    const s = spec[name];
    if (!s) {
      out.push({ name, message: `parâmetro desconhecido "${name}" (existem: ${Object.keys(spec).join(', ') || 'nenhum'})` });
      continue;
    }
    const bad = (what: string) => out.push({ name, message: `esperado ${what}, veio ${JSON.stringify(v)}` });
    switch (s.type) {
      case 'number':
        if (typeof v !== 'number' || !Number.isFinite(v)) bad('número');
        else if ((s.min !== undefined && v < s.min) || (s.max !== undefined && v > s.max)) out.push({ name, message: `fora da faixa ${s.min ?? '−∞'}–${s.max ?? '∞'}: ${v}` });
        break;
      case 'color':
        if (typeof v !== 'string' || !HEX.test(v)) bad('cor hex (#RRGGBB)');
        break;
      case 'string':
        if (typeof v !== 'string') bad('texto');
        break;
      case 'boolean':
        if (typeof v !== 'boolean') bad('true/false');
        break;
      case 'enum':
        if (typeof v !== 'string' || !s.options.includes(v)) bad(`uma de ${s.options.join('|')}`);
        break;
      case 'numbers':
        if (!Array.isArray(v) || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) bad('lista de números');
        break;
      case 'colors':
        if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && HEX.test(x))) bad('lista de cores hex');
        break;
      case 'asset':
        // existence is checked against the project's assets by the caller
        if (typeof v !== 'string') bad('id de asset (ou "" para nenhum)');
        break;
      case 'comp':
        // existence is checked against project.comps by the caller
        if (typeof v !== 'string') bad('id de composição (ou "" para nenhuma)');
        break;
    }
  }
  return out;
}

// ---------- compile + determinism ----------
