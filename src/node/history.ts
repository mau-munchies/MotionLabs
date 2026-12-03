// Pontos de restauração do project.json: cada gravação feita por agente (ferramenta MCP / comando da CLI) guarda antes a
// versão anterior em <projeto>/.motionlabs/history/. NÃO é chamado por writeProject: scripts, testes e geradores de
// modelos não criam histórico — só as portas de entrada dos agentes (mcp/server.ts e cli/index.ts).
import fs from 'node:fs';
import path from 'node:path';
import { diffProjects, formatChanges, type ProjectChanges } from '../model/projectDiff';
import type { Project } from '../model/schema';
import { ConflictError, ProjectError, resolveProjectDir, validateProject, writeProject } from './io';
import { projectVersion, recallVersion, versionOfText } from './projectVersion';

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
export const UNDO_LABEL = 'antes de voltar para ';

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

/**
 * Recusa de uma operação do histórico (desfazer uma mudança, desfazer a rodada do agente): nada foi gravado. `hint` diz
 * o que fazer em vez disso.
 */
export class HistoryConflict extends ProjectError {
  readonly kind = 'conflict';
  constructor(
    message: string,
    public hint: string,
  ) {
    super(message);
  }
}

/**
 * Devolve o projeto ao estado guardado em `id`. Antes, guarda o estado atual (dá para refazer), com `author` (quem pediu
 * para voltar: o agente pelo MCP, o humano pelo Studio).
 */
