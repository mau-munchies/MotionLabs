import { useEffect, useState } from 'react';
import { sceneIndexAt } from '../model/project';
import type { Layer } from '../model/schema';
import { assets } from '../render/assets';
import { layerErrors, onLayerErrors } from '../render/renderFrame';
import { useEditor } from '../state/store';
import { addLayer, duplicateSelection } from './actions';
import { EmptyState, Section } from './ui';
import { Icon, type IconName } from './Icon';
import { ContextMenu } from './ui/Menu';
import { layerMenuItems, restoreFocus, selectForMenu } from './layerMenu';

export const LAYER_ICON: Record<Layer['type'], IconName> = { text: 'text', shape: 'rect', image: 'image', cursor: 'cursor', null: 'diamond', vector: 'circle', comp: 'film', procedural: 'sparkle', component: 'layers', camera: 'camera', video: 'play', html: 'layers', model: 'cube' };
/** the type of a layer as the Studio says it (Inspector identity, timeline rows) */
export const LAYER_KIND: Record<Layer['type'], string> = { text: 'Texto', shape: 'Forma', image: 'Imagem', cursor: 'Cursor', null: 'Null · controle', vector: 'Vetor', comp: 'Composição', procedural: 'Procedural', component: 'Componente', camera: 'Câmera', video: 'Vídeo', html: 'HTML', model: 'Modelo 3D' };

export function LayersPanel() {
  // drawing errors live outside the store: re-render when they change
  const [, bump] = useState(0);
  useEffect(() => onLayerErrors(() => bump((n) => n + 1)), []);
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selected = useEditor((s) => s.selectedLayerIds);
  const commit = useEditor((s) => s.commit);
  const selectLayers = useEditor((s) => s.selectLayers);
  const [editing, setEditing] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; row: HTMLElement | null } | null>(null);
  const si = sceneIndexAt(project, time);
  const scene = project.scenes[si];
  // panel shows the top-most layer first
  const rows = [...scene.layers].reverse();

  const update = (id: string, fn: (l: Layer) => void) =>
    commit((p) => {
      const l = p.scenes[si].layers.find((x) => x.id === id);
      if (l) fn(l);
    });

  const moveTo = (id: string, targetId: string) =>
    commit((p) => {
      const layers = p.scenes[si].layers;
      const from = layers.findIndex((l) => l.id === id);
      const to = layers.findIndex((l) => l.id === targetId);
      if (from < 0 || to < 0 || from === to) return;
      const [l] = layers.splice(from, 1);
      layers.splice(to, 0, l);
    });

  const shift = (id: string, d: number) =>
    commit((p) => {
      const layers = p.scenes[si].layers;
      const i = layers.findIndex((l) => l.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= layers.length) return;
      [layers[i], layers[j]] = [layers[j], layers[i]];
    });

  return (
    <Section title="Camadas" right={<span className="count-badge">{rows.length}</span>}>
      {rows.length === 0 && <EmptyState icon="layers" title="Nenhuma camada" help="Escolha uma ferramenta ou arraste um arquivo para o palco." action={<button className="small" onClick={() => addLayer('text')}><Icon name="plus" size={14} />Texto</button>} />}
      <ul className="list layers" data-testid="layers">
        {rows.map((l) => {
          const missing = l.type === 'image' && assets.isMissing(l.props.assetId);
          return (
            <li
              key={l.id}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.currentTarget === e.target && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  e.stopPropagation();
                  selectLayers([l.id]);
                }
              }}
              draggable={editing !== l.id}
              onDragStart={(e) => {
                setDragId(l.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', l.id);
              }}
              onDragOver={(e) => {
                if (dragId) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragId) moveTo(dragId, l.id);
                setDragId(null);
              }}
              className={`${selected.includes(l.id) ? 'active' : ''} ${l.visible ? '' : 'hidden-layer'}`}
              onContextMenu={(e) => {
                e.preventDefault();
                selectForMenu(l.id);
                setMenu({ x: e.clientX, y: e.clientY, id: l.id, row: e.currentTarget });
              }}
              onClick={(e) => {
                if (e.shiftKey || e.ctrlKey || e.metaKey)
                  selectLayers(selected.includes(l.id) ? selected.filter((x) => x !== l.id) : [...selected, l.id]);
                else selectLayers([l.id]);
              }}
              // double-click opens a composition (like After Effects); other layers get renamed
              onDoubleClick={() => (l.type === 'comp' ? useEditor.getState().enterComp(l.props.compId) : setEditing(l.id))}
              title="Arraste para reordenar · duplo clique para renomear · Shift/Ctrl+clique para seleção múltipla"
            >
              <span className="type-icon"><Icon name={LAYER_ICON[l.type]} size={15} /></span>
              {editing === l.id ? (
                <input
                  autoFocus
                  defaultValue={l.name}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== l.name) update(l.id, (x) => void (x.name = v));
                    setEditing(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                />
              ) : (
                <span className="grow ellipsis">
                  {l.name}
                  {missing && <span className="badge-missing"> ausente</span>}
                  {layerErrors.has(l.id) && (
                    <span className="badge-missing" data-testid={`layer-error-${l.id}`} title={`Esta camada não pôde ser desenhada: ${layerErrors.get(l.id)}`}><Icon name="alert" size={12} /> erro</span>
                  )}
                </span>
              )}
              <span className="row-actions" onClick={(e) => e.stopPropagation()}>
                <button className="icon" title="Trazer para frente" onClick={() => shift(l.id, 1)}><Icon name="up" size={13} /></button>
                <button className="icon" title="Enviar para trás" onClick={() => shift(l.id, -1)}><Icon name="moveDown" size={13} /></button>
                <button className="icon" title={l.visible ? 'Ocultar' : 'Mostrar'} onClick={() => update(l.id, (x) => void (x.visible = !x.visible))}>
                  <Icon name="eye" size={13} style={{ opacity: l.visible ? 1 : 0.35 }} />
                </button>
                <button
                  className={`icon ${l.locked ? 'on' : ''}`}
                  title={l.locked ? 'Destravar (permite selecionar no preview)' : 'Travar (impede selecionar e mover no preview)'}
                  onClick={() => update(l.id, (x) => void (x.locked = !x.locked))}
                >
                  <Icon name={l.locked ? 'lock' : 'unlock'} size={13} />
                </button>
                <button
                  className="icon"
                  title="Duplicar"
                  onClick={() => {
                    selectLayers([l.id]);
                    duplicateSelection();
                  }}
                >
                  <Icon name="copy" size={13} />
                </button>
                <button
                  className="icon"
                  title="Excluir"
                  onClick={() => commit((p) => void (p.scenes[si].layers = p.scenes[si].layers.filter((x) => x.id !== l.id)))}
                >
                  <Icon name="trash" size={13} />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {menu && (
        <ContextMenu at={menu} label="Menu da camada" items={layerMenuItems(menu.id)} onClose={() => { const row = menu.row; setMenu(null); restoreFocus(row); }} />
      )}
    </Section>
  );
}
