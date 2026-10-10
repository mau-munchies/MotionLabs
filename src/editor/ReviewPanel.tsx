// "Revisão": the project's lint + the automatic critic's grade (POST /api/review). Issues are grouped by severity; a click
// goes to the time and selects the layer. "Copiar para o agente" puts a numbered, ready-to-paste list on the clipboard.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor } from '../state/store';
import { api, type ReviewIssue, type ReviewReport } from './api';
import { Icon } from './Icon';
import { formatTime, issueTarget, reviewForAgent } from './libraryLogic';
import { Button } from './ui/Button';
import { toast } from './ui/Toast';

const GROUPS: { severity: ReviewIssue['severity']; title: string }[] = [
  { severity: 'error', title: 'Erros' },
  { severity: 'warn', title: 'Avisos' },
  { severity: 'info', title: 'Sugestões' },
];

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // clipboard API unavailable (insecure context / permission): the old way
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('Não foi possível copiar.');
  }
}

export function ReviewPanel() {
  const dirty = useEditor((s) => s.dirty);
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    const { project, savedDir, workDir } = useEditor.getState();
    setBusy(true);
    try {
      setReport(await api.review(project, savedDir ?? workDir));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  // first look when the tab opens, and again whenever the project is saved (dirty → clean)
  const wasDirty = useRef(dirty);
  useEffect(() => { void run(); }, [run]);
  useEffect(() => {
    if (wasDirty.current && !dirty) void run();
    wasDirty.current = dirty;
  }, [dirty, run]);

  const go = (i: ReviewIssue) => {
    const s = useEditor.getState();
    const { time, layer } = issueTarget(s.project, i);
    s.setPlaying(false);
    if (time !== undefined) s.setTime(time);
    if (layer) s.selectLayers([layer.id]);
  };
  const copy = async () => {
    if (!report) return;
    const { project } = useEditor.getState();
    try {
      await copyText(reviewForAgent(project.name, report.issues, report.critique.estimate, report.critique.ready));
      toast('Revisão copiada: cole na conversa com o agente.', 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const c = report?.critique;
  return (
    <div className="rev" data-testid="review">
      <div className="rev-actions">
        <Button size="sm" icon="replay" loading={busy} onClick={() => void run()} data-testid="review-run">Revisar de novo</Button>
        <Button size="sm" icon="copy" disabled={!report} onClick={() => void copy()} data-testid="review-copy">Copiar para o agente</Button>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {c && (
        <div className="rev-score" data-testid="review-score">
          <div className="rev-grade"><strong>{c.estimate.toFixed(1).replace('.', ',')}</strong><span>/10</span></div>
          <div className="rev-verdict">
            <span className={`rev-badge ${c.ready ? 'ok' : 'todo'}`} data-testid="review-verdict">{c.ready ? 'Pronto' : 'Ainda não está pronto'}</span>
            <span className="muted small-text">Nota estimada pelo crítico automático{dirty ? ' (há alterações não salvas, já incluídas)' : ''}</span>
          </div>
        </div>
      )}
      {c && !c.ready && c.weakest.length > 0 && (
        <details className="rev-weak-box">
          <summary>Pontos mais fracos ({c.weakest.length})</summary>
          <ul className="rev-weak">
            {c.weakest.map((w) => <li key={w.id}><strong>{w.label}</strong> <span className="muted">{w.score.toFixed(1).replace('.', ',')}</span><br /><span className="muted small-text">{w.fix}</span></li>)}
          </ul>
        </details>
      )}
      {report && report.issues.length === 0 && <p className="rev-clean" data-testid="review-clean"><Icon name="check" size={14} /> O lint não encontrou avisos.</p>}
      {report && GROUPS.map(({ severity, title }) => {
        const items = report.issues.filter((i) => i.severity === severity);
        if (!items.length) return null;
        return (
          <section key={severity} className="rev-group" aria-label={title} data-testid={`review-group-${severity}`}>
            <h3>{title} <span className="count-badge">{items.length}</span></h3>
            <ul>
              {items.map((i, n) => (
                <li key={n}>
                  <button className={`rev-issue sev-${severity}`} onClick={() => go(i)} data-testid="review-issue" title="Ir até o momento e selecionar a camada">
                    <span className="rev-meta"><b>{i.rule}</b>{i.time !== undefined && <span>{formatTime(i.time)}</span>}{i.layer && <span className="rev-layer">{i.layer}</span>}</span>
                    <span>{i.message}</span>
                    {i.fix && <span className="muted small-text">Correção: {i.fix}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!report && !error && <p className="muted">Revisando…</p>}
    </div>
  );
}
