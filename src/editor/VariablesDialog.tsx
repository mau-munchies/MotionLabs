import { useMemo, useState } from 'react';
import { VARIABLE_NAME, type Variable } from '../model/schema';
import { varRef, variableRefs, wholeVarRef } from '../model/variables';
import { useEditor } from '../state/store';
import { CONTENT } from './contentDefaults';
import { ColorField, Modal, NumberField } from './ui';
import { Button } from './ui/Button';
import { dialog } from './ui/Dialog';

/** TopBar listens to this to open the dialog (the text inspector opens it from "Editar variável"). */
export const VARIABLES_EVENT = 'motionlabs:variables';
export const openVariables = () => window.dispatchEvent(new Event(VARIABLES_EVENT));

const TYPES: Record<Variable['type'], string> = { text: 'Texto', color: 'Cor', number: 'Número', image: 'Imagem' };
const DEFAULTS: Record<Variable['type'], string | number> = { text: 'Texto', color: CONTENT.variable, number: 1, image: '' };

/** A name nobody uses yet, from a layer name or a word: "Título do anúncio" → titulo_do_anuncio */
export function freeVariableName(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let n = base.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'variavel';
  if (!VARIABLE_NAME.test(n)) n = `v_${n}`;
  let name = n;
  for (let i = 2; used.has(name); i++) name = `${n}_${i}`;
  return name;
}

/** Replaces a text layer's content by a new text variable that holds it. Returns the name. */
export function textToVariable(layerId: string, layerName: string): string | null {
  const st = useEditor.getState();
  let created: string | null = null;
  st.commit((p) => {
    const l = p.scenes.flatMap((s) => s.layers).concat(p.comps.flatMap((c) => c.layers)).find((x) => x.id === layerId);
    if (!l || l.type !== 'text' || wholeVarRef(l.props.content)) return;
    const name = freeVariableName(layerName, Object.keys(p.variables ?? {}));
    (p.variables ??= {})[name] = { type: 'text', value: l.props.content, label: layerName };
    l.props.content = varRef(name);
    l.props.spans = null; // runs written over the old text would no longer match
    created = name;
  });
  return created;
}

