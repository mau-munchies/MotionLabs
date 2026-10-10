/**
 * Variables in bulk (`motionlabs variants`, MCP project_variants): one table row = one project folder.
 * The pure part (resolveVariables) lives in src/model/variables.ts; this reads the table, checks each row against the
 * declared variables, writes `<out>/<nome>.motion` (assets copied — each variation stands on its own) and lints it,
 * so a long translation overflowing its box shows up in the report of that row.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../model/schema';
import { coerceVariable, resolveVariables, type VariableValues } from '../model/variables';
import { ProjectError, readProject, resolveProjectDir, writeProject } from './io';
import { lintProject, type LintIssue } from './lint';

export type VariantRow = Record<string, string | number>;

// ---------- table ----------

/** CSV with a header row: `,` or `;` (Excel in pt-BR), quotes with "" escapes, line breaks inside quotes, BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const lines = rows.filter((r) => r.some((x) => x.trim() !== ''));
  if (!lines.length) throw new ProjectError('a tabela está vazia (precisa do cabeçalho com os nomes das variáveis)');
  const head = lines[0].map((h) => h.trim());
  return lines.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Rows from a `.csv` or `.json` file (an array of objects, or `{ "rows": [...] }`). */
export function readVariantTable(file: string): VariantRow[] {
  if (!fs.existsSync(file)) throw new ProjectError(`tabela não encontrada: ${file}`);
  const text = fs.readFileSync(file, 'utf8');
  if (/\.json$/i.test(file)) {
    const data = JSON.parse(text.replace(/^﻿/, ''));
    const rows = Array.isArray(data) ? data : data?.rows;
    if (!Array.isArray(rows)) throw new ProjectError('o JSON da tabela deve ser uma lista de objetos: [{"nome":"pt","produto":"…"}]');
    return rows as VariantRow[];
  }
  return parseCsv(text);
}

// ---------- applying values ----------

/**
 * Checks `values` against the project's variables (unknown names, numbers that are not numbers) and returns the
 * values to use: the declared ones, replaced by the given ones. Throws a readable error.
 */
export function checkVariableValues(project: Project, values: VariableValues): VariableValues {
  const decl = project.variables ?? {};
  const unknown = Object.keys(values).filter((k) => !(k in decl));
  if (unknown.length)
    throw new ProjectError(`variáveis desconhecidas: ${unknown.join(', ')} (declaradas: ${Object.keys(decl).join(', ') || 'nenhuma'})`);
  const out: VariableValues = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === '' || v === undefined || v === null) continue; // empty = keep the default
    out[k] = coerceVariable(k, decl[k], v);
  }
  return out;
}

/**
 * The project with these values. By default fully resolved (no `{{var.x}}` left, no `variables`); with
 * `keep: true` the declarations stay (new values) and the references too — still a template, now for these values.
 */
export function applyVariables(project: Project, values: VariableValues, o: { keep?: boolean } = {}): Project {
  const checked = checkVariableValues(project, values);
  if (o.keep) {
    const variables = Object.fromEntries(Object.entries(project.variables ?? {}).map(([k, v]) => [k, k in checked ? { ...v, value: checked[k] } : v]));
    return { ...project, variables };
  }
  const resolved = resolveVariables(project, checked);
  const { variables: _gone, ...rest } = resolved;
  return rest as Project;
}

// ---------- batch ----------

export interface VariantReport {
  name: string;
  dir: string;
  /** values that differ from the declared defaults */
  values: VariableValues;
  issues: LintIssue[];
  /** a hard failure for this row (bad value…); nothing written for it */
  error?: string;
}

export interface MakeVariantsOptions {
  /** folder that receives one `<nome>.motion` per row (default `<project>-variantes` next to the project) */
  outDir?: string;
  /** replace a variation folder that already exists */
  force?: boolean;
}

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();

/** One project folder per row (column `nome`/`name` names it), each linted; the report is per row. */
export function makeVariants(dirOrFile: string, rows: VariantRow[], o: MakeVariantsOptions = {}): { outDir: string; variants: VariantReport[] } {
  const src = resolveProjectDir(dirOrFile);
  const base = readProject(src);
  if (!base.variables || !Object.keys(base.variables).length) throw new ProjectError('o projeto não tem variáveis (project.variables): declare-as antes de gerar variações');
  if (!rows.length) throw new ProjectError('a tabela não tem linhas');
  const outDir = path.resolve(o.outDir ?? path.join(path.dirname(src), `${path.basename(src).replace(/\.motion$/, '')}-variantes`));
  fs.mkdirSync(outDir, { recursive: true });
  const used = new Set<string>();
  const variants: VariantReport[] = rows.map((row, i) => {
    const { nome, name: nameCol, ...vals } = row as Record<string, string | number>;
    const label = String(nome ?? nameCol ?? '').trim() || `variacao-${i + 1}`;
    let folder = slug(label) || `variacao-${i + 1}`;
    while (used.has(folder)) folder += `-${i + 1}`;
    used.add(folder);
    const dest = path.join(outDir, `${folder}.motion`);
    try {
      const values = checkVariableValues(base, vals);
      if (fs.existsSync(path.join(dest, 'project.json')) && !o.force) throw new ProjectError(`já existe um projeto em ${dest} (use force / --force para substituir)`);
      const project = applyVariables(base, values, { keep: true });
      project.name = label;
      fs.mkdirSync(dest, { recursive: true });
      const assets = path.join(src, 'assets');
      if (fs.existsSync(assets)) fs.cpSync(assets, path.join(dest, 'assets'), { recursive: true, force: true });
      const written = writeProject(dest, project);
      const issues = lintProject(written, { dir: dest }).filter((x) => x.severity !== 'info');
      return { name: label, dir: dest, values, issues };
    } catch (e) {
      return { name: label, dir: dest, values: {}, issues: [], error: (e as Error).message };
    }
  });
  return { outDir, variants };
}

/** One block per variation: its values and the lint (warnings and errors). */
export function formatVariants(r: { outDir: string; variants: VariantReport[] }): string {
  const lines = [`${r.variants.length} variação(ões) em ${r.outDir}`];
  for (const v of r.variants) {
    const vals = Object.entries(v.values).map(([k, x]) => `${k}=${JSON.stringify(x)}`).join(' · ');
    if (v.error) {
      lines.push(`  ✗ ${v.name}: ${v.error}`);
      continue;
    }
    lines.push(`  ${v.issues.length ? '!' : '✓'} ${v.name} → ${path.basename(v.dir)}${vals ? `  (${vals})` : ''}`);
    for (const x of v.issues) lines.push(`      ${x.severity} ${x.rule}${x.layer ? ` [${x.layer}]` : ''}: ${x.message}`);
  }
  return lines.join('\n');
}
