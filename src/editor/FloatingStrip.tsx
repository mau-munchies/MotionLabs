// Faixa flutuante (v1.5 C5): edição rápida acima do elemento selecionado no palco. Edita pelo mesmo caminho do Inspector
// (`setAnimatedValue` no tempo local da camada: vira keyframe se a propriedade já for animada). Nada daqui entra no render.
import { useLayoutEffect, useRef, useState } from 'react';
import { findLayer, setAnimatedValue } from '../model/project';
import { valueAt } from '../model/interpolate';
import type { Layer } from '../model/schema';
import { useEditor } from '../state/store';
import { askAboutLayer, useRequests } from './agentRequests';
import { importFiles } from './actions';
import { fontFamilies } from './fontFamilies';
import { IMAGE_EXTS, mediaFits, pointsBounds, stripFields, stripPlacement, VIDEO_EXTS } from './floatingStripLogic';
import { Icon } from './Icon';
import { onLayer } from './PropertiesPanel';
import { NumberField } from './ui';
import { hex6Of } from './ui/ColorField';
import { toast } from './ui/Toast';
import { useViewport } from './viewportStore';
import { RULER, worldToScreen, type View } from './viewport';

/** A camada selecionada, o tempo local dela e os cantos em px do projeto (`markerCorners` do Preview). */
export interface StripTarget { layer: Layer; localT: number; corners: [number, number][] }

const accept = (exts: string[]) => exts.map((e) => '.' + e).join(',');
const IMAGE_ACCEPT = accept(IMAGE_EXTS);
const VIDEO_ACCEPT = accept(VIDEO_EXTS);

/**
 * "Trocar mídia": importa o arquivo (sem criar camada) e aponta a camada para o asset novo, mantendo a largura (a altura
 * segue a proporção do asset novo). Vídeo novo começa do início (`trimIn` 0: o corte do clipe antigo não vale para o novo).
 * Tipo diferente do da camada → aviso e `false`, conferido ANTES de importar (nada entra no projeto nem no desfazer).
 */
export async function replaceLayerMedia(layerId: string, file: File): Promise<boolean> {
  const hit = findLayer(useEditor.getState().project, layerId);
  if (!hit || (hit.layer.type !== 'image' && hit.layer.type !== 'video')) return false;
  const kind = hit.layer.type;
  const wrong = () => toast(kind === 'video' ? 'Esta camada é um vídeo: escolha um arquivo de vídeo.' : 'Esta camada é uma imagem: escolha um arquivo de imagem.', 'info');
  if (!mediaFits(kind, file.name)) { wrong(); return false; }
  const [asset] = await importFiles([file], { addLayers: false });
  if (!asset) return false; // importFiles já avisou o motivo na barra de status
  const fits = kind === 'video' ? asset.type === 'video' : asset.type === 'image' || asset.type === 'svg';
  if (!fits) { wrong(); return false; } // a extensão enganou (o servidor leu outro tipo): o asset já entrou, mas ao menos a camada fica como estava
  let swapped = false;
  useEditor.getState().commit(onLayer(layerId, (l) => {
    if (l.type !== kind) return;
    swapped = true;
    l.props.assetId = asset.id;
    if (l.type === 'video') l.props.trimIn = 0;
    if (asset.width && asset.height) l.props.height = Math.max(1, Math.round((l.props.width * asset.height) / asset.width));
  }));
  if (!swapped) toast('A camada mudou de tipo enquanto o arquivo entrava: nada foi trocado.', 'info');
  return swapped;
}

