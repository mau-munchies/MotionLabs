import { Icon } from './Icon';
// Inspector section for vector layers: the AE-style contents stack.
import { useState } from 'react';
import { findLayer, isAnimated, keyframeAtTime, setAnimatedValue, toggleKeyframe } from '../model/project';
import { valueAt } from '../model/interpolate';
import type { Layer, Project, VectorItem } from '../model/schema';
import { useEditor } from '../state/store';
import { ColorField, NumberField, Section } from './ui';
import { bakeToPath } from './pathEditing';
import { CONTENT } from './contentDefaults';

function change(key: string, fn: (p: Project) => void) {
  const s = useEditor.getState();
  if (s.gesture) s.live(fn);
  else s.commit(fn, key);
}
const begin = () => useEditor.getState().beginGesture();
const end = () => useEditor.getState().endGesture();
const onLayer = (id: string, fn: (l: Layer) => void) => (p: Project) => {
  const hit = findLayer(p, id);
  if (hit) fn(hit.layer);
};

export const ITEM_LABEL: Record<VectorItem['type'], string> = {
  group: 'Grupo', rect: 'Retângulo', ellipse: 'Elipse', polystar: 'Estrela/Polígono', path: 'Caminho',
  fill: 'Preenchimento', stroke: 'Contorno', trim: 'Trim Paths', repeater: 'Repetidor', roundCorners: 'Arredondar cantos',
  puckerBloat: 'Contrair/Inflar', twist: 'Torcer', zigZag: 'Zigue-zague', wiggle: 'Tremer caminho',
};

type Field = [key: string, label: string, opts?: { step?: number; min?: number; max?: number; suffix?: string; tip?: string }];
const FIELDS: Partial<Record<VectorItem['type'], Field[]>> = {
  group: [['x', 'X'], ['y', 'Y'], ['rotation', 'Rotação', { suffix: '°' }], ['scale', 'Escala', { step: 0.01 }], ['opacity', 'Opacidade', { step: 0.01, min: 0, max: 1 }]],
  rect: [['x', 'X'], ['y', 'Y'], ['width', 'Largura', { min: 0 }], ['height', 'Altura', { min: 0 }], ['roundness', 'Cantos', { min: 0 }]],
  ellipse: [['x', 'X'], ['y', 'Y'], ['width', 'Largura', { min: 0 }], ['height', 'Altura', { min: 0 }]],
  polystar: [['points', 'Pontas', { min: 3, step: 1 }], ['outerRadius', 'Raio externo', { min: 0 }], ['innerRadius', 'Raio interno', { min: 0 }],
    ['outerRoundness', 'Arred. externo', { suffix: '%' }], ['innerRoundness', 'Arred. interno', { suffix: '%' }], ['rotation', 'Rotação', { suffix: '°' }]],
  fill: [['opacity', 'Opacidade', { step: 0.01, min: 0, max: 1 }]],
  stroke: [['width', 'Espessura', { min: 0, step: 0.5 }], ['opacity', 'Opacidade', { step: 0.01, min: 0, max: 1 }], ['dashOffset', 'Desl. traço', { tip: 'Anime para os traços “andarem”' }]],
  trim: [['start', 'Início', { suffix: '%', tip: 'Onde o traço começa (0–100% do comprimento)' }], ['end', 'Fim', { suffix: '%', tip: 'Anime de 0 a 100 para “desenhar” a forma' }],
    ['offset', 'Deslocamento', { suffix: '°', tip: '360° = uma volta inteira' }]],
  repeater: [['copies', 'Cópias', { min: 0, step: 1 }], ['offset', 'Deslocamento', { step: 0.1 }], ['x', 'Passo X'], ['y', 'Passo Y'], ['rotation', 'Giro por cópia', { suffix: '°' }],
    ['scale', 'Escala por cópia', { step: 0.01 }], ['startOpacity', 'Opac. inicial', { step: 0.01, min: 0, max: 1 }], ['endOpacity', 'Opac. final', { step: 0.01, min: 0, max: 1 }]],
  roundCorners: [['radius', 'Raio', { min: 0 }]],
  puckerBloat: [['amount', 'Quantidade', { suffix: '%', tip: '+ infla, − contrai' }]],
  twist: [['angle', 'Ângulo', { suffix: '°' }], ['cx', 'Centro X'], ['cy', 'Centro Y']],
  zigZag: [['size', 'Tamanho'], ['ridges', 'Picos por segmento', { min: 0, step: 1 }]],
  wiggle: [['size', 'Tamanho'], ['speed', 'Velocidade', { suffix: '/s', step: 0.1 }], ['detail', 'Detalhe', { step: 1, min: 0 }], ['correlation', 'Correlação', { suffix: '%' }], ['seed', 'Semente', { step: 1 }]],
};

