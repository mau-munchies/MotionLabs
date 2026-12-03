import { overlays } from './ui/overlay';
import { PanelBoundary } from './ui';
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../state/store';
import { assets } from '../render/assets';
import { importFiles, saveProject } from './actions';
import { StageToolbar } from './StageToolbar';
import { ZoomMenu } from './StageChrome';
import { StageCrumb } from './StageCrumb';
import { useElementWidth } from './hooks';
import { MOBILE_MAX, STAGE_CROWDED, STAGE_NARROW } from './layoutMath';
import { useViewport } from './viewportStore';
import { TopBar } from './TopBar';
import { LeftColumn, type LeftTab } from './LeftColumn';
import { useEffectiveFold } from './leftFold';
import { Preview } from './Preview';
import { PlaybackBar } from './PlaybackBar';
import { Timeline } from './Timeline';
import { PropertiesPanel } from './PropertiesPanel';
import { Icon } from './Icon';
import { matchShortcut } from './shortcuts';
import { activeOverrides } from './shortcutPrefs';
import { SurfacesHost } from './SurfacesHost';
import { useSoundtrack } from './soundtrack';
import { usePlaybackClock } from './playbackClock';
import { runShortcutAction } from './shortcutActions';
import { isGestureRecording } from './GestureRecorder';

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
  const [leftTab, setLeftTab] = useState<LeftTab>('structure');
  const leftFolded = useEffectiveFold();
  const stageRef = useRef<HTMLElement>(null);
  const stageW = useElementWidth(stageRef);
  // the phone layout (≤ 760 px) keeps today's rows; wider, the top row floats over the stage and may need a second line (`crowded`)
  const [phone, setPhone] = useState(() => window.matchMedia(`(max-width: ${MOBILE_MAX}px)`).matches);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_MAX}px)`);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    on();
    return () => mq.removeEventListener('change', on);
  }, []);
  const rulers = useViewport((s) => s.rulers);
  const crowded = !phone && stageW > 0 && stageW < STAGE_CROWDED;
  useEffect(() => {
    useViewport.getState().setCrowded(crowded);
    useViewport.getState().setPhone(phone);
  }, [crowded, phone]);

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

  // while the window is being resized the columns follow it at once (no 160 ms glide): html.resizing turns the transition off
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      document.documentElement.classList.add('resizing');
      clearTimeout(timer);
      timer = setTimeout(() => document.documentElement.classList.remove('resizing'), 150);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      clearTimeout(timer);
      document.documentElement.classList.remove('resizing');
    };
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
      <div className={`main${leftFolded ? ' left-folded' : ''}`}>
        <LeftColumn tab={leftTab} onTab={setLeftTab} />
        <section ref={stageRef} className="center scheme-dark" aria-label="Canvas e reprodução" data-testid="stage-card" data-crowded={crowded} data-phone={phone}>
          <div className="stage-top" data-rulers={rulers}>
            <StageCrumb />
            <StageToolbar narrow={stageW > 0 && stageW < STAGE_NARROW} />
            <ZoomMenu />
          </div>
          <PanelBoundary name="Prévia"><Preview /></PanelBoundary>
          <PlaybackBar />
        </section>
        <aside className="right" aria-label="Propriedades da seleção">
          <div className="panel-title"><Icon name="settings" size={16} /><span>Inspector</span><span className="panel-caption">Design & motion</span></div>
          <PanelBoundary name="Propriedades"><PropertiesPanel /></PanelBoundary>
        </aside>
        <PanelBoundary name="Linha do tempo"><Timeline /></PanelBoundary>
      </div>
      {dragOver && <div className="drop-overlay">Solte para importar (PNG, JPG, WebP, SVG, fontes)</div>}
      <SurfacesHost />
    </div>
  );
}
