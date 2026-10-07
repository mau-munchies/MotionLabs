import { useEffect, useState } from 'react';
import { useEditor } from '../state/store';
import { addLayer, ASSET_ACCEPT, importFiles, pickFiles, saveProject } from './actions';
import { api } from './api';
import { OpenDialog } from './OpenDialog';
import { NewProjectDialog } from './NewProjectDialog';
import { SettingsDialog } from './SettingsDialog';
import { ExportDialog } from './ExportDialog';
import { SHORTCUTS_EVENT, ShortcutsDialog } from './ShortcutsDialog';
import { Modal, PanelBoundary } from './ui';
import { BrandMark, Icon } from './Icon';
import { useTheme } from './theme';

function PenButton() {
  const tool = useEditor((s) => s.tool);
  return (
    <button aria-pressed={tool === 'pen'} className={tool === 'pen' ? 'tool-on' : ''} data-testid="pen-tool"
      title="Caneta (P): clique para criar pontos, clique e arraste para curvas, clique no primeiro ponto para fechar. Enter/Esc termina."
      onClick={() => useEditor.getState().setTool(tool === 'pen' ? 'select' : 'pen')}>
      <Icon name="edit" /><span>Caneta</span>
    </button>
  );
}

export function TopBar() {
  const name = useEditor((s) => s.project.name);
  const dirty = useEditor((s) => s.dirty);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const savedDir = useEditor((s) => s.savedDir);
  const [dialog, setDialog] = useState<null | 'new' | 'open' | 'settings' | 'export' | 'help' | 'file'>(null);
  const { theme, toggleTheme } = useTheme();
  // the "?" key (App.tsx) opens the shortcuts panel
  useEffect(() => {
    const open = () => setDialog('help');
    window.addEventListener(SHORTCUTS_EVENT, open);
    return () => window.removeEventListener(SHORTCUTS_EVENT, open);
  }, []);

  const exportZip = async () => {
    if (!savedDir || useEditor.getState().dirty) {
      const ok = await saveProject();
      if (!ok) return;
    }
    window.location.href = api.zipUrl(useEditor.getState().savedDir!);
  };

  return (
    <header className="topbar">
      <div className="topbar-main">
        <div className="brand"><BrandMark /><span>motionlabs<span className="brand-edition">STUDIO</span></span></div>
        <span className="header-divider" />
        <div className="project-identity">
          <button className="project-name ghost" onClick={() => setDialog('settings')} title="Configurações do projeto">{name}<Icon name="down" size={14} /></button>
          <span className="save-state"><i className={dirty ? 'unsaved' : ''} />{dirty ? 'Alterações não salvas' : savedDir ? 'Salvo neste computador' : 'Projeto local'}</span>
        </div>
        <div className="spacer" />
        <button className="icon theme-toggle" onClick={toggleTheme} aria-label={`Ativar tema ${theme === 'light' ? 'escuro' : 'claro'}`} title={`Tema ${theme === 'light' ? 'escuro' : 'claro'}`} data-testid="theme-toggle"><Icon name={theme === 'light' ? 'moon' : 'sun'} /></button>
        <button className="save-button" onClick={() => void saveProject()} title="Salvar (Ctrl+S)" data-testid="save"><Icon name="save" size={16} />Salvar</button>
        <button className="primary export-button" onClick={() => setDialog('export')} data-testid="export"><Icon name="download" size={16} />Exportar</button>
      </div>
      <div className="workspace-toolbar">
        <nav className="file-actions" aria-label="Projeto">
          <button className="ghost" onClick={() => setDialog('new')} title="Novo projeto: formato e ponto de partida (em branco, cena da biblioteca ou projeto pronto)" data-testid="new-project-button"><Icon name="plus" size={16} />Novo</button>
          <button className="ghost" onClick={() => setDialog('open')} title="Abrir um projeto salvo ou importar um .zip"><Icon name="folder" size={16} />Abrir</button>
          <button className="icon" onClick={() => setDialog('file')} aria-label="Mais opções do projeto" title="Mais opções do projeto"><Icon name="down" size={14} /></button>
        </nav>
        <div className="history-actions">
          <button className="icon" onClick={() => useEditor.getState().undo()} disabled={!canUndo} title="Desfazer (Ctrl+Z)" aria-label="Desfazer" data-testid="undo"><Icon name="undo" size={17} /></button>
          <button className="icon" onClick={() => useEditor.getState().redo()} disabled={!canRedo} title="Refazer (Ctrl+Shift+Z)" aria-label="Refazer" data-testid="redo"><Icon name="redo" size={17} /></button>
        </div>
        <div className="creation-tools" role="toolbar" aria-label="Adicionar camadas">
          <button onClick={() => addLayer('text')} title="Adicionar uma camada de texto" aria-label="+ Texto"><Icon name="text" /><span>Texto</span></button>
          <button onClick={() => addLayer('rect')} title="Adicionar um retângulo" aria-label="+ Retângulo"><Icon name="rect" /><span>Retângulo</span></button>
          <button onClick={() => addLayer('ellipse')} title="Adicionar uma elipse" aria-label="+ Elipse"><Icon name="circle" /><span>Elipse</span></button>
          <button onClick={() => addLayer('cursor')} title="Adicionar um cursor animado" aria-label="+ Cursor"><Icon name="cursor" /><span>Cursor</span></button>
          <PenButton />
          <button onClick={() => addLayer('vector')} title="Adicionar uma camada vetorial (estilo shape layer do After Effects): formas, contornos, trim paths, repetidor…" aria-label="+ Vetor" data-testid="add-vector"><Icon name="circle" /><span>Vetor</span></button>
          <button onClick={() => addLayer('procedural')} title="Adicionar uma camada procedural: desenho feito por código (partículas, gráficos, campos de ruído…), com parâmetros e semente" aria-label="+ Procedural" data-testid="add-procedural"><Icon name="sparkle" /><span>Procedural</span></button>
          <button onClick={() => addLayer('component')} title="Adicionar um componente animado (crédito, contador, CTA…) com parâmetros: troque textos e cores sem mexer em keyframes" aria-label="+ Componente" data-testid="add-component"><Icon name="layers" /><span>Componente</span></button>
          <button onClick={() => addLayer('camera')} title="Adicionar uma câmera 2D: mova, dê zoom (Escala) e gire a cena inteira. Camadas com Paralaxe 0 ficam fixas na tela" aria-label="+ Câmera" data-testid="add-camera"><Icon name="camera" /><span>Câmera</span></button>
          <button onClick={() => addLayer('null')} title="Adicionar um Null: controle invisível para mover várias camadas juntas (defina-o como Pai delas)" aria-label="+ Null" data-testid="add-null"><Icon name="diamond" /><span>Null</span></button>
          <span className="tool-divider" />
          <button onClick={async () => importFiles(await pickFiles(ASSET_ACCEPT))} title="Importar imagens, fontes, áudio, vídeo ou animações Lottie (.json/.lottie)" data-testid="import"><Icon name="upload" /><span>Importar</span></button>
        </div>
        <div className="spacer" />
        <button className="icon settings-shortcut" onClick={() => setDialog('settings')} title="Configurações do projeto" aria-label="Configurações do projeto"><Icon name="settings" /></button>
        <button className="icon" onClick={() => setDialog('help')} title="Atalhos (?)" aria-label="Atalhos e ajuda" data-testid="shortcuts-button"><Icon name="help" /></button>
      </div>
      {dialog === 'new' && <PanelBoundary name="Novo projeto"><NewProjectDialog onClose={() => setDialog(null)} /></PanelBoundary>}
      {dialog === 'open' && <PanelBoundary name="Abrir"><OpenDialog onClose={() => setDialog(null)} /></PanelBoundary>}
      {dialog === 'settings' && <PanelBoundary name="Configurações"><SettingsDialog onClose={() => setDialog(null)} /></PanelBoundary>}
      {dialog === 'export' && <PanelBoundary name="Exportar"><ExportDialog onClose={() => setDialog(null)} /></PanelBoundary>}
      {dialog === 'file' && <Modal title="Seu projeto" onClose={() => setDialog(null)}><div className="file-options"><button onClick={() => { setDialog(null); void saveProject(true); }}><Icon name="copy" />Salvar como<span>Uma nova cópia do projeto</span></button><button onClick={() => { setDialog(null); void exportZip(); }}><Icon name="download" />Baixar projeto .zip<span>Projeto e arquivos em um só lugar</span></button></div></Modal>}
      {dialog === 'help' && <ShortcutsDialog onClose={() => setDialog(null)} />}
    </header>
  );
}

