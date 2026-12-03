/**
 * "Apontar o que mudar": pedidos do humano ao agente (camada, desenho no quadro, pino num ponto e segundo).
 * Rascunhos vivem aqui, só na memória; "Enviar" grava `.motionlabs/requests.json` + um PNG por pedido na pasta do
 * projeto. Nada disso entra no project.json nem no render. Coordenadas sempre normalizadas ao quadro (0–1).
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import type { QuestionAbout, QuestionCard } from '../node/questions';
import type { AgentRequest, RequestKind } from '../node/requests';
import { findLayer, sceneIndexAt } from '../model/project';
import { useEditor } from '../state/store';
import { saveProject } from './actions';
import { req } from './api';
import { dialog } from './ui/Dialog';
import { toast } from './ui/Toast';

export const MAX_DRAFTS = 10;
export type AnnotateMode = 'stroke' | 'rect' | 'pin';
/** Janela (s) em que uma anotação aparece sobre o quadro, antes e depois do tempo dela. */
export const VISIBLE_WINDOW = 0.5;

export type Draft = Omit<AgentRequest, 'status' | 'createdAt' | 'image' | 'doneAt' | 'note'>;

interface RequestsState {
  drafts: Draft[];
  sent: AgentRequest[];
  /** cartões de pergunta do agente ainda abertos (`aberta`) */
  questions: QuestionCard[];
  mode: AnnotateMode | null;
  panelOpen: boolean;
  sending: boolean;
  setMode: (m: AnnotateMode | null) => void;
  setPanelOpen: (o: boolean) => void;
}
export const useRequests = create<RequestsState>((set) => ({
  drafts: [], sent: [], questions: [], mode: null, panelOpen: false, sending: false,
  setMode: (mode) => set({ mode }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
}));
const R = () => useRequests.getState();

export const updateDraft = (id: string, text: string) => useRequests.setState((s) => ({ drafts: s.drafts.map((d) => (d.id === id ? { ...d, text } : d)) }));
export const removeDraft = (id: string) => useRequests.setState((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) }));

export const formatTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

function context() {
  const s = useEditor.getState();
  const scene = s.project.scenes[sceneIndexAt(s.project, s.time)];
  return { time: Math.round(s.time * 1000) / 1000, sceneId: scene?.id, sceneName: scene?.name };
}

async function askText(title: string, label: string, initialValue?: string): Promise<string | null> {
  return dialog.prompt({ title, label, initialValue, confirmLabel: 'Adicionar', validate: (v) => (v ? undefined : 'Escreva o que o agente deve fazer.') });
}

let serial = 0;
/** false (with a toast saying why) when a new draft cannot be added now */
function canAddDraft(): boolean {
  if (useEditor.getState().compStack.length) {
    toast('Saia da composição aberta antes de apontar um pedido (o agente enxerga o projeto inteiro).', 'info');
    return false;
  }
  if (R().drafts.length >= MAX_DRAFTS) {
    toast(`No máximo ${MAX_DRAFTS} pedidos por envio: envie ou apague algum.`, 'info');
    return false;
  }
  return true;
}

/** Keeps a draft with a text already written (`extra` overrides the playhead context). False when no draft can be added now. */
export function addDraftWithText(kind: RequestKind, extra: Partial<Draft>, text: string): boolean {
  if (!canAddDraft()) return false;
  const id = `rq_${Date.now().toString(36)}${(serial++).toString(36)}`;
  useRequests.setState((s) => ({ drafts: [...s.drafts, { id, kind, text, ...context(), ...extra }], panelOpen: false }));
  return true;
}

/** Asks what the agent should do (a dialog), then keeps the draft; the playhead context is read before the dialog opens. */
export async function addDraft(kind: RequestKind, extra: Partial<Draft>, title: string, label: string, initial?: string): Promise<boolean> {
  if (!canAddDraft()) return false;
  const ctx = context();
  const text = await askText(title, label, initial);
  if (!text) return false;
  return addDraftWithText(kind, { ...ctx, ...extra }, text);
}

