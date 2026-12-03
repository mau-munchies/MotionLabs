import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../state/store';
import type { QuestionCard } from '../node/questions';
import type { AgentRequest, RequestKind } from '../node/requests';
import { formatSpan } from '../model/timeRange';
import { answerCard, copyForAgent, copyText, dismissCard, finishAnnotation, formatTime, goToAbout, goToRequest, isOpen, MAX_DRAFTS, removeDraft, replyToAgent, sendRequests, updateDraft, useAgentSync, useRequests, VISIBLE_WINDOW, type AnnotateMode, type Draft } from './agentRequests';
import { Icon, type IconName } from './Icon';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import type { MenuItem } from './ui/Menu';
import { Popover } from './ui/Popover';
import { nextPinExpiry, trackSettled, visiblePins, type PinStatus } from './pins';

type Shape = { kind: RequestKind; shape?: 'stroke' | 'rect'; points?: [number, number][] };
const KIND_ICON: Record<Shape['kind'], IconName> = { layer: 'layers', region: 'edit', point: 'pin', range: 'film', gap: 'plus', move: 'arrow' };
const KIND_LABEL: Record<Shape['kind'], string> = { layer: 'Camada', region: 'Região', point: 'Ponto', range: 'Trecho', gap: 'Vão', move: 'Movimento' };

const PIN_CLASS: Record<PinStatus, string> = { rascunho: '', pendente: 'pin-open', em_andamento: 'pin-work', feito: 'pin-done', recusado: 'pin-no' };