const NEW_ITEM: Record<string, (name: string) => VectorItem> = {
  rect: (name) => ({ type: 'rect', name, x: 0, y: 0, width: 240, height: 160, roundness: 24 }),
  ellipse: (name) => ({ type: 'ellipse', name, x: 0, y: 0, width: 220, height: 220 }),
  polystar: (name) => ({ type: 'polystar', name, x: 0, y: 0, star: true, points: 5, outerRadius: 140, innerRadius: 60, outerRoundness: 0, innerRoundness: 0, rotation: 0 }),
  fill: (name) => ({ type: 'fill', name, color: CONTENT.fill, opacity: 1, rule: 'nonzero' }),
  stroke: (name) => ({ type: 'stroke', name, color: CONTENT.white, opacity: 1, width: 8, cap: 'round', join: 'round', miterLimit: 4, dash: [], dashOffset: 0 }),
  trim: (name) => ({ type: 'trim', name, start: 0, end: 100, offset: 0, mode: 'simultaneous' }),
  repeater: (name) => ({ type: 'repeater', name, copies: 6, offset: 0, x: 0, y: 0, anchorX: 0, anchorY: 0, scale: 1, rotation: 60, startOpacity: 1, endOpacity: 1, composite: 'below' }),
  roundCorners: (name) => ({ type: 'roundCorners', name, radius: 20 }),
  puckerBloat: (name) => ({ type: 'puckerBloat', name, amount: 30 }),
  twist: (name) => ({ type: 'twist', name, angle: 90, cx: 0, cy: 0 }),
  zigZag: (name) => ({ type: 'zigZag', name, size: 12, ridges: 6, smooth: false }),
  wiggle: (name) => ({ type: 'wiggle', name, size: 10, speed: 2, detail: 3, correlation: 50, seed: 1, smooth: true }),
  group: (name) => ({ type: 'group', name, x: 0, y: 0, anchorX: 0, anchorY: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, items: [] }),
};

function uniqueName(items: VectorItem[], base: string): string {
  const names = new Set<string>();
  const walk = (list: VectorItem[]) => list.forEach((i) => { names.add(i.name); if (i.type === 'group') walk(i.items); });
  walk(items);
  let n = 1;
  while (names.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

/** items list at a group path (array of group names from the root) */
function listAt(l: Layer, groupPath: string[]): VectorItem[] | null {
  if (l.type !== 'vector') return null;
  let list = l.props.items;
  for (const g of groupPath) {
    const grp = list.find((i) => i.name === g && i.type === 'group');
    if (!grp || grp.type !== 'group') return null;
    list = grp.items;
  }
  return list;
}

function KfButton({ layer, path, localT }: { layer: Layer; path: string; localT: number }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const here = !!keyframeAtTime(layer, path, localT, fps);
  const animated = isAnimated(layer, path);
  return (
    <button className={`kf-toggle ${here ? 'here' : animated ? 'animated' : ''}`} data-testid={`kf-toggle-${path}`}
      title={here ? 'Remover o keyframe neste instante' : 'Criar keyframe neste instante'}
      onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => toggleKeyframe(l, path, localT, fps)))}>
      <Icon name="diamond" size={13} filled={here} />
    </button>
  );
}

