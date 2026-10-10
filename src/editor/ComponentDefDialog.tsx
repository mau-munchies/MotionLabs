import { dialog } from './ui/Dialog';
// Editor for a PROJECT component definition (project.components): name, timing with protected in/out, size, params
// and a live preview of an instance with the defaults. Saving is one commit (one undo); renaming a param rewrites the
// template and every instance (src/components/defEdit.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { applyDefinitionEdit, componentInstances, defaultSpec, defProblems, deleteDefinition, freeParamName, renameTemplateParams } from '../components/defEdit';
import { expandComponent, resolveComponent } from '../components/runtime';
import type { ComponentDef, Layer, ParamSpec, Project } from '../model/schema';
import { renderFrame } from '../render/renderFrame';
import { useEditor } from '../state/store';
import { ColorField, Modal, NumberField } from './ui';

const TYPES: { id: ParamSpec['type']; label: string }[] = [
  { id: 'string', label: 'texto' }, { id: 'number', label: 'número' }, { id: 'color', label: 'cor' }, { id: 'boolean', label: 'sim/não' },
  { id: 'enum', label: 'opções' }, { id: 'numbers', label: 'lista de números' }, { id: 'colors', label: 'lista de cores' },
  { id: 'asset', label: 'imagem (asset)' }, { id: 'comp', label: 'composição' },
];

/** One row of the params table: `orig` is the key when the dialog opened (null = new), so renames can be tracked. */
interface Row { uid: number; orig: string | null; key: string; spec: ParamSpec }

const csv = (v: unknown[]) => v.join(', ');
const parseCsv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function DefaultEditor({ row, set }: { row: Row; set: (spec: ParamSpec) => void }) {
  const s = row.spec;
  const assets = useEditor((st) => st.project.assets);
  const comps = useEditor((st) => st.project.comps);
  switch (s.type) {
    case 'number':
      return <NumberField label="Padrão" value={s.default} min={s.min} max={s.max} step={s.step ?? 1} onChange={(v) => set({ ...s, default: v })} />;
    case 'color':
      return <ColorField label="Padrão" value={s.default} onChange={(v) => set({ ...s, default: v })} />;
    case 'boolean':
      return <label className="field checkbox"><input type="checkbox" checked={s.default} onChange={(e) => set({ ...s, default: e.target.checked })} /><span>Padrão</span></label>;
    case 'enum':
      return (
        <label className="field"><span className="field-label">Padrão</span>
          <select value={s.default} onChange={(e) => set({ ...s, default: e.target.value })}>{s.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        </label>
      );
    case 'numbers':
      return <label className="field"><span className="field-label">Padrão</span><input defaultValue={csv(s.default)} onBlur={(e) => set({ ...s, default: parseCsv(e.target.value).map(Number).filter(Number.isFinite) })} /></label>;
    case 'colors':
      return <label className="field"><span className="field-label">Padrão</span><input defaultValue={csv(s.default)} onBlur={(e) => set({ ...s, default: parseCsv(e.target.value) })} /></label>;
    case 'asset':
      return (
        <label className="field"><span className="field-label">Padrão</span>
          <select value={s.default} onChange={(e) => set({ ...s, default: e.target.value })}>
            <option value="">— nenhuma —</option>
            {assets.filter((a) => a.type === 'image' || a.type === 'svg').map((a) => <option key={a.id} value={a.id}>{a.originalName}</option>)}
          </select>
        </label>
      );
    case 'comp':
      return (
        <label className="field"><span className="field-label">Padrão</span>
          <select value={s.default} onChange={(e) => set({ ...s, default: e.target.value })}>
            <option value="">— nenhuma —</option>
            {comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      );
    default:
      return <label className="field"><span className="field-label">Padrão</span><input value={s.default} onChange={(e) => set({ ...s, default: e.target.value })} /></label>;
  }
}

/** Which part of the instance keeps its speed when stretched: protected in | stretchable middle | protected out. */
function ProtectBar({ def }: { def: ComponentDef }) {
  const d = Math.max(1e-6, def.duration);
  const a = Math.min(def.protectIn, d);
  const b = Math.min(def.protectOut, Math.max(0, d - a));
  const pct = (x: number) => `${(x / d) * 100}%`;
  return (
    <div className="protect-bar" title="Ao esticar ou encurtar uma instância, só o meio muda de velocidade" data-testid="protect-bar">
      <div className="protect-in" style={{ width: pct(a) }}>{a > 0 ? `${a.toFixed(2)}s` : ''}</div>
      <div className="protect-mid" style={{ width: pct(Math.max(0, d - a - b)) }}>estica</div>
      <div className="protect-out" style={{ width: pct(b) }}>{b > 0 ? `${b.toFixed(2)}s` : ''}</div>
    </div>
  );
}

/** A tiny project that shows one instance of the draft with its defaults, at the definition's size. */
function previewProject(base: Project, original: string, def: ComponentDef): Project {
  const inst = {
    id: 'pv-inst', name: def.name, type: 'component', visible: true, locked: false, start: 0, duration: def.duration,
    anchorX: 0.5, anchorY: 0.5, x: def.width / 2, y: def.height / 2, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
    props: { ref: def.name, params: {}, width: def.width, height: def.height },
  } as unknown as Layer;
  return {
    ...base,
    settings: { ...base.settings, width: def.width, height: def.height, durationSec: def.duration },
    components: [...(base.components ?? []).filter((c) => c.name !== original && c.name !== def.name), def],
    scenes: [{ id: 'pv', name: 'pv', start: 0, duration: def.duration, layers: [inst] }],
  };
}

function Preview({ project, def, original }: { project: Project; def: ComponentDef; original: string }) {
  const refs = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)];
  const [error, setError] = useState('');
  const W = 180;
  const H = Math.max(40, Math.min(240, Math.round((W * def.height) / Math.max(1, def.width))));
  useEffect(() => {
    // a short delay: typing in a field should not re-render three frames per keystroke
    const id = window.setTimeout(() => {
      const p = previewProject(project, original, def);
      try {
        const mod = resolveComponent(p, def.name);
        if (!mod) throw new Error('componente não encontrado');
        expandComponent(mod, def.name, {});
        setError('');
      } catch (e) {
        setError((e as Error).message);
        return;
      }
      [0, 0.5, 1].forEach((f, i) => {
        const c = refs[i].current;
        const ctx = c?.getContext('2d');
        if (!c || !ctx) return;
        renderFrame(p, Math.min(def.duration * f, def.duration - 1 / p.settings.fps), ctx, c.width / def.width);
      });
    }, 150);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, def, original, H]);
  return (
    <div className="def-preview" data-testid="def-preview">
      {error ? (
        <p className="error-text small-text">{error}</p>
      ) : (
        ['0%', '50%', '100%'].map((label, i) => (
          <figure key={label}>
            <canvas ref={refs[i]} width={W} height={H} />
            <figcaption className="muted small-text">{label}</figcaption>
          </figure>
        ))
      )}
    </div>
  );
}