export function FloatingStrip({ view, target }: { view: View; target: StripTarget | null }) {
  const dragging = useEditor((s) => s.gesture !== null);
  const playing = useEditor((s) => s.playing);
  const pathEditing = useEditor((s) => s.pathEdit !== null);
  const annotating = useRequests((s) => s.mode !== null);
  const project = useEditor((s) => s.project);
  const rulers = useViewport((s) => s.rulers);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, areaW: 0, areaH: 0 });

  const shown = !!target && !dragging && !playing && !pathEditing && !annotating;
  // mede a faixa e a área do palco (o pai) a cada render: a posição depende do tamanho real dos campos
  useLayoutEffect(() => {
    const el = ref.current, area = el?.parentElement;
    if (!el || !area) return;
    const next = { w: el.offsetWidth, h: el.offsetHeight, areaW: area.clientWidth, areaH: area.clientHeight };
    setSize((s) => (s.w === next.w && s.h === next.h && s.areaW === next.areaW && s.areaH === next.areaH ? s : next));
  });
  if (!shown || !target || target.corners.length < 3) return null;

  const { layer, localT } = target;
  const id = layer.id, fps = project.settings.fps;
  const fields = stripFields(layer);
  const place = stripPlacement(pointsBounds(target.corners.map((p) => worldToScreen(view, p))), { w: size.w, h: size.h }, { w: size.areaW, h: size.areaH }, rulers ? RULER : 0);
  const edit = (prop: string, v: number | string) => useEditor.getState().commit(onLayer(id, (l) => setAnimatedValue(l, prop, v, localT, fps)), `${id}:${prop}`);
  const num = (prop: string) => Number(valueAt(layer, prop, localT));
  const colorField = (testId: string, title: string) => {
    const value = String(valueAt(layer, 'color', localT));
    return (
      <label className="chip strip-color" title={title}>
        <span className="dotc" style={{ background: value }} />
        <input type="color" data-testid={testId} aria-label={title} value={hex6Of(value)} onChange={(e) => edit('color', e.target.value)} />
      </label>
    );
  };
  const families = layer.type === 'text' ? fontFamilies(project) : [];

  return (
    <div
      ref={ref}
      className="strip"
      role="toolbar"
      aria-label="Edição rápida"
      data-testid="floating-strip"
      data-below={place.below}
      style={{ left: place.x, top: place.y, visibility: size.w ? 'visible' : 'hidden' }}
    >
      {layer.type === 'text' && fields.includes('font') && (
        <select className="strip-font" data-testid="strip-font" aria-label="Fonte" title="Fonte" value={layer.props.fontFamily}
          onChange={(e) => useEditor.getState().commit(onLayer(id, (l) => void (l.type === 'text' && (l.props.fontFamily = e.target.value))), `${id}:font`)}>
          {(families.includes(layer.props.fontFamily) ? families : [layer.props.fontFamily, ...families]).map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      )}
      {fields.includes('size') && (
        <NumberField label="Tam." value={num('props.fontSize')} min={1} step={1} precision={0} testId="strip-size" tooltip="Tamanho da fonte em pixels do vídeo" onChange={(v) => edit('props.fontSize', v)} />
      )}
      {fields.includes('weight') && (
        <NumberField label="Peso" value={num('props.fontWeight')} min={100} max={900} step={50} precision={0} testId="strip-weight" tooltip="Espessura da fonte (100–900)" onChange={(v) => edit('props.fontWeight', v)} />
      )}
      {fields.includes('color') && colorField('strip-color', 'Cor do texto')}
      {fields.includes('fill') && colorField('strip-fill', 'Preenchimento')}
      {fields.includes('opacity') && (
        <NumberField label="Opac." suffix="%" value={num('opacity') * 100} min={0} max={100} step={1} precision={0} testId="strip-opacity" tooltip="0 = invisível, 100 = totalmente visível" onChange={(v) => edit('opacity', v / 100)} />
      )}
      {fields.includes('media') && (
        <>
          <button className="chip" data-testid="strip-media" title="Trocar o arquivo desta camada" onClick={() => fileRef.current?.click()}><Icon name="image" size={14} />Trocar mídia</button>
          <input ref={fileRef} type="file" hidden data-testid="strip-media-input" accept={layer.type === 'video' ? VIDEO_ACCEPT : IMAGE_ACCEPT}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void replaceLayerMedia(id, f); }} />
        </>
      )}
      {fields.length > 0 && <span className="vsep" />}
      <button className="chip" data-testid="strip-move" aria-label="Apontar para onde mover" title="Arraste até onde a camada deve ir"
        onClick={() => toast('Arraste do botão até onde a camada deve ir', 'info')}><Icon name="arrow" size={14} /></button>
      <button className="chip ask" data-testid="strip-ask" title="Pedir ao agente sobre esta camada" onClick={() => void askAboutLayer(id)}><Icon name="comment" size={14} />Pedir ao agente…</button>
    </div>
  );
}
