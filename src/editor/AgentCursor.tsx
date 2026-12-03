import { useEffect, useRef, useState } from 'react';
import { resolveLayerId, useAgentActivity } from './agentActivity';
import { durMs } from './motion';
import { useEditor } from '../state/store';
import './agent.css';

/** where the cursor is and what it says */
interface Shown { id: string; x: number; y: number; name: string }

/**
 * O cursor do agente no palco: uma seta violeta com o nome da camada que ele está editando, que desliza até o centro
 * dela (--dur-glide, 900 ms; sem animação com `prefers-reduced-motion`). Quando o alvo some (o `end`, ou a camada que saiu do
 * tempo atual), o cursor fica onde estava por `durMs('leave')` com a classe `leaving` — que o apaga com `opacity` — e só então
 * é desmontado; com reduced motion (0 ms) some na hora. Sem alvo desde o começo, ou alvo que não existe no projeto: não
 * aparece. Só no Preview, nunca no render.
 */
export function AgentCursor({ k, cornersOf }: { k: number; cornersOf: (layerId: string) => [number, number][] | null }) {
  const cursor = useAgentActivity((s) => s.cursor);
  const project = useEditor((s) => s.project);
  const id = resolveLayerId(project, cursor);
  const corners = id ? cornersOf(id) : null;
  let live: Shown | null = null;
  if (id && corners && corners.length >= 4) {
    live = {
      id,
      x: (corners.reduce((s, [x]) => s + x, 0) / corners.length) * k,
      y: (corners.reduce((s, [, y]) => s + y, 0) / corners.length) * k,
      name: project.scenes.flatMap((s) => s.layers).find((l) => l.id === id)?.name ?? '',
    };
  }
  // the last place it was shown: what it fades from. The refs are set while rendering (idempotent); the timer below clears it.
  // durMs reads the page's styles, so it is asked once, on the render where the target goes — the fade lasts ~700 ms and
  // the playback re-renders this on every frame of it.
  const last = useRef<Shown | null>(null);
  const leave = useRef<number | null>(null);
  const [, redraw] = useState(0);
  const gone = live === null;
  if (live) { last.current = live; leave.current = null; }
  else if (last.current && leave.current === null) {
    leave.current = durMs('leave');
    if (!(leave.current > 0)) last.current = null;
  }
  const leaveMs = gone ? leave.current ?? 0 : 0;
  useEffect(() => {
    if (!gone || !last.current) return;
    const timer = setTimeout(() => { last.current = null; redraw((n) => n + 1); }, leaveMs);
    return () => clearTimeout(timer);
  }, [gone, leaveMs]);
  const shown = live ?? last.current;
  if (!shown) return null;
  return (
    <div className={live ? 'agent-cursor' : 'agent-cursor leaving'} data-testid="agent-cursor" data-layer={shown.id} style={{ transform: `translate(${shown.x}px, ${shown.y}px)` }} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18"><path d="M0.5 0.5 L0.5 14.5 L4.2 11.2 L6.9 17 L9.4 15.9 L6.8 10.3 L11.8 10.3 Z" /></svg>
      <span className="agent-cursor-label">Agente · {shown.name}</span>
    </div>
  );
}
