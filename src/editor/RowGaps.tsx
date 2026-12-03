import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';
import type { Layer, Scene } from '../model/schema';
import { formatSpan } from '../model/timeRange';
import { useEditor } from '../state/store';
import { addDraftWithText, useRequests } from './agentRequests';
import { findRowGaps, gapContext, gapRequestFields, type RowGap } from './timelineMath';
import { Button } from './ui/Button';
import { Popover } from './ui/Popover';
import { toast } from './ui/Toast';

const MIN_PX = 12; // a stretch narrower than this is not worth a button
/** the one gap whose popover is open (a click on another "+" is swallowed before the popover's outside-click dismissal sees it) */
const useActiveGap = create<{ key: string | null; set: (key: string | null) => void }>((set) => ({ key: null, set: (key) => set({ key }) }));

const QUICK = ['Um título por cima', 'Uma legenda', 'Um visual atrás', 'Uma transição'];

/**
 * The empty stretches of a layer's row, each a dashed button with a "+" (visible on hover) that opens "O que entra aqui?" and
 * keeps the answer as a "gap" request. Film time t sits at `pad + t * pps` inside the track (primitives, so `memo` holds).
 */
export const RowGaps = memo(function RowGaps({ scene, layer, pad, pps }: { scene: Scene; layer: Layer; pad: number; pps: number }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const gaps = useMemo(() => (layer.type === 'camera' || !layer.visible ? [] : findRowGaps(scene, layer.id, fps)), [scene, layer.id, layer.type, layer.visible, fps]);
  return (
    <>
      {gaps.filter((g) => (g.to - g.from) * pps >= MIN_PX).map((g) => (
        <GapButton key={g.side} scene={scene} rowLayerId={layer.id} gap={g} left={pad + (scene.start + g.from) * pps} width={(g.to - g.from) * pps} />
      ))}
    </>
  );
});

function GapButton({ scene, rowLayerId, gap, left, width }: { scene: Scene; rowLayerId: string; gap: RowGap; left: number; width: number }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const key = `${scene.id}:${rowLayerId}:${gap.side}`;
  const open = useActiveGap((s) => s.key === key);
  useEffect(() => () => { if (useActiveGap.getState().key === key) useActiveGap.getState().set(null); }, [key]); // the stretch went away: do not leave it "open"
  const span = formatSpan(scene.start + gap.from, scene.start + gap.to);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="tl-gap"
        style={{ left, width }}
        data-testid={`gap-${gap.side}-${rowLayerId}`}
        aria-label={`O que entra aqui? ${span}`}
        aria-expanded={open}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => useActiveGap.getState().set(open ? null : key)}
      >
        <span className="plus" aria-hidden>+</span>
      </button>
      {open && <GapPopover anchor={anchor} scene={scene} rowLayerId={rowLayerId} gap={gap} onClose={() => { if (useActiveGap.getState().key === key) useActiveGap.getState().set(null); }} />}
    </>
  );
}

function GapPopover({ anchor, scene, rowLayerId, gap, onClose }: { anchor: RefObject<HTMLButtonElement | null>; scene: Scene; rowLayerId: string; gap: RowGap; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const project = useEditor((s) => s.project);
  const sceneIndex = project.scenes.findIndex((sc) => sc.id === scene.id);
  const context = useMemo(() => (sceneIndex < 0 ? '' : gapContext(project, sceneIndex, gap, rowLayerId)), [project, sceneIndex, gap, rowLayerId]);
  const send = () => {
    const value = text.trim();
    if (!value || sceneIndex < 0) return;
    if (!addDraftWithText('gap', gapRequestFields(project, sceneIndex, gap, rowLayerId), value)) return;
    onClose();
    toast('Pedido adicionado · envie em Pedidos', 'ok', { label: 'Abrir pedidos', run: () => useRequests.getState().setPanelOpen(true) });
  };
  return (
    <Popover anchor={anchor} label="O que entra aqui?" onClose={onClose}>
      <div className="gap-pop">
        <h4>O que entra aqui?</h4>
        <p data-testid="gap-context">{context}</p>
        <div className="qs">
          {QUICK.map((q) => (
            <button key={q} type="button" className="q" onClick={() => { setText(q); input.current?.focus(); }}>{q}</button>
          ))}
        </div>
        <div className="inp">
          <input
            ref={input}
            value={text}
            placeholder="Ou escreva o pedido…"
            aria-label="Pedido para o vão"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          />
          <Button size="sm" variant="primary" data-testid="gap-send" disabled={!text.trim()} onClick={send}>Pedir</Button>
        </div>
      </div>
    </Popover>
  );
}
