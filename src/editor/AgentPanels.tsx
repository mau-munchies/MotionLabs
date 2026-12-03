import { useEffect, useState } from 'react';
import { useEditor } from '../state/store';
import { api } from './api';
import { useAgentActivity, useAgentActivityFeed } from './agentActivity';
import { connectWatch, humanLabel, keepMine, onExternalChange, restoreEntry, takeAgentVersion, useAgentSync } from './agentWatch';
import { installLockNotice } from './AgentLock';
import { Icon } from './Icon';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';

/** Mantém o vigia de project.json ligado enquanto houver um projeto salvo aberto. */
export function useAgentWatch() {
  const savedDir = useEditor((s) => s.savedDir);
  const dirty = useEditor((s) => s.dirty);
  useEffect(() => {
    if (!savedDir) return;
    return connectWatch(savedDir, () => { void onExternalChange(); }, (evs) => useAgentActivity.getState().ingest(evs));
  }, [savedDir]);
  useAgentActivityFeed(savedDir);
  useEffect(() => installLockNotice(), []);
  // o aviso some quando o conflito deixa de existir (salvou por cima, desfez tudo, carregou a versão do agente)
  useEffect(() => {
    if (!dirty && useAgentSync.getState().conflict) useAgentSync.getState().setConflict(false);
  }, [dirty]);
}

/** Aviso persistente: o agente gravou enquanto o humano tinha alterações não salvas. */
export function AgentConflictBanner() {
  const conflict = useAgentSync((s) => s.conflict);
  if (!conflict) return null;
  return <div className="agent-banner" role="alert" data-testid="agent-conflict">
    <Icon name="alert" size={16} />
    <div className="agent-banner-text">
      <strong>O agente alterou este projeto no disco</strong>
      <span>Você também tem alterações não salvas. Escolha qual versão seguir: se mantiver as suas, a próxima gravação sobrescreve a do agente.</span>
    </div>
    <Button size="sm" variant="primary" data-testid="agent-take" onClick={() => { void takeAgentVersion(); }}>Carregar a versão do agente (descarta as minhas)</Button>
    <Button size="sm" data-testid="agent-keep" onClick={keepMine}>Manter as minhas</Button>
  </div>;
}

type Entry = { id: string; at: string; label: string; scenes?: number };

const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'agora há pouco';
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} d`;
}

/** "Rodadas do agente": um ponto de restauração por gravação; cada linha volta o projeto para antes dela. */
export function AgentRoundsDialog({ onClose }: { onClose: () => void }) {
  const savedDir = useEditor((s) => s.savedDir);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!savedDir) return;
    api.history(savedDir).then((r) => setEntries(r.entries), (e: Error) => setError(e.message));
  }, [savedDir]);
  const restore = async (id: string) => {
    setBusy(id);
    try {
      if (await restoreEntry(id)) onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return <Modal title="Rodadas do agente" onClose={onClose}>
    <p className="muted agent-rounds-intro">Cada vez que um agente grava o projeto, a versão de antes fica guardada (as últimas 20). Voltar também guarda a versão atual, então dá para refazer.</p>
    {!savedDir && <p className="muted">Salve o projeto para acompanhar as rodadas do agente.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {savedDir && entries && !entries.length && <p className="muted" data-testid="agent-rounds-empty">Nenhuma rodada ainda. Elas aparecem aqui quando um agente gravar este projeto.</p>}
    {entries && entries.length > 0 && <ul className="agent-rounds" data-testid="agent-rounds">
      {entries.map((e) => <li key={e.id} data-testid="agent-round">
        <div className="agent-round-info">
          <span className="agent-round-label">{humanLabel(e.label)}</span>
          <span className="muted">{clock(e.at)} · {ago(e.at)}{e.scenes !== undefined ? ` · ${e.scenes} ${e.scenes === 1 ? 'cena' : 'cenas'} antes` : ''}</span>
        </div>
        <Button size="sm" loading={busy === e.id} disabled={busy !== null} data-testid="agent-round-restore" onClick={() => { void restore(e.id); }}>Voltar para antes desta rodada</Button>
      </li>)}
    </ul>}
  </Modal>;
}
