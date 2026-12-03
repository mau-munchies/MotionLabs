import { overlays } from './ui/overlay';
import { PanelBoundary } from './ui';
import { useEffect, useState } from 'react';
import { useEditor } from '../state/store';
import { assets } from '../render/assets';
import { importFiles, saveProject } from './actions';
import { StageToolbar } from './StageToolbar';
import { TopBar } from './TopBar';
import { ScenesPanel } from './ScenesPanel';
import { LayersPanel } from './LayersPanel';
import { AssetsPanel } from './AssetsPanel';
import { Preview } from './Preview';
import { PlaybackBar } from './PlaybackBar';
import { Timeline } from './Timeline';
import { PropertiesPanel } from './PropertiesPanel';
import { sceneIndexAt } from '../model/project';
import { Icon } from './Icon';
import { matchShortcut } from './shortcuts';
import { activeOverrides } from './shortcutPrefs';
import { SurfacesHost } from './SurfacesHost';
import { useSoundtrack } from './soundtrack';
import { usePlaybackClock } from './playbackClock';
import { runShortcutAction } from './shortcutActions';
import { isGestureRecording } from './GestureRecorder';
import { LibraryPanel } from './LibraryPanel';
import { ReviewPanel } from './ReviewPanel';
import { AgentTab, AgentTabBadge } from './AgentTab';

function isTyping(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function App() {
  const project = useEditor((s) => s.project);
  const workDir = useEditor((s) => s.workDir);
  const dirty = useEditor((s) => s.dirty);
  const [dragOver, setDragOver] = useState(false);
  const [panel, setPanel] = useState('canvas');
  const [leftTab, setLeftTab] = useState<'structure' | 'library' | 'review' | 'agent'>('structure');
  const scene = useEditor((s) => s.project.scenes[sceneIndexAt(s.project, s.time)]);

  // soundtrack (project.audio) follows the playhead
  useSoundtrack();

  // keep the asset registry in sync with the project
  useEffect(() => {
    void assets.sync(project, workDir);
  }, [project.assets, workDir]);

  useEffect(() => {
    document.title = project.name ? `${dirty ? '• ' : ''}${project.name} — Motionlabs Studio` : 'Motionlabs Studio';
  }, [dirty, project.name]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // playback clock (direction + speed from J/K/L; see playbackClock.ts)
  usePlaybackClock();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      // dialogs block the editor's shortcuts, except the graph editor: undo/redo/save must work while editing curves
      const dialog = overlays.at(-1);
      if (dialog) {
        if (!dialog.querySelector('[data-testid="graph-editor"]') || !mod) return;
        const k = e.key.toLowerCase();
        if (k === 's') {
          e.preventDefault();
          void saveProject(e.shiftKey);
        } else if (k === 'z' || k === 'y') {
          e.preventDefault();
          if (k === 'y' || e.shiftKey) s.redo();
          else s.undo();
        }
        return;
      }
      // "Gravar movimento" owns the keyboard while a take is on: Esc cancels it (GestureRecorder), nothing else edits mid-take
      if (isGestureRecording()) return;
      // every shortcut comes from shortcuts.ts (the "?" panel lists the same table); what each one does, from shortcutActions.ts
      const sc = matchShortcut(e, { typing: isTyping(e), overrides: activeOverrides() });
      if (!sc) return;
      if (sc.id === 'play' && (e.target as HTMLElement | null)?.closest('button, a')) return;
      if (sc.id.startsWith('view-')) return; // the stage view keys live in Preview.tsx (zoom only over the stage)
      if (runShortcutAction(sc.id)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="app"
      data-panel={panel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) void importFiles(files);
      }}
    >
      <TopBar />
      <nav className="mobile-panels" aria-label="Painéis do editor">
        {[['layers', 'Camadas'], ['canvas', 'Canvas'], ['properties', 'Propriedades']].map(([value, label]) => <button key={value} aria-pressed={panel === value} onClick={() => setPanel(value)}>{label}</button>)}
      </nav>
      <div className="main">
        <aside className="left" aria-label="Cenas, camadas e arquivos">
          <div className="panel-title"><Icon name={leftTab === 'structure' ? 'layers' : leftTab === 'library' ? 'film' : leftTab === 'review' ? 'check' : 'comment'} size={16} /><span>{leftTab === 'structure' ? 'Estrutura' : leftTab === 'library' ? 'Biblioteca' : leftTab === 'review' ? 'Revisão' : 'Agente'}</span>{leftTab === 'structure' && <span className="count-badge">{scene.layers.length}</span>}</div>
          <div className="ui-tabs left-tabs" role="tablist" aria-label="Painel esquerdo">
            {([['structure', 'Estrutura'], ['library', 'Biblioteca'], ['review', 'Revisão'], ['agent', 'Agente']] as const).map(([value, label]) => (
              <button key={value} role="tab" aria-selected={leftTab === value} data-testid={`left-tab-${value}`} onClick={() => setLeftTab(value)}>{label}{value === 'agent' && <AgentTabBadge />}</button>
            ))}
          </div>
          <div hidden={leftTab !== 'structure'}>
            <PanelBoundary name="Cenas"><ScenesPanel /></PanelBoundary>
            <PanelBoundary name="Camadas"><LayersPanel /></PanelBoundary>
            <PanelBoundary name="Recursos"><AssetsPanel /></PanelBoundary>
          </div>
          {leftTab === 'library' && <PanelBoundary name="Biblioteca"><LibraryPanel /></PanelBoundary>}
          {leftTab === 'review' && <PanelBoundary name="Revisão"><ReviewPanel /></PanelBoundary>}
          {leftTab === 'agent' && <PanelBoundary name="Agente"><AgentTab /></PanelBoundary>}
        </aside>
        <section className="center" aria-label="Canvas e reprodução">
          <StageToolbar />
          <CompBreadcrumb />
          <div className="canvas-heading"><span><Icon name="film" size={15} />{scene.name}</span><span>{project.settings.width} × {project.settings.height}<i />{project.settings.fps} fps</span></div>
          <PanelBoundary name="Prévia"><Preview /></PanelBoundary>
          <PlaybackBar />
        </section>
        <aside className="right" aria-label="Propriedades da seleção">
          <div className="panel-title"><Icon name="settings" size={16} /><span>Inspector</span><span className="panel-caption">Design & motion</span></div>
          <PanelBoundary name="Propriedades"><PropertiesPanel /></PanelBoundary>
        </aside>
      </div>
      <PanelBoundary name="Linha do tempo"><Timeline /></PanelBoundary>
      {dragOver && <div className="drop-overlay">Solte para importar (PNG, JPG, WebP, SVG, fontes)</div>}
      <SurfacesHost />
    </div>
  );
}

/** Shown while a composition is open: where you are, and the way back (the edits go back as one undo step). */
function CompBreadcrumb() {
  const stack = useEditor((s) => s.compStack);
  if (!stack.length) return null;
  const names = [stack[0].parent.name, ...stack.map((f) => f.parent.comps.find((c) => c.id === f.compId)?.name ?? f.compId)];
  return (
    <div className="comp-breadcrumb" role="navigation" aria-label="Composição aberta" data-testid="comp-breadcrumb">
      <button className="small" data-testid="exit-comp" onClick={() => useEditor.getState().exitComp()} title="Volta para fora e aplica as edições (um passo de desfazer)">← Voltar</button>
      <span>{names.map((n, i) => <span key={i} className={i === names.length - 1 ? 'current' : ''}>{i ? ' › ' : ''}{n.replace(/^.* › /, '')}</span>)}</span>
    </div>
  );
}
