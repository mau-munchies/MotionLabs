import { useState } from 'react';
import { cloneScene, newScene, sceneIndexAt } from '../model/project';
import { useEditor } from '../state/store';
import { Section } from './ui';
import { Icon } from './Icon';

export function ScenesPanel() {
  const scenes = useEditor((s) => s.project.scenes);
  const time = useEditor((s) => s.time);
  const project = useEditor((s) => s.project);
  const commit = useEditor((s) => s.commit);
  const setTime = useEditor((s) => s.setTime);
  const [editing, setEditing] = useState<string | null>(null);
  const current = sceneIndexAt(project, time);

  const move = (i: number, d: number) =>
    commit((p) => {
      const j = i + d;
      if (j < 0 || j >= p.scenes.length) return;
      [p.scenes[i], p.scenes[j]] = [p.scenes[j], p.scenes[i]];
    });

  return (
    <Section
      title="Cenas"
      right={
        <button
          className="small"
          title="Adicionar uma cena de 3s no fim"
          onClick={() => {
            commit((p) => void p.scenes.push(newScene(`Cena ${p.scenes.length + 1}`, 3)));
            const s = useEditor.getState();
            const last = s.project.scenes[s.project.scenes.length - 1];
            setTime(last.start);
          }}
        >
          + Cena
        </button>
      }
    >
      <ul className="list">
        {scenes.map((sc, i) => (
          <li
            key={sc.id}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.currentTarget === e.target && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                e.stopPropagation();
                setTime(sc.start);
              }
            }}
            className={i === current ? 'active' : ''}
            onClick={() => setTime(sc.start)}
            onDoubleClick={() => setEditing(sc.id)}
            title="Clique para ir até a cena · duplo clique para renomear"
          >
            <span className="scene-index">{String(i + 1).padStart(2, '0')}</span>
            {editing === sc.id ? (
              <input
                autoFocus
                defaultValue={sc.name}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== sc.name) commit((p) => void (p.scenes[i].name = v));
                  setEditing(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <span className="grow">{sc.name}</span>
            )}
            <span className="muted small-text">{sc.duration.toFixed(1)}s</span>
            <span className="row-actions" onClick={(e) => e.stopPropagation()}>
              <button className="icon" title="Mover para cima" onClick={() => move(i, -1)} disabled={i === 0}><Icon name="up" size={13} /></button>
              <button className="icon" title="Mover para baixo" onClick={() => move(i, 1)} disabled={i === scenes.length - 1}><Icon name="moveDown" size={13} /></button>
              <button className="icon" title="Renomear" onClick={() => setEditing(sc.id)}><Icon name="edit" size={13} /></button>
              <button className="icon" title="Duplicar cena" onClick={() => commit((p) => void p.scenes.splice(i + 1, 0, cloneScene(p.scenes[i])))}><Icon name="copy" size={13} /></button>
              <button
                className="icon"
                title={scenes.length === 1 ? 'O projeto precisa de pelo menos uma cena' : 'Excluir cena'}
                disabled={scenes.length === 1}
                onClick={() => commit((p) => void p.scenes.splice(i, 1))}
              >
                <Icon name="trash" size={13} />
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
