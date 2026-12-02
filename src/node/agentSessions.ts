/**
 * Sessões do agente para a aba Agente do Studio: junta a atividade (`.motionlabs/activity.jsonl`, o que o agente olhou,
 * escreveu e renderizou) com os pontos do histórico (o que mudou em cada gravação) numa lista de "rodadas". Só lê:
 * nada aqui grava no projeto.
 */
import fs from 'node:fs';
import path from 'node:path';
import { diffProjects, type ChangeKind, type LayerChange } from '../model/projectDiff';
import { SESSION_GAP_MS, groupPhases, readActivity, splitSessions, type ActivityPhase } from './activity';
import { REVERT_LABEL, UNDO_LABEL, historyProject, listHistory, nextPointId, stateAfter, type Author, type HistoryEntry } from './history';
import { resolveProjectDir } from './io';

export interface SessionChange {
  n: number;
  sceneId?: string;
  scene: string;
  layerId?: string;
  layerName?: string;
  kinds: ChangeKind[];
  /** ponto tirado antes da última gravação da sessão que mexeu nessa camada */
  pointId: string;
  /** nextPointId(pointId): o estado logo depois dela (null = é o projeto atual) */
  afterId: string | null;
  /** segundo absoluto onde a camada começa (cena.start + camada.start) */
  start: number;
  /** tempo da prévia: start + min(duração/2, 1) */
  time: number;
  /** ponto humano posterior que desfez esta camada desta sessão */
  undoneBy?: string;
}

export interface WentBack {
  text: string;
  goId: string | null;
  goLabel: string;
}

export interface AgentSession {
  /** `ses-<ms do início>` */
  id: string;
  startAt: string;
  endAt: string;
  author: Author;
  /** "Rodada N": só sessões com ids (e que não são só um "antes de voltar para …"); a mais antiga é a 1 */
  n?: number;
  /** [] quando montada só do histórico */
  phases: ActivityPhase[];
  /** pontos (do mais antigo ao mais novo); [] = "Só olhou e renderizou" */
  ids: string[];
  changes: SessionChange[];
  /** sessão que é só um "antes de voltar para …" */
  wentBack?: WentBack;
}

const KIND_RANK: Record<ChangeKind, number> = { added: 0, removed: 1, moved: 2, animated: 3, retimed: 4, retyped: 5, recoloured: 6, restyled: 7 };
/** os pontos de uma sessão de atividade ficam até 1 s fora do intervalo dela (o ponto nasce antes do `end` de uma gravação) */
const MARGIN_MS = 1000;
/** `desfazer mudança <nome> · <cena>/<camada> · rodada <primeiro ponto>` (revertLayerChange) */
const REVERT_RE = / · ([^\s/]+)\/([^\s/]+) · rodada (\d{13}-\d+)$/;

interface RawLayer {
  id?: string;
  start?: number;
  duration?: number;
}
interface RawScene {
  id?: string;
  name?: string;
  start?: number;
  duration?: number;
  layers?: RawLayer[];
}
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** quando a mudança começa e dura, vista em `project` (a cena inteira se a mudança é da cena); null se não está lá */
function timingIn(project: unknown, c: { sceneId?: string; scene: string; layerId?: string }): { start: number; duration: number } | null {
  const scenes = (project as { scenes?: unknown } | null)?.scenes;
  if (!Array.isArray(scenes)) return null;
  const scene = (scenes as RawScene[]).find((s) => (c.sceneId !== undefined ? s?.id === c.sceneId : s?.name === c.scene));
  if (!scene) return null;
  if (c.layerId === undefined) return { start: num(scene.start), duration: num(scene.duration) };
  const layer = Array.isArray(scene.layers) ? scene.layers.find((l) => l?.id === c.layerId) : undefined;
  return layer ? { start: num(scene.start) + num(layer.start), duration: num(layer.duration) } : null;
}

interface Draft {
  startMs: number;
  endMs: number;
  /** de atividade: aceita pontos no intervalo */
  activity: boolean;
  points: HistoryEntry[];
  session: AgentSession;
}

/**
 * As sessões do agente neste projeto, da mais nova para a mais antiga. Cada bloco da atividade (pausa ≥ `gapMs` separa)
 * é uma sessão; os pontos do histórico entram na que os contém, e os que sobram viram sessões só do histórico.
 */
