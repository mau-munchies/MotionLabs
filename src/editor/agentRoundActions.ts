// Ações das rodadas do agente na aba Agente: lista de sessões (GET /api/agent/sessions), ações que gravam no disco (desfazer uma
// mudança, desfazer a rodada, voltar a um ponto) e o cache dos projetos das prévias. Quem grava é sempre o servidor; o editor
// só adota o projeto devolvido, como um passo do Ctrl+Z local. (Não se chama agentRounds.ts: só difere de AgentRounds.tsx na caixa.)
import { create } from 'zustand';
import type { Project } from '../model/schema';
import type { AgentSession, SessionChange } from '../node/agentSessions';
import { useEditor } from '../state/store';
import { saveProject } from './actions';
import { api, req } from './api';
import { adopt, useAgentSync } from './agentWatch';
import { dialog } from './ui/Dialog';
import { toast } from './ui/Toast';

export type ActionResult =
  | { ok: true; project: Project; undoId: string | null }
  | { ok: false; kind: 'conflict'; reason: string; hint: string };
type Refused = Extract<ActionResult, { ok: false }>;

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const S = () => useEditor.getState();

export async function fetchSessions(dir: string): Promise<AgentSession[]> {
  const res = await req<{ sessions: AgentSession[] }>(`/api/agent/sessions?dir=${encodeURIComponent(dir)}`);
  return res.sessions;
}

// ---------- a lista (um só lugar: a aba, o vigia e as ações a recarregam) ----------

interface RoundsState {
  dir: string | null;
  sessions: AgentSession[];
  /** o ponto mais novo do histórico: "Refazer" só vale para a mudança desfeita por ele */
  newestPointId: string | null;
}
export const useRounds = create<RoundsState>(() => ({ dir: null, sessions: [], newestPointId: null }));

let loadSerial = 0;
/** Relê as sessões da pasta aberta; uma resposta que chega depois de outra mais nova (ou de trocar de pasta) é descartada. */
export async function reloadSessions(): Promise<void> {
  const dir = S().savedDir;
  const mine = ++loadSerial;
  if (!dir) {
    useRounds.setState({ dir: null, sessions: [], newestPointId: null });
    return;
  }
  try {
    const [sessions, history] = await Promise.all([fetchSessions(dir), api.history(dir).catch(() => ({ entries: [] }))]);
    if (mine === loadSerial) useRounds.setState({ dir, sessions, newestPointId: history.entries[0]?.id ?? null });
  } catch {
    /* sem lista: a aba mostra o que já tinha */
  }
}

// ---------- ações ----------

/** O que fazer com o resultado: adotar o projeto (um passo do Ctrl+Z), limpar o aviso de conflito e recarregar a lista. */
export function applyResult(r: ActionResult, ok: string): boolean {
  if (!r.ok) {
    toast(`${r.reason} — ${r.hint}`, 'error');
    return false;
  }
  adopt(r.project);
  useAgentSync.getState().setConflict(false);
  toast(ok, 'ok');
  void reloadSessions();
  return true;
}

let busy = false;
/** Há uma ação das rodadas em andamento (para quem quiser desabilitar o botão). */
export const isAgentActionBusy = (): boolean => busy;

/**
 * Roda uma ação que grava o projeto no disco e adota o resultado. Com alterações não salvas pergunta antes (salvar,
 * descartar — elas continuam no Ctrl+Z — ou cancelar, que não faz nada). Conflito: `onConflict` decide (devolve se deu
 * certo); sem ele, avisa com o motivo e a dica. Uma ação por vez: um segundo clique (duplo clique) enquanto a primeira roda é ignorado.
 */
export async function runAgentAction(
  run: () => Promise<ActionResult>,
  opts: { onConflict?: (r: Refused) => Promise<boolean>; ok?: string } = {},
): Promise<boolean> {
  if (busy) return false;
  busy = true;
  try {
    return await runUnlocked(run, opts);
  } finally {
    busy = false;
  }
}

