/** Timeline tool state: active tool and the magnet (remembered per user in localStorage, default on). */
import { create } from 'zustand';

export type TimelineTool = 'select' | 'blade' | 'range';

/** window event: the Timeline zooms to the selected layers (fired by the shortcut / menu) */
export const ZOOM_SELECTION_EVENT = 'ml:timeline-zoom-selection';

const MAGNET_KEY = 'ml.timelineSnap';

function loadMagnet(): boolean {
  try {
    return typeof localStorage === 'undefined' ? true : localStorage.getItem(MAGNET_KEY) !== '0';
  } catch {
    return true;
  }
}

function saveMagnet(on: boolean) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MAGNET_KEY, on ? '1' : '0');
  } catch { /* private mode / quota: works, just not remembered */ }
}

interface TimelineToolsState {
  tool: TimelineTool;
  magnet: boolean;
  setTool: (tool: TimelineTool) => void;
  toggleMagnet: () => void;
}

export const useTimelineTools = create<TimelineToolsState>((set, get) => ({
  tool: 'select',
  magnet: loadMagnet(),
  setTool: (tool) => set({ tool }),
  toggleMagnet: () => {
    const magnet = !get().magnet;
    saveMagnet(magnet);
    set({ magnet });
  },
}));