function ItemCard({ layer, item, groupPath, localT, index, count }: { layer: Layer; item: VectorItem; groupPath: string[]; localT: number; index: number; count: number }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const [open, setOpen] = useState(true);
  const base = `props.items.${[...groupPath, item.name].join('.items.')}`;
  const commit = (fn: (list: VectorItem[]) => void) =>
    useEditor.getState().commit(onLayer(layer.id, (l) => { const list = listAt(l, groupPath); if (list) fn(list); }));
  const setField = (key: string, fn: (it: VectorItem) => void) =>
    change(`${layer.id}:${base}:${key}`, onLayer(layer.id, (l) => { const it = listAt(l, groupPath)?.find((x) => x.name === item.name); if (it) fn(it); }));
  const isPaint = item.type === 'fill' || item.type === 'stroke';
  return (
    <div className={`vector-item ${item.hidden ? 'is-hidden' : ''}`} data-testid={`vector-item-${item.name}`}>
      <div className="vector-item-head">
        <button className="icon tiny" onClick={() => setOpen(!open)} title={open ? 'Recolher' : 'Expandir'}><Icon name={open ? 'down' : 'chevron'} size={13} /></button>
        <span className={`vector-kind kind-${item.type}`}>{ITEM_LABEL[item.type]}</span>
        <span className="grow ellipsis muted">{item.name}</span>
        <button className="icon tiny" title="Subir (processado antes)" disabled={index === 0} onClick={() => commit((list) => { const i = list.findIndex((x) => x.name === item.name); [list[i - 1], list[i]] = [list[i], list[i - 1]]; })} aria-label="Subir"><Icon name="up" size={14} /></button>
        <button className="icon tiny" title="Descer (processado depois)" disabled={index === count - 1} onClick={() => commit((list) => { const i = list.findIndex((x) => x.name === item.name); [list[i + 1], list[i]] = [list[i], list[i + 1]]; })} aria-label="Descer"><Icon name="moveDown" size={14} /></button>
        <button className="icon tiny" title={item.hidden ? 'Mostrar' : 'Ocultar'} onClick={() => commit((list) => { const it = list.find((x) => x.name === item.name); if (it) it.hidden = !it.hidden; })}><Icon name="circle" size={10} filled={!item.hidden} /></button>
        <button className="icon tiny" title="Remover" onClick={() => commit((list) => { const i = list.findIndex((x) => x.name === item.name); if (i >= 0) list.splice(i, 1); })} aria-label="Remover"><Icon name="close" size={14} /></button>
      </div>
      {open && (
        <div className="vector-item-body">
          {isPaint && (
            <div className="anim-field">
              <ColorField label="Cor" value={String(valueAt(layer, `${base}.color`, localT))}
                onChange={(c) => change(`${layer.id}:${base}.color`, onLayer(layer.id, (l) => setAnimatedValue(l, `${base}.color`, c, localT, fps)))} />
              <KfButton layer={layer} path={`${base}.color`} localT={localT} />
            </div>
          )}
          {item.type === 'trim' && (
            <label className="field"><span className="field-label">Modo</span>
              <select value={item.mode} onChange={(e) => setField('mode', (it) => { if (it.type === 'trim') it.mode = e.target.value as 'simultaneous'; })}>
                <option value="simultaneous">Cada caminho</option><option value="individual">Em sequência</option>
              </select>
            </label>
          )}
          {item.type === 'polystar' && (
            <label className="field checkbox"><input type="checkbox" checked={item.star} onChange={(e) => setField('star', (it) => { if (it.type === 'polystar') it.star = e.target.checked; })} /><span>Estrela (desmarque para polígono)</span></label>
          )}
          {item.type === 'stroke' && (
            <label className="field" title="Tracejado: comprimentos de traço e espaço separados por vírgula (vazio = linha contínua)">
              <span className="field-label">Tracejado</span>
              <input defaultValue={item.dash.join(', ')} key={item.dash.join(',')} onBlur={(e) => setField('dash', (it) => { if (it.type === 'stroke') it.dash = e.target.value.split(/[ ,]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0); })} />
            </label>
          )}
          {(FIELDS[item.type] ?? []).map(([key, label, o]) => (
            <div key={key} className="anim-field">
              <NumberField label={label} value={Number(valueAt(layer, `${base}.${key}`, localT))} step={o?.step ?? 1} min={o?.min} max={o?.max} suffix={o?.suffix}
                precision={o?.step && o.step < 1 ? 3 : 1} tooltip={o?.tip ?? `${label} (animável)`} onBegin={begin} onEnd={end} testId={`vec-${item.name}-${key}`}
                onChange={(v) => change(`${layer.id}:${base}.${key}`, onLayer(layer.id, (l) => setAnimatedValue(l, `${base}.${key}`, v, localT, fps)))} />
              <KfButton layer={layer} path={`${base}.${key}`} localT={localT} />
            </div>
          ))}
          {item.type === 'path' && <PathEditButton layer={layer} chain={[...groupPath, item.name]} item={item} />}
          {(item.type === 'rect' || item.type === 'ellipse' || item.type === 'polystar') && (
            <button className="small" data-testid={`bake-${item.name}`} title="Transforma a forma num caminho bezier editável (pontos e alças no canvas). As animações de tamanho/cantos deixam de valer."
              onClick={() => {
                useEditor.getState().commit(onLayer(layer.id, (l) => {
                  const list = listAt(l, groupPath);
                  const i = list?.findIndex((x) => x.name === item.name) ?? -1;
                  if (!list || i < 0) return;
                  const baked = bakeToPath(list[i]);
                  if (baked) list[i] = baked;
                  // keyframes of the old primitive fields no longer apply
                  for (const key of Object.keys(l.keyframes)) if (key.startsWith(`${base}.`)) delete l.keyframes[key];
                }));
                useEditor.getState().setPathEdit({ layerId: layer.id, item: [...groupPath, item.name] });
              }}>
              Converter em caminho
            </button>
          )}
          {item.type === 'group' && <ItemList layer={layer} items={item.items} groupPath={[...groupPath, item.name]} localT={localT} />}
        </div>
      )}
    </div>
  );
}

