// Pontos de restauração do project.json: cada gravação feita por agente (ferramenta MCP / comando da CLI) guarda antes a
// versão anterior em <projeto>/.motionlabs/history/. NÃO é chamado por writeProject: scripts, testes e geradores de
// modelos não criam histórico — só as portas de entrada dos agentes (mcp/server.ts e cli/index.ts).
import fs from 'node:fs';
import path from 'node:path';
import { diffProjects, formatChanges, type ProjectChanges } from '../model/projectDiff';
import { ConflictError, ProjectError, resolveProjectDir, writeProject } from './io';
import { projectVersion, recallVersion } from './projectVersion';

export const HISTORY_KEEP = 20;

/** quem gravou: o agente (MCP), o CLI ou uma pessoa (Studio) */
export type Author = 'agente' | 'cli' | 'humano';

export interface HistoryEntry {
  /** `<timestamp>-<n>`: ordena por tempo; é o nome do arquivo sem .json */
  id: string;
  /** ISO 8601 */
  at: string;
  /** quem gravou: nome da ferramenta MCP ou do comando da CLI */
  label: string;
  scenes?: number;
  /** ausente nos pontos da 1.3 */
  author?: Author;
  /** o que a gravação mudou (por camada); preenchido por annotateEntry depois da gravação */
  changes?: ProjectChanges;
  /** versão do project.json logo depois da gravação (para saber se alguém mexeu depois) */
  afterVersion?: string;
}

interface HistoryFile extends HistoryEntry {
  project: unknown;
}

const ID_RE = /^\d{13}-\d+$/;
/** prefixo do ponto que restoreHistory cria do estado atual antes de voltar (dá para refazer) */
const UNDO_LABEL = 'antes de voltar para ';

export function historyDir(dir: string): string {
  return path.join(resolveProjectDir(dir), '.motionlabs', 'history');
}

function ids(hdir: string): string[] {
  if (!fs.existsSync(hdir)) return [];
  return fs
    .readdirSync(hdir)
    .filter((f) => f.endsWith('.json') && ID_RE.test(f.slice(0, -5)))
    .map((f) => f.slice(0, -5))
    .sort();
}

/**
 * Drops a restore point taken before a command that ended up not changing the project (it failed, or wrote the same
 * thing): the agent's rounds list only real changes. Returns true when the point was dropped.
 */