/** "Pedir ao agente sobre esta camada" — a camada selecionada no inspector. */
export async function askAboutLayer(layerId: string) {
  const hit = findLayer(useEditor.getState().project, layerId);
  if (!hit) return;
  await addDraft('layer', { layerId, layerName: hit.layer.name }, 'Pedir ao agente sobre a camada', `O que mudar em "${hit.layer.name}"?`);
}

/** "Apontar para mover": a camada e a seta de `from` a `to` (0–1 sobre o quadro); o texto já vem com uma frase pronta para a pessoa completar. */
export async function askToMove(layerId: string, from: [number, number], to: [number, number]): Promise<boolean> {
  const hit = findLayer(useEditor.getState().project, layerId);
  if (!hit) return false;
  const nome = hit.layer.name;
  return addDraft('move', { layerId, layerName: nome, points: [from, to] }, 'Pedir para mover', 'Para onde e como mover?', `Mover “${nome}” para cá`);
}

/** Termina um desenho (traço/retângulo) ou pino: pergunta o texto e guarda o rascunho. */
export async function finishAnnotation(mode: AnnotateMode, points: [number, number][]) {
  R().setMode(null);
  if (mode === 'pin') {
    await addDraft('point', { points: [points[0]], shape: undefined }, 'Comentar neste ponto', 'O que mudar aqui?');
    return;
  }
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const keep = mode === 'rect' ? [points[0], points[points.length - 1]] : simplify(points, 60);
  await addDraft('region', { points: keep, shape: mode === 'rect' ? 'rect' : 'stroke', region: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } }, 'Pedir ao agente sobre esta região', 'O que mudar aqui?');
}

function simplify(pts: [number, number][], max: number): [number, number][] {
  if (pts.length <= max) return pts;
  const out: [number, number][] = [];
  for (let i = 0; i < max; i++) out.push(pts[Math.round((i * (pts.length - 1)) / (max - 1))]);
  return out;
}

/** Espelha OPEN_STATUSES de src/node/requests (que puxa node:fs, fora do bundle do navegador): pedidos que ainda pedem trabalho do agente. */
export const OPEN_STATUSES: AgentRequest['status'][] = ['pendente', 'em_andamento'];
export const isOpen = (r: Pick<AgentRequest, 'status'>) => OPEN_STATUSES.includes(r.status);

const round4 = (n: number) => Math.round(n * 10000) / 10000;

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Cartões que já avisaram (toast) nesta pasta: cada cartão avisa uma vez. */
let seen = { dir: '', ids: new Set<string>() };

export async function refreshSent() {
  const dir = useEditor.getState().savedDir;
  if (!dir) return useRequests.setState({ sent: [], questions: [] });
  try {
    const r = await req<{ requests: AgentRequest[]; questions?: QuestionCard[] }>(`/api/requests?dir=${encodeURIComponent(dir)}`);
    if (useEditor.getState().savedDir !== dir) return;
    if (R().sending) return; // the send response carries the final list (requests.json lands before its PNGs)
    const questions = r.questions ?? [];
    useRequests.setState({ sent: r.requests, questions });
    if (seen.dir !== dir) seen = { dir, ids: new Set() };
    const fresh = questions.filter((c) => !seen.ids.has(c.id));
    fresh.forEach((c) => seen.ids.add(c.id));
    if (fresh.length) toast('O agente tem uma pergunta', 'info', { label: 'Responder', run: () => useRequests.getState().setPanelOpen(true) });
  } catch { /* the folder may not exist yet */ }
}

export type CardAnswers = Record<string, { option: number } | { typed: string }>;

/** Responde o cartão aberto (o agente que espera recebe as respostas). */
export async function answerCard(card: string, answers: CardAnswers): Promise<boolean> {
  const dir = useEditor.getState().savedDir;
  if (!dir) return false;
  try {
    const r = await req<{ questions: QuestionCard[] }>('/api/questions/answer', json({ dir, card, answers }));
    useRequests.setState({ questions: r.questions });
    return true;
  } catch (e) {
    toast(`Não foi possível responder: ${(e as Error).message}`, 'error');
    void refreshSent();
    return false;
  }
}