function ValueField({ name, v, onChange }: { name: string; v: Variable; onChange: (value: string | number) => void }) {
  const assets = useEditor((s) => s.project.assets);
  if (v.type === 'color') return <ColorField label="Valor" value={String(v.value)} onChange={onChange} />;
  if (v.type === 'number')
    return <NumberField label="Valor" value={Number(v.value) || 0} step={1} onChange={onChange} testId={`var-value-${name}`} />;
  if (v.type === 'image')
    return (
      <label className="field">
        <span className="field-label">Valor</span>
        <select value={String(v.value)} data-testid={`var-value-${name}`} onChange={(e) => onChange(e.target.value)}>
          <option value="">Nenhuma</option>
          {assets.filter((a) => a.type === 'image' || a.type === 'svg').map((a) => <option key={a.id} value={a.id}>{a.originalName}</option>)}
        </select>
      </label>
    );
  return (
    <label className="field">
      <span className="field-label">Valor</span>
      <textarea rows={2} value={String(v.value)} data-testid={`var-value-${name}`} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function VariablesDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const commit = useEditor((s) => s.commit);
  const vars = project.variables ?? {};
  const names = Object.keys(vars);
  const refs = useMemo(() => variableRefs(project), [project]);
  const [type, setType] = useState<Variable['type']>('text');
  const [draft, setDraft] = useState('');
  const missing = [...refs.keys()].filter((k) => !(k in vars));

  const add = () => {
    const name = draft.trim() || freeVariableName('variavel', names);
    if (!VARIABLE_NAME.test(name)) return void dialog.alert({ title: 'Nome inválido', message: 'Use letras, números e _, sem começar por número (ex.: preco, titulo_1).' });
    if (name in vars) return void dialog.alert({ title: 'Nome em uso', message: `Já existe a variável “${name}”.` });
    commit((p) => void ((p.variables ??= {})[name] = { type, value: DEFAULTS[type] }));
    setDraft('');
  };
  const patch = (name: string, fn: (v: Variable) => void, key?: string) => commit((p) => void (p.variables?.[name] && fn(p.variables[name])), key ? `var-${name}-${key}` : undefined);
  const remove = async (name: string) => {
    const n = refs.get(name) ?? 0;
    if (n && !(await dialog.confirm({ title: `Apagar “${name}”?`, message: `${n} uso(s) de {{var.${name}}} ficam sem variável (o lint avisa).`, destructive: true, confirmLabel: 'Apagar' }))) return;
    commit((p) => {
      if (!p.variables) return;
      delete p.variables[name];
      if (!Object.keys(p.variables).length) delete p.variables;
    });
  };

  return (
    <Modal title="Variáveis" onClose={onClose}>
      <div className="form" data-testid="variables-dialog">
        <p className="muted small-text">
          Transforme o vídeo em modelo: escreva <code>{'{{var.nome}}'}</code> em textos, html, cores e imagens, e troque o valor aqui (ou em lote com <code>motionlabs variants</code>).
        </p>
        {!names.length && <p className="muted" data-testid="variables-empty">Nenhuma variável ainda. Crie uma abaixo, ou use “Transformar em variável” no texto de uma camada.</p>}
        <ul className="var-list">
          {names.map((name) => {
            const v = vars[name];
            const used = refs.get(name) ?? 0;
            return (
              <li key={name} className="var-row" data-testid={`var-${name}`}>
                <div className="var-head">
                  <code className="var-name" title="Escreva isto onde o valor deve aparecer">{varRef(name)}</code>
                  <span className="muted small-text">{used ? `usada ${used}×` : 'sem uso'}</span>
                  <select value={v.type} aria-label={`Tipo de ${name}`} onChange={(e) => patch(name, (x) => {
                    x.type = e.target.value as Variable['type'];
                    x.value = DEFAULTS[x.type];
                  })}>
                    {Object.entries(TYPES).map(([t, l]) => <option key={t} value={t}>{l}</option>)}
                  </select>
                  <Button size="sm" variant="ghost" onClick={() => void remove(name)} aria-label={`Apagar ${name}`} data-testid={`var-delete-${name}`}>Apagar</Button>
                </div>
                <ValueField name={name} v={v} onChange={(value) => patch(name, (x) => void (x.value = value), 'value')} />
                <label className="field">
                  <span className="field-label">Rótulo</span>
                  <input value={v.label ?? ''} placeholder="Como aparece para quem preenche" onChange={(e) => patch(name, (x) => void (x.label = e.target.value || undefined), 'label')} />
                </label>
              </li>
            );
          })}
        </ul>
        {missing.length > 0 && (
          <p className="var-missing small-text" data-testid="variables-missing">
            Referências sem variável: {missing.map((m) => `{{var.${m}}}`).join(', ')}
          </p>
        )}
        <div className="var-add">
          <input value={draft} placeholder="nome (ex.: preco)" aria-label="Nome da nova variável" data-testid="var-new-name"
            onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <select value={type} aria-label="Tipo da nova variável" onChange={(e) => setType(e.target.value as Variable['type'])}>
            {Object.entries(TYPES).map(([t, l]) => <option key={t} value={t}>{l}</option>)}
          </select>
          <Button variant="primary" onClick={add} data-testid="var-add">Criar variável</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Text inspector: shows that the text comes from a variable (or offers to make it one). */
export function TextVariableNote({ layerId, layerName, content }: { layerId: string; layerName: string; content: string }) {
  const vars = useEditor((s) => s.project.variables);
  const names = [...content.matchAll(/\{\{\s*var\.([A-Za-z_]\w*)\s*\}\}/g)].map((m) => m[1]);
  if (!names.length)
    return (
      <Button size="sm" data-testid="text-to-variable" title="Cria uma variável com este texto e a usa aqui" onClick={() => textToVariable(layerId, layerName)}>
        Transformar em variável
      </Button>
    );
  return (
    <div className="var-note" data-testid="text-variable-note">
      <span className="small-text">Texto vindo de {names.map((n) => <code key={n}>{varRef(n)}</code>)}{names.length === 1 && vars?.[names[0]] ? <> · valor atual “{String(vars[names[0]].value)}”</> : null}</span>
      <Button size="sm" variant="ghost" onClick={openVariables} data-testid="edit-variables">Editar variável</Button>
    </div>
  );
}
