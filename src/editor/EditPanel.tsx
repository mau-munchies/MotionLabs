// "Edição" section of the inspector: NLE operations on the selected layer (same ops as the SDK and MCP timeline_edit).
import type { Layer, Scene } from '../model/schema';
import { nextClip } from '../sdk/edit';
import { useEditor } from '../state/store';
import { closeGapAtPlayhead, rippleDeleteSelection, splitAtPlayhead, transitionToNext } from './actions';
import { Section } from './ui';

export function EditPanel({ layer, scene }: { layer: Layer; scene: Scene }) {
  const time = useEditor((s) => s.time);
  const t = time - scene.start;
  const inside = t > layer.start && t < layer.start + layer.duration;
  let next: Layer | null = null;
  try {
    next = nextClip(scene, layer);
  } catch {
    next = null;
  }
  return (
    <Section title="Edição">
      <div className="row" style={{ flexWrap: 'wrap', marginTop: 4 }}>
        <button className="small" data-testid="split" disabled={!inside} title="Divide a camada em duas no cursor (Ctrl+Shift+D); vídeo continua do mesmo frame" onClick={() => splitAtPlayhead()}>
          Dividir no cursor
        </button>
        <button className="small" data-testid="ripple-delete" title="Remove e puxa o que vem depois (a cena encurta)" onClick={() => rippleDeleteSelection()}>
          Excluir com ripple
        </button>
        <button className="small" data-testid="close-gap" title="Fecha o vão vazio sob o cursor nesta cena" onClick={() => closeGapAtPlayhead()}>
          Fechar vão
        </button>
      </div>
      {next ? (
        <>
          <p className="muted small-text">Transição para “{next.name}”:</p>
          <div className="row" style={{ flexWrap: 'wrap', marginTop: 4 }}>
            <button className="small" data-testid="transition-crossfade" title="O próximo clipe se sobrepõe e aparece por cima (0.5 s)" onClick={() => transitionToNext('crossfade')}>Fusão</button>
            <button className="small" data-testid="transition-dip" title="Escurece até o preto e o próximo nasce dele" onClick={() => transitionToNext('dip')}>Mergulho</button>
            <button className="small" data-testid="transition-whip" title="Sai voando para o lado e o próximo chega do outro" onClick={() => transitionToNext('whip')}>Chicote</button>
            <button className="small" data-testid="transition-cut" title="Encosta o próximo clipe no fim deste" onClick={() => transitionToNext('cut')}>Corte seco</button>
          </div>
        </>
      ) : null}
      {layer.type === 'video' && <p className="muted small-text">Slip: arraste a barra do vídeo na timeline com Alt para mudar o trecho do clipe sem movê-la.</p>}
    </Section>
  );
}