function ItemList({ layer, items, groupPath, localT }: { layer: Layer; items: VectorItem[]; groupPath: string[]; localT: number }) {
  const [kind, setKind] = useState('ellipse');
  const root = layer.type === 'vector' ? layer.props.items : [];
  return (
    <div className="vector-list">
      {items.map((it, i) => (
        <ItemCard key={it.name} layer={layer} item={it} groupPath={groupPath} localT={localT} index={i} count={items.length} />
      ))}
      <div className="row vector-add">
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de item">
          <optgroup label="Forma">{['rect', 'ellipse', 'polystar', 'group'].map((k) => <option key={k} value={k}>{ITEM_LABEL[k as VectorItem['type']]}</option>)}</optgroup>
          <optgroup label="Pintura">{['fill', 'stroke'].map((k) => <option key={k} value={k}>{ITEM_LABEL[k as VectorItem['type']]}</option>)}</optgroup>
          <optgroup label="Operador">{['trim', 'repeater', 'roundCorners', 'puckerBloat', 'twist', 'zigZag', 'wiggle'].map((k) => <option key={k} value={k}>{ITEM_LABEL[k as VectorItem['type']]}</option>)}</optgroup>
        </select>
        <button className="small" data-testid={`vector-add-${groupPath.join('-') || 'root'}`}
          onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => { const list = listAt(l, groupPath); if (list) list.push(NEW_ITEM[kind](uniqueName(root, kind))); }))}>
          + Adicionar
        </button>
      </div>
    </div>
  );
}

function PathEditButton({ layer, chain, item }: { layer: Layer; chain: string[]; item: Extract<VectorItem, { type: 'path' }> }) {
  const pathEdit = useEditor((s) => s.pathEdit);
  const on = !!pathEdit && pathEdit.layerId === layer.id && pathEdit.item.join('/') === chain.join('/');
  const vertices = item.paths.reduce((n, p) => n + p.vertices.length, 0);
  return (
    <>
      <p className="muted small-text">{item.paths.length} caminho(s) · {vertices} pontos{item.keys?.length ? ` · morph com ${item.keys.length} formas (edite com o playhead sobre uma delas)` : ''}</p>
      <button className={`small ${on ? 'tool-on' : ''}`} data-testid={`edit-path-${item.name}`}
        title="Mostra pontos e alças no canvas. Arraste para editar · Alt+clique alterna canto/suave · Alt+arrastar quebra a alça · Delete remove o ponto · Esc sai"
        onClick={() => useEditor.getState().setPathEdit(on ? null : { layerId: layer.id, item: chain })}>
        {on ? 'Concluir edição' : 'Editar no canvas'}
      </button>
    </>
  );
}

export function VectorSection({ layer, localT }: { layer: Layer; localT: number }) {
  if (layer.type !== 'vector') return null;
  return (
    <Section title="Conteúdo (vetor)">
      <p className="muted small-text">Como no After Effects: itens são processados de cima para baixo. Operadores mudam as formas acima deles; pinturas pintam as formas acima (a de baixo fica por cima); o repetidor copia tudo acima.</p>
      <ItemList layer={layer} items={layer.props.items} groupPath={[]} localT={localT} />
    </Section>
  );
}
