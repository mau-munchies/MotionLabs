// "Rodadas" na aba Agente (mock ★2): cada sessão do agente com as fases do trabalho, as mudanças numeradas e o que dá para
// fazer com elas — mostrar na timeline, desfazer só aquela camada, voltar o projeto até ali — e a prévia ao passar o mouse.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { isPhaseOpen, type ActivityPhase } from '../model/agentActivity';
import { KIND_LABEL } from '../model/projectDiff';
import type { Project } from '../model/schema';
import { renderFrame } from '../render/renderFrame';
import type { AgentSession, SessionChange } from '../node/agentSessions';
import { useEditor } from '../state/store';
import { agoText, backTo, historyProjectCached, reloadSessions, undoChange, undoSession, useRounds } from './agentRoundActions';
import { useAgentActivity } from './agentActivity';
import { goToRequest } from './agentRequests';
import { onWatchChanged } from './agentWatch';
import { Icon } from './Icon';
import { previewProject } from './roundPreview';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { overlayRoot } from './ui/overlay';
import { useAnchor } from './ui/useAnchor';

const PREVIEW_DELAY_MS = 200;
const PREVIEW_WIDTH = 160;
const RELOAD_DEBOUNCE_MS = 500;

const seconds = (t: number) => t.toFixed(1).replace('.', ',');

const changeKey = (s: AgentSession, c: SessionChange) => `${s.id}:${c.n}-${c.pointId}`;

/**
 * The rows that arrive while the list is open (the `enter` animation, one after the other when several come together). What was
 * there when the list of a project loaded is the baseline and never animates; `ready` is false until that first load is in.
 * Changes only grow a ref while rendering (idempotent for the same input), so a re-render keeps the class and the animation does
 * not restart.
 */
function useArrivals(dir: string | null, ready: boolean, keys: string[]): Map<string, number> {
  const state = useRef<{ dir: string | null; seen: Set<string>; fresh: Map<string, number> } | null>(null);
  if (!ready) return EMPTY_ARRIVALS;
  if (!state.current || state.current.dir !== dir) state.current = { dir, seen: new Set(keys), fresh: new Map() };
  const { seen, fresh } = state.current;
  let order = 0;
  for (const k of keys) {
    if (seen.has(k)) continue;
    seen.add(k);
    fresh.set(k, order++);
  }
  return fresh;
}
const EMPTY_ARRIVALS = new Map<string, number>();

/** Mantém a lista em dia: ao montar (e ao trocar de projeto), quando o disco muda por fora e quando chega atividade nova. */
function useRoundsFeed(): void {
  const savedDir = useEditor((s) => s.savedDir);
  const events = useAgentActivity((s) => s.events);
  useEffect(() => {
    void reloadSessions();
    return onWatchChanged(() => void reloadSessions());
  }, [savedDir]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => void reloadSessions(), RELOAD_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [events]);
}

function PhaseRow({ phase, open }: { phase: ActivityPhase; open: boolean }) {
  return (
    <div className="ar-phase" data-testid="agent-phase" data-open={open}>
      <Icon name={open ? 'edit' : 'check'} size={12} />
      <span className="ar-phase-label">{open ? phase.activeLabel : `${phase.label} · ${phase.count} ${phase.count === 1 ? 'passo' : 'passos'}`}</span>
    </div>
  );
}

/** enquanto o agente trabalha, desfazer correria com a gravação dele: os botões de desfazer esperam */
const BUSY_TITLE = 'O agente está trabalhando — espere ele terminar para desfazer';

