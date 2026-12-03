import { useLayoutEffect, useRef, useState } from 'react';
import { useEditor } from '../state/store';
import { sceneIndexAt } from '../model/project';
import { Icon } from './Icon';

/**
 * The crumb floating at the top left of the stage card: where you are (the open composition and the way back — the edits go
 * back as one undo step), the scene, and the frame's size and rate (dropped when the stage is narrow: CRUMB_META_MIN, in the CSS).
 * The size and rate also give way before the names get an ellipsis: when the whole crumb is wider than its cell of the stage's
 * top row (a wide dock, the rulers' margin), `data-meta="off"` hides it — measured on resize and when the names change.
 */
export function StageCrumb() {
  const stack = useEditor((s) => s.compStack);
  const sceneName = useEditor((s) => s.project.scenes[sceneIndexAt(s.project, s.time)]?.name ?? '');
  const { width, height, fps } = useEditor((s) => s.project.settings);
  const names = stack.length ? [stack[0].parent.name, ...stack.map((f) => f.parent.comps.find((c) => c.id === f.compId)?.name ?? f.compId)] : [];
  const ref = useRef<HTMLDivElement>(null);
  const [metaFits, setMetaFits] = useState(true);
  const content = `${names.join('/')}|${sceneName}|${width}|${height}|${fps}`;
  useLayoutEffect(() => {
    const crumb = ref.current, top = crumb?.parentElement;
    if (!crumb || !top) return;
    const measure = () => {
      // the crumb's cell: the first column of the top row (one row, or the crumb's row when crowded); not a grid on the phone
      const cell = parseFloat(getComputedStyle(top).gridTemplateColumns) - (parseFloat(getComputedStyle(crumb).marginLeft) || 0);
      if (!(cell > 0)) return setMetaFits(true);
      // its natural width with the meta in, read in this same frame (nothing is painted in between)
      const { maxWidth, width: w } = crumb.style;
      const off = crumb.dataset.meta;
      delete crumb.dataset.meta;
      crumb.style.maxWidth = 'none';
      crumb.style.width = 'max-content';
      const natural = crumb.offsetWidth;
      crumb.style.maxWidth = maxWidth;
      crumb.style.width = w;
      if (off) crumb.dataset.meta = off;
      setMetaFits(natural <= cell + 0.5);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(top);
    return () => ro.disconnect();
  }, [content]);
  return (
    <div ref={ref} className="crumb glass" data-testid="stage-crumb" data-meta={metaFits ? undefined : 'off'}>
      {names.length > 0 && (
        <span key={stack.at(-1)?.compId} className="comp-crumb" role="navigation" aria-label="Composição aberta" data-testid="comp-breadcrumb">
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
