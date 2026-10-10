/** Items of the right-click menus (stage and Camadas rows). The layer menu acts on the selection the click just made. */
import { findLayer, sceneIndexAt } from '../model/project';
import { useEditor } from '../state/store';
import { deleteSelection, duplicateSelection } from './actions';
import { askAboutLayer } from './agentRequests';
import { useViewport } from './viewportStore';
import type { MenuItem } from './ui/Menu';

type Order = 'front' | 'back' | 'up' | 'down';

/** moves the selected layers in the stack of their scene (the array's end is the top) */
function reorder(how: Order) {
  const s = useEditor.getState();
  const ids = new Set(s.selectedLayerIds);
  if (!ids.size) return;
  s.commit((p) => {
    for (const sc of p.scenes) {
      const ls = sc.layers;
      if (how === 'front' || how === 'back') {
        const picked = ls.filter((l) => ids.has(l.id)), rest = ls.filter((l) => !ids.has(l.id));
        if (picked.length) sc.layers = how === 'front' ? [...rest, ...picked] : [...picked, ...rest];
      } else if (how === 'up') {
        for (let i = ls.length - 2; i >= 0; i--) if (ids.has(ls[i].id) && !ids.has(ls[i + 1].id)) [ls[i], ls[i + 1]] = [ls[i + 1], ls[i]];
      } else {
        for (let i = 1; i < ls.length; i++) if (ids.has(ls[i].id) && !ids.has(ls[i - 1].id)) [ls[i], ls[i - 1]] = [ls[i - 1], ls[i]];
      }
    }
  });
}

function toggleFlag(key: 'locked' | 'visible', value: boolean) {
  const s = useEditor.getState();
  const ids = s.selectedLayerIds;
  s.commit((p) => {
    for (const id of ids) {
      const hit = findLayer(p, id);
      if (hit) hit.layer[key] = value;
    }
  });
}

/** selects `id` (unless it is already part of the selection) so the menu acts on what was clicked */
export function selectForMenu(id: string) {
  const s = useEditor.getState();
  if (!s.selectedLayerIds.includes(id)) s.selectLayers([id]);
}

export function layerMenuItems(id: string): MenuItem[] {
  const s = useEditor.getState();
  const hit = findLayer(s.project, id);
  const sel = s.selectedLayerIds.map((i) => findLayer(s.project, i)?.layer).filter((l) => !!l);
  const locked = sel.length > 0 && sel.every((l) => l!.locked);
  const hidden = sel.length > 0 && sel.every((l) => !l!.visible);
  return [
    { label: 'Duplicar', shortcut: 'Ctrl+D', icon: 'copy', testId: 'ctx-duplicate', onSelect: () => duplicateSelection() },
    { label: 'Apagar', shortcut: 'Delete', icon: 'trash', danger: true, testId: 'ctx-delete', onSelect: () => deleteSelection() },
    { separator: true },
    { label: 'Trazer para frente', testId: 'ctx-up', onSelect: () => reorder('up') },
    { label: 'Enviar para trás', testId: 'ctx-down', onSelect: () => reorder('down') },
    { label: 'Trazer para o topo', testId: 'ctx-front', onSelect: () => reorder('front') },
    { label: 'Enviar para o fundo', testId: 'ctx-back', onSelect: () => reorder('back') },
    { separator: true },
    { label: locked ? 'Destravar' : 'Travar', icon: locked ? 'unlock' : 'lock', testId: 'ctx-lock', onSelect: () => toggleFlag('locked', !locked) },
    { label: hidden ? 'Mostrar' : 'Ocultar', icon: 'eye', testId: 'ctx-hide', onSelect: () => toggleFlag('visible', hidden) },
    { separator: true },
    { label: 'Ampliar seleção', testId: 'ctx-zoom', onSelect: () => useViewport.getState().zoomToSelection() },
    { label: 'Pedir ao agente sobre esta camada', testId: 'ctx-ask', disabled: !hit, onSelect: () => void askAboutLayer(id) },
  ];
}

/** gives the focus back after a menu closed — unless something else (a text editor, a dialog) already took it */
export function restoreFocus(el: HTMLElement | null | undefined) {
  setTimeout(() => {
    const a = document.activeElement;
    if (el?.isConnected && (!a || a === document.body)) el.focus({ preventScroll: true });
  }, 0);
}

export function selectAll() {
  const s = useEditor.getState();
  const scene = s.project.scenes[sceneIndexAt(s.project, s.time)];
  s.selectLayers(scene.layers.filter((l) => l.type !== 'camera' && !l.locked).map((l) => l.id));
}

export function stageMenuItems(): MenuItem[] {
  const v = useViewport.getState();
  return [
    { label: 'Selecionar tudo', testId: 'ctx-select-all', onSelect: selectAll },
    { label: 'Ajustar zoom', shortcut: 'Ctrl+0', testId: 'ctx-fit', onSelect: () => v.fit() },
    { separator: true },
    { label: 'Réguas', shortcut: 'Shift+R', checked: v.rulers, testId: 'ctx-rulers', onSelect: () => v.toggle('rulers') },
    { label: 'Grade', shortcut: "Ctrl+'", checked: v.grid, testId: 'ctx-grid', onSelect: () => v.toggle('grid') },
    { label: 'Área segura', checked: v.safe, testId: 'ctx-safe', onSelect: () => v.toggle('safe') },
    { label: 'Ímã', checked: v.snap, testId: 'ctx-snap', onSelect: () => v.toggle('snap') },
  ];
}