export function ComponentDefDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const original = useMemo(() => project.components.find((c) => c.name === name), [project, name]);
  const [def, setDef] = useState<ComponentDef | null>(() => (original ? structuredClone(original) : null));
  const nextUid = useRef(0);
  const [rows, setRows] = useState<Row[]>(() => Object.entries(original?.params ?? {}).map(([k, spec]) => ({ uid: nextUid.current++, orig: k, key: k, spec })));
  // the definition as it would be saved (memoized: the preview re-renders only when it changes): renamed keys, and the
  // template's {{params.<old>}} placeholders following them — else a rename reads as "undeclared param" and blocks Salvar
  const draft = useMemo<ComponentDef | null>(() => {
    if (!def) return null;
    const renames = rows.filter((r) => r.orig && r.orig !== r.key && r.key).map((r) => [r.orig!, r.key] as [string, string]);
    return { ...def, params: Object.fromEntries(rows.map((r) => [r.key, r.spec])), layers: renameTemplateParams(def.layers, renames) };
  }, [def, rows]);
  if (!def || !original || !draft) return <Modal title="Componente" onClose={onClose}><p>O componente {name} não está mais no projeto.</p></Modal>;
  const dupKey = rows.find((r, i) => rows.findIndex((x) => x.key === r.key) !== i);
  const problems = [...defProblems(draft, project, name), ...(dupKey ? [{ field: `params.${dupKey.key}`, message: `parâmetro repetido: ${dupKey.key}` }] : [])];
  const instances = componentInstances(project, name).length;
  const set = (o: Partial<ComponentDef>) => setDef({ ...def, ...o });
  const setRow = (uid: number, o: Partial<Row>) => setRows(rows.map((r) => (r.uid === uid ? { ...r, ...o } : r)));

  const save = () => {
    const renames = rows.filter((r) => r.orig && r.orig !== r.key).map((r) => [r.orig!, r.key] as [string, string]);
    useEditor.getState().commit((p) => applyDefinitionEdit(p, name, draft, renames));
    useEditor.getState().setStatus(`Componente ${draft.name} salvo${instances ? ` · ${instances} instância(s) atualizada(s)` : ''}`);
    onClose();
  };
  const remove = async () => {
    if (!(await dialog.confirm({ title: 'Excluir definição?', message: instances
      ? `${instances} camada(s) usam "${name}". Cada uma será convertida numa composição, mantendo aparência e tempo.`
      : `Excluir a definição "${name}"?`, confirmLabel: 'Excluir', destructive: true }))) return;
    useEditor.getState().commit((p) => void deleteDefinition(p, name, instances ? 'precomp' : 'refuse'));
    useEditor.getState().setStatus(instances ? `"${name}" excluído · ${instances} instância(s) viraram composições` : `"${name}" excluído`);
    onClose();
  };

  return (
    <Modal title={`Definição do componente ${name}`} onClose={onClose}>
      <div className="def-dialog" data-testid="component-def-dialog">
        <label className="field"><span className="field-label">Nome</span>
          <input value={def.name} onChange={(e) => set({ name: e.target.value.trim() })} data-testid="def-name" />
        </label>
        <label className="field"><span className="field-label">Descrição</span>
          <textarea rows={2} value={def.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} />
        </label>
        <div className="grid2">
          <NumberField label="Duração" suffix="s" value={def.duration} min={0.05} step={0.1} onChange={(v) => set({ duration: v })} />
          <span />
          <NumberField label="Entrada protegida" suffix="s" value={def.protectIn} min={0} step={0.05} tooltip="Mantém a velocidade no começo quando a instância estica" onChange={(v) => set({ protectIn: v })} />
          <NumberField label="Saída protegida" suffix="s" value={def.protectOut} min={0} step={0.05} tooltip="Mantém a velocidade no fim quando a instância estica" onChange={(v) => set({ protectOut: v })} />
          <NumberField label="Largura" value={def.width} min={1} precision={0} onChange={(v) => set({ width: Math.round(v) })} />
          <NumberField label="Altura" value={def.height} min={1} precision={0} onChange={(v) => set({ height: Math.round(v) })} />
        </div>
        <ProtectBar def={draft} />

        <h4>Parâmetros</h4>
        {rows.map((r) => (
          <div key={r.uid} className="def-param" data-testid="def-param">
            <div className="grid2">
              <label className="field" title="Nome usado em {{params.nome}} e em props.params.nome"><span className="field-label">Chave</span>
                <input value={r.key} onChange={(e) => setRow(r.uid, { key: e.target.value.trim() })} data-testid="def-param-key" />
              </label>
              <label className="field"><span className="field-label">Tipo</span>
                <select value={r.spec.type} onChange={(e) => setRow(r.uid, { spec: { ...defaultSpec(e.target.value as ParamSpec['type']), label: r.spec.label } })}>
                  {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label className="field"><span className="field-label">Rótulo</span>
                <input value={r.spec.label ?? ''} onChange={(e) => setRow(r.uid, { spec: { ...r.spec, label: e.target.value || undefined } })} />
              </label>
              <DefaultEditor row={r} set={(spec) => setRow(r.uid, { spec })} />
              {r.spec.type === 'number' && (
                <>
                  <label className="field"><span className="field-label">Mín.</span>
                    <input type="number" value={r.spec.min ?? ''} onChange={(e) => r.spec.type === 'number' && setRow(r.uid, { spec: { ...r.spec, min: e.target.value === '' ? undefined : Number(e.target.value) } })} />
                  </label>
                  <label className="field"><span className="field-label">Máx.</span>
                    <input type="number" value={r.spec.max ?? ''} onChange={(e) => r.spec.type === 'number' && setRow(r.uid, { spec: { ...r.spec, max: e.target.value === '' ? undefined : Number(e.target.value) } })} />
                  </label>
                </>
              )}
              {r.spec.type === 'enum' && (
                <label className="field" title="Separe por vírgulas"><span className="field-label">Opções</span>
                  <input defaultValue={csv(r.spec.options)} onBlur={(e) => r.spec.type === 'enum' && setRow(r.uid, { spec: { ...r.spec, options: parseCsv(e.target.value) } })} />
                </label>
              )}
            </div>
            <button className="ghost small" onClick={() => setRows(rows.filter((x) => x.uid !== r.uid))} title="Remover o parâmetro (as instâncias perdem o valor dele)">Remover</button>
          </div>
        ))}
        <button className="small" data-testid="def-add-param"
          onClick={() => setRows([...rows, { uid: nextUid.current++, orig: null, key: freeParamName(draft.params), spec: defaultSpec('string') }])}>+ parâmetro</button>

        <h4>Prévia (com os valores padrão)</h4>
        <Preview project={project} def={draft} original={name} />

        {problems.length > 0 && <ul className="error-text small-text" data-testid="def-problems">{problems.map((p) => <li key={p.field + p.message}>{p.message}</li>)}</ul>}
        <p className="muted small-text">
          {instances ? `${instances} camada(s) usam este componente — renomear um parâmetro atualiza todas.` : 'Nenhuma camada usa este componente ainda.'}
        </p>
        <div className="row end">
          <button className="danger" onClick={remove} data-testid="def-delete">{instances ? 'Excluir (vira composição)' : 'Excluir'}</button>
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={problems.length > 0} onClick={save} data-testid="def-save">Salvar</button>
        </div>
      </div>
    </Modal>
  );
}
