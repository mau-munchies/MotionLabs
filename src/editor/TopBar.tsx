import { useEffect, useState } from 'react';
import { useEditor } from '../state/store';
import { ensureWorkDir, saveProject } from './actions';
import { api } from './api';
import { OpenDialog } from './OpenDialog';
import { NewProjectDialog } from './NewProjectDialog';
import { SettingsDialog } from './SettingsDialog';
import { VARIABLES_EVENT, VariablesDialog } from './VariablesDialog';
import { ExportDialog } from './ExportDialog';
import { SHORTCUTS_EVENT, ShortcutsDialog } from './ShortcutsDialog';
import { openBrandKit } from './BrandKitDialog';
import { PALETTE_EVENT } from './CommandPalette';
import { useShortcutOverrides } from './shortcutPrefs';
import { effectiveShortcuts, formatCombo } from './shortcuts';
import { PanelBoundary } from './ui';
import { BrandMark, Icon } from './Icon';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { Menu } from './ui/Menu';
import { toast } from './ui/Toast';
import { useTheme } from './theme';
import { AgentConflictBanner, AgentRoundsDialog, useAgentWatch } from './AgentPanels';

export function TopBar() {
  const name = useEditor(s => s.project.name), dirty = useEditor(s => s.dirty);
  const canUndo = useEditor(s => s.past.length > 0), canRedo = useEditor(s => s.future.length > 0);
  const savedDir = useEditor(s => s.savedDir);
  const [dialog, setDialog] = useState<null | 'new' | 'open' | 'settings' | 'export' | 'help' | 'rounds' | 'variables'>(null);
  const [capturing, setCapturing] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const paletteKey = effectiveShortcuts(useShortcutOverrides()).find((s) => s.id === 'palette')?.keys[0];
  useAgentWatch();
  // which Motionlabs this server runs (version + branch/commit): a stale server is spotted at a glance
  const [build, setBuild] = useState<{ version: string; branch?: string; commit?: string; dirty?: boolean } | null>(null);
  useEffect(() => { api.config().then((c) => setBuild(c.build ?? null), () => undefined); }, []);
  useEffect(() => {
    const open = () => setDialog('help');
    window.addEventListener(SHORTCUTS_EVENT, open);
    return () => window.removeEventListener(SHORTCUTS_EVENT, open);
  }, []);
  useEffect(() => {
    const open = () => setDialog('variables');
    window.addEventListener(VARIABLES_EVENT, open);
    return () => window.removeEventListener(VARIABLES_EVENT, open);
  }, []);
  const exportZip = async () => {
    if ((!savedDir || useEditor.getState().dirty) && !(await saveProject())) return;
    window.location.href = api.zipUrl(useEditor.getState().savedDir!);
  };
  const capture = async () => {
    if (capturing) return;
    const { project, time } = useEditor.getState();
    setCapturing(true);
    try {
      const dir = await ensureWorkDir();
      const result = await api.captureFrame(project, dir, time);
      toast('Quadro capturado · ' + result.width + ' × ' + result.height, 'ok', {
        label: 'Mostrar', run: () => { window.open(api.captureUrl(result.id), '_blank', 'noopener'); },
      });
    } catch (e) {
      toast('Não foi possível capturar o quadro: ' + (e as Error).message, 'error', { label: 'Tentar de novo', run: () => { void capture(); } });
    } finally { setCapturing(false); }
  };
  return <header className="topbar">
    <div className="topbar-main">
      <div className="brand"><BrandMark /><span>motionlabs<span className="brand-edition">Studio</span></span>
        {build && <span className="build-version" data-testid="build-version"
          title={`Motionlabs ${build.version}${build.branch ? ` · branch ${build.branch}` : ''}${build.commit ? ` · commit ${build.commit}${build.dirty ? ' (com alterações não commitadas)' : ''}` : ''}
O servidor mostra o código com que foi iniciado: reinicie-o depois de atualizar.`}>
          v{build.version}{build.branch ? <span className="build-git"> · {build.branch} {build.commit}{build.dirty ? '*' : ''}</span> : null}
        </span>}
      </div>
      <span className="header-divider" />
      <div className="project-identity" title={savedDir ?? 'Projeto ainda não salvo'}>
        <Menu label={name} accessibleLabel="Menu do projeto" testId="project-menu" icon="down" className="project-menu" items={[
          { label: 'Configurações do projeto', icon: 'settings', onSelect: () => setDialog('settings') },
          { label: 'Variáveis', icon: 'text', testId: 'variables-button', onSelect: () => setDialog('variables') },
          { label: 'Salvar como', icon: 'copy', shortcut: 'Ctrl+Shift+S', onSelect: () => { void saveProject(true); } },
          { label: 'Baixar projeto .zip', icon: 'download', onSelect: () => { void exportZip(); } },
          { label: 'Rodadas do agente', icon: 'replay', testId: 'agent-rounds-button', onSelect: () => setDialog('rounds') },
          { separator: true },
          { label: 'Novo projeto', icon: 'plus', testId: 'new-project-button', onSelect: () => setDialog('new') },
          { label: 'Abrir', icon: 'folder', onSelect: () => setDialog('open') },
        ]} />
      </div>
      <span className="save-state"><i className={dirty ? 'unsaved' : ''} />{dirty ? 'Não salvo' : savedDir ? 'Salvo' : 'Projeto local'}</span>
      <div className="spacer" />
      <button className="cmdk" data-testid="palette-button" aria-label="Buscar ação, camada, projeto" onClick={() => window.dispatchEvent(new CustomEvent(PALETTE_EVENT))}>
        <Icon name="search" size={14} /><span className="cmdk-label">Buscar ação, camada, projeto…</span>{paletteKey && <kbd>{formatCombo(paletteKey).replaceAll(' + ', ' ')}</kbd>}
      </button>
      <div className="spacer" />
      <div className="history-actions">
        <IconButton icon="undo" aria-label="Desfazer" shortcut="Ctrl+Z" disabled={!canUndo} onClick={() => useEditor.getState().undo()} data-testid="undo" />
        <IconButton icon="redo" aria-label="Refazer" shortcut="Ctrl+Shift+Z" disabled={!canRedo} onClick={() => useEditor.getState().redo()} data-testid="redo" />
        <IconButton icon="save" aria-label="Salvar" shortcut="Ctrl+S" onClick={() => { void saveProject(); }} data-testid="save" />
      </div>
      <span className="header-divider" />
      <div className="studio-utilities">
        <IconButton icon="palette" aria-label="Brand Kit" className="brand-kit-button" onClick={openBrandKit} data-testid="brand-kit-button" />
        <IconButton icon="settings" aria-label="Configurações do projeto" onClick={() => setDialog('settings')} />
        <IconButton icon="help" aria-label="Atalhos e ajuda" shortcut="?" onClick={() => setDialog('help')} data-testid="shortcuts-button" />
        <IconButton icon={theme === 'light' ? 'moon' : 'sun'} aria-label={'Ativar tema ' + (theme === 'light' ? 'escuro' : 'claro')} onClick={toggleTheme} data-testid="theme-toggle" />
      </div>
      <Button className="capture-button" icon="capture" aria-label="Capturar quadro" data-testid="capture-frame" disabled={capturing} aria-busy={capturing} onClick={() => { void capture(); }}><span>{capturing ? 'Capturando…' : 'Capturar quadro'}</span></Button>
      <Button variant="primary" className="export-button" icon="download" onClick={() => setDialog('export')} data-testid="export">Exportar</Button>
    </div>
    <AgentConflictBanner />
    {dialog === 'rounds' && <PanelBoundary name="Rodadas do agente"><AgentRoundsDialog onClose={() => setDialog(null)} /></PanelBoundary>}
    {dialog === 'new' && <PanelBoundary name="Novo projeto"><NewProjectDialog onClose={() => setDialog(null)} /></PanelBoundary>}
    {dialog === 'open' && <PanelBoundary name="Abrir"><OpenDialog onClose={() => setDialog(null)} onNew={() => setDialog('new')} /></PanelBoundary>}
    {dialog === 'settings' && <PanelBoundary name="Configurações"><SettingsDialog onClose={() => setDialog(null)} /></PanelBoundary>}
    {dialog === 'variables' && <PanelBoundary name="Variáveis"><VariablesDialog onClose={() => setDialog(null)} /></PanelBoundary>}
    {dialog === 'export' && <PanelBoundary name="Exportar"><ExportDialog onClose={() => setDialog(null)} /></PanelBoundary>}
    {dialog === 'help' && <ShortcutsDialog onClose={() => setDialog(null)} />}
  </header>;
}