export function dropIfUnchanged(dir: string, id: string | null): boolean {
  if (!id) return false;
  try {
    const abs = resolveProjectDir(dir);
    const target = path.join(abs, '.motionlabs', 'history', `${id}.json`);
    const before = (JSON.parse(fs.readFileSync(target, 'utf8')) as HistoryFile).project;
    const now = JSON.parse(fs.readFileSync(path.join(abs, 'project.json'), 'utf8'));
    if (JSON.stringify(before) !== JSON.stringify(now)) return false;
    fs.rmSync(target, { force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Guarda o project.json atual como ponto de restauração (se existir e for um JSON legível) e mantém só os últimos
 * HISTORY_KEEP. Devolve o id, ou null quando não havia o que guardar. Nunca lança por causa do histórico.
 */
export function snapshotBeforeWrite(dir: string, label: string, now: number = Date.now(), author: Author = 'agente'): string | null {
  try {
    const abs = resolveProjectDir(dir);
    const file = path.join(abs, 'project.json');
    if (!fs.existsSync(file)) return null;
    let project: unknown;
    try {
      project = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null; // projeto ilegível: não há versão boa para guardar
    }
    const hdir = path.join(abs, '.motionlabs', 'history');
    fs.mkdirSync(hdir, { recursive: true });
    const stamp = String(now).padStart(13, '0');
    const existing = ids(hdir);
    let n = 0;
    while (existing.includes(`${stamp}-${n}`)) n++;
    const id = `${stamp}-${n}`;
    const scenes = Array.isArray((project as { scenes?: unknown[] })?.scenes) ? (project as { scenes: unknown[] }).scenes.length : undefined;
    const body: HistoryFile = { id, at: new Date(now).toISOString(), label, author, ...(scenes !== undefined ? { scenes } : {}), project };
    const target = path.join(hdir, `${id}.json`);
    fs.writeFileSync(`${target}.tmp`, JSON.stringify(body));
    fs.renameSync(`${target}.tmp`, target);
    const all = ids(hdir);
    for (const old of all.slice(0, Math.max(0, all.length - HISTORY_KEEP))) fs.rmSync(path.join(hdir, `${old}.json`), { force: true });
    return id;
  } catch {
    return null;
  }
}

function entryOf(id: string, b: HistoryFile): HistoryEntry {
  return {
    id,
    at: b.at,
    label: b.label,
    ...(b.scenes !== undefined ? { scenes: b.scenes } : {}),
    ...(b.author !== undefined ? { author: b.author } : {}),
    ...(b.changes !== undefined ? { changes: b.changes } : {}),
    ...(b.afterVersion !== undefined ? { afterVersion: b.afterVersion } : {}),
  };
}

/**
 * Depois da gravação: guarda no ponto `id` o que ela mudou (o projeto do ponto contra o atual) e a versão final do
 * project.json. Atômico; nunca lança (sem anotação o ponto continua válido). Devolve as mudanças, ou `null` se não anotou.
 */
export function annotateEntry(dir: string, id: string): ProjectChanges | null {
  try {
    if (!ID_RE.test(id)) return null;
    const abs = resolveProjectDir(dir);
    const target = path.join(historyDir(abs), `${id}.json`);
    const b = JSON.parse(fs.readFileSync(target, 'utf8')) as HistoryFile;
    const now = JSON.parse(fs.readFileSync(path.join(abs, 'project.json'), 'utf8'));
    const version = projectVersion(abs);
    const changes = diffProjects(b.project, now);
    const next: HistoryFile = { ...b, changes, ...(version ? { afterVersion: version } : {}) };
    fs.writeFileSync(`${target}.tmp`, JSON.stringify(next));
    fs.renameSync(`${target}.tmp`, target);
    return changes;
  } catch {
    /* ignora */
    return null;
  }
}

/** Do mais novo para o mais antigo. */
export function listHistory(dir: string): HistoryEntry[] {
  const hdir = historyDir(dir);
  const out: HistoryEntry[] = [];
  for (const id of ids(hdir).reverse()) {
    try {
      const b = JSON.parse(fs.readFileSync(path.join(hdir, `${id}.json`), 'utf8')) as HistoryFile;
      out.push(entryOf(id, b));
    } catch {
      /* ponto corrompido: ignora */
    }
  }
  return out;
}

/** Devolve o projeto ao estado guardado em `id`. Antes, guarda o estado atual (dá para refazer). */
export function restoreHistory(dir: string, id: string): { restored: HistoryEntry; undoId: string | null } {
  if (!ID_RE.test(id)) throw new ProjectError(`id de histórico inválido: ${id}`);
  const abs = resolveProjectDir(dir);
  const file = path.join(historyDir(abs), `${id}.json`);
  if (!fs.existsSync(file)) throw new ProjectError(`ponto de restauração não encontrado: ${id}`);
  const b = JSON.parse(fs.readFileSync(file, 'utf8')) as HistoryFile;
  const undoId = snapshotBeforeWrite(abs, `${UNDO_LABEL}${id}`);
  writeProject(abs, b.project);
  if (undoId) annotateEntry(abs, undoId); // desfazer o desfazer (refazer) também confere se alguém mexeu depois
  return { restored: entryOf(id, b), undoId };
}

/** O `project` guardado no ponto `id`, ou null (id inválido, ponto ausente ou corrompido). Nunca lança. */
export function historyProject(dir: string, id: string): unknown | null {
  try {
    if (!ID_RE.test(id)) return null;
    return readPoint(resolveProjectDir(dir), id);
  } catch {
    return null;
  }
}

export interface Round {
  /** do mais antigo ao mais novo */
  ids: string[];
  first: HistoryEntry;
  last: HistoryEntry;
  author: Author;
  /** do projeto no primeiro ponto até o projeto atual (rodada mais nova) ou o ponto seguinte */
  changes: ProjectChanges;
}

function readPoint(dir: string, id: string): unknown | null {
  try {
    return (JSON.parse(fs.readFileSync(path.join(historyDir(dir), `${id}.json`), 'utf8')) as HistoryFile).project;
  } catch {
    return null;
  }
}

/**
 * Agrupa os pontos em rodadas: entradas seguidas do mesmo autor com até `gapMs` entre elas. Pontos de "voltar para"
 * ficam sozinhos (desfazer um deles refaz). Do mais novo para o mais antigo.
 */
export function listRounds(dir: string, gapMs = 120_000): Round[] {
  const abs = resolveProjectDir(dir);
  const entries = listHistory(abs).reverse(); // do mais antigo ao mais novo
  const groups: HistoryEntry[][] = [];
  for (const e of entries) {
    const g = groups.at(-1);
    const prev = g?.at(-1);
    const joins =
      !!g &&
      !!prev &&
      (prev.author ?? 'agente') === (e.author ?? 'agente') &&
      !prev.label.startsWith(UNDO_LABEL) &&
      !e.label.startsWith(UNDO_LABEL) &&
      Date.parse(e.at) - Date.parse(prev.at) <= gapMs;
    if (joins) g.push(e);
    else groups.push([e]);
  }
  let current: unknown = null;
  try {
    current = JSON.parse(fs.readFileSync(path.join(abs, 'project.json'), 'utf8'));
  } catch {
    /* sem project.json legível: o diff compara com vazio */
  }
  const rounds: Round[] = groups.map((g, i) => {
    const first = g[0];
    const last = g[g.length - 1];
    const next = groups[i + 1];
    const after = next ? (readPoint(abs, next[0].id) ?? current) : current;
    return { ids: g.map((e) => e.id), first, last, author: first.author ?? 'agente', changes: diffProjects(readPoint(abs, first.id), after) };
  });
  return rounds.reverse();
}

/**
 * Volta ao ponto `first` da rodada mais nova. Recusa (ConflictError) se o project.json já não é o que a rodada deixou
 * (alguém mexeu depois), a não ser com `force`. Ponto sem afterVersion (da 1.3) não dá para conferir: volta.
 */
export function undoRound(dir: string, opts: { force?: boolean } = {}): { restored: HistoryEntry; undoId: string | null } {
  const abs = resolveProjectDir(dir);
  const round = listRounds(abs)[0];
  if (!round) throw new ProjectError('nenhuma rodada para desfazer (o histórico está vazio)');
  const left = round.last.afterVersion;
  const current = projectVersion(abs);
  if (left && current !== left && !opts.force) {
    let changes: ProjectChanges | null = null;
    const before = recallVersion(abs, left);
    if (before && current) {
      try {
        changes = diffProjects(before, JSON.parse(fs.readFileSync(path.join(abs, 'project.json'), 'utf8')));
      } catch {
        changes = null;
      }
    }
    throw new ConflictError(left, current, changes);
  }
  return restoreHistory(abs, round.first.id);
}

const camadas = (n: number) => `${n} ${n === 1 ? 'camada' : 'camadas'}`;
const stamp = (at: string) => `${at.replace('T', ' ').slice(0, 19)}Z`;

export function formatHistory(entries: HistoryEntry[]): string {
  if (!entries.length) return 'Nenhum ponto de restauração ainda (eles nascem a cada gravação de um agente).';
  return entries
    .map(
      (e) =>
        `${e.id}  ${stamp(e.at)}  ${e.label}${e.scenes !== undefined ? `  (${e.scenes} cenas)` : ''}` +
        (e.author ? ` · ${e.author}` : '') +
        (e.changes ? ` · ${camadas(e.changes.layers.length)}` : ''),
    )
    .join('\n');
}

/** Uma rodada por bloco: cabeçalho e, indentado, o que ela mudou. */
export function formatRounds(rounds: Round[]): string {
  if (!rounds.length) return 'Nenhuma rodada ainda (elas nascem a cada gravação de um agente).';
  return rounds
    .map((r) => {
      const n = r.ids.length;
      const head = `rodada de ${stamp(r.first.at)} · ${r.author} · ${n} ${n === 1 ? 'gravação' : 'gravações'} · ${camadas(r.changes.layers.length)} (volta ao ponto ${r.first.id})`;
      const body = formatChanges(r.changes)
        .split('\n')
        .map((l) => `  ${l}`)
        .join('\n');
      return `${head}\n${body}`;
    })
    .join('\n');
}