/** Dispensa o cartão: o agente segue o caminho seguro. */
export async function dismissCard(card: string): Promise<boolean> {
  const dir = useEditor.getState().savedDir;
  if (!dir) return false;
  try {
    const r = await req<{ questions: QuestionCard[] }>('/api/questions/dismiss', json({ dir, card }));
    useRequests.setState({ questions: r.questions });
    return true;
  } catch (e) {
    toast(`Não foi possível dispensar: ${(e as Error).message}`, 'error');
    void refreshSent();
    return false;
  }
}

/** A pessoa responde ao agente sobre um pedido (o pedido volta a `pendente`). */
export async function replyToAgent(id: string, text: string): Promise<boolean> {
  const dir = useEditor.getState().savedDir;
  if (!dir || !text.trim()) return false;
  try {
    const r = await req<{ requests: AgentRequest[] }>('/api/requests/reply', json({ dir, id, text }));
    useRequests.setState({ sent: r.requests });
    return true;
  } catch (e) {
    toast(`Não foi possível responder: ${(e as Error).message}`, 'error');
    return false;
  }
}

/** Leva o quadro ao trecho a que a pergunta se refere (tempo, início do intervalo ou camada). */
export function goToAbout(about: QuestionAbout) {
  if ('layer' in about) goToRequest({ time: useEditor.getState().time, layerId: about.layer });
  else goToRequest({ time: 'from' in about ? about.from : about.time });
}

/** Grava os rascunhos na pasta do projeto (pede para salvar antes se for preciso). Devolve os pedidos gravados. */
export async function sendRequests(): Promise<AgentRequest[] | null> {
  const { drafts } = R();
  if (!drafts.length || R().sending) return null;
  if (useEditor.getState().compStack.length) useEditor.getState().exitComp(true);
  if (!useEditor.getState().savedDir) {
    const ok = await dialog.confirm({ title: 'Salve o projeto primeiro', message: 'Os pedidos ficam na pasta do projeto (.motionlabs/), então ele precisa estar salvo.', confirmLabel: 'Salvar agora' });
    if (!ok || !(await saveProject())) return null;
  } else if (useEditor.getState().dirty && !(await saveProject())) return null; // the agent reads the file on disk
  const s = useEditor.getState();
  const dir = s.savedDir!;
  useRequests.setState({ sending: true });
  try {
    const items = drafts.map(({ id, ...d }) => ({ ...d, points: d.points?.map(([x, y]) => [round4(x), round4(y)]), region: d.region && Object.fromEntries(Object.entries(d.region).map(([k, v]) => [k, round4(v)])) }));
    const res = await req<{ requests: AgentRequest[]; sent: string[] }>('/api/requests/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir, project: s.rootProject(), items }) });
    useRequests.setState({ drafts: [], sent: res.requests });
    toast(`${items.length === 1 ? '1 pedido enviado' : `${items.length} pedidos enviados`} ao agente`, 'ok');
    return res.requests.filter((r) => res.sent.includes(r.id));
  } catch (e) {
    const msg = (e as Error).message;
    // a ready-made template: save a copy, then the drafts (still here) go with it
    if (/somente leitura/.test(msg)) toast(msg, 'error', { label: 'Salvar uma cópia', run: () => { void saveProject(true).then((ok) => (ok ? sendRequests() : null)); } });
    else toast(`Não foi possível enviar: ${msg}`, 'error', { label: 'Tentar de novo', run: () => { void sendRequests(); } });
    return null;
  } finally {
    useRequests.setState({ sending: false });
  }
}

/** Texto pronto para quem não usa MCP: lista numerada com tempo, camada, texto e o caminho do PNG. */
export function requestsText(list: AgentRequest[], dir: string): string {
  const sep = dir.includes('\\') ? '\\' : '/';
  const lines = list.map((r, i) => {
    const where = [formatTime(r.time), r.sceneName ? `cena "${r.sceneName}"` : '', r.layerName ? `camada "${r.layerName}" (${r.layerId})` : ''].filter(Boolean).join(' · ');
    const pos = r.kind === 'point' && r.points?.[0] ? ` · ponto x ${r.points[0][0].toFixed(2)}, y ${r.points[0][1].toFixed(2)} (0–1 sobre o quadro)` : r.region ? ` · região x ${r.region.x.toFixed(2)} y ${r.region.y.toFixed(2)} l ${r.region.w.toFixed(2)} a ${r.region.h.toFixed(2)} (0–1 sobre o quadro)` : '';
    return `${i + 1}. [${where}${pos}] ${r.text}${r.image ? `\n   quadro: ${dir}${sep}${r.image.split('/').join(sep)}` : ''}`;
  });
  return `Pedidos para o projeto em ${dir} (${list.length}):\n\n${lines.join('\n')}\n\nAbra os PNGs para ver o que foi apontado. Quando terminar, marque como feito: motionlabs requests "${dir}" --done ${list.map((r) => r.id).join(',')}`;
}

/** Copia um texto pronto (ex.: a instrução para o agente) e confirma num toast. */
export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done, 'ok');
  } catch {
    toast('Não foi possível copiar (o navegador bloqueou a área de transferência).', 'error');
  }
}