/** The marks of the requests near the playhead (±0.5 s) and the drawing surface of the annotate modes. Preview-only: never in project.json or the render. */
export function AnnotationLayer({ width, height }: { width: number; height: number }) {
  const mode = useRequests((s) => s.mode);
  const drafts = useRequests((s) => s.drafts);
  const sent = useRequests((s) => s.sent);
  const time = useEditor((s) => s.time);
  const ref = useRef<SVGSVGElement>(null);
  const live = useRef<{ mode: AnnotateMode; points: [number, number][] } | null>(null);
  const [, redraw] = useState(0);
  // quando o Studio vê um pedido aberto virar feito/recusado, o pino fica 3 s com o novo estilo e some
  const seen = useRef<{ sent: typeof sent; settled: Map<string, number> }>({ sent, settled: new Map() });
  if (seen.current.sent !== sent) seen.current = { sent, settled: trackSettled(seen.current.sent, sent, seen.current.settled, Date.now()) };
  const settled = seen.current.settled;
  const pins = visiblePins(sent, settled, Date.now());
  const expiry = nextPinExpiry(sent, settled, Date.now());
  useEffect(() => {
    if (expiry === null) return;
    const t = setTimeout(() => redraw((n) => n + 1), Math.max(0, expiry - Date.now()) + 5);
    return () => clearTimeout(t);
  }, [expiry]);

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); useRequests.getState().setMode(null); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mode]);

  const norm = (e: React.PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const down = (e: React.PointerEvent) => {
    if (!mode || e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    live.current = { mode, points: [norm(e)] };
    redraw((n) => n + 1);
  };
  const move = (e: React.PointerEvent) => {
    const l = live.current;
    if (!l) return;
    const p = norm(e);
    const last = l.points[l.points.length - 1];
    if (l.mode === 'stroke' && Math.hypot((p[0] - last[0]) * width, (p[1] - last[1]) * height) < 3) return;
    l.points = l.mode === 'stroke' ? [...l.points, p] : l.mode === 'rect' ? [l.points[0], p] : [p];
    redraw((n) => n + 1);
  };
  const up = (e: React.PointerEvent) => {
    const l = live.current;
    if (!l) return;
    live.current = null;
    const p = norm(e);
    const points = l.mode === 'rect' ? [l.points[0], p] : l.mode === 'stroke' ? [...l.points, p] : [p];
    const span = Math.hypot((points[points.length - 1][0] - points[0][0]) * width, (points[points.length - 1][1] - points[0][1]) * height);
    const extent = l.mode === 'stroke' ? points.reduce((m, q) => Math.max(m, Math.hypot((q[0] - points[0][0]) * width, (q[1] - points[0][1]) * height)), 0) : span;
    redraw((n) => n + 1);
    if (l.mode !== 'pin' && extent < 6) return; // a click is not a drawing
    void finishAnnotation(l.mode, points);
  };

  const shown: { key: string; n?: number; s: Shape; sent: boolean; status: PinStatus }[] = [
    ...drafts.map((d, i) => ({ key: d.id, n: i + 1, s: d as Shape, sent: false, time: d.time, status: 'rascunho' as PinStatus })),
    ...pins.map(({ r, status }) => ({ key: r.id, n: undefined, s: r as Shape, sent: true, time: r.time, status })),
  ].filter((x) => Math.abs(x.time - time) <= VISIBLE_WINDOW && x.s.kind !== 'layer');
  const px = ([x, y]: [number, number]) => `${x * width},${y * height}`;
  const liveShape: Shape | null = live.current ? { kind: live.current.mode === 'pin' ? 'point' : 'region', shape: live.current.mode === 'rect' ? 'rect' : 'stroke', points: live.current.points } : null;

  const draw = (s: Shape, key: string, n?: number, sent?: boolean, status?: PinStatus) => {
    const pts = s.points ?? [];
    if (!pts.length) return null;
    const cls = `a-shape${sent ? ' sent' : ''}`;
    let body;
    let tag = pts[0];
    if (s.kind === 'move' && pts.length >= 2) {
      // uma seta só: haste de `pts[0]` a `pts[1]` e a ponta (duas abas de 14 px abertas 28° para cada lado)
      const [x0, y0] = [pts[0][0] * width, pts[0][1] * height], [x1, y1] = [pts[1][0] * width, pts[1][1] * height];
      const a = Math.atan2(y1 - y0, x1 - x0), wing = (d: number) => `${x1 - 14 * Math.cos(a + d)},${y1 - 14 * Math.sin(a + d)}`;
      body = <path d={`M${x0},${y0} L${x1},${y1} M${wing(0.5)} L${x1},${y1} L${wing(-0.5)}`} className={`${cls} a-move`} />;
      tag = pts[0];
    } else if (s.kind === 'point') body = <circle cx={pts[0][0] * width} cy={pts[0][1] * height} r={9} className={cls} />;
    else if (s.shape === 'rect' && pts.length >= 2) {
      const [a, b] = pts;
      const x = Math.min(a[0], b[0]) * width, y = Math.min(a[1], b[1]) * height;
      body = <rect x={x} y={y} width={Math.abs(b[0] - a[0]) * width} height={Math.abs(b[1] - a[1]) * height} className={cls} />;
      tag = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
    } else body = <polyline points={pts.map(px).join(' ')} className={cls} />;
    const at = `translate(${Math.min(width - 10, Math.max(10, tag[0] * width))} ${Math.min(height - 10, Math.max(10, tag[1] * height - (s.kind === 'point' ? 0 : 10)))})`;
    return (
      <g key={key} data-testid="annotation" data-kind={s.kind} data-status={status} className={status && status !== 'rascunho' ? PIN_CLASS[status] : undefined}>
        {body}
        {(status === 'feito' || status === 'recusado') && <g className="pin-badge" transform={at}><circle r={9} /><text y={1}>{status === 'feito' ? '✓' : '×'}</text></g>}
        {n !== undefined && <g className="a-tag" transform={at}><circle r={9} /><text y={1}>{n}</text></g>}
      </g>
    );
  };

  return (
    <svg ref={ref} className={`annot${mode ? ' on' : ''}`} width={width} height={height} data-testid="annotation-layer" data-mode={mode ?? ''}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { live.current = null; redraw((n) => n + 1); }}>
      {shown.map((x) => draw(x.s, x.key, x.n, x.sent, x.status))}
      {liveShape && draw(liveShape, 'live')}
    </svg>
  );
}

const ANNOTATE: { mode: AnnotateMode; icon: IconName; label: string; testId: string }[] = [
  { mode: 'stroke', icon: 'edit', label: 'Apontar: desenhar traço no quadro', testId: 'annotate-stroke' },
  { mode: 'rect', icon: 'rect', label: 'Apontar: retângulo no quadro', testId: 'annotate-rect' },
  { mode: 'pin', icon: 'pin', label: 'Apontar: pino num ponto e segundo', testId: 'annotate-pin' },
];

/** The three "Apontar" modes as items of a menu (the stage dock's "Mais ferramentas" when the stage is narrow); same testIds as the buttons. */
export function useAnnotateItems(): MenuItem[] {
  const mode = useRequests((s) => s.mode);
  return ANNOTATE.map((a) => ({ label: a.label, icon: a.icon, checked: mode === a.mode, testId: a.testId, onSelect: () => useRequests.getState().setMode(mode === a.mode ? null : a.mode) }));
}

