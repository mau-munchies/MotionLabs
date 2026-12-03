/**
 * What every keyboard shortcut DOES, in one table keyed by the ids of shortcuts.ts. The keyboard (App.tsx for the global keys,
 * Preview.tsx for the stage view keys) and the Ctrl+K palette both call `runShortcutAction`, so a palette entry never fakes a key
 * press — a synthetic ← would nudge the selected layer instead of stepping a frame, a synthetic Space would grab the stage hand.
 * Context that only a real key has (which element has focus, whether the pointer is over the stage) stays with the key handlers.
 */
import { useEditor } from '../state/store';
import { addLayer, copyKeyframes, deleteSelection, duplicateSelection, pasteKeyframes, saveProject, splitAtPlayhead } from './actions';
import { askAboutLayer, useRequests } from './agentRequests';
import { PALETTE_EVENT } from './CommandPalette';
import { useLeftFold } from './leftFold';
import { clearIn, clearOut, jkl, markInAtPlayhead, markOutAtPlayhead, toggleMute, togglePlay, toggleStageFullscreen } from './player';
import { SHORTCUTS_EVENT } from './ShortcutsDialog';
import { selectAfterPlayhead, selectBeforePlayhead } from './timelineActions';
import { useTimelineTools, ZOOM_SELECTION_EVENT } from './timelineTools';
import { toast } from './ui/Toast';
import { useViewport } from './viewportStore';

const S = () => useEditor.getState();

function step(frames: number) {
  const s = S();
  const fps = s.project.settings.fps;
  s.setPlaying(false);
  s.setTime((Math.round(s.time * fps) + frames) / fps);
}

/** `false` = "not this time": the key keeps its normal meaning (Ctrl+C copies text when no keyframe is selected) */
type Action = () => boolean | void;

const ACTIONS: Record<string, Action> = {
  // file
  save: () => void saveProject(),
  'save-as': () => void saveProject(true),
  // playback
  play: () => togglePlay(),
  'frame-back': () => step(-1),
  'frame-forward': () => step(1),
  'frame-back-10': () => step(-10),
  'frame-forward-10': () => step(10),
  home: () => S().setTime(0),
  'play-reverse': () => jkl('J'),
  pause: () => jkl('K'),
  'play-forward': () => jkl('L'),
  'mark-in': () => markInAtPlayhead(),
  'mark-out': () => markOutAtPlayhead(),
  'clear-in': () => clearIn(),
  'clear-out': () => clearOut(),
  mute: () => toggleMute(),
  fullscreen: () => toggleStageFullscreen(),
  // editing
  undo: () => S().undo(),
  redo: () => S().redo(),
  split: () => splitAtPlayhead(),
  duplicate: () => duplicateSelection(),
  'copy-keyframes': () => {
    if (!S().selectedKeyframes.length) return false;
    copyKeyframes();
  },
  'paste-keyframes': () => void pasteKeyframes(),
  delete: () => {
    const s = S();
    if (s.pathEdit && s.editVertex) return false; // path editing owns Delete/Backspace while a vertex is selected (usePathTools)
    deleteSelection();
  },
  escape: () => {
    const s = S();
    if (s.tool === 'pen') s.setTool('select');
    else if (s.pathEdit) s.setPathEdit(null);
    else s.selectLayers([]);
  },
  // tools
  'add-text': () => addLayer('text'),
  'add-rect': () => addLayer('rect'),
  'add-ellipse': () => addLayer('ellipse'),
  pen: () => {
    const s = S();
    s.setTool(s.tool === 'pen' ? 'select' : 'pen');
  },
  select: () => {
    S().setTool('select');
    useTimelineTools.getState().setTool('select');
  },
  palette: () => void window.dispatchEvent(new CustomEvent(PALETTE_EVENT)),
  'ask-agent': () => {
    const ids = S().selectedLayerIds;
    if (ids.length === 1) void askAboutLayer(ids[0]);
    else toast('Selecione uma camada para pedir ao agente', 'info');
  },
  'annotate-pin': () => {
    const r = useRequests.getState();
    r.setMode(r.mode === 'pin' ? null : 'pin');
  },
  help: () => void window.dispatchEvent(new CustomEvent(SHORTCUTS_EVENT)),
  // stage view (Preview.tsx keeps the zoom keys for when the pointer is over the stage)
  'view-fit': () => useViewport.getState().fit(),
  'view-100': () => useViewport.getState().setZoom(1),
  'view-zoom-in': () => useViewport.getState().zoomBy(1.25),
  'view-zoom-out': () => useViewport.getState().zoomBy(0.8),
  'view-rulers': () => useViewport.getState().toggle('rulers'),
  'view-grid': () => useViewport.getState().toggle('grid'),
  'view-safe-area': () => useViewport.getState().toggle('safe'),
  // the left column <-> its rail (leftFold.ts keeps the choice)
  'fold-left': () => useLeftFold.getState().toggle(),
  // timeline
  'tool-blade': () => useTimelineTools.getState().setTool('blade'),
  'tool-range': () => {
    const t = useTimelineTools.getState();
    t.setTool(t.tool === 'range' ? 'select' : 'range');
  },
  'tool-snap': () => useTimelineTools.getState().toggleMagnet(),
  'zoom-selection': () => void window.dispatchEvent(new Event(ZOOM_SELECTION_EVENT)),
  'select-before': () => selectBeforePlayhead(),
  'select-after': () => selectAfterPlayhead(),
};

/** the ids `runShortcutAction` knows (a unit test keeps it equal to every keyboard shortcut of the table) */
export const SHORTCUT_ACTION_IDS: ReadonlySet<string> = new Set(Object.keys(ACTIONS));

/** Runs shortcut `id`. true = it acted (a key handler then calls preventDefault); false = unknown id or not applicable now. */
export function runShortcutAction(id: string): boolean {
  const run = ACTIONS[id];
  return !!run && run() !== false;
}