export async function copyForAgent() {
  let list: AgentRequest[] | null;
  if (R().drafts.length) list = await sendRequests();
  else list = R().sent.filter((r) => r.status === 'pendente');
  const dir = useEditor.getState().savedDir;
  if (!list?.length || !dir) return;
  try {
    await navigator.clipboard.writeText(requestsText(list, dir));
    toast('Texto copiado: cole na conversa com o agente', 'ok');
  } catch {
    toast('Não foi possível copiar (o navegador bloqueou a área de transferência).', 'error');
  }
}

export function goToRequest(r: Pick<Draft, 'time' | 'layerId'>) {
  const s = useEditor.getState();
  s.setPlaying(false);
  s.setTime(r.time);
  if (r.layerId && findLayer(s.project, r.layerId)) s.selectLayers([r.layerId]);
}

/** Mantém o Studio em dia: pedidos e cartões do agente (relidos ao ganhar foco e a cada ~3 s com a aba visível) e a seleção publicada. */
export function useAgentSync() {
  const savedDir = useEditor((s) => s.savedDir);
  useEffect(() => {
    void refreshSent();
    const onFocus = () => void refreshSent();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [savedDir]);
  useEffect(() => {
    if (!savedDir) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refreshSent(); }, 3000);
    return () => clearInterval(t);
  }, [savedDir]);
  // selection → .motionlabs/selection.json (debounced ~300 ms; nothing while the project has no folder)
  useEffect(() => {
    if (!savedDir) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = '';
    const publish = () => {
      const s = useEditor.getState();
      if (!s.savedDir) return;
      const scene = s.project.scenes[sceneIndexAt(s.project, s.time)];
      const selection = {
        project: s.project.name, sceneId: scene?.id, sceneName: scene?.name, time: Math.round(s.time * 1000) / 1000,
        layerIds: s.selectedLayerIds, layerNames: s.selectedLayerIds.map((id) => findLayer(s.project, id)?.layer.name ?? id),
      };
      const key = JSON.stringify(selection);
      if (key === last) return;
      last = key;
      void req('/api/selection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: s.savedDir, selection }) }).catch(() => { last = ''; });
    };
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(publish, 300); };
    schedule();
    const unsub = useEditor.subscribe((s, p) => { if (s.selectedLayerIds !== p.selectedLayerIds || s.time !== p.time || s.project.name !== p.project.name) schedule(); });
    return () => { unsub(); if (timer) clearTimeout(timer); };
  }, [savedDir]);
}