export function listSessions(dir: string, gapMs: number = SESSION_GAP_MS): AgentSession[] {
  const abs = resolveProjectDir(dir);
  const drafts: Draft[] = [];
  const makeId = (ms: number): string => {
    let id = `ses-${ms}`;
    for (let k = 2; drafts.some((d) => d.session.id === id); k++) id = `ses-${ms}-${k}`;
    return id;
  };
  const draft = (startAt: string, endAt: string, author: Author, phases: ActivityPhase[], activity: boolean): Draft => {
    const d: Draft = {
      startMs: Date.parse(startAt),
      endMs: Date.parse(endAt),
      activity,
      points: [],
      session: { id: makeId(Date.parse(startAt)), startAt, endAt, author, phases, ids: [], changes: [] },
    };
    drafts.push(d);
    return d;
  };

  for (const block of splitSessions(readActivity(abs), gapMs)) draft(block[0].at, block[block.length - 1].at, 'agente', groupPhases(block), true);

  const wentBack: { entry: HistoryEntry; draft: Draft }[] = [];
  const reverts: { id: string; first: string; sceneId: string; layerId: string }[] = [];
  let open: Draft | null = null; // sessão só do histórico em que o ponto anterior (qualquer tipo) entrou
  for (const e of listHistory(abs).reverse()) {
    const author = e.author ?? 'agente';
    if (e.label.startsWith(UNDO_LABEL)) {
      wentBack.push({ entry: e, draft: draft(e.at, e.at, author, [], false) });
      wentBack[wentBack.length - 1].draft.points.push(e);
      open = null;
      continue;
    }
    if (author === 'humano' && e.label.startsWith(REVERT_LABEL)) {
      const m = REVERT_RE.exec(e.label);
      if (m) reverts.push({ id: e.id, sceneId: m[1], layerId: m[2], first: m[3] });
      open = null;
      continue;
    }
    const at = Date.parse(e.at);
    const block = drafts.find((d) => d.activity && at >= d.startMs - MARGIN_MS && at <= d.endMs + MARGIN_MS);
    if (block) {
      block.points.push(e);
      open = null;
    } else if (open && open.session.author === author && at - open.endMs <= gapMs) {
      open.points.push(e);
      open.endMs = at;
      open.session.endAt = e.at;
    } else {
      open = draft(e.at, e.at, author, [], false);
      open.points.push(e);
    }
  }

  // projetos já lidos (um ponto por id; null = o projeto atual)
  const seen = new Map<string | null, unknown>();
  const projectAt = (id: string | null): unknown => {
    if (!seen.has(id)) {
      let p: unknown = null;
      try {
        p = id === null ? JSON.parse(fs.readFileSync(path.join(abs, 'project.json'), 'utf8')) : historyProject(abs, id);
      } catch {
        /* sem projeto legível: as mudanças ficam sem tempo */
      }
      seen.set(id, p);
    }
    return seen.get(id);
  };

  const changesOf = (points: HistoryEntry[]): SessionChange[] => {
    const byKey = new Map<string, SessionChange>();
    for (const p of points) {
      let layers: LayerChange[];
      if (p.changes) layers = p.changes.layers;
      else {
        const after = stateAfter(abs, p.id);
        layers = after === null ? [] : diffProjects(projectAt(p.id), after).layers; // sem o estado depois, não dá para dizer o que mudou
      }
      for (const c of layers) {
        const key = `${c.sceneId ?? c.scene}\u0000${c.layerId ?? ''}`;
        const prev = byKey.get(key);
        if (prev) {
          prev.kinds = [...new Set([...prev.kinds, ...c.kinds])].sort((a, b) => KIND_RANK[a] - KIND_RANK[b]);
          prev.pointId = p.id;
          if (c.layerName !== undefined) prev.layerName = c.layerName;
          continue;
        }
        byKey.set(key, {
          n: byKey.size + 1,
          ...(c.sceneId !== undefined ? { sceneId: c.sceneId } : {}),
          scene: c.scene,
          ...(c.layerId !== undefined ? { layerId: c.layerId } : {}),
          ...(c.layerName !== undefined ? { layerName: c.layerName } : {}),
          kinds: [...c.kinds],
          pointId: p.id,
          afterId: null,
          start: 0,
          time: 0,
        });
      }
    }
    for (const c of byKey.values()) {
      c.afterId = nextPointId(abs, c.pointId);
      const t = timingIn(projectAt(c.afterId), c) ?? timingIn(projectAt(c.pointId), c); // a camada removida só existe no ponto
      if (t) {
        c.start = t.start;
        c.time = t.start + Math.min(t.duration / 2, 1);
      }
    }
    return [...byKey.values()];
  };

  const wentBackDrafts = new Set(wentBack.map((w) => w.draft));
  const ordered = drafts.map((d, i) => ({ d, i })).sort((a, b) => a.d.startMs - b.d.startMs || a.i - b.i).map((x) => x.d);
  let n = 0;
  for (const d of ordered) {
    d.session.ids = d.points.map((p) => p.id);
    if (!wentBackDrafts.has(d)) d.session.changes = changesOf(d.points);
    if (d.session.ids.length && !wentBackDrafts.has(d)) d.session.n = ++n;
  }

  // "Desfazer esta mudança" feito pelo humano: marca a camada da rodada que ele desfez (o ponto mais novo vale)
  for (const r of reverts) {
    const session = ordered.find((d) => d.session.ids[0] === r.first)?.session;
    const change = session?.changes.find((c) => c.sceneId === r.sceneId && c.layerId === r.layerId);
    if (change) change.undoneBy = r.id;
  }

  // "Você voltou …": o ponto "antes de voltar para X" diz para onde foi; a rodada de X dá o texto
  const rounds = ordered.map((d) => d.session).filter((s) => s.n !== undefined);
  const endOf = (s: AgentSession): string | null => nextPointId(abs, s.ids[s.ids.length - 1]);
  for (const { entry, draft: d } of wentBack) {
    const X = entry.label.slice(UNDO_LABEL.length);
    const who = (entry.author ?? 'agente') === 'humano' ? 'Você' : 'O agente';
    const again: WentBack = { text: `${who} voltou a um ponto anterior`, goId: entry.id, goLabel: 'Refazer' };
    const reached = rounds.find((s) => X === endOf(s) || X === s.changes[s.changes.length - 1]?.afterId);
    const before = rounds.find((s) => s.ids[0] === X);
    if (reached) {
      const next = rounds.find((s) => s.n === reached.n! + 1);
      d.session.wentBack = next
        ? { text: `${who} voltou até a rodada ${reached.n}`, goId: endOf(next) ?? entry.id, goLabel: `ir para a ${next.n}` }
        : { text: `${who} voltou até a rodada ${reached.n}`, goId: entry.id, goLabel: 'Refazer' };
    } else if (before) d.session.wentBack = { ...again, text: `${who} voltou para antes da rodada ${before.n}` };
    else d.session.wentBack = again;
  }

  return ordered.map((d) => d.session).reverse();
}
