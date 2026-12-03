// Envelope das ferramentas do MCP: o que toda resposta ganha no FIM do texto (o texto de hoje não muda).
//  - gravação: ponto de restauração antes + linha "Desfazer: ..." se algo mudou;
//  - 2ª falha idêntica seguida: um aviso para o agente mudar de abordagem;
//  - pedidos novos da pessoa no Studio: um aviso por mudança na contagem de pendentes.
// O estado (última falha, último aviso por pasta) vive na instância criada por createEnvelope — uma por buildMcpServer —,
// salvo com `scope`: o MCP por HTTP cria um servidor por requisição, então o estado fica num mapa do módulo, por escopo
// (raiz + sessão), e o aviso de 2ª falha e a contagem de pedidos anunciados valem entre requisições.
import crypto from 'node:crypto';
import path from 'node:path';
import type { ProjectChanges } from '../src/model/projectDiff';
import { appendActivity, type ActivityKind, type ActivityTarget } from '../src/node/activity';
import { annotateEntry, dropIfUnchanged, snapshotBeforeWrite } from '../src/node/history';
import { resolveProjectDir } from '../src/node/io';
import { readRequests } from '../src/node/requests';

export type Handler = (...args: unknown[]) => unknown;

/** Ferramentas que ALTERAM o project.json: ganham ponto de restauração. */
export const WRITERS = new Set([
  'project_write', 'asset_import', 'asset_generate', 'audio_generate', 'procedural_add', 'component_add',
  'motion_apply', 'timeline_edit', 'vector_from_svg', 'brand_kit_apply', 'project_variables',
]);

const RENDERERS = new Set(['render_stills', 'render_video', 'render_wait', 'component_preview', 'procedural_test']);

/** Que tipo de trabalho a chamada é, para o Studio mostrar o que o agente está fazendo. */
export function activityKind(tool: string, input?: Record<string, unknown>): ActivityKind {
  if (WRITERS.has(tool)) return 'write';
  if (tool === 'project_history' && (input?.action === 'restore' || input?.action === 'undo_round')) return 'write';
  if (RENDERERS.has(tool)) return 'render';
  if (tool === 'ask_user') return 'ask';
  return 'read';
}

/** O alvo que os próprios argumentos já dizem (camada, cena, tempo); `undefined` se não dizem nada. */
function targetFromArgs(input: Record<string, unknown> | undefined): ActivityTarget | undefined {
  if (!input) return undefined;
  const t: ActivityTarget = {};
  const layer = input.layer_id ?? input.layer;
  if (typeof layer === 'string') t.layerId = layer;
  if (typeof input.scene === 'number') t.sceneIndex = input.scene;
  else if (typeof input.scene === 'string') t.sceneId = input.scene;
  const time = input.time ?? input.at;
  if (typeof time === 'number') t.time = time;
  return Object.keys(t).length ? t : undefined;
}

/** Até 5 camadas que a gravação mudou, vistas pelo diff. */
function targetsFromChanges(changes: ProjectChanges | null): ActivityTarget[] {
  const out: ActivityTarget[] = [];
  for (const c of changes?.layers ?? []) {
    if (c.layerId === undefined) continue;
    out.push({ ...(c.sceneId !== undefined ? { sceneId: c.sceneId } : {}), layerId: c.layerId, ...(c.layerName ? { layerName: c.layerName } : {}) });
    if (out.length === 5) break;
  }
  return out;
}

export const REPEAT_WARNING = 'Esta é a 2ª falha idêntica: não repita a mesma chamada — leia o erro, confira com project_read ou motion_guide e mude a abordagem.';

type Reply = { content?: { type: string; text?: string }[]; isError?: boolean } | undefined | null;

/** Acrescenta uma linha ao fim do último texto da resposta (ou cria um texto, se não houver). */
function appendLine(r: Reply, line: string) {
  if (!r || typeof r !== 'object') return;
  const content = (r.content ??= []);
  for (let i = content.length - 1; i >= 0; i--) {
    const c = content[i];
    if (c.type === 'text') {
      c.text = `${c.text ?? ''}${c.text?.endsWith('\n') ? '' : '\n'}${line}`;
      return;
    }
  }
  content.push({ type: 'text', text: line });
}

const textOf = (r: Reply) => (r?.content ?? []).map((c) => (c.type === 'text' ? c.text ?? '' : '')).join('\n');

interface EnvelopeState {
  /** última falha (chave) e quantas vezes seguidas se repetiu */
  lastFailure: { key: string; count: number } | null;
  /** quantos pedidos pendentes já foram anunciados, por pasta */
  announced: Map<string, number>;
}

/** estado compartilhado entre instâncias que dizem o mesmo `scope` (HTTP: um servidor por requisição) */
const SHARED = new Map<string, EnvelopeState>();
const MAX_SHARED = 200;

