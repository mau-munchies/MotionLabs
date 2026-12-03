import { useRef } from 'react';
import { PanelBoundary } from './ui';
import { useSlidingPill } from './ui/Tabs';
import type { IconName } from './Icon';
import { IconButton } from './ui/IconButton';
import { useAutoFold, useEffectiveFold, useLeftFold } from './leftFold';
import { ScenesPanel } from './ScenesPanel';
import { LayersPanel } from './LayersPanel';
import { AssetsPanel } from './AssetsPanel';
import { LibraryPanel } from './LibraryPanel';
import { ReviewPanel } from './ReviewPanel';
import { AgentTab, AgentTabBadge } from './AgentTab';

export type LeftTab = 'structure' | 'library' | 'review' | 'agent';

const TABS: readonly (readonly [LeftTab, string, IconName])[] = [
  ['structure', 'Estrutura', 'layers'],
  ['library', 'Biblioteca', 'film'],
  ['review', 'Revisão', 'check'],
  ['agent', 'Agente', 'comment'],
];

/**
 * The left column: a 44 px head with the four tabs and the fold button, and the body of the chosen tab. Folded (Ctrl+\, the
 * button, or a window too narrow for the stage — see leftFold.ts) the head and the bodies are `hidden` and a 44 px rail shows
 * one button per tab: a click opens the column on that tab.
 */
export function LeftColumn({ tab, onTab }: { tab: LeftTab; onTab: (t: LeftTab) => void }) {
  const folded = useEffectiveFold();
  const setFolded = useLeftFold((s) => s.setFolded);
  const auto = useAutoFold();
  const tabs = useRef<HTMLDivElement>(null);
  useSlidingPill(tabs, tab);
  // while the narrow window folds the column by itself the user's own choice is left alone: nothing is stored then
  const open = () => { if (!auto) setFolded(false); };
  return (
    <aside className="left" aria-label="Cenas, camadas e arquivos">
      <div className="panel-head" hidden={folded}>
        <div ref={tabs} className="ui-tabs left-tabs" role="tablist" aria-label="Painel esquerdo">
          <span className="seg-pill" aria-hidden="true" />
          {TABS.map(([value, label]) => (
            <button key={value} role="tab" aria-selected={tab === value} data-testid={`left-tab-${value}`} onClick={() => onTab(value)}>{label}{value === 'agent' && <AgentTabBadge />}</button>
          ))}
        </div>
        <IconButton icon="panelLeft" aria-label="Recolher painel" shortcutId="fold-left" className="fold-btn" data-testid="fold-left" onClick={() => setFolded(true)} />
      </div>
      <div className="left-body" hidden={folded}>
        <div hidden={tab !== 'structure'}>
          <PanelBoundary name="Cenas"><ScenesPanel /></PanelBoundary>
          <PanelBoundary name="Camadas"><LayersPanel /></PanelBoundary>
          <PanelBoundary name="Recursos"><AssetsPanel /></PanelBoundary>
        </div>
        {tab === 'library' && <PanelBoundary name="Biblioteca"><LibraryPanel /></PanelBoundary>}
        {tab === 'review' && <PanelBoundary name="Revisão"><ReviewPanel /></PanelBoundary>}
        {tab === 'agent' && <PanelBoundary name="Agente"><AgentTab /></PanelBoundary>}
      </div>
      <div className="left-rail" hidden={!folded}>
        <IconButton icon="panelLeft" aria-label="Abrir painel" shortcutId="fold-left" data-testid="unfold-left" onClick={open} />
        <span className="rail-sep" aria-hidden="true" />
        {TABS.map(([value, label, icon]) => (
          <IconButton key={value} icon={icon} aria-label={label} on={tab === value} data-testid={`left-tab-${value}-rail`} onClick={() => { onTab(value); open(); }} />
        ))}
      </div>
    </aside>
  );
}