export function restoreHistory(dir: string, id: string, author: Author = 'agente'): { restored: HistoryEntry; undoId: string | null } {
  if (!ID_RE.test(id)) throw new ProjectError(`id de histórico inválido: ${id}`);
  const abs = resolveProjectDir(dir);
  const file = path.join(historyDir(abs), `${id}.json`);
  if (!fs.existsSync(file)) throw new ProjectError(`ponto de restauração não encontrado: ${id}`);
  const b = JSON.parse(fs.readFileSync(file, 'utf8')) as HistoryFile;
  const undoId = snapshotBeforeWrite(abs, `${UNDO_LABEL}${id}`, Date.now(), author);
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
 * `by: 'agente'` (o MCP): se a rodada mais nova é do humano (ele mexeu, desfez ou voltou algo no Studio depois), recusa
 * com HistoryConflict; com `force`, volta ao início da rodada mais nova que não é do humano. `by: 'humano'` (o Studio):
 * a rodada mais nova que não é do humano (nunca desfaz o próprio desfazer dele), e o ponto "antes de voltar para" fica
 * com autor humano. `ids` (o Studio, do mais antigo ao mais novo): os pontos da sessão que o botão mostra — volta ao
 * primeiro deles, conferindo o afterVersion do último (uma sessão pode ter várias rodadas).
 */
export function undoRound(
  dir: string,
  opts: { force?: boolean; by?: Author; ids?: string[] } = {},
): { restored: HistoryEntry; undoId: string | null } {
  const abs = resolveProjectDir(dir);
  const author: Author = opts.by === 'humano' ? 'humano' : 'agente';
  let first: HistoryEntry;
  let last: HistoryEntry;
  if (opts.ids) {
    if (!opts.ids.length) throw new ProjectError('sessão vazia: passe os ids dos pontos da sessão');
    const bad = opts.ids.find((id) => !ID_RE.test(id));
    if (bad !== undefined) throw new ProjectError(`id de histórico inválido: ${bad}`);
    const sorted = [...opts.ids].sort();
    const byId = new Map(listHistory(abs).map((e) => [e.id, e]));
    const missing = sorted.find((id) => !byId.has(id));
    if (missing !== undefined) throw new ProjectError(`ponto de restauração não encontrado: ${missing}`);
    first = byId.get(sorted[0])!;
    last = byId.get(sorted[sorted.length - 1])!;
  } else {
    const rounds = listRounds(abs);
    if (!rounds.length) throw new ProjectError('nenhuma rodada para desfazer (o histórico está vazio)');
    let round = rounds[0];
    if (opts.by === 'agente' && round.author === 'humano') {
      if (!opts.force) throw new HistoryConflict('o humano mexeu no projeto depois da sua última rodada', 'o humano mexeu depois; use project_history restore');
      const mine = rounds.find((r) => r.author !== 'humano');
      if (!mine) throw new ProjectError('nenhuma rodada do agente para desfazer (só há rodadas do humano)');
      return restoreHistory(abs, mine.first.id, 'agente');
    }
    if (opts.by === 'humano') {
      const other = rounds.find((r) => r.author !== 'humano');
      if (!other) throw new ProjectError('nenhuma rodada do agente para desfazer (só há rodadas suas)');
      round = other;
    }
    first = round.first;
    last = round.last;
  }
  const left = last.afterVersion;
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
  return restoreHistory(abs, first.id, author);
}

/** O ponto gravado logo depois de `id` (ordem cronológica, qualquer autor), ou null. Nunca lança. */
export function nextPointId(dir: string, id: string): string | null {
  try {
    const all = ids(historyDir(dir));
    const i = all.indexOf(id);
    return i >= 0 && i + 1 < all.length ? all[i + 1] : null;
  } catch {
    return null;
  }
}

/**
 * O projeto logo depois da gravação do ponto `id` e de onde ele veio: o atual se ninguém mexeu depois (`current`); senão
 * a versão guardada (`kept`: o writeProject guarda cada versão gravada); senão o projeto do ponto seguinte (`next` —
 * aproximado: gravações do Studio não criam ponto, então ele pode já conter edições do humano); senão null. Nunca lança.
 */
export function stateAfterSource(dir: string, id: string): { project: unknown; from: 'current' | 'kept' | 'next'; afterVersion?: string } | null {
  try {
    if (!ID_RE.test(id)) return null;
    const abs = resolveProjectDir(dir);
    const entry = JSON.parse(fs.readFileSync(path.join(historyDir(abs), `${id}.json`), 'utf8')) as HistoryFile;
    const left = entry.afterVersion;
    if (left) {
      try {
        const text = fs.readFileSync(path.join(abs, 'project.json'), 'utf8');
        if (versionOfText(text) === left) return { project: JSON.parse(text), from: 'current', afterVersion: left };
      } catch {
        /* sem project.json legível: tenta as outras fontes */
      }
      const kept = recallVersion(abs, left);
      if (kept !== null) return { project: kept, from: 'kept', afterVersion: left };
    }
    const next = nextPointId(abs, id);
    const project = next ? readPoint(abs, next) : null;
    return project === null ? null : { project, from: 'next', ...(left ? { afterVersion: left } : {}) };
  } catch {
    return null;
  }
}

/** Só o projeto de `stateAfterSource` (para mostrar o que mudou; quem grava confere a fonte). Nunca lança. */
export function stateAfter(dir: string, id: string): unknown | null {
  return stateAfterSource(dir, id)?.project ?? null;
}

/** prefixo do ponto que revertLayerChange cria (autor humano) antes de desfazer uma mudança */
export const REVERT_LABEL = 'desfazer mudança ';

interface RawLayer {
  id?: string;
  name?: string;
  parent?: string | null;
  matte?: { layer?: string } | null;
  props?: { compId?: string; assetId?: string };
}
interface RawScene {
  id?: string;
  layers?: RawLayer[];
}
interface RawProject {
  scenes?: RawScene[];
  comps?: { id?: string }[];
  assets?: { id?: string }[];
}

function sceneIn(p: unknown, sceneId: string): RawScene | undefined {
  const scenes = (p as RawProject | null)?.scenes;
  return Array.isArray(scenes) ? scenes.find((s) => s?.id === sceneId) : undefined;
}
function layerIn(s: RawScene | undefined, layerId: string): RawLayer | undefined {
  return Array.isArray(s?.layers) ? s.layers.find((l) => l?.id === layerId) : undefined;
}
const named = (l: RawLayer) => `"${l.name ?? l.id}"`;

/**
 * Desfaz o que a rodada `roundIds` (do ponto mais antigo ao mais novo) fez numa camada só, mantendo o resto do projeto.
 * Antes = o projeto do primeiro ponto; depois = stateAfter do último; atual = project.json. Recusa (HistoryConflict,
 * nada gravado) se não dá para saber como a camada ficou, se ela mudou depois da rodada, se a cena sumiu ou se outras
 * camadas, comps ou assets dependem da mudança. Grava como humano (ponto "desfazer mudança …") e devolve o projeto.
 */
export function revertLayerChange(
  dir: string,
  roundIds: string[],
  target: { sceneId: string; layerId: string },
): { project: Project; undoId: string | null } {
  const { sceneId, layerId } = target;
  if (!roundIds.length) throw new ProjectError('rodada vazia: passe os ids dos pontos da rodada');
  const bad = roundIds.find((id) => !ID_RE.test(id));
  if (bad !== undefined) throw new ProjectError(`id de histórico inválido: ${bad}`);
  const abs = resolveProjectDir(dir);
  const before = historyProject(abs, roundIds[0]);
  if (before === null) throw new ProjectError(`ponto de restauração não encontrado: ${roundIds[0]}`);
  const afterSrc = stateAfterSource(abs, roundIds[roundIds.length - 1]);
  // a versão gravada pela rodada existia mas foi podada: o ponto seguinte pode já ter edições do humano (o Studio não cria
  // ponto), e comparar com ele apagaria essas edições em silêncio — recusa
  const after = afterSrc && !(afterSrc.from === 'next' && afterSrc.afterVersion) ? afterSrc.project : null;
  let text: string;
  let current: RawProject;
  try {
    text = fs.readFileSync(path.join(abs, 'project.json'), 'utf8');
    current = JSON.parse(text) as RawProject;
  } catch (e) {
    throw new ProjectError(
      (e as NodeJS.ErrnoException).code === 'ENOENT' ? `project.json não encontrado em ${abs}` : `project.json ilegível: ${(e as Error).message}`,
    );
  }

  const b = layerIn(sceneIn(before, sceneId), layerId);
  if (after === null) throw new HistoryConflict('não sei como a camada ficou depois da rodada (esse estado não está mais guardado)', 'use Voltar até aqui');
  const a = layerIn(sceneIn(after, sceneId), layerId);
  const scene = sceneIn(current, sceneId);
  const c = layerIn(scene, layerId);
  if (JSON.stringify(a) !== JSON.stringify(c)) throw new HistoryConflict('a camada mudou depois da rodada', 'use Voltar até aqui');
  if (!scene || !Array.isArray(scene.layers)) throw new HistoryConflict('a cena não existe mais', 'desfaça a rodada inteira');
  if (JSON.stringify(b) === JSON.stringify(a)) throw new ProjectError(`a camada ${layerId} não mudou nessa rodada: não há o que desfazer`);

  const layers = scene.layers;
  const whole = 'desfaça a rodada inteira';
  if (!b) {
    const user = layers.find((l) => l !== c && (l.parent === layerId || l.matte?.layer === layerId));
    if (user) throw new HistoryConflict(`a camada ${named(user)} depende dela (${user.parent === layerId ? 'como pai' : 'como matte'})`, whole);
  } else {
    const present = new Set(layers.map((l) => l.id));
    if (b.parent && !present.has(b.parent)) throw new HistoryConflict(`a camada usava como pai "${b.parent}", que não existe mais na cena`, whole);
    if (b.matte?.layer && !present.has(b.matte.layer)) throw new HistoryConflict(`a camada usava como matte "${b.matte.layer}", que não existe mais na cena`, whole);
    const compId = b.props?.compId;
    if (compId && !(current.comps ?? []).some((x) => x?.id === compId)) throw new HistoryConflict(`a camada desenhava a comp "${compId}", que não existe mais no projeto`, whole);
    const assetId = b.props?.assetId; // '' = forma embutida do modelo 3D, sem asset
    if (assetId && !(current.assets ?? []).some((x) => x?.id === assetId)) throw new HistoryConflict(`a camada usava o asset "${assetId}", que não existe mais no projeto`, whole);
  }

  const next = structuredClone(current);
  const list = sceneIn(next, sceneId)!.layers!;
  const at = list.findIndex((l) => l?.id === layerId);
  if (!b) list.splice(at, 1);
  else if (at < 0) {
    const was = sceneIn(before, sceneId)!.layers!.findIndex((l) => l?.id === layerId);
    list.splice(Math.min(was, list.length), 0, structuredClone(b));
  } else list[at] = structuredClone(b);
  const valid = validateProject(next);
  if (!valid.ok) throw new ProjectError('desfazer essa mudança deixaria o projeto inválido — nada foi gravado', valid.issues);

  const undoId = snapshotBeforeWrite(abs, `${REVERT_LABEL}${b?.name ?? a?.name} · ${sceneId}/${layerId} · rodada ${roundIds[0]}`, Date.now(), 'humano');
  let project: Project;
  try {
    // baseVersion: se alguém gravou entre a leitura e aqui, recusa (ConflictError) sem gravar
    project = writeProject(abs, next, { baseVersion: versionOfText(text) });
  } catch (e) {
    // o ponto foi criado por esta chamada e a gravação não aconteceu: some sempre (mesmo se o arquivo mudou no meio)
    if (undoId) fs.rmSync(path.join(historyDir(abs), `${undoId}.json`), { force: true });
    throw e;
  }
  if (undoId) annotateEntry(abs, undoId);
  return { project, undoId };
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