async function runUnlocked(
  run: () => Promise<ActionResult>,
  opts: { onConflict?: (r: Refused) => Promise<boolean>; ok?: string },
): Promise<boolean> {
  if (S().dirty) {
    const choice = await dialog.choose(
      { title: 'Há alterações não salvas', message: 'Esta ação troca o projeto pelo que está no disco. Suas alterações continuam no Desfazer (Ctrl+Z) do editor.' },
      [
        { value: 'save', label: 'Salvar e continuar' },
        { value: 'discard', label: 'Descartar', danger: true },
      ],
    );
    if (choice === null) return false;
    if (choice === 'save' && !(await saveProject())) return false;
  }
  let result: ActionResult;
  try {
    result = await run();
  } catch (e) {
    toast(`Não deu certo: ${(e as Error).message}`, 'error');
    return false;
  }
  if (!result.ok && opts.onConflict) return opts.onConflict(result);
  return applyResult(result, opts.ok ?? 'Pronto');
}

const needDir = (): string => {
  const dir = S().savedDir;
  if (!dir) throw new Error('salve o projeto primeiro');
  return dir;
};

/** "Desfazer" numa mudança: só aquela camada volta ao que era antes da rodada (POST /api/history/revert-change). */
export function undoChange(s: AgentSession, c: SessionChange): Promise<boolean> {
  return runAgentAction(
    () => req<ActionResult>('/api/history/revert-change', post({ dir: needDir(), ids: s.ids, sceneId: c.sceneId, layerId: c.layerId })),
    { ok: `Mudança ${c.n} desfeita · só ela voltou ao que era` },
  );
}

/** "Voltar até aqui" / "Refazer": o projeto volta ao ponto (o estado de agora vira um ponto também). */
export function backTo(id: string): Promise<boolean> {
  return runAgentAction(async () => ({ ok: true, ...(await api.restoreHistory(needDir(), id)) }), { ok: 'Projeto devolvido ao ponto escolhido' });
}

/**
 * "Desfazer rodada": volta o projeto a antes da sessão `s` (o servidor recebe os pontos dela: uma sessão pode ter várias
 * rodadas, e um desfazer do humano depois dela não é o alvo). Se o projeto mudou depois, confirma antes de apagar o que mudou.
 */
export function undoSession(s: Pick<AgentSession, 'ids'>): Promise<boolean> {
  const ok = 'Rodada desfeita';
  const send = (force: boolean) => req<ActionResult>('/api/history/undo-round', post({ dir: needDir(), ids: s.ids, force }));
  return runAgentAction(() => send(false), {
    ok,
    onConflict: async (r) => {
      const sure = await dialog.confirm({ title: 'Desfazer a rodada mesmo assim?', message: `${r.reason} (${r.hint})`, confirmLabel: 'Desfazer mesmo assim', destructive: true });
      if (!sure) return false;
      try {
        return applyResult(await send(true), ok);
      } catch (e) {
        toast(`Não deu certo: ${(e as Error).message}`, 'error');
        return false;
      }
    },
  });
}

// ---------- prévia ----------

const projectCache = new Map<string, Promise<unknown | null>>();
/** O projeto de um ponto do histórico (GET /api/history/project); um ponto nunca muda, então fica em cache por id. */
export function historyProjectCached(dir: string, id: string): Promise<unknown | null> {
  const key = `${dir}\u0000${id}`;
  let hit = projectCache.get(key);
  if (!hit) {
    hit = req<{ project: unknown }>(`/api/history/project?dir=${encodeURIComponent(dir)}&id=${encodeURIComponent(id)}`)
      .then((r) => r.project)
      .catch(() => {
        projectCache.delete(key); // uma falha de rede não vira "indisponível" para sempre
        return null;
      });
    projectCache.set(key, hit);
  }
  return hit;
}

// ---------- texto ----------

/** "agora há pouco", "5 min", "2 h", "3 d" (como no cabeçalho da rodada) */
export function agoText(iso: string, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'agora há pouco';
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} d`;
}
