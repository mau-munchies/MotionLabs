import { overlays } from './ui/overlay';
import { PanelBoundary } from './ui';
import { useEffect, useState } from 'react';
import { useEditor } from '../state/store';
import { assets } from '../render/assets';
import { addLayer, copyKeyframes, deleteSelection, duplicateSelection, importFiles, pasteKeyframes, saveProject, splitAtPlayhead } from './actions';
import { StageToolbar } from './StageToolbar';
import { TopBar } from './TopBar';
import { ScenesPanel } from './ScenesPanel';
import { LayersPanel } from './LayersPanel';
import { AssetsPanel } from './AssetsPanel';
import { Preview } from './Preview';
import { PlaybackBar } from './PlaybackBar';
import { Timeline } from './Timeline';
import { PropertiesPanel } from './PropertiesPanel';
import { sceneIndexAt, totalDuration } from '../model/project';
import { Icon } from './Icon';
import { matchShortcut } from './shortcuts';
import { activeOverrides } from './shortcutPrefs';
import { askAboutLayer, useRequests } from './agentRequests';
import { toast } from './ui/Toast';
import { SHORTCUTS_EVENT } from './ShortcutsDialog';
import { PALETTE_EVENT } from './CommandPalette';
import { SurfacesHost } from './SurfacesHost';
import { useSoundtrack } from './soundtrack';
import { LibraryPanel } from './LibraryPanel';
import { ReviewPanel } from './ReviewPanel';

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
  const [leftTab, setLeftTab] = useState<'structure' | 'library' | 'review'>('structure');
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

  // playback clock: only advances the playhead; frames are always computed from the time value. It is anchored to
  // the moment playback started (performance.now), so a heavy scene drops frames instead of slowing the video down;
  // it re-anchors when someone else moves the playhead (scrub while playing, loop).
  useEffect(() => {
    let raf = 0;
    let anchor: { now: number; t: number } | null = null;
    let shown = -1;
    const tick = (now: number) => {
      const s = useEditor.getState();
      if (s.playing) {
        if (!anchor || Math.abs(s.time - shown) > 1e-9) anchor = { now, t: s.time };
        const end = totalDuration(s.project);
        let t = anchor.t + (now - anchor.now) / 1000;
        if (t >= end - 1 / s.project.settings.fps / 2) {
          if (s.loop) {
            t = 0;
            anchor = { now, t: 0 };
          } else {
            t = end;
            s.setPlaying(false);
          }
        }
        s.setTime(t);
        shown = useEditor.getState().time;
      } else anchor = null;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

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
      // every shortcut comes from shortcuts.ts (the "?" panel lists the same table)
      const sc = matchShortcut(e, { typing: isTyping(e), overrides: activeOverrides() });
      if (!sc) return;
      if (sc.id === 'play' && (e.target as HTMLElement | null)?.closest('button, a')) return;
      // path editing owns Delete/Backspace while a vertex is selected (usePathTools)
      if (sc.id === 'delete' && s.pathEdit && s.editVertex) return;
      const step = (frames: number) => {
        const fps = s.project.settings.fps;
        s.setPlaying(false);
        s.setTime((Math.round(s.time * fps) + frames) / fps);
      };
      switch (sc.id) {
        case 'save':
        case 'save-as':
          e.preventDefault();
          void saveProject(sc.id === 'save-as');
          break;
        case 'add-text':
        case 'add-rect':
        case 'add-ellipse':
          e.preventDefault();
          addLayer(sc.id === 'add-text' ? 'text' : sc.id === 'add-rect' ? 'rect' : 'ellipse');
          break;
        case 'pen':
          s.setTool(s.tool === 'pen' ? 'select' : 'pen');
          break;
        case 'select':
          s.setTool('select');
          break;
        case 'escape':
          if (s.tool === 'pen') s.setTool('select');
          else if (s.pathEdit) s.setPathEdit(null);
          else s.selectLayers([]);
          break;
        case 'undo':
          e.preventDefault();
          s.undo();
          break;
        case 'redo':
          e.preventDefault();
          s.redo();
          break;
        case 'copy-keyframes':
          // without selected keyframes Ctrl+C keeps its normal meaning (copy text)
          if (!s.selectedKeyframes.length) return;
          e.preventDefault();
          copyKeyframes();
          break;
        case 'paste-keyframes':
          e.preventDefault();
          pasteKeyframes();
          break;
        case 'split':
          e.preventDefault();
          splitAtPlayhead();
          break;
        case 'duplicate':
          e.preventDefault();
          duplicateSelection();
          break;
        case 'play':
          e.preventDefault();
          s.setPlaying(!s.playing);
          break;
        case 'frame-back':
        case 'frame-forward':
        case 'frame-back-10':
        case 'frame-forward-10':
          e.preventDefault();
          step((sc.id.includes('back') ? -1 : 1) * (sc.id.endsWith('10') ? 10 : 1));
          break;
        case 'home':
          s.setTime(0);
          break;
        case 'delete':
          e.preventDefault();
          deleteSelection();
          break;
        case 'help':
          e.preventDefault();
          window.dispatchEvent(new CustomEvent(SHORTCUTS_EVENT));
          break;
        case 'palette':
          e.preventDefault();
          window.dispatchEvent(new CustomEvent(PALETTE_EVENT));
          break;
        case 'ask-agent':
          e.preventDefault();
          if (s.selectedLayerIds.length === 1) void askAboutLayer(s.selectedLayerIds[0]);
          else toast('Selecione uma camada para pedir ao agente', 'info');
          break;
        case 'annotate-pin': {
          e.preventDefault();
          const r = useRequests.getState();
          r.setMode(r.mode === 'pin' ? null : 'pin');
          break;
        }
      }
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
          <div className="panel-title"><Icon name={leftTab === 'structure' ? 'layers' : leftTab === 'library' ? 'film' : 'check'} size={16} /><span>{leftTab === 'structure' ? 'Estrutura' : leftTab === 'library' ? 'Biblioteca' : 'Revisão'}</span>{leftTab === 'structure' && <span className="count-badge">{scene.layers.length}</span>}</div>
          <div className="ui-tabs left-tabs" role="tablist" aria-label="Painel esquerdo">
            {([['structure', 'Estrutura'], ['library', 'Biblioteca'], ['review', 'Revisão']] as const).map(([value, label]) => (
              <button key={value} role="tab" aria-selected={leftTab === value} data-testid={`left-tab-${value}`} onClick={() => setLeftTab(value)}>{label}</button>
            ))}
          </div>
          <div hidden={leftTab !== 'structure'}>
            <PanelBoundary name="Cenas"><ScenesPanel /></PanelBoundary>
            <PanelBoundary name="Camadas"><LayersPanel /></PanelBoundary>
            <PanelBoundary name="Recursos"><AssetsPanel /></PanelBoundary>
          </div>
          {leftTab === 'library' && <PanelBoundary name="Biblioteca"><LibraryPanel /></PanelBoundary>}
          {leftTab === 'review' && <PanelBoundary name="Revisão"><ReviewPanel /></PanelBoundary>}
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