function stateFor(scope: string | undefined): EnvelopeState {
  if (scope === undefined) return { lastFailure: null, announced: new Map() };
  let s = SHARED.get(scope);
  if (!s) {
    if (SHARED.size >= MAX_SHARED) SHARED.delete(SHARED.keys().next().value as string);
    s = { lastFailure: null, announced: new Map() };
    SHARED.set(scope, s);
  }
  return s;
}

/** só para testes: esquece o estado compartilhado */
export function resetSharedEnvelopeState() {
  SHARED.clear();
}

export function createEnvelope(opts: { place: (abs: string) => string; scope?: string }): { wrap(name: string, handler: Handler): Handler } {
  const { place } = opts;
  const state = stateFor(opts.scope);
  const { announced } = state;

  const pending = (dir: string): number => {
    try {
      return readRequests(dir, { status: 'pendente' }).length;
    } catch {
      return 0;
    }
  };
  const safeKey = (dir: string) => path.resolve(dir);

  function wrap(name: string, handler: Handler): Handler {
    return async (...args: unknown[]) => {
      const input = args[0] as Record<string, unknown> | undefined;
      const dir = typeof input?.dir === 'string' ? input.dir : null;

      // atividade: um start antes do handler e um end depois (inclusive na falha); gravar nunca atrapalha a ferramenta
      const kind = activityKind(name, input);
      const call = crypto.randomUUID().slice(0, 8);
      const t0 = Date.now();
      const argTarget = targetFromArgs(input);
      const requestIds =
        name === 'editor_requests' && ['reply', 'done', 'decline'].includes(String(input?.action)) && Array.isArray(input?.ids)
          ? (input!.ids as unknown[]).filter((x): x is string => typeof x === 'string')
          : undefined;
      const record = (phase: 'start' | 'end', extra: Partial<Parameters<typeof appendActivity>[1]> = {}) => {
        if (dir === null) return;
        try {
          appendActivity(resolveProjectDir(dir), {
            at: new Date().toISOString(), call, tool: name, kind, phase,
            ...(argTarget ? { target: argTarget } : {}), ...(requestIds ? { requestIds } : {}), ...extra,
          });
        } catch {
          /* a atividade é informativa */
        }
      };
      record('start');

      // gravação: ponto antes; sem mudança (ou falha) o ponto some
      const writes = dir !== null && WRITERS.has(name);
      const snap = writes ? snapshotBeforeWrite(dir, name) : null;
      let r: Reply;
      try {
        r = (await handler(...args)) as Reply;
      } catch (e) {
        if (snap) dropIfUnchanged(dir!, snap);
        record('end', { ok: false, ms: Date.now() - t0 });
        throw e;
      }
      let undo: string | null = null;
      let changes: ProjectChanges | null = null;
      if (snap && !dropIfUnchanged(dir!, snap)) {
        changes = annotateEntry(dir!, snap);
        undo = `Desfazer: project_history ${JSON.stringify({ dir: place(dir!), action: 'restore', id: snap })}`;
      }
      if (undo && !r?.isError) appendLine(r, undo);

      // falha repetida: mesma ferramenta, mesmos argumentos, mesmo erro, em sequência
      if (r?.isError) {
        let key: string;
        try {
          key = `${name}\n${JSON.stringify(args[0] ?? null)}\n${textOf(r)}`;
        } catch {
          key = `${name}\n${textOf(r)}`;
        }
        const prev = state.lastFailure;
        state.lastFailure = prev?.key === key ? { key, count: prev.count + 1 } : { key, count: 1 };
        if (state.lastFailure.count === 2) appendLine(r, REPEAT_WARNING);
      } else if (writes && undo) {
        // uma gravação que mudou o projeto pode ter corrigido a causa: a sequência recomeça
        state.lastFailure = null;
      }

      // sem camada nos argumentos, o alvo da escrita é o que o diff mostra
      const targets = kind === 'write' && argTarget?.layerId === undefined ? targetsFromChanges(changes) : [];
      record('end', { ok: !r?.isError, ms: Date.now() - t0, ...(targets.length ? { target: targets[0], targets } : {}) });

      // pedidos novos da pessoa no Studio (editor_requests é quem os lê: não se avisa dentro dele)
      if (dir !== null) {
        const k = safeKey(dir);
        const n = pending(dir);
        if (name === 'editor_requests') {
          announced.set(k, n);
        } else if (n === 0) {
          announced.delete(k);
        } else if (n !== announced.get(k)) {
          announced.set(k, n);
          appendLine(r, `Há ${n} pedido(s) novo(s) da pessoa no Studio: editor_requests ${JSON.stringify({ dir: place(dir) })}`);
        }
      }
      return r;
    };
  }

  return { wrap };
}
