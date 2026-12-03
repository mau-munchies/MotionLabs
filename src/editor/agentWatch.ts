// O Studio acompanha o project.json do projeto salvo que está aberto: quando um agente (MCP/CLI) grava por fora, o
// editor recarrega — ou, se há alterações não salvas, avisa e deixa o humano escolher. Nada se perde em silêncio.
import { create } from 'zustand';
import type { ActivityEvent } from '../model/agentActivity';
import type { Project } from '../model/schema';
import { isEditLocked, notifyLocked, useEditor } from '../state/store';
import { useAgentActivity } from './agentActivity';
import { api } from './api';
import { dialog } from './ui/Dialog';
import { toast } from './ui/Toast';

/** Gravações do agente separadas por menos que isto contam como a mesma rodada. */
export const ROUND_GAP_MS = 2 * 60 * 1000;

interface Entry {
  id: string;
  at: string;
  label: string;
}

/**
 * `entries` do mais novo para o mais antigo (como a API devolve). A rodada mais recente = a sequência de gravações
 * encadeadas (cada uma a menos de `gapMs` da seguinte); devolve o ponto de ANTES da primeira gravação dela.
 */
export function roundStart<T extends Entry>(entries: T[], gapMs: number = ROUND_GAP_MS): T | null {
  if (!entries.length) return null;
  let i = 0;
  while (i + 1 < entries.length && Date.parse(entries[i].at) - Date.parse(entries[i + 1].at) <= gapMs) i++;
  return entries[i];
}

/** "project_write" → "Gravou o projeto"... em linguagem de gente. */
export function humanLabel(label: string): string {
  const map: Record<string, string> = {
    project_write: 'Gravou o projeto inteiro',
    asset_import: 'Importou arquivos',
    asset_generate: 'Gerou um arquivo',
    audio_generate: 'Gerou áudio',
    procedural_add: 'Adicionou um procedural',
    component_add: 'Adicionou um componente',
    motion_apply: 'Aplicou uma receita de motion',
    timeline_edit: 'Editou a linha do tempo',
    vector_from_svg: 'Importou um SVG',
    brand_kit_apply: 'Aplicou o kit de marca',
  };
  if (map[label]) return map[label];
  if (label.startsWith('antes de voltar')) return 'Ponto criado ao voltar a uma rodada';
  if (label.startsWith('cli ')) return `Comando motionlabs ${label.slice(4)}`;
  return label;
}

interface SyncState {
  /** o agente gravou enquanto havia alterações não salvas: o humano ainda não escolheu */
  conflict: boolean;
  setConflict: (v: boolean) => void;
}
export const useAgentSync = create<SyncState>((set) => ({ conflict: false, setConflict: (conflict) => set({ conflict }) }));

const S = () => useEditor.getState();

/** Lê o projeto do disco e o coloca no editor como um passo de desfazer. */
async function pullFromDisk(): Promise<boolean> {
  const dir = S().savedDir;
  if (!dir) return false;
  const res = await api.open(dir);
  return adopt(res.project);
}

/** Coloca um projeto lido do disco no editor como um passo do desfazer local (Ctrl+Z); `false` se nada mudou de fato. */
export function adopt(project: Project): boolean {
  if (S().compStack.length) S().exitComp(true);
  if (JSON.stringify(S().project) === JSON.stringify(project)) return false; // só a formatação mudou
  S().replaceProject(project);
  return true;
}

/** O aviso do servidor: o project.json mudou por fora. */
export async function onExternalChange(): Promise<void> {
  if (!S().savedDir) return;
  if (S().dirty) {
    useAgentSync.getState().setConflict(true);
    return;
  }
  try {
    if (await pullFromDisk()) {
      useAgentActivity.getState().markArriving();
      toast('Projeto atualizado pelo agente', 'info', { label: 'Desfazer rodada', run: () => { void undoRound(); } });
    }
  } catch (e) {
    toast(`O agente gravou algo que o Studio não conseguiu abrir: ${(e as Error).message}`, 'error');
  }
}

