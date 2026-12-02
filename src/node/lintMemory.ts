// Memória do lint: o que cada checagem encontrou fica em <projeto>/.motionlabs/lint-last.json, para a próxima dizer o
// que é novo, o que ficou igual e o que foi RESOLVED — e quanto da lista a última rodada do agente acrescentou.
import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../model/schema';
import { historyProject, listRounds } from './history';
import { resolveProjectDir, validateProject } from './io';
import type { LintIssue } from './lint';
import { formatLint } from './lint';
import { motionlabsDir } from './requests';

const NUM = /[-−]?\d+(?:[.,]\d+)?/g;
const MAX_TARGETS = 6;

/** alvo legível de um problema: `cena "X" · "Camada"` (sem camada: `cena "X"`; sem cena: o próprio path) */
function labelOf(project: Project, i: LintIssue): string {
  const m = /^(scenes|comps)\[(\d+)\](?:\.layers\[(\d+)\])?/.exec(i.path);
  if (!m) return i.path;
  const box = m[1] === 'scenes' ? project.scenes[+m[2]] : project.comps?.[+m[2]];
  if (!box) return i.path;
  const where = `${m[1] === 'scenes' ? 'cena' : 'comp'} "${box.name}"`;
  const layer = m[3] !== undefined ? box.layers[+m[3]] : undefined;
  const name = layer?.name ?? (m[3] !== undefined ? i.layer : undefined);
  return name ? `${where} · "${name}"` : where;
}

/**
 * `rule|caminho estável|mensagem sem números`: índices viram ids e os números da mensagem viram `#`. Com camada, o
 * caminho para na camada (o brief pede `scenes#<id>.layers#<id>` mesmo quando o problema aponta `.props.fontSize`).
 */
export function issueKey(project: Project, i: LintIssue): string {
  let p = i.path;
  const m = /^(scenes|comps)\[(\d+)\](?:\.layers\[(\d+)\])?(.*)$/s.exec(p);
  if (m) {
    const box = m[1] === 'scenes' ? project.scenes[+m[2]] : project.comps?.[+m[2]];
    if (box) {
      const head = m[1] === 'scenes' ? `scenes#${box.id}` : `comps[${m[2]}]`;
      if (m[3] === undefined) p = `${head}${m[4]}`;
      else {
        const layer = box.layers[+m[3]];
        p = layer ? `${head}.layers#${layer.id}` : p; // a propriedade (.props.x, .keyframes[..]) já está na mensagem
      }
    }
  }
  return `${i.rule}|${p}|${i.message.replace(NUM, '#')}`;
}

export interface LintMemoryState {
  version: 1;
  scope: string;
  at: string;
  keys: string[];
  /** key → alvo legível */
  labels: Record<string, string>;
}

/** O que muda o conjunto de problemas além do projeto: as regras ligadas/desligadas e a checagem de pixels. */
export function lintScope(o: { rules?: object; pixels?: boolean }): string {
  const rules = Object.fromEntries(Object.entries(o.rules ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return JSON.stringify({ rules, pixels: !!o.pixels });
}

export interface LintDelta {
  previous: 'none' | 'other-scope' | 'unreadable' | 'ok';
  added: string[];
  unchanged: string[];
  resolved: { rule: string; count: number; targets: string[] }[];
  round: { added: number; before: number } | null;
}

/** Quem pergunta: cada ferramenta lembra do que ELA viu (o review enxerga regras que só existem com render). */
export type LintTool = 'lint' | 'review';

const memoryFile = (dir: string, tool: LintTool = 'lint') => path.join(motionlabsDir(resolveProjectDir(dir)), tool === 'lint' ? 'lint-last.json' : `${tool}-last.json`);

/** Regras que só o review (com navegador) produz: ficam fora da comparação da rodada, que olha só o lint estático. */
export function isRenderOnlyRule(rule: string): boolean {
  return rule === 'layer-error' || rule === 'html-overflow' || rule === 'uniform-frame' || rule.startsWith('pixel-');
}

function readState(file: string): LintMemoryState | 'none' | 'unreadable' {
  if (!fs.existsSync(file)) return 'none';
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8')) as LintMemoryState;
    if (s?.version !== 1 || typeof s.scope !== 'string' || !Array.isArray(s.keys) || typeof s.labels !== 'object' || !s.labels) return 'unreadable';
    return s;
  } catch {
    return 'unreadable';
  }
}

function writeState(file: string, state: LintMemoryState): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state));
    fs.renameSync(`${file}.tmp`, file);
  } catch {
    /* sem memória gravada a próxima checagem recomeça: não é motivo para falhar */
  }
}

/** Quanto da lista (erros e avisos) a última rodada do agente acrescentou: lint do projeto do primeiro ponto dela. */
function roundDelta(dir: string, project: Project, issues: LintIssue[], lint: (p: Project) => LintIssue[]): LintDelta['round'] {
  try {
    const first = listRounds(dir)[0]?.first;
    if (!first) return null;
    const raw = historyProject(dir, first.id);
    if (raw === null) return null;
    const v = validateProject(raw);
    if (!v.ok) return null;
    const keysOf = (p: Project, list: LintIssue[]) => new Set(list.filter((i) => i.severity !== 'info' && !isRenderOnlyRule(i.rule)).map((i) => issueKey(p, i)));
    const before = keysOf(v.project, lint(v.project));
    const now = keysOf(project, issues);
    let added = 0;
    let existed = 0;
    for (const k of now) before.has(k) ? existed++ : added++;
    return { added, before: existed };
  } catch {
    return null;
  }
}

