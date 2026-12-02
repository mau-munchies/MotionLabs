import { resolveLayerId, useAgentActivity } from './agentActivity';
import { useEditor } from '../state/store';
import './agent.css';

/**
 * O cursor do agente no palco: uma seta violeta com o nome da camada que ele está editando, que desliza até o centro
 * dela (900 ms; sem animação com `prefers-reduced-motion`). Sem alvo, alvo que não existe no projeto ou camada fora do
 * tempo atual (`cornersOf` → null): não aparece. Só no Preview, nunca no render.
 */
export function AgentCursor({ k, cornersOf }: { k: number; cornersOf: (layerId: string) => [number, number][] | null }) {
  const cursor = useAgentActivity((s) => s.cursor);
  const project = useEditor((s) => s.project);
  const id = resolveLayerId(project, cursor);
  if (!id) return null;
  const corners = cornersOf(id);
  if (!corners || corners.length < 4) return null;
  const cx = (corners.reduce((s, [x]) => s + x, 0) / corners.length) * k;
  const cy = (corners.reduce((s, [, y]) => s + y, 0) / corners.length) * k;
  const name = project.scenes.flatMap((s) => s.layers).find((l) => l.id === id)?.name ?? '';
  return (
    <div className="agent-cursor" data-testid="agent-cursor" data-layer={id} style={{ transform: `translate(${cx}px, ${cy}px)` }} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18"><path d="M0.5 0.5 L0.5 14.5 L4.2 11.2 L6.9 17 L9.4 15.9 L6.8 10.3 L11.8 10.3 Z" /></svg>
      <span className="agent-cursor-label">Agente · {name}</span>
    </div>
  );
}
