// "Biblioteca": the motion catalog as a visual panel — search, category, collection chips, animated previews, a small
// form for the recipe's params and "Adicionar no playhead" (one undo step).
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, CATEGORY_LABELS, searchCatalog, type Category, type RecipeSummary } from '../catalog';
import { sceneIndexAt } from '../model/project';
import { useEditor } from '../state/store';
import { api } from './api';
import { CONTENT } from './contentDefaults';
import { Icon } from './Icon';
import { addRecipeAtPlayhead } from './libraryActions';
import { availability, fieldsFor, paramsFromForm, TAG_AWARDED, TAG_MOBILE, type ParamField } from './libraryLogic';
import { Button } from './ui/Button';
import { ColorField } from './ui/ColorField';
import { toast } from './ui/Toast';

type Value = string | number | boolean | undefined;
const CHIPS = [{ tag: TAG_AWARDED, label: 'Momento premiado', id: 'premiado' }, { tag: TAG_MOBILE, label: 'Anúncio mobile', id: 'mobile' }];

function Thumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed
    ? <img className="lib-thumb" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    : <span className="lib-thumb lib-thumb-fallback" aria-hidden="true"><Icon name="film" size={18} /></span>;
}

/** technical name (and the long description) only as a hint */
const hint = (f: ParamField) => f.name + (f.description ? ' — ' + f.description : '');

function ParamForm({ fields, values, onChange }: { fields: ParamField[]; values: Record<string, Value>; onChange: (name: string, v: Value) => void }) {
  if (!fields.length) return <p className="muted small-text">Esta receita não tem parâmetros.</p>;
  return (
    <div className="lib-form" data-testid="library-params">
      {fields.map((f) => {
        const v = values[f.name] ?? f.default;
        const id = `lib-p-${f.name}`;
        if (f.kind === 'color') return <ColorField key={f.name} label={f.label} value={typeof v === 'string' ? v : CONTENT.black} onChange={(c) => onChange(f.name, c)} tooltip={f.name + (f.description ? ' — ' + f.description : '')} />;
        if (f.kind === 'boolean')
          return <label key={f.name} className="field checkbox" title={hint(f)}><input id={id} type="checkbox" checked={!!v} onChange={(e) => onChange(f.name, e.target.checked)} /><span className="field-label">{f.label}</span></label>;
        return (
          <label key={f.name} className="field" title={hint(f)}>
            <span className="field-label">{f.label}</span>
            {f.kind === 'enum' ? (
              <select id={id} value={String(v ?? '')} onChange={(e) => onChange(f.name, e.target.value)}>
                {f.default === undefined && <option value="">—</option>}
                {f.options!.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.kind === 'number' ? (
              <input id={id} type="number" min={f.min} max={f.max} step={f.step} value={typeof v === 'number' ? v : ''} onChange={(e) => onChange(f.name, e.target.value === '' ? undefined : Number(e.target.value))} />
            ) : (
              <input id={id} type="text" value={typeof v === 'string' ? v : ''} onChange={(e) => onChange(f.name, e.target.value)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

export function LibraryPanel() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | ''>('');
  const [tag, setTag] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, Value>>({});
  const [previewDir, setPreviewDir] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selected = useEditor((s) => s.selectedLayerIds);

  useEffect(() => { api.config().then((c) => setPreviewDir(c.catalogPreviewDir ?? null), () => undefined); }, []);
  // the opened card (with its form) comes into view
  useEffect(() => { if (open) listRef.current?.querySelector('.lib-card.open')?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [open]);
  const list = useMemo(() => searchCatalog({ query, category: category || undefined }).filter((r) => !tag || r.tags.includes(tag)), [query, category, tag]);
  const previewUrl = (id: string) => (previewDir ? `/api/file?dir=${encodeURIComponent(previewDir)}&rel=${encodeURIComponent(id + '.webp')}` : null);
  const si = sceneIndexAt(project, time);

  const pick = (r: RecipeSummary) => {
    setOpen(open === r.id ? null : r.id);
    setValues({});
  };
  const add = (r: RecipeSummary, fields: ParamField[]) => {
    try {
      const res = addRecipeAtPlayhead(r.id, paramsFromForm(fields, values));
      toast([`${res.name} adicionada no playhead.`, ...res.notes].join(' '), 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div className="lib" data-testid="library">
      <div className="lib-filters">
        <label className="lib-search">
          <Icon name="search" size={14} />
          <input type="search" placeholder="Buscar movimentos…" aria-label="Buscar na biblioteca" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="library-search" />
        </label>
        <select aria-label="Categoria" value={category} onChange={(e) => setCategory(e.target.value as Category | '')} data-testid="library-category">
          <option value="">Todas as categorias</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select>
        <div className="chips lib-chips" role="group" aria-label="Coleções">
          {CHIPS.map((c) => (
            <button key={c.id} className={tag === c.tag ? 'on' : ''} aria-pressed={tag === c.tag} onClick={() => setTag(tag === c.tag ? null : c.tag)} data-testid={`library-chip-${c.id}`}>{c.label}</button>
          ))}
        </div>
      </div>
      <div className="muted small-text lib-count" data-testid="library-count" aria-live="polite">{list.length} {list.length === 1 ? 'receita' : 'receitas'}</div>
      <ul className="lib-list" ref={listRef}>
        {list.length === 0 && <li className="muted lib-empty">Nenhuma receita encontrada. Tente outra palavra ou limpe os filtros.</li>}
        {list.map((r) => {
          const isOpen = open === r.id;
          const fields = isOpen ? fieldsFor(r.params) : [];
          const av = isOpen ? availability(project, r.id, si, selected) : { ok: true, reason: undefined };
          return (
            <li key={r.id} className={`lib-card ${isOpen ? 'open' : ''}`} data-testid={`library-card-${r.id}`}>
              <button className="lib-card-head" aria-expanded={isOpen} onClick={() => pick(r)} title={r.description}>
                <Thumb src={previewUrl(r.id)} />
                <span className="lib-card-text">
                  <strong>{r.name}</strong>
                  <span className="muted small-text">{CATEGORY_LABELS[r.category]} · energia {r.energy}</span>
                </span>
              </button>
              {isOpen && (
                <div className="lib-detail">
                  <p className="muted small-text">{r.description}</p>
                  <ParamForm fields={fields} values={values} onChange={(n, v) => setValues((o) => ({ ...o, [n]: v }))} />
                  {!av.ok && <p className="lib-why" role="note" data-testid="library-why">{av.reason}</p>}
                  <Button variant="primary" size="sm" icon="plus" disabled={!av.ok} onClick={() => add(r, fields)} data-testid="library-add">Adicionar no playhead</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
