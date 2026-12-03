import { addLayer, ASSET_ACCEPT, importFiles, pickFiles } from './actions';
import { useEditor } from '../state/store';
import { IconButton } from './ui/IconButton';
import { Menu, type MenuItem } from './ui/Menu';
import { AgentRequestsTools, useAnnotateItems } from './RequestsUI';
import { ViewMenu } from './StageChrome';
import { useViewport } from './viewportStore';

/** The tool dock: a glass strip floating at the top centre of the stage card. `narrow` (stage < 560 px): the "Apontar" tools move into "Mais ferramentas". */
export function StageToolbar({ narrow = false }: { narrow?: boolean }) {
  const tool = useEditor(s => s.tool);
  const rulers = useViewport((s) => s.rulers);
  const annotate = useAnnotateItems();
  const more: MenuItem[] = [
    { label: '+ Vetor', icon: 'vector', testId: 'add-vector', onSelect: () => addLayer('vector') },
    { label: '+ Procedural', icon: 'wand', testId: 'add-procedural', onSelect: () => addLayer('procedural') },
    { label: '+ Câmera', icon: 'camera', testId: 'add-camera', onSelect: () => addLayer('camera') },
    { label: '+ Null', icon: 'null', testId: 'add-null', onSelect: () => addLayer('null') },
    ...(narrow ? [{ separator: true } as MenuItem, { heading: 'Apontar ao agente' } as MenuItem, ...annotate] : []),
  ];
  // each tip names the key the user has now (remaps included) through its shortcutId; no key = no key in the tip
  return <div className="stage-dock glass" data-rulers={rulers} data-narrow={narrow} role="toolbar" aria-label="Adicionar camadas">
    <IconButton icon="cursor" aria-label="Seleção" shortcutId="select" on={tool === 'select'} onClick={() => useEditor.getState().setTool('select')} />
    <span className="tool-divider" />
    <IconButton icon="text" aria-label="+ Texto" shortcutId="add-text" onClick={() => addLayer('text')} />
    <IconButton icon="rect" aria-label="+ Retângulo" shortcutId="add-rect" onClick={() => addLayer('rect')} />
    <IconButton icon="circle" aria-label="+ Elipse" shortcutId="add-ellipse" onClick={() => addLayer('ellipse')} />
    <IconButton icon="cursor" aria-label="+ Cursor" onClick={() => addLayer('cursor')} />
    <IconButton icon="edit" aria-label="Caneta" shortcutId="pen" data-testid="pen-tool" on={tool === 'pen'} onClick={() => useEditor.getState().setTool(tool === 'pen' ? 'select' : 'pen')} />
    <IconButton icon="component" aria-label="+ Componente" data-testid="add-component" onClick={() => addLayer('component')} />
    <Menu label="Mais ferramentas" icon="more" compact items={more} />
    <span className="tool-divider" />
    <IconButton icon="upload" aria-label="Importar" data-testid="import" onClick={async () => { await importFiles(await pickFiles(ASSET_ACCEPT)); }} />
    <span className="tool-divider" />
    <ViewMenu />
    <AgentRequestsTools compact={narrow} />
  </div>;
}
