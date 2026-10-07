import { useEffect, useState } from 'react';
import { useEditor } from '../state/store';
import { openProjectDir, pickFiles } from './actions';
import { api } from './api';
import { Modal } from './ui';

export function OpenDialog({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<{ name: string; dir: string; modified: number }[] | null>(null);
  const [path, setPath] = useState('');
  const [error, setError] = useState('');
  const [projectsDir, setProjectsDir] = useState('');

  useEffect(() => {
    api.listProjects().then(setList, (e) => setError(e.message));
    api.config().then((c) => setProjectsDir(c.projectsDir), () => undefined);
  }, []);

  const confirmDiscard = () => !useEditor.getState().dirty || confirm('Há alterações não salvas. Descartar?');

  const open = async (dir: string) => {
    if (!confirmDiscard()) return;
    try {
      await openProjectDir(dir);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const importZip = async () => {
    const [file] = await pickFiles('.zip', false);
    if (!file || !confirmDiscard()) return;
    try {
      const res = await api.importZip(file);
      useEditor.getState().loadProject(res.project, res.dir, res.dir);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal title="Abrir projeto" onClose={onClose}>
      <p className="muted">Projetos em <code>{projectsDir}</code></p>
      <div className="project-list">
        {list === null && <div className="muted">Carregando…</div>}
        {list?.length === 0 && <div className="muted">Nenhum projeto salvo ainda.</div>}
        {list?.map((p) => (
          <button key={p.dir} className="project-item" onClick={() => void open(p.dir)}>
            <strong>{p.name}</strong>
            <span className="muted">{new Date(p.modified).toLocaleString()}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <input
          placeholder="…ou cole o caminho de uma pasta .motion"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          style={{ flex: 1 }}
        />
        <button onClick={() => void open(path)} disabled={!path}>Abrir pasta</button>
      </div>
      <div className="row">
        <button onClick={() => void importZip()}>Importar projeto .zip</button>
      </div>
      {error && <div className="error">{error}</div>}
    </Modal>
  );
}