function ChangeRow({ session, change: c, arrival, newestPointId, agentBusy, onPreview }: {
  session: AgentSession;
  change: SessionChange;
  /** the place of the row among the ones that arrived together: undefined when it was already there */
  arrival: number | undefined;
  newestPointId: string | null;
  agentBusy: boolean;
  onPreview: (c: SessionChange | null, anchor: HTMLElement | null) => void;
}) {
  const undone = c.undoneBy !== undefined;
  const name = c.layerName ?? (c.layerId ? c.layerId : `Cena ${c.scene}`);
  const kinds = c.kinds.map((k) => KIND_LABEL[k]).join(', ');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const enter = (el: HTMLElement) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onPreview(c, el), PREVIEW_DELAY_MS);
  };
  const leave = () => {
    clearTimeout(timer.current);
    onPreview(null, null);
  };
  return (
    <li
      className={`ar-change${undone ? ' undone' : ''}${arrival !== undefined ? ' enter' : ''}`}
      style={arrival !== undefined ? ({ '--i': Math.min(arrival, 8) } as CSSProperties) : undefined}
      data-testid="agent-change"
      data-layer={c.layerId}
      data-undone={undone}
      onPointerEnter={(e) => enter(e.currentTarget)}
      onPointerLeave={leave}
      onFocus={(e) => enter(e.currentTarget)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) leave(); }}
    >
      <span className="ar-n">{c.n}</span>
      <span className="ar-what">
        <span className="ar-name">{name}</span>
        <small>{kinds}</small>
      </span>
      <span className="ar-acts">
        {undone ? (
          c.undoneBy === newestPointId && (
            <Button size="sm" variant="ghost" data-testid="agent-change-redo" onClick={() => { void backTo(c.undoneBy!); }}>Refazer</Button>
          )
        ) : (
          <>
            <IconButton size="sm" icon="eye" aria-label="Mostrar na timeline" data-testid="agent-change-show" onClick={() => goToRequest({ time: c.start, layerId: c.layerId })} />
            {c.sceneId && c.layerId && (
              <IconButton size="sm" icon="undo" aria-label="Desfazer esta mudança" data-testid="agent-change-undo" disabled={agentBusy} title={agentBusy ? BUSY_TITLE : undefined}
                onClick={() => { void undoChange(session, c); }} />
            )}
            {c.afterId && <Button size="sm" data-testid="agent-change-restore" onClick={() => { void backTo(c.afterId!); }}>Voltar até aqui</Button>}
          </>
        )}
      </span>
    </li>
  );
}

