// Faixa flutuante (v1.5 C5): edição rápida acima do elemento selecionado no palco. Edita pelo mesmo caminho do Inspector
// (`setAnimatedValue` no tempo local da camada: vira keyframe se a propriedade já for animada). Nada daqui entra no render.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { findLayer, setAnimatedValue } from '../model/project';
import { valueAt } from '../model/interpolate';
import type { Layer } from '../model/schema';
import { isEditLocked, notifyLocked, useEditor } from '../state/store';
import { askAboutLayer, askToMove, useRequests } from './agentRequests';
import { uploadAssetFile } from './actions';
import { fontFamilies } from './fontFamilies';
import { IMAGE_EXTS, mediaFits, moveTarget, pointsBounds, stripFields, stripPlacement, VIDEO_EXTS, withRotHandle } from './floatingStripLogic';
import { Icon } from './Icon';
import { durMs } from './motion';
import { onLayer } from './PropertiesPanel';
import { NumberField } from './ui';
import { hex6Of } from './ui/ColorField';
import { leaveGhost } from './ui/overlay';
import { toast } from './ui/Toast';
import { STAGE_BOTTOM_INSET, STAGE_ROW_EXTRA, STAGE_TOP_INSET } from './layoutMath';
import { useViewport } from './viewportStore';
import { RULER, screenToWorld, worldToScreen, type Pt, type View } from './viewport';

/** A camada selecionada, o tempo local dela e os cantos em px do projeto (`markerCorners` do Preview). */
export interface StripTarget { layer: Layer; localT: number; corners: [number, number][] }

const accept = (exts: string[]) => exts.map((e) => '.' + e).join(',');
const IMAGE_ACCEPT = accept(IMAGE_EXTS);
const VIDEO_ACCEPT = accept(VIDEO_EXTS);

/**
 * "Trocar mídia": sobe o arquivo e, num passo só do Desfazer, põe o asset no projeto e aponta a camada para ele, mantendo a
 * largura (a altura segue a proporção do asset novo). Vídeo novo começa do início (`trimIn` 0: o corte do clipe antigo não
 * vale para o novo). Tipo diferente do da camada → aviso e `false`, conferido ANTES de subir; com o agente gravando (trava),
 * nada sobe. Se a trava ligar durante o envio, o commit é recusado inteiro: nem asset solto, nem camada apontando para o nada.
 */
export async function replaceLayerMedia(layerId: string, file: File): Promise<boolean> {
  const st = useEditor.getState();
  const hit = findLayer(st.project, layerId);
  if (!hit || (hit.layer.type !== 'image' && hit.layer.type !== 'video')) return false;
  const kind = hit.layer.type;
  const wrong = () => toast(kind === 'video' ? 'Esta camada é um vídeo: escolha um arquivo de vídeo.' : 'Esta camada é uma imagem: escolha um arquivo de imagem.', 'info');
  if (!mediaFits(kind, file.name)) { wrong(); return false; }
  if (isEditLocked(st)) { notifyLocked(); return false; }
  let up: Awaited<ReturnType<typeof uploadAssetFile>>;
  try {
    up = await uploadAssetFile(file);
  } catch (e) {
    toast(`Falha ao importar ${file.name}: ${(e as Error).message}`, 'error');
    return false;
  }
  const { asset, existing } = up;
  const fits = kind === 'video' ? asset.type === 'video' : asset.type === 'image' || asset.type === 'svg';
  if (!fits) { wrong(); return false; } // a extensão enganou (o servidor leu outro tipo): nada entra no projeto
  let swapped = false;
  const ok = useEditor.getState().commit((p) => {
    const l = findLayer(p, layerId)?.layer;
    if (!l || l.type !== kind) return;
    swapped = true;
    if (!existing) p.assets.push(asset);
    l.props.assetId = asset.id;
    if (l.type === 'video') l.props.trimIn = 0;
    if (asset.width && asset.height) l.props.height = Math.max(1, Math.round((l.props.width * asset.height) / asset.width));
  });
  if (ok) return true;
  if (!swapped) toast('A camada mudou de tipo enquanto o arquivo entrava: nada foi trocado.', 'info');
  return false; // swapped but refused: the agent lock (its notice showed), or the same file again (nothing to change)
}

