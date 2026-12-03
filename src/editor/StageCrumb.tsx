import { useEditor } from '../state/store';
import { sceneIndexAt } from '../model/project';
import { Icon } from './Icon';
import { useViewport } from './viewportStore';

/**
 * The crumb floating at the top left of the stage card: where you are (the open composition and the way back — the edits go
 * back as one undo step), the scene, and the frame's size and rate (dropped when the stage is narrow: CRUMB_META_MIN, in the CSS).
 */
export function StageCrumb() {
  const stack = useEditor((s) => s.compStack);
  const sceneName = useEditor((s) => s.project.scenes[sceneIndexAt(s.project, s.time)]?.name ?? '');
  const { width, height, fps } = useEditor((s) => s.project.settings);
  const rulers = useViewport((s) => s.rulers);
  const names = stack.length ? [stack[0].parent.name, ...stack.map((f) => f.parent.comps.find((c) => c.id === f.compId)?.name ?? f.compId)] : [];
  return (
    <div className="crumb glass" data-testid="stage-crumb" data-rulers={rulers}>
      {names.length > 0 && (
        <span className="comp-crumb" role="navigation" aria-label="Composição aberta" data-testid="comp-breadcrumb">
          <button className="back" data-testid="exit-comp" aria-label="Voltar" onClick={() => useEditor.getState().exitComp()} title="Volta para fora e aplica as edições (um passo de desfazer)">
            <Icon name="chevron" size={13} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <span className="comp-names">{names.map((n, i) => <span key={i} className={i === names.length - 1 ? 'current' : ''}>{i ? ' › ' : ''}{n.replace(/^.* › /, '')}</span>)}</span>
          <span className="crumb-sep" aria-hidden="true">/</span>
        </span>
      )}
      <b className="crumb-scene">{sceneName}</b>
      <span className="crumb-meta">{width} × {height} · {fps} fps</span>
    </div>
  );
}