/** O quadro como estava depois da mudança, desenhado aqui mesmo no cliente (o servidor só entrega o projeto do ponto). */
function ChangePreview({ dir, change: c, anchor }: { dir: string; change: SessionChange; anchor: HTMLElement }) {
  const [project, setProject] = useState<Project | null | undefined>(undefined); // undefined = carregando
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const pos = useAnchor(anchorRef, panel);
  useEffect(() => {
    let live = true;
    const st = useEditor.getState();
    void (async () => {
      const raw = c.afterId === null ? st.rootProject() : await historyProjectCached(dir, c.afterId);
      if (live) setProject(raw === null ? null : previewProject(raw, new Set(st.project.assets.map((a) => a.id))));
    })();
    return () => { live = false; };
  }, [dir, c]);
  useEffect(() => {
    if (!project || !canvas.current) return;
    const el = canvas.current;
    const dpr = Math.max(1, Math.ceil(window.devicePixelRatio || 1));
    const { width, height } = project.settings;
    el.width = PREVIEW_WIDTH * dpr;
    el.height = Math.max(1, Math.round((PREVIEW_WIDTH * dpr * height) / width));
    try {
      renderFrame(project, c.time, el.getContext('2d')!, el.width / width);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [project, c]);
  const ready = !!project && !failed;
  return createPortal(
    <div ref={panel} className="ar-preview" style={pos}>
      {project && <canvas ref={canvas} data-testid="agent-change-preview" hidden={!ready} style={{ width: PREVIEW_WIDTH }} />}
      <span>{project === undefined ? 'Carregando…' : ready ? `Como estava depois da mudança ${c.n} · ${seconds(c.time)} s` : 'Prévia indisponível'}</span>
    </div>,
    overlayRoot(),
  );
}

function Session({ s, index, arrivals, newestPointId, onPreview }: {
  s: AgentSession;
  index: number;
  arrivals: Map<string, number>;
  newestPointId: string | null;
  onPreview: (change: SessionChange | null, anchor: HTMLElement | null) => void;
}) {
  const state = useAgentActivity((a) => a.agentState);
  const sessionOpen = useAgentActivity((a) => a.sessionOpen);
  const now = Date.now();
  const live = index === 0 && sessionOpen && s.author === 'agente' && s.phases.length > 0;
  const busy = live && state !== 'idle';
  const agentBusy = state !== 'idle';
  const readonly = s.ids.length === 0;
  const canUndo = index === 0 && !readonly && s.author !== 'humano';
  const k = s.changes.length;
  const when = live ? 'agora' : agoText(s.endAt, now);
  const count = k === 0 ? 'sem mudanças em camadas' : `${k} ${k === 1 ? 'mudança' : 'mudanças'}`;
  const summary = `· ${when}${readonly ? '' : ` · ${count}`}`;
  return (
    <section className="ar-session" data-testid="agent-session" data-live={live}>
      <div className="ar-head">
        {readonly ? <span data-testid="agent-session-readonly">Só olhou e renderizou</span> : <span className="ar-title">Rodada {s.n}</span>}
        <span className="ar-muted" title={summary}>{summary}</span>
        <span className="ar-spacer" />
        {busy && <span className="ar-live" aria-hidden="true" />}
        {canUndo && (
          <IconButton size="sm" icon="undo" aria-label="Desfazer rodada" data-testid="agent-session-undo" disabled={agentBusy} title={agentBusy ? BUSY_TITLE : undefined}
            onClick={() => { void undoSession(s); }} />
        )}
      </div>
      {s.phases.map((p, i) => <PhaseRow key={`${p.startAt}-${i}`} phase={p} open={isPhaseOpen(p, now, busy)} />)}
      {k > 0 && (
        <ul className="ar-changes">
          {s.changes.map((c) => <ChangeRow key={`${c.n}-${c.pointId}`} session={s} change={c} arrival={arrivals.get(changeKey(s, c))} newestPointId={newestPointId} agentBusy={agentBusy} onPreview={onPreview} />)}
        </ul>
      )}
    </section>
  );
}

function WentBack({ s }: { s: AgentSession }) {
  const w = s.wentBack!;
  return (
    <div className="ar-wentback" data-testid="agent-wentback">
      <Icon name="undo" size={12} />
      <span>{w.text}</span>
      {w.goId && (
        <>
          <span aria-hidden="true">·</span>
          <button type="button" className="ar-link" data-testid="agent-wentback-go" onClick={() => { void backTo(w.goId!); }}>{w.goLabel}</button>
        </>
      )}
    </div>
  );
}

export function AgentRounds() {
  useRoundsFeed();
  const savedDir = useEditor((s) => s.savedDir);
  const { dir, sessions, newestPointId } = useRounds();
  const [preview, setPreview] = useState<{ change: SessionChange; anchor: HTMLElement } | null>(null);
  const ready = dir !== null && dir === savedDir;
  const list = ready ? sessions : [];
  // the store outlives the tab: the list it holds when the tab opens can be stale (rows came while the tab was closed), so the
  // baseline of the arrivals is the first list loaded after this mount (useRoundsFeed reloads on mount)
  const atMount = useRef(sessions);
  const arrivals = useArrivals(dir, ready && sessions !== atMount.current, list.flatMap((s) => s.changes.map((c) => changeKey(s, c))));
  return (
    <div className="ar-list" data-testid="agent-rounds-list">
      <div className="ar-group">Rodadas</div>
      {list.length === 0 && <p className="ar-empty">Nenhuma rodada ainda. Elas aparecem aqui quando um agente trabalhar neste projeto.</p>}
      {list.map((s, i) => (s.wentBack
        ? <WentBack key={s.id} s={s} />
        : <Session key={s.id} s={s} index={i} arrivals={arrivals} newestPointId={newestPointId} onPreview={(change, anchor) => setPreview(change && anchor ? { change, anchor } : null)} />))}
      {preview?.anchor.isConnected && dir && <ChangePreview dir={dir} change={preview.change} anchor={preview.anchor} />}
    </div>
  );
}
