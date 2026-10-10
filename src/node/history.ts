// Pontos de restauração do project.json: cada gravação feita por agente (ferramenta MCP / comando da CLI) guarda antes a
// versão anterior em <projeto>/.motionlabs/history/. NÃO é chamado por writeProject: scripts, testes e geradores de
// modelos não criam histórico — só as portas de entrada dos agentes (mcp/server.ts e cli/index.ts).
import fs from 'node:fs';
import path from 'node:path';
import { ProjectError, resolveProjectDir, writeProject } from './io';

export const HISTORY_KEEP = 20;

export interface HistoryEntry {
  /** `<timestamp>-<n>`: ordena por tempo; é o nome do arquivo sem .json */
  id: string;
  /** ISO 8601 */
  at: string;
  /** quem gravou: nome da ferramenta MCP ou do comando da CLI */
  label: string;
  scenes?: number;
}

interface HistoryFile extends HistoryEntry {
  project: unknown;
}

const ID_RE = /^\d{13}-\d+$/;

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
 * Guarda o project.json atual como ponto de restauração (se existir e for um JSON legível) e mantém só os últimos
 * HISTORY_KEEP. Devolve o id, ou null quando não havia o que guardar. Nunca lança por causa do histórico.
 */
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

export function snapshotBeforeWrite(dir: string, label: string, now: number = Date.now()): string | null {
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
    const body: HistoryFile = { id, at: new Date(now).toISOString(), label, ...(scenes !== undefined ? { scenes } : {}), project };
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

/** Do mais novo para o mais antigo. */
export function listHistory(dir: string): HistoryEntry[] {
  const hdir = historyDir(dir);
  const out: HistoryEntry[] = [];
  for (const id of ids(hdir).reverse()) {
    try {
      const b = JSON.parse(fs.readFileSync(path.join(hdir, `${id}.json`), 'utf8')) as HistoryFile;
      out.push({ id, at: b.at, label: b.label, ...(b.scenes !== undefined ? { scenes: b.scenes } : {}) });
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
  const undoId = snapshotBeforeWrite(abs, `antes de voltar para ${id}`);
  writeProject(abs, b.project);
  return { restored: { id, at: b.at, label: b.label, ...(b.scenes !== undefined ? { scenes: b.scenes } : {}) }, undoId };
}

export function formatHistory(entries: HistoryEntry[]): string {
  if (!entries.length) return 'Nenhum ponto de restauração ainda (eles nascem a cada gravação de um agente).';
  return entries.map((e) => `${e.id}  ${e.at.replace('T', ' ').slice(0, 19)}Z  ${e.label}${e.scenes !== undefined ? `  (${e.scenes} cenas)` : ''}`).join('\n');
}