/** Toolbar group: annotate modes + the "Pedidos ao agente" panel. `compact`: the three modes live in the "Mais ferramentas" menu (see `useAnnotateItems`), only the panel button stays. */
export function AgentRequestsTools({ compact }: { compact?: boolean }) {
  useAgentSync();
  const mode = useRequests((s) => s.mode);
  const open = useRequests((s) => s.panelOpen);
  const count = useRequests((s) => s.drafts.length);
  const waiting = useRequests((s) => s.sent.filter(isOpen).length);
  const asking = useRequests((s) => s.questions.length);
  const anchor = useRef<HTMLButtonElement>(null);
  const set = (m: AnnotateMode) => useRequests.getState().setMode(mode === m ? null : m);
  return <>
    {!compact && ANNOTATE.map((a) => <IconButton key={a.mode} icon={a.icon} aria-label={a.label} data-testid={a.testId} on={mode === a.mode} onClick={() => set(a.mode)} />)}
    <Button ref={anchor} size="sm" icon="comment" className="req-button" title="Pedidos ao agente" data-testid="requests-button" aria-expanded={open} onClick={() => useRequests.getState().setPanelOpen(!open)}>
      <span className="req-label">Pedidos</span>{(count > 0 || waiting > 0) && <i className="req-count" data-testid="requests-count">{count > 0 ? count : waiting}</i>}{asking > 0 && <i className="req-count question" data-testid="question-badge" aria-label="O agente tem uma pergunta">?</i>}
    </Button>
    {open && <Popover anchor={anchor} label="Pedidos ao agente" onClose={() => useRequests.getState().setPanelOpen(false)}><RequestsPanel /></Popover>}
  </>;
}

function RequestsPanel() {
  const drafts = useRequests((s) => s.drafts);
  const sent = useRequests((s) => s.sent);
  const sending = useRequests((s) => s.sending);
  const questions = useRequests((s) => s.questions);
  const savedDir = useEditor((s) => s.savedDir);
  const pending = sent.filter(isOpen);
  const recent = [...sent].reverse().slice(0, 12);
  return (
    <div className="req-panel" data-testid="requests-panel">
      {questions.map((c) => <QuestionCardView key={c.id} card={c} />)}
      <header><b>Pedidos ao agente</b><span className="count-badge">{drafts.length}/{MAX_DRAFTS}</span></header>
      <p className="req-help">Aponte uma camada (⋯ no inspector), desenhe no quadro ou ponha um pino. O agente lê o que você enviar e marca como feito.</p>
      {drafts.length === 0 && <p className="req-empty">Nenhum pedido novo.</p>}
      <ol className="req-list" data-testid="requests-drafts">
        {drafts.map((d, i) => <DraftRow key={d.id} d={d} n={i + 1} />)}
      </ol>
      <div className="req-actions">
        <Button size="sm" icon="copy" disabled={sending || (!drafts.length && !pending.length)} data-testid="requests-copy" onClick={() => void copyForAgent()}>Copiar para o agente</Button>
        <Button size="sm" variant="primary" icon="send" disabled={sending || !drafts.length} data-testid="requests-send" onClick={() => void sendRequests()}>{sending ? 'Enviando…' : 'Enviar ao agente'}</Button>
      </div>
      {!savedDir && drafts.length > 0 && <p className="req-help">O projeto ainda não foi salvo: vou pedir para salvar ao enviar.</p>}
      {pending.length > 0 && savedDir && (
        <div className="req-waiting" data-testid="requests-waiting">
          <p><b>Aguardando o agente.</b> O Studio não tem IA dentro: peça ao seu agente (Claude Code, Cursor…) “leia os pedidos do Studio e corrija” — ou deixe um de plantão com <code>motionlabs requests --wait</code>.</p>
          <Button size="sm" icon="copy" data-testid="requests-copy-instruction" onClick={() => void copyText(`Leia os pedidos do Studio em ${savedDir} (MCP editor_requests, ou: npx motionlabs requests "${savedDir}"), abra o PNG de cada um, corrija o projeto e marque como feitos.`, 'Instrução copiada: cole no seu agente')}>Copiar instrução</Button>
        </div>
      )}
      {recent.length > 0 && <>
        <h4>Enviados</h4>
        <ul className="req-list sent" data-testid="requests-sent">
          {recent.map((r) => <SentRow key={r.id} r={r} />)}
        </ul>
      </>}
    </div>
  );
}

type Pick1 = { option: number } | { typed: string };

