// v1.5 C4: the commands the Ctrl+K palette searches. Built from the stores at the moment the palette opens; searching and
// ranking live in commandSearch.ts (pure), the window in CommandPalette.tsx.
import { useEditor } from '../state/store';
import { isLayerActive, layerLocalTime } from '../model/project';
import { addLayer, closeGapAtPlayhead, importFiles, openProjectDir, pickFiles, ASSET_ACCEPT, rippleDeleteSelection } from './actions';
import { askAboutLayer } from './agentRequests';
import { openBrandKit } from './BrandKitDialog';
import { comboToKeyInit, relativeDay, type Searchable } from './commandSearch';
import type { IconName } from './Icon';
import { LAYER_ICON } from './LayersPanel';
import { activeOverrides } from './shortcutPrefs';
import { effectiveShortcuts, formatCombo, type ShortcutGroup } from './shortcuts';
import { dialog } from './ui/Dialog';
import { toast } from './ui/Toast';
import { useViewport } from './viewportStore';

export interface Command extends Searchable {
  id: string;
  /** muted text after the label ("Produto · 6,6 s", "ontem", "ligado") */
  detail?: string;
  /** the shortcut as shown ("Ctrl + D") */
  keys?: string;
  icon?: IconName;
  run: () => void | Promise<void>;
}

export interface ProjectInfo { name: string; dir: string; modified: number }

/** 6.55 -> "6,6 s" */
export const formatSeconds = (t: number): string => `${t.toFixed(1).replace('.', ',')} s`;

/**
 * Presses the shortcut `id` as the user would: its effective combination goes to the body as a keydown, where App.tsx and
 * Preview.tsx handle it. It waits one tick so the palette is already gone (the editor ignores keys while a dialog is open).
 */
export function runShortcut(id: string): void {
  const combo = effectiveShortcuts(activeOverrides()).find((s) => s.id === id)?.keys[0];
  if (!combo) return;
  setTimeout(() => document.body.dispatchEvent(new KeyboardEvent('keydown', comboToKeyInit(combo))), 0);
}

const GROUP_ICON: Partial<Record<ShortcutGroup, IconName>> = { Reprodução: 'play', Edição: 'edit', Arquivo: 'save', Ferramentas: 'wand', Timeline: 'film' };

const VIEW_COMMANDS = [
  { label: 'Réguas', pref: 'rulers', shortcut: 'view-rulers' },
  { label: 'Grade', pref: 'grid', shortcut: 'view-grid' },
  { label: 'Área segura', pref: 'safe', shortcut: 'view-safe-area' },
  { label: 'Ímã', pref: 'snap' },
  { label: 'Guias', pref: 'guidesVisible' },
] as const;

export function buildCommands(projects: ProjectInfo[], now: number): Command[] {
  const s = useEditor.getState();
  const shortcuts = effectiveShortcuts(activeOverrides());
  const out: Command[] = [];

  // Camadas: every layer of every scene; going there pauses and, if the layer is not on screen now, moves the playhead to its start
  for (const scene of s.project.scenes) {
    for (const layer of scene.layers) {
      const start = scene.start + layer.start;
      out.push({
        id: `layer:${layer.id}`, group: 'Camadas', label: layer.name, icon: LAYER_ICON[layer.type], detail: `${scene.name} · ${formatSeconds(start)}`,
        run: () => {
          const st = useEditor.getState();
          st.setPlaying(false);
          if (!isLayerActive(layer, layerLocalTime(scene, layer, st.time))) st.setTime(start);
          st.selectLayers([layer.id]);
        },
      });
    }
  }

  for (const scene of s.project.scenes) {
    out.push({ id: `scene:${scene.id}`, group: 'Cenas', label: scene.name, icon: 'film', detail: formatSeconds(scene.start), run: () => useEditor.getState().setTime(scene.start) });
  }

  // Ações: the effective shortcuts that have a key (the stage view ones live in Vista), then the actions that have none
  for (const sc of shortcuts) {
    if (!sc.keys.length || sc.group === 'Vista' || sc.id === 'palette' || sc.id === 'ask-agent') continue; // ask-agent vira a entrada com o nome da camada, abaixo
    out.push({ id: sc.id, group: 'Ações', label: sc.label, icon: GROUP_ICON[sc.group], keys: formatCombo(sc.keys[0]), run: () => runShortcut(sc.id) });
  }
  out.push(
    { id: 'add-null', group: 'Ações', label: 'Adicionar null', icon: 'plus', run: () => addLayer('null') },
    { id: 'add-camera', group: 'Ações', label: 'Adicionar câmera', icon: 'camera', run: () => addLayer('camera') },
    { id: 'add-cursor', group: 'Ações', label: 'Adicionar cursor', icon: 'cursor', run: () => addLayer('cursor') },
    { id: 'import-files', group: 'Ações', label: 'Importar arquivos…', icon: 'upload', run: async () => { const files = await pickFiles(ASSET_ACCEPT); if (files.length) await importFiles(files); } },
    { id: 'ripple-delete', group: 'Ações', label: 'Excluir e fechar o vão', icon: 'trash', run: rippleDeleteSelection },
    { id: 'close-gap', group: 'Ações', label: 'Fechar o vão no cursor', icon: 'fit', run: closeGapAtPlayhead },
    { id: 'brand-kit', group: 'Ações', label: 'Brand Kit…', icon: 'palette', run: openBrandKit },
  );
  if (s.selectedLayerIds.length === 1) {
    const id = s.selectedLayerIds[0];
    const name = s.project.scenes.flatMap((sc) => sc.layers).find((l) => l.id === id)?.name;
    const ask = shortcuts.find((sc) => sc.id === 'ask-agent');
    if (name) out.push({ id: 'ask-layer', group: 'Ações', label: `Pedir ao agente sobre “${name}”`, icon: 'comment', keys: ask?.keys.length ? formatCombo(ask.keys[0]) : undefined, run: () => askAboutLayer(id) });
  }

  for (const p of projects) {
    out.push({
      id: `project:${p.dir}`, group: 'Projetos', label: p.name, icon: 'folder', detail: relativeDay(p.modified, now),
      run: async () => {
        if (useEditor.getState().dirty && !(await dialog.confirm({ title: 'Descartar alterações?', message: 'Este projeto tem alterações não salvas.', confirmLabel: 'Descartar', destructive: true }))) return;
        try {
          await openProjectDir(p.dir);
        } catch (e) {
          toast('Não foi possível abrir o projeto: ' + (e as Error).message, 'error');
        }
      },
    });
  }

  const vp = useViewport.getState();
  for (const v of VIEW_COMMANDS) {
    const combo = 'shortcut' in v ? shortcuts.find((sc) => sc.id === v.shortcut)?.keys[0] : undefined;
    out.push({
      id: `view:${v.pref}`, group: 'Vista', label: v.label, icon: 'eye', detail: vp[v.pref] ? 'ligado' : 'desligado', keys: combo ? formatCombo(combo) : undefined,
      run: () => useViewport.getState().toggle(v.pref),
    });
  }
  return out;
}