/** Banner: "Carregar a versão do agente (descarta as minhas)". */
export async function takeAgentVersion(): Promise<void> {
  useAgentSync.getState().setConflict(false);
  try {
    await pullFromDisk();
    toast('Versão do agente carregada · suas alterações continuam no Desfazer (Ctrl+Z)', 'ok');
  } catch (e) {
    useAgentSync.getState().setConflict(true);
    toast(`Não foi possível carregar a versão do agente: ${(e as Error).message}`, 'error');
  }
}

/** Banner: "Manter as minhas" — fica dito que a próxima gravação sobrescreve; saveProject ainda confirma. */
export function keepMine(): void {
  useAgentSync.getState().setConflict(false);
  S().setStatus('Mantidas as suas alterações: ao salvar, a versão do agente será sobrescrita');
  toast('Suas alterações foram mantidas. Ao salvar, a versão do agente será sobrescrita.', 'info');
}

/** Chamado por saveProject: se o aviso de conflito ainda está sem resposta, confirma antes de sobrescrever o agente. */
export async function confirmOverwriteAgent(): Promise<boolean> {
  if (!useAgentSync.getState().conflict) return true;
  const ok = await dialog.confirm({
    title: 'Sobrescrever a versão do agente?',
    message: 'O agente gravou este projeto depois que você começou a editar. Salvar agora substitui a versão dele pela sua.',
    confirmLabel: 'Sobrescrever',
    destructive: true,
  });
  if (ok) useAgentSync.getState().setConflict(false);
  return ok;
}

/** Toast "Desfazer rodada": volta o projeto ao estado de antes da última rodada de gravações do agente. */
export async function undoRound(): Promise<void> {
  const dir = S().savedDir;
  if (!dir) return;
  try {
    const { entries } = await api.history(dir);
    const start = roundStart(entries);
    if (!start) {
      // sem ponto de restauração (gravação que não passou pelas ferramentas): o passo do editor ainda desfaz — se a trava deixar
      if (isEditLocked(S())) {
        notifyLocked();
        return;
      }
      S().undo();
      toast('Sem ponto de restauração: desfiz no editor — salve para gravar', 'info');
      return;
    }
    await restoreEntry(start.id);
  } catch (e) {
    toast(`Não foi possível desfazer a rodada: ${(e as Error).message}`, 'error');
  }
}

/** "Voltar para antes desta rodada". O estado atual vira um ponto também (dá para refazer). */
export async function restoreEntry(id: string): Promise<boolean> {
  const dir = S().savedDir;
  if (!dir) return false;
  if (S().dirty && !(await dialog.confirm({ title: 'Voltar a uma rodada anterior?', message: 'Há alterações não salvas. Elas continuam no Desfazer (Ctrl+Z) do editor, mas o arquivo do projeto volta ao ponto escolhido.', confirmLabel: 'Voltar' }))) return false;
  const res = await api.restoreHistory(dir, id);
  useAgentSync.getState().setConflict(false);
  adopt(res.project);
  toast('Projeto devolvido ao estado de antes da rodada', 'ok', { label: 'Refazer', run: () => { if (res.undoId) void restoreEntry(res.undoId); else S().undo(); } });
  return true;
}

/** Quem quer saber quando o project.json muda por fora (a lista de rodadas da aba Agente). */
const changedListeners = new Set<() => void>();
export function onWatchChanged(fn: () => void): () => void {
  changedListeners.add(fn);
  return () => { changedListeners.delete(fn); };
}

/** Conecta ao vigia do servidor para a pasta aberta; reconecta sozinho. Devolve a função que desconecta. */
export function connectWatch(dir: string, onChange: () => void, onActivity?: (events: ActivityEvent[]) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const open = () => {
    if (closed) return;
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/watch?dir=${encodeURIComponent(dir)}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'changed') {
          onChange();
          changedListeners.forEach((fn) => fn());
        }
        else if (msg.type === 'activity' && Array.isArray(msg.events)) onActivity?.(msg.events);
      } catch {
        /* mensagem desconhecida */
      }
    };
    ws.onclose = () => {
      if (!closed) timer = setTimeout(open, 1500);
    };
  };
  open();
  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    ws?.close();
  };
}
