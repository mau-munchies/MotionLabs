// A aba "Agente" do painel esquerdo: o que o agente faz agora, as perguntas dele e os pedidos por estado.
import './agent.css';
import { useMemo } from 'react';
import { useAgentActivity, resolveLayerId } from './agentActivity';
import { isOpen, useRequests } from './agentRequests';
import { AgentRounds } from './AgentRounds';
import { QuestionCardView, SentRow } from './RequestsUI';
import { useEditor } from '../state/store';
import type { AgentState } from '../model/agentActivity';
import type { AgentRequest } from '../node/requests';

const STATE_TEXT: Record<Exclude<AgentState, 'writing'>, string> = {
  reading: 'Agente lendo o projeto',
  rendering: 'Agente renderizando',
  idle: 'Agente parado',
};

function AgentStatusCard() {
  const state = useAgentActivity((s) => s.agentState);
  const target = useAgentActivity((s) => s.target);
  const events = useAgentActivity((s) => s.events);
  const sent = useRequests((s) => s.sent);
  const project = useEditor((s) => s.project);
  // only when the project or the target change (not on every store tick: time, selection...)
  const layerName = useMemo(() => {
    const id = resolveLayerId(project, target);
    if (!id) return undefined;
    for (const sc of project.scenes) for (const l of sc.layers) if (l.id === id) return l.name;
    return undefined;
  }, [project, target]);
  const firstId = events.at(-1)?.requestIds?.[0];
  const subtitle = firstId ? sent.find((r) => r.id === firstId)?.text : undefined;
  const text = state === 'writing' ? (layerName ? `Agente editando · ${layerName}` : 'Agente editando') : STATE_TEXT[state];
  return (
    <div className="agent-status" data-testid="agent-status" data-state={state} role="status">
      <span className={state === 'idle' ? 'agent-dot' : 'pulse'} aria-hidden="true" />
      <span>{text}{subtitle && <small>{subtitle}</small>}</span>
    </div>
  );
}

const GROUPS: { id: string; label: string; open: boolean; has: (r: AgentRequest) => boolean }[] = [
  { id: 'fazendo', label: 'Fazendo', open: true, has: (r) => r.status === 'em_andamento' },
  { id: 'na-fila', label: 'Na fila', open: true, has: (r) => r.status === 'pendente' },
  { id: 'feitos', label: 'Feitos', open: false, has: (r) => r.status === 'feito' },
  { id: 'recusados', label: 'Recusados', open: true, has: (r) => r.status === 'recusado' },
];

export function AgentTab() {
  const sent = useRequests((s) => s.sent);
  const questions = useRequests((s) => s.questions);
  return (
    <div className="agent-tab" data-testid="agent-tab">
      <AgentStatusCard />
      {questions.map((c) => <QuestionCardView key={c.id} card={c} />)}
      {GROUPS.map((g) => {
        const rows = sent.filter(g.has);
        if (!rows.length) return null;
        return (
          <details key={g.id} className="agent-group" data-testid="agent-requests-group" data-group={g.id} open={g.open}>
            <summary>{g.label}<span className="count-badge">{rows.length}</span></summary>
            <ul className="req-list sent">{rows.map((r) => <SentRow key={r.id} r={r} />)}</ul>
          </details>
        );
      })}
      <AgentRounds />
    </div>
  );
}

/** Contagem na aba: pedidos abertos + perguntas abertas; nada quando 0. */
export function AgentTabBadge() {
  const n = useRequests((s) => s.sent.filter(isOpen).length + s.questions.length);
  // aria-hidden: o nome acessível da aba continua "Agente" (a contagem é um enfeite visual)
  return n > 0 ? <i className="count-badge tab-badge" aria-hidden="true" data-testid="left-tab-agent-badge">{n}</i> : null;
}
