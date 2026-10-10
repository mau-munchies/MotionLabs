/**
 * Pedidos do humano ao agente — o Studio grava, o agente lê (MCP `editor_requests` / CLI `motionlabs requests`).
 * Tudo em `<pasta do projeto>/.motionlabs/`: `requests.json`, `requests/<id>.png` (quadro com a anotação) e
 * `selection.json` (o que o humano tem selecionado agora). Nada disso entra no project.json nem no render.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readTextWithRetry, writeFileAtomic } from './fsRetry';

/** Pedidos aceitos por envio (e acumulados no painel do Studio). */
export const MAX_REQUESTS = 10;

export type RequestKind = 'layer' | 'region' | 'point';
export type RequestStatus = 'pendente' | 'feito';

/** Coordenadas sempre normalizadas ao quadro do projeto (0–1). */
export interface AgentRequest {
  id: string;
  kind: RequestKind;
  text: string;
  /** segundo do projeto */
  time: number;
  sceneId?: string;
  sceneName?: string;
  layerId?: string;
  layerName?: string;
  /** caixa que envolve o desenho (region) */
  region?: { x: number; y: number; w: number; h: number };
  /** traço livre ou retângulo (2 cantos); um ponto para o pino */
  points?: [number, number][];
  shape?: 'stroke' | 'rect';
  /** PNG do quadro com a anotação, relativo à pasta do projeto */
  image?: string;
  status: RequestStatus;
  createdAt: string;
  doneAt?: string;
  note?: string;
}

export type NewRequest = Omit<AgentRequest, 'id' | 'status' | 'createdAt' | 'doneAt' | 'note' | 'image'> & { id?: string; image?: string };

export interface HumanSelection {
  project: string;
  sceneId?: string;
  sceneName?: string;
  time: number;
  layerIds: string[];
  layerNames: string[];
  updatedAt: string;
}

export const motionlabsDir = (dir: string) => path.join(path.resolve(dir), '.motionlabs');
export const requestsFile = (dir: string) => path.join(motionlabsDir(dir), 'requests.json');
export const selectionFile = (dir: string) => path.join(motionlabsDir(dir), 'selection.json');
export const requestImagePath = (dir: string, id: string) => path.join(motionlabsDir(dir), 'requests', `${id}.png`);

const ID = /^[A-Za-z0-9_-]{1,64}$/;

function readJson<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(readTextWithRetry(file)) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, JSON.stringify(data, null, 2));
}

/** Os pedidos da pasta (mais antigos primeiro); `status` filtra. */
export function readRequests(dir: string, opts: { status?: RequestStatus } = {}): AgentRequest[] {
  const all = readJson<{ requests?: AgentRequest[] }>(requestsFile(dir))?.requests ?? [];
  return opts.status ? all.filter((r) => r.status === opts.status) : all;
}

/** Acrescenta pedidos novos (status `pendente`). No máximo MAX_REQUESTS por envio. */
/** `images`: cada pedido ganha `image` = .motionlabs/requests/<id>.png (quem chama grava o PNG). */
export function addRequests(dir: string, items: NewRequest[], opts: { images?: boolean } = {}): AgentRequest[] {
  if (!items.length) throw new Error('Nenhum pedido para enviar');
  if (items.length > MAX_REQUESTS) throw new Error(`No máximo ${MAX_REQUESTS} pedidos por envio (recebi ${items.length})`);
  const existing = readRequests(dir);
  const taken = new Set(existing.map((r) => r.id));
  const now = new Date().toISOString();
  const added = items.map((it): AgentRequest => {
    if (!it.text?.trim()) throw new Error('Todo pedido precisa de um texto');
    let id = it.id && ID.test(it.id) ? it.id : `rq_${randomUUID().slice(0, 8)}`;
    if (taken.has(id)) id = `rq_${randomUUID().slice(0, 8)}`;
    taken.add(id);
    return { ...it, id, text: it.text.trim(), status: 'pendente', createdAt: now, ...(opts.images ? { image: `.motionlabs/requests/${id}.png` } : {}) };
  });
  writeJson(requestsFile(dir), { version: 1, requests: [...existing, ...added] });
  return added;
}

/** Marca como `feito` (com nota opcional). Ids desconhecidos voltam em `missing`. */
export function markRequestsDone(dir: string, ids: string[], note?: string): { done: AgentRequest[]; missing: string[] } {
  const all = readRequests(dir);
  const now = new Date().toISOString();
  const done: AgentRequest[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const r = all.find((x) => x.id === id);
    if (!r) {
      missing.push(id);
      continue;
    }
    r.status = 'feito';
    r.doneAt = now;
    if (note?.trim()) r.note = note.trim();
    done.push(r);
  }
  if (done.length) writeJson(requestsFile(dir), { version: 1, requests: all });
  return { done, missing };
}

export function writeSelection(dir: string, sel: Omit<HumanSelection, 'updatedAt'>): HumanSelection {
  const full: HumanSelection = { ...sel, updatedAt: new Date().toISOString() };
  writeJson(selectionFile(dir), full);
  return full;
}

/** A seleção que o humano tem no Studio agora, ou null se o Studio nunca publicou uma. */
export function readSelection(dir: string): HumanSelection | null {
  return readJson<HumanSelection>(selectionFile(dir));
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Texto legível de um pedido (lista numerada para o agente / para colar). */
export function formatRequest(r: AgentRequest, n: number, dir?: string): string {
  const where = [`${mmss(r.time)}`, r.sceneName ? `cena "${r.sceneName}"` : '', r.layerName ? `camada "${r.layerName}" (${r.layerId})` : ''].filter(Boolean).join(' · ');
  const kind = r.kind === 'layer' ? '' : r.kind === 'point' ? ` · ponto (${r.points?.[0]?.map((v) => v.toFixed(2)).join(', ')})` : ` · ${r.shape === 'rect' ? 'retângulo' : 'traço'} ${r.region ? `x ${r.region.x.toFixed(2)} y ${r.region.y.toFixed(2)} l ${r.region.w.toFixed(2)} a ${r.region.h.toFixed(2)}` : ''}`;
  const img = r.image ? `\n   quadro: ${dir ? path.join(path.resolve(dir), r.image) : r.image}` : '';
  const done = r.status === 'feito' ? `\n   [feito${r.note ? `: ${r.note}` : ''}]` : '';
  return `${n}. [${r.id}] ${where}${kind}\n   ${r.text}${img}${done}`;
}

export function formatRequests(dir: string, list: AgentRequest[]): string {
  if (!list.length) return 'Nenhum pedido pendente.';
  return `${list.length} pedido(s) do humano (coordenadas normalizadas 0–1 sobre o quadro do projeto; abra o PNG de cada um):\n\n${list.map((r, i) => formatRequest(r, i + 1, dir)).join('\n\n')}`;
}

export function formatSelection(sel: HumanSelection | null): string {
  if (!sel) return 'O Studio ainda não publicou nenhuma seleção para esta pasta.';
  const layers = sel.layerIds.length ? sel.layerIds.map((id, i) => `${sel.layerNames[i] ?? id} (${id})`).join(', ') : 'nenhuma camada';
  return `Seleção do humano (${sel.updatedAt}): tempo ${mmss(sel.time)}${sel.sceneName ? ` · cena "${sel.sceneName}"` : ''} · ${layers}`;
}