/** Compara `issues` com a checagem anterior deste projeto e grava o estado novo. Nunca lança. */
export function lintWithMemory(dir: string, project: Project, issues: LintIssue[], scope: string, lint: (p: Project) => LintIssue[], tool: LintTool = 'lint'): LintDelta {
  const delta: LintDelta = { previous: 'none', added: [], unchanged: [], resolved: [], round: null };
  try {
    const file = memoryFile(dir, tool);
    const prev = readState(file);
    const labels: Record<string, string> = {};
    for (const i of issues) labels[issueKey(project, i)] = labelOf(project, i);
    const keys = Object.keys(labels);
    if (prev === 'none' || prev === 'unreadable') delta.previous = prev;
    else if (prev.scope !== scope) delta.previous = 'other-scope';
    else {
      delta.previous = 'ok';
      const before = new Set(prev.keys);
      const now = new Set(keys);
      for (const k of keys) (before.has(k) ? delta.unchanged : delta.added).push(k);
      const byRule = new Map<string, { count: number; targets: string[] }>();
      for (const k of prev.keys) {
        if (now.has(k)) continue;
        const rule = k.split('|')[0];
        const g = byRule.get(rule) ?? { count: 0, targets: [] };
        g.count++;
        const t = prev.labels[k] ?? k.split('|')[1] ?? k;
        if (!g.targets.includes(t)) g.targets.push(t);
        byRule.set(rule, g);
      }
      delta.resolved = [...byRule].map(([rule, g]) => ({ rule, ...g }));
    }
    delta.round = roundDelta(dir, project, issues, lint);
    writeState(file, { version: 1, scope, at: new Date().toISOString(), keys, labels });
  } catch {
    /* a memória nunca derruba o lint */
  }
  return delta;
}

/** Linhas do fim da resposta do lint. */
export function formatLintDelta(d: LintDelta): string {
  const lines: string[] = [];
  if (d.previous === 'ok') {
    lines.push(`Desde a última checagem: ${d.added.length} novos, ${d.unchanged.length} inalterados, ${d.resolved.reduce((n, r) => n + r.count, 0)} resolvidos`);
    for (const r of d.resolved) {
      const shown = r.targets.slice(0, MAX_TARGETS);
      const rest = r.targets.length - shown.length;
      lines.push(`RESOLVED ${r.rule}: ${r.count} [${[...shown, ...(rest > 0 ? [`+${rest}`] : [])].join(', ')}]`);
    }
  } else if (d.previous === 'none') lines.push('Primeira checagem deste projeto: nada a comparar.');
  else if (d.previous === 'other-scope') lines.push('Regras/pixels diferentes da checagem anterior: sem comparação.');
  else lines.push('Memória do lint ilegível: recomeçada.');
  lines.push(d.round ? `Esta rodada adicionou ${d.round.added} aviso(s); ${d.round.before} já existiam antes dela.` : 'Novo ou antigo: desconhecido (nenhuma rodada no histórico).');
  return lines.join('\n');
}

const novos = (n: number) => `${n} ${n === 1 ? 'novo' : 'novos'}`;
const inalterados = (n: number) => `${n} ${n === 1 ? 'inalterado' : 'inalterados'}`;

/** Um bloco por severidade + regra (em vez de um por ocorrência); a 1ª linha é a contagem de `formatLint`. */
export function formatLintGrouped(project: Project, issues: LintIssue[], d: LintDelta | null, all = false): string {
  if (!issues.length) return formatLint(issues);
  const head = formatLint(issues).split('\n')[0];
  const added = new Set(d?.previous === 'ok' ? d.added : []);
  const compare = d?.previous === 'ok';
  const rank = { error: 0, warn: 1, info: 2 } as const;
  const shown = (all ? issues : issues.filter((i) => i.severity !== 'info')).map((i, n) => ({ i, n }));
  shown.sort((a, b) => rank[a.i.severity] - rank[b.i.severity] || a.n - b.n);
  const groups = new Map<string, LintIssue[]>();
  for (const { i } of shown) {
    const g = `${i.severity}|${i.rule}`;
    groups.set(g, [...(groups.get(g) ?? []), i]);
  }
  const lines: string[] = [];
  for (const list of groups.values()) {
    const { severity, rule } = list[0];
    const fresh = compare ? list.filter((i) => added.has(issueKey(project, i))).length : 0;
    const note = compare ? ` (${[fresh ? novos(fresh) : '', list.length - fresh ? inalterados(list.length - fresh) : ''].filter(Boolean).join(', ')})` : '';
    const targets = list.map((i) => `${labelOf(project, i)}${i.time !== undefined ? ` ${i.time.toFixed(2)}s` : ''}`);
    lines.push(`${severity.padEnd(5)} ${rule} ×${list.length}${note}: ${targets.join('; ')}`);
    const fixes = [...new Set(list.map((i) => i.fix))];
    for (const f of fixes.slice(0, 2)) lines.push(`      → ${f}`);
    if (fixes.length > 2) lines.push(`      (+${fixes.length - 2} dicas)`);
  }
  if (!all) {
    const byRule = new Map<string, number>();
    for (const i of issues) if (i.severity === 'info') byRule.set(i.rule, (byRule.get(i.rule) ?? 0) + 1);
    if (byRule.size) lines.push(`info: ${[...byRule].map(([r, n]) => `${r} ×${n}`).join(', ')} (detalhes com --all / json)`);
  }
  return [head, ...lines].join('\n');
}