/** O cartão de pergunta do agente: uma resposta por pergunta (uma opção ou texto livre); só envia com todas respondidas. */
export function QuestionCardView({ card }: { card: QuestionCard }) {
  const [picks, setPicks] = useState<Record<string, Pick1>>({});
  const [busy, setBusy] = useState(false);
  const valid = (a?: Pick1) => !!a && ('option' in a || a.typed.trim().length > 0);
  const ready = card.questions.every((q) => valid(picks[q.id]));
  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };
  return (
    <section className="question-card" data-testid="question-card" aria-label="Pergunta do agente">
      <p className="question-title"><Icon name="comment" size={14} /><b>O agente tem uma pergunta</b></p>
      {card.questions.map((q, i) => {
        const pick = picks[q.id];
        return (
          <div className="question" key={q.id} role="group" aria-label={`Pergunta ${i + 1}`}>
            <p className="question-text">{i + 1}. {q.text}</p>
            {q.about && <button className="small question-about" onClick={() => goToAbout(q.about!)}>Ver o trecho</button>}
            <div className="question-options">
              {q.options.map((o, j) => (
                <button key={j} className="question-option" data-testid="question-option" aria-pressed={!!pick && 'option' in pick && pick.option === j}
                  onClick={() => setPicks((p) => ({ ...p, [q.id]: { option: j } }))}>
                  <span>{o.label}</span>{o.recommended && <span className="question-rec">recomendada</span>}
                </button>
              ))}
            </div>
            <input type="text" className="question-other" maxLength={500} placeholder="Outra resposta" aria-label={`Outra resposta para a pergunta ${i + 1}`}
              value={pick && 'typed' in pick ? pick.typed : ''}
              onChange={(e) => setPicks((p) => {
                const next = { ...p };
                if (e.target.value) next[q.id] = { typed: e.target.value }; else delete next[q.id];
                return next;
              })} />
          </div>
        );
      })}
      <div className="req-actions">
        <Button size="sm" disabled={busy} data-testid="question-dismiss" onClick={() => void run(() => dismissCard(card.id))}>Dispensar</Button>
        <Button size="sm" variant="primary" icon="send" disabled={busy || !ready} data-testid="question-send" onClick={() => void run(() => answerCard(card.id, picks))}>Responder</Button>
      </div>
    </section>
  );
}

function Meta({ r }: { r: Pick<AgentRequest, 'kind' | 'time' | 'sceneName' | 'layerName' | 'from' | 'to'> }) {
  const span = r.from !== undefined && r.to !== undefined ? ` · ${formatSpan(r.from, r.to)}` : '';
  return <span className="req-meta"><Icon name={KIND_ICON[r.kind]} size={13} />{KIND_LABEL[r.kind]} · {formatTime(r.time)}{span}{r.sceneName ? ` · ${r.sceneName}` : ''}{r.layerName ? ` · ${r.layerName}` : ''}</span>;
}

function DraftRow({ d, n }: { d: Draft; n: number }) {
  return (
    <li className="req-item" data-testid="request-draft">
      <span className="req-n">{n}</span>
      <div>
        <Meta r={d} />
        <textarea rows={2} value={d.text} aria-label={`Texto do pedido ${n}`} onChange={(e) => updateDraft(d.id, e.target.value)} />
        <div className="req-row-actions">
          <button className="small" onClick={() => goToRequest(d)}>{d.layerId ? 'Ir até o tempo e a camada' : 'Ir até o tempo'}</button>
          <button className="small danger" aria-label={`Apagar o pedido ${n}`} onClick={() => removeDraft(d.id)}><Icon name="trash" size={13} />Apagar</button>
        </div>
      </div>
    </li>
  );
}

const STATUS_LABEL: Record<AgentRequest['status'], string> = { pendente: 'pendente', em_andamento: 'em andamento', feito: 'feito', recusado: 'recusado' };

export function SentRow({ r }: { r: AgentRequest }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { if (await replyToAgent(r.id, text)) setText(''); } finally { setBusy(false); }
  };
  return (
    <li className={`req-item sent ${r.status}`} data-testid="request-sent" data-status={r.status}>
      <span className="req-status">{r.status === 'feito' ? <Icon name="check" size={13} /> : null}{STATUS_LABEL[r.status] ?? r.status}</span>
      <div>
        <Meta r={r} />
        <p>{r.text}</p>
        {!!r.thread?.length && (
          <ul className="request-thread" data-testid="request-thread">
            {r.thread.map((m, i) => <li key={i} className={m.author}><b>{m.author === 'agente' ? 'Agente' : 'Você'}</b><span>{m.text}</span></li>)}
          </ul>
        )}
        {r.status === 'recusado' && r.declinedReason && <p className="request-declined" data-testid="request-declined">Recusado: {r.declinedReason}</p>}
        {r.note && <p className="req-note" data-testid="request-note">Agente: {r.note}</p>}
        {r.status !== 'pendente' && (
          <div className="request-reply">
            <input type="text" maxLength={2000} placeholder="Responder ao agente" aria-label="Responder ao agente sobre o pedido" value={text}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim() && !busy) void send(); }} />
            <Button size="sm" icon="send" disabled={busy || !text.trim()} data-testid="request-reply-send" onClick={() => void send()}>Enviar</Button>
          </div>
        )}
        <div className="req-row-actions"><button className="small" onClick={() => goToRequest(r)}>Ir até o tempo</button></div>
      </div>
    </li>
  );
}
