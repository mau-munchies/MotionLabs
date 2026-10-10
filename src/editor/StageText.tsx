/**
 * In-place text editing on the stage (double click a text layer). A transparent textarea sits exactly over the layer —
 * placed by the layer's own matrix (position, rotation, scale, zoom) and set in its font, size, spacing and alignment —
 * and writes to the project live, so the canvas underneath shows the real result while the textarea only adds the
 * caret and the selection. The whole edit is one undo step; Esc puts everything back.
 * Enter = new line · Ctrl/Cmd+Enter or a click outside = confirm · Esc = cancel.
 */
import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { findLayer } from '../model/project';
import type { Layer } from '../model/schema';
import type { Mat } from '../render/geometry';
import { useEditor } from '../state/store';

type TextLayer = Extract<Layer, { type: 'text' }>;

export function StageTextEditor({ layer, matrix, box, k, finishRef, onClose }: {
  layer: TextLayer;
  /** local -> world matrix of the layer and its content box in local space */
  matrix: Mat;
  box: { x: number; y: number; w: number; h: number };
  k: number;
  finishRef: MutableRefObject<((ok: boolean) => void) | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const origin = useRef({ content: layer.props.content, dirty: useEditor.getState().dirty });
  const id = layer.id;

  const finish = (ok: boolean) => {
    if (done.current) return;
    done.current = true;
    const s = useEditor.getState();
    if (ok) s.endGesture();
    else if (s.gesture) useEditor.setState({ project: s.gesture, gesture: null, dirty: origin.current.dirty });
    onClose();
  };
  finishRef.current = finish;

  useEffect(() => {
    useEditor.getState().beginGesture();
    const el = ref.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
    return () => finish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // fit the textarea to its text (no wrapping: the layer's own line breaks are the only ones)
  const p = layer.props;
  const [lx, setLx] = useState(box.x); // left edge in the layer's own space (moves with the alignment as the text grows)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.width = '1px';
    el.style.height = '1px';
    const w = Math.max(box.w, el.scrollWidth + 2);
    const h = Math.max(box.h, el.scrollHeight);
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    setLx(p.align === 'left' ? box.x : p.align === 'center' ? box.x + box.w / 2 - w / 2 : box.x + box.w - w);
  }, [p.content, p.fontSize, p.fontFamily, p.fontWeight, p.lineHeight, p.letterSpacing, p.align, box.x, box.y, box.w, box.h]);

  const [a, b, c, d, e, f] = matrix;
  return (
    <textarea
      ref={ref}
      className="stage-text-edit"
      data-testid="stage-text-edit"
      aria-label={`Editar o texto de ${layer.name}`}
      wrap="off"
      spellCheck={false}
      value={p.content}
      onChange={(ev) => {
        const v = ev.target.value;
        useEditor.getState().live((proj) => {
          const hit = findLayer(proj, id);
          if (!hit || hit.layer.type !== 'text') return;
          hit.layer.props.content = v;
          if (hit.layer.props.spans && hit.layer.props.spans.map((s) => s.text).join('') !== v) hit.layer.props.spans = null;
        });
      }}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
        else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); finish(true); }
      }}
      onBlur={() => finish(true)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
      style={{
        // the layer's matrix (zoom included), then the box offset in the layer's own units
        transform: `matrix(${a * k}, ${b * k}, ${c * k}, ${d * k}, ${e * k}, ${f * k}) translate(${lx}px, ${box.y}px)`,
        width: box.w,
        height: box.h,
        fontFamily: p.fontFamily,
        fontSize: p.fontSize,
        fontWeight: p.fontWeight,
        lineHeight: p.lineHeight,
        letterSpacing: p.letterSpacing,
        textAlign: p.align,
      }}
    />
  );
}