/** Arraste mínimo (px de tela) para valer como "apontar para mover"; menos que isso é um clique. */
const MOVE_MIN_DRAG = 8;
const MOVE_HINT = 'Arraste do botão até onde a camada deve ir';
/** the cascade stops growing here: a long strip does not take longer than 8 steps to be all there */
const STAGGER_MAX = 8;

export function FloatingStrip({ view, target }: { view: View; target: StripTarget | null }) {
  const dragging = useEditor((s) => s.gesture !== null);
  const playing = useEditor((s) => s.playing);
  const pathEditing = useEditor((s) => s.pathEdit !== null);
  const annotating = useRequests((s) => s.mode !== null);
  const project = useEditor((s) => s.project);
  const rulers = useViewport((s) => s.rulers);
  const crowded = useViewport((s) => s.crowded);
  const phone = useViewport((s) => s.phone);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, areaW: 0, areaH: 0 });
  // "apontar para mover": `pt` é o ponteiro em px da área do palco; `start` o ponto de tela onde o botão foi apertado
  const [aim, setAim] = useState<{ pt: Pt } | null>(null);
  const start = useRef<Pt>([0, 0]);

  const shown = !!target && !dragging && !playing && !pathEditing && !annotating;
  // mede a faixa e a área do palco (o pai) a cada render: a posição depende do tamanho real dos campos
  useLayoutEffect(() => {
    const el = ref.current, area = el?.parentElement;
    if (!el || !area) return;
    const next = { w: el.offsetWidth, h: el.offsetHeight, areaW: area.clientWidth, areaH: area.clientHeight };
    setSize((s) => (s.w === next.w && s.h === next.h && s.areaW === next.areaW && s.areaH === next.areaH ? s : next));
  });
  // the exit (--dur-close, --ease-in): a copy of the last frame plays it (leaveGhost) when the strip goes away — deselected, dragged,
  // playing. The cleanup of the ref runs while the element is still in the page (an effect of this component would run after the
  // strip is already gone: the component stays mounted and just returns null)
  const attach = useCallback((el: HTMLDivElement | null) => {
    ref.current = el;
    if (el) return () => leaveGhost(el, durMs('close'));
  }, []);
  const aiming = aim !== null;
  useEffect(() => {
    if (!shown) setAim(null); // a faixa sumiu no meio do gesto (seleção trocada, reprodução...): a seta não fica pendurada
  }, [shown]);
  useEffect(() => {
    if (!aiming) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAim(null); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [aiming]);
  if (!shown || !target || target.corners.length < 3) return null;

  const { layer, localT } = target;
  const id = layer.id, fps = project.settings.fps;
  const fields = stripFields(layer);
  const place = stripPlacement(pointsBounds(withRotHandle(target.corners.map((p) => worldToScreen(view, p)))), { w: size.w, h: size.h }, { w: size.areaW, h: size.areaH }, rulers ? RULER : 0, phone ? { top: 0, bottom: 0 } : { top: STAGE_TOP_INSET + (crowded ? STAGE_ROW_EXTRA : 0), bottom: STAGE_BOTTOM_INSET });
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
  const areaPt = (e: React.PointerEvent): Pt => {
    const r = ref.current!.parentElement!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const center = (() => { const b = pointsBounds(target.corners); return [b.x + b.w / 2, b.y + b.h / 2] as Pt; })();
  const aimDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = [e.clientX, e.clientY];
    setAim({ pt: areaPt(e) });
  };
  const aimMove = (e: React.PointerEvent) => { if (aim) setAim({ pt: areaPt(e) }); };
  const aimUp = (e: React.PointerEvent) => {
    if (!aim) return; // Esc já cancelou
    setAim(null);
    if (Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) < MOVE_MIN_DRAG) { toast(MOVE_HINT, 'info'); return; }
    const { width, height } = project.settings;
    const { from, to } = moveTarget(center, screenToWorld(view, areaPt(e)), { w: width, h: height });
    void askToMove(id, from, to);
  };
  const families = layer.type === 'text' ? fontFamilies(project) : [];

  const arrowFrom = worldToScreen(view, center);
  // one group per control: each rises a step after the one before (--i × --stagger, the `.strip > *` rule in styles.css)
  const groups: [string, ReactNode][] = [];
  if (layer.type === 'text' && fields.includes('font')) {
    groups.push(['font', (
      <select className="strip-font" data-testid="strip-font" aria-label="Fonte" title="Fonte" value={layer.props.fontFamily}
        onChange={(e) => useEditor.getState().commit(onLayer(id, (l) => void (l.type === 'text' && (l.props.fontFamily = e.target.value))), `${id}:font`)}>
        {(families.includes(layer.props.fontFamily) ? families : [layer.props.fontFamily, ...families]).map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
    )]);
  }
  if (fields.includes('size')) groups.push(['size', <NumberField label="Tam." value={num('props.fontSize')} min={1} step={1} precision={0} testId="strip-size" tooltip="Tamanho da fonte em pixels do vídeo" onChange={(v) => edit('props.fontSize', v)} />]);
  if (fields.includes('weight')) groups.push(['weight', <NumberField label="Peso" value={num('props.fontWeight')} min={100} max={900} step={50} precision={0} testId="strip-weight" tooltip="Espessura da fonte (100–900)" onChange={(v) => edit('props.fontWeight', v)} />]);
  if (fields.includes('color')) groups.push(['color', colorField('strip-color', 'Cor do texto')]);
  if (fields.includes('fill')) groups.push(['fill', colorField('strip-fill', 'Preenchimento')]);
  if (fields.includes('opacity')) groups.push(['opacity', <NumberField label="Opac." suffix="%" value={num('opacity') * 100} min={0} max={100} step={1} precision={0} testId="strip-opacity" tooltip="0 = invisível, 100 = totalmente visível" onChange={(v) => edit('opacity', v / 100)} />]);
  if (fields.includes('media')) {
    groups.push(['media', (
      <>
        <button className="chip" data-testid="strip-media" title="Trocar o arquivo desta camada" onClick={() => fileRef.current?.click()}><Icon name="image" size={14} />Trocar mídia</button>
        <input ref={fileRef} type="file" hidden data-testid="strip-media-input" accept={layer.type === 'video' ? VIDEO_ACCEPT : IMAGE_ACCEPT}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void replaceLayerMedia(id, f); }} />
      </>
    )]);
  }
  if (fields.length > 0) groups.push(['sep', <span className="vsep" />]);
  groups.push(['move', (
    <button className="chip" data-testid="strip-move" aria-label="Apontar para onde mover" title="Arraste até onde a camada deve ir"
      onPointerDown={aimDown} onPointerMove={aimMove} onPointerUp={aimUp} onPointerCancel={() => setAim(null)}
      onClick={(e) => { if (e.detail === 0) toast(MOVE_HINT, 'info'); }}><Icon name="arrow" size={14} /></button>
  )]);
  groups.push(['ask', <button className="chip ask" data-testid="strip-ask" title="Pedir ao agente sobre esta camada" onClick={() => void askAboutLayer(id)}><Icon name="comment" size={14} />Pedir ao agente…</button>]);

  return (
    <>
    <div
      ref={attach}
      className="strip"
      role="toolbar"
      aria-label="Edição rápida"
      data-testid="floating-strip"
      data-below={place.below}
      style={{ left: place.x, top: place.y, visibility: size.w ? 'visible' : 'hidden' }}
    >
      {groups.map(([key, node], i) => <span key={key} className="sg" style={{ '--i': Math.min(i, STAGGER_MAX) } as CSSProperties}>{node}</span>)}
    </div>
    {aim && (
      <svg className="move-aim" data-testid="move-arrow" width={size.areaW} height={size.areaH} aria-hidden>
        <path d={`M${arrowFrom[0]},${arrowFrom[1]} L${aim.pt[0]},${aim.pt[1]}`} />
        <circle cx={arrowFrom[0]} cy={arrowFrom[1]} r={4} />
        <circle cx={aim.pt[0]} cy={aim.pt[1]} r={6} />
      </svg>
    )}
    </>
  );
}
