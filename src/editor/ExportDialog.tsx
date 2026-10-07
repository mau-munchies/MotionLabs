import { useEffect, useMemo, useRef, useState } from 'react';
import { frameCount } from '../model/project';
import { useEditor } from '../state/store';
import { ensureWorkDir } from './actions';
import { api, EXPORT_FORMAT_OPTIONS, type ExportFormatId, type JobInfo, type LottieKind } from './api';

/** Lottie is not a render job: the server converts the project and lists what did not map, before the download. */
const LOTTIE_OPTIONS: { id: `lottie-${LottieKind}`; kind: LottieKind; label: string; hint: string; download: string }[] = [
  { id: 'lottie-json', kind: 'json', label: 'Lottie (.json)', hint: 'animação vetorial para web/apps; imagens e fontes embutidas', download: 'Baixar JSON' },
  { id: 'lottie-zip', kind: 'zip', label: 'Lottie + arquivos (.zip)', hint: 'JSON com imagens/ e fontes/ ao lado (arquivo menor)', download: 'Baixar ZIP' },
  { id: 'lottie-lottie', kind: 'lottie', label: 'dotLottie (.lottie)', hint: 'formato compacto dos players dotLottie', download: 'Baixar .lottie' },
];
type LottieResult = Awaited<ReturnType<typeof api.exportLottie>>;
import { Modal } from './ui';

export function ExportDialog({ onClose }: { onClose: () => void }) {
  // with a composition open, export still renders the whole project (computed once per change: a selector that
  // builds a new object on every read would re-render forever)
  const current = useEditor((s) => s.project);
  const stack = useEditor((s) => s.compStack);
  const project = useMemo(() => (stack.length ? useEditor.getState().rootProject() : current), [current, stack]);
  const savedDir = useEditor((s) => s.savedDir);
  const [job, setJob] = useState<JobInfo | null>(null);
  const [error, setError] = useState('');
  const [ffmpeg, setFfmpeg] = useState<{ ok: boolean; version?: string } | null>(null);
  const [exportsDir, setExportsDir] = useState('');
  const [format, setFormat] = useState<ExportFormatId | (typeof LOTTIE_OPTIONS)[number]['id']>('mp4');
  const [transparent, setTransparent] = useState(false);
  const [lottie, setLottie] = useState<LottieResult | null>(null);
  const [busy, setBusy] = useState(false);
  const lottieOpt = LOTTIE_OPTIONS.find((f) => f.id === format);
  const fmt = EXPORT_FORMAT_OPTIONS.find((f) => f.id === format) ?? EXPORT_FORMAT_OPTIONS[0];
  const timer = useRef<number>(0);

  useEffect(() => {
    api.config().then((c) => {
      setFfmpeg(c.ffmpeg);
      setExportsDir(c.exportsDir);
    });
    return () => clearInterval(timer.current);
  }, []);

  const start = async () => {
    setError('');
    setLottie(null);
    if (lottieOpt) {
      setBusy(true);
      try {
        setLottie(await api.exportLottie(project, await ensureWorkDir(), lottieOpt.kind));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const dir = await ensureWorkDir();
      const j = await api.startExport(project, dir, undefined, { format: format as ExportFormatId, transparent: format === 'png' && transparent });
      setJob(j);
      timer.current = window.setInterval(async () => {
        const next = await api.job(j.id);
        setJob(next);
        if (['done', 'error', 'cancelled'].includes(next.state)) clearInterval(timer.current);
      }, 400);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const running = job && !['done', 'error', 'cancelled'].includes(job.state);
  const pct = job ? Math.round((job.frame / job.total) * 100) : 0;
  const { width, height, fps } = project.settings;

  return (
    <Modal title="Exportar" onClose={() => !running && onClose()}>
      <label className="field">
        <span className="field-label">Formato</span>
        <select value={format} onChange={(e) => { setFormat(e.target.value as typeof format); setLottie(null); setJob(null); }} disabled={!!running || busy} data-testid="export-format">
          <optgroup label="Vídeo e imagens">
            {EXPORT_FORMAT_OPTIONS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </optgroup>
          <optgroup label="Animação (Lottie)">
            {LOTTIE_OPTIONS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </optgroup>
        </select>
      </label>
      {format === 'png' && (
        <label className="field">
          <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> fundo transparente
        </label>
      )}
      <p>
        {width}×{height} · {fps} fps · {frameCount(project)} frames · {lottieOpt ? lottieOpt.hint : fmt.hint}
      </p>
      {lottie && lottieOpt && (
        <div className="export-progress" data-testid="lottie-result">
          <div className="muted">
            {(lottie.bytes / 1024).toFixed(1)} KB · {lottie.stats.layers} camadas · {lottie.stats.precomps} composições
            {lottie.stats.baked ? ` · ${lottie.stats.baked} propriedades assadas quadro a quadro` : ''}
          </div>
          {lottie.warnings.length ? (
            <>
              <strong>O que não mapeou exatamente</strong>
              <ul className="muted" data-testid="lottie-warnings">{lottie.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </>
          ) : (
            <div className="muted">Tudo mapeou exatamente.</div>
          )}
          <div className="row">
            <code className="path">{lottie.outPath}</code>
            <a className="button primary" href={api.lottieDownloadUrl(lottie.id)} data-testid="download">{lottieOpt.download}</a>
          </div>
        </div>
      )}
      <p className="muted">O arquivo vai para <code>{exportsDir}</code></p>

      {ffmpeg && !ffmpeg.ok && !lottieOpt && (
        <div className="error">
          <strong>ffmpeg não foi encontrado.</strong>
          <br />
          Instale com <code>winget install --id Gyan.FFmpeg</code>, reabra o terminal e rode <code>npm run dev</code> de novo.
          <br />
          Pela linha de comando, depois de salvar: <code>npm run render -- "{savedDir ?? '<pasta>.motion'}" "saida.mp4"</code>
        </div>
      )}

      {job && (
        <div className="export-progress">
          <div className="bar"><div className="fill" style={{ width: `${pct}%` }} /></div>
          <div className="muted">
            {job.state === 'starting' && 'Abrindo renderizador…'}
            {job.state === 'rendering' && `Renderizando frame ${job.frame} de ${job.total} (${pct}%)`}
            {job.state === 'encoding' && 'Finalizando o arquivo…'}
            {job.state === 'done' && `Pronto em ${job.elapsedSec.toFixed(1)}s`}
            {job.state === 'cancelled' && 'Cancelado.'}
          </div>
          {job.state === 'done' && (
            <div className="row">
              <code className="path">{job.outPath}</code>
              <a className="button primary" href={api.downloadUrl(job.id)} data-testid="download">{EXPORT_FORMAT_OPTIONS.find((f) => f.id === (job.format ?? 'mp4'))?.download ?? 'Baixar'}</a>
            </div>
          )}
          {job.state === 'error' && <pre className="error">{job.error}</pre>}
          {!!job.warnings?.length && <ul className="muted">{job.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        </div>
      )}
      {error && <pre className="error">{error}</pre>}

      <div className="row end">
        {running ? (
          <button onClick={() => job && void api.cancelJob(job.id)}>Cancelar</button>
        ) : (
          <>
            <button onClick={onClose}>Fechar</button>
            <button className="primary" onClick={() => void start()} disabled={busy || (ffmpeg?.ok === false && !lottieOpt)} data-testid="start-export">
              {busy ? 'Convertendo…' : job || lottie ? 'Exportar de novo' : 'Exportar'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
