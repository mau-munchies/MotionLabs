// "Novo projeto": name + format + where to start (blank, a catalog scene with its animated preview, or a ready-made
// project). Builds through newProjectSpec.ts (the same catalog the agents use).
import { useEffect, useMemo, useState } from 'react';
import { useEditor } from '../state/store';
import { openTemplate, startNewProject } from './actions';
import { api } from './api';
import { buildNewProject, formatSize, NEW_FORMATS, sceneRecipes, type FormatOption } from './newProjectSpec';
import { Modal } from './ui';

type Start = 'blank' | 'scene' | 'template';
type Template = Awaited<ReturnType<typeof api.templates>>[number];
/** a curated template (examples/projects) rather than an internal feature demo (projects/*-demo.motion) */
// examples/projects/*-demo.motion are QA/feature demos too (QA P3-59)
const isCurated = (t: Template) => /[\\/]examples[\\/]projects[\\/]/.test(t.dir) && !/-demo\.motion[\\/]?$/.test(t.dir);

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [aspect, setAspect] = useState<FormatOption['aspect']>('9:16');
  const [start, setStart] = useState<Start>('blank');
  const [duration, setDuration] = useState(10);
  const [recipe, setRecipe] = useState<string | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [previewDir, setPreviewDir] = useState<string | null>(null);
  const [error, setError] = useState('');
  const scenes = useMemo(() => sceneRecipes(), []);

  useEffect(() => {
    api.config().then((c) => setPreviewDir(c.catalogPreviewDir ?? null), () => undefined);
    api.templates().then(setTemplates, () => setTemplates([]));
  }, []);

  const previewUrl = (id: string) => (previewDir ? `/api/file?dir=${encodeURIComponent(previewDir)}&rel=${encodeURIComponent(`${id}.webp`)}` : null);
  const ready = start === 'blank' || (start === 'scene' && recipe) || (start === 'template' && template);

  const create = async () => {
    if (useEditor.getState().dirty && !confirm('Há alterações não salvas. Descartar e criar um projeto novo?')) return;
    try {
      if (start === 'template' && template) await openTemplate(template.dir, name);
      else {
        const r = buildNewProject({ name, aspect, duration, recipe: start === 'scene' ? recipe ?? undefined : undefined });
        startNewProject(r.project, r.notes);
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal title="Novo projeto" onClose={onClose}>
      <div className="new-project" data-testid="new-project">
        <label className="field">
          <span className="field-label">Nome</span>
          <input autoFocus placeholder="Sem título" value={name} onChange={(e) => setName(e.target.value)} data-testid="new-name" />
        </label>

        {start !== 'template' && (
          <div className="new-formats" role="radiogroup" aria-label="Formato">
            {NEW_FORMATS.map((f) => {
              const [w, h] = formatSize(f.aspect);
              return (
                <button key={f.aspect} role="radio" aria-checked={aspect === f.aspect} className={`new-format ${aspect === f.aspect ? 'on' : ''}`}
                  onClick={() => setAspect(f.aspect)} data-testid={`new-format-${f.aspect}`} title={f.hint}>
                  <span className="new-format-shape" style={{ aspectRatio: `${w}/${h}` }} />
                  <strong>{f.aspect} · {f.label}</strong>
                  <span className="muted">{w}×{h}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="new-start" role="tablist" aria-label="Começar de">
          {([['blank', 'Em branco'], ['scene', 'Cena da biblioteca'], ['template', 'Projeto pronto']] as [Start, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={start === k} className={start === k ? 'on' : ''} onClick={() => setStart(k)} data-testid={`new-start-${k}`}>{label}</button>
          ))}
        </div>

        {start === 'blank' && (
          <label className="field">
            <span className="field-label">Duração (s)</span>
            <input type="number" min={1} max={600} value={duration} onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 10))} data-testid="new-duration" />
          </label>
        )}

        {start === 'scene' && (
          <div className="new-scenes">
            {scenes.map((r) => {
              const url = previewUrl(r.id);
              return (
                <button key={r.id} className={`new-scene ${recipe === r.id ? 'on' : ''}`} onClick={() => setRecipe(r.id)} title={r.description} data-testid={`new-recipe-${r.id}`}>
                  {url ? <img src={url} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} /> : <span className="new-scene-blank" />}
                  <span>{r.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {start === 'template' && (
          <div className="project-list">
            {templates === null && <div className="muted">Carregando…</div>}
            {templates?.length === 0 && <div className="muted">Nenhum projeto pronto encontrado (examples/projects ou projects/*-demo.motion).</div>}
            {/* curated templates (examples/projects) first, internal feature demos (projects/*-demo) apart — QA P3-57;
                test ids keep the server's order */}
            {([['Modelos', (t: Template) => isCurated(t)], ['Demos de recursos', (t: Template) => !isCurated(t)]] as const).map(([group, inGroup]) => {
              const items = (templates ?? []).map((t, i) => ({ t, i })).filter(({ t }) => inGroup(t));
              if (!items.length) return null;
              return (
                <div key={group} className="project-group">
                  <div className="muted small-text project-group-title">{group}</div>
                  {items.map(({ t, i }) => (
                    <button key={t.dir} className={`project-item ${template?.dir === t.dir ? 'on' : ''}`} onClick={() => setTemplate(t)} data-testid={`new-template-${i}`}>
                      <strong>{t.name}</strong>
                      <span className="muted">{t.aspect} · {t.width}×{t.height} · {t.durationSec.toFixed(1)} s · {t.scenes} cena(s)</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {error && <div className="error">{error}</div>}
        <div className="row end">
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={!ready} onClick={() => void create()} data-testid="new-create">Criar</button>
        </div>
      </div>
    </Modal>
  );
}
