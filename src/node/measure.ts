/**
 * layer_measure: a layer's box, color and font at one time, computed from the model and the render's own geometry (the lint's
 * evaluator: parents, scene camera, 3D projection) — no pixels, no render. Answers "where is it, how big does it look, is it in
 * the frame" without taking a still.
 */
import { didYouMean } from '../model/closest';
import { evaluatedLayer } from '../model/interpolate';
import { cleanFontFamily, isLayerActive, layerLocalTime, sceneIndexAt } from '../model/project';
import type { Layer, Project } from '../model/schema';
import { bundledFamily } from '../render/textMetrics';
import { measureGeometry } from './lint';

export interface LayerMeasure {
  /** índice da cena (0 = primeira) */
  scene: number;
  sceneName: string;
  layerId: string;
  layerName: string;
  type: string;
  /** segundos do filme */
  at: number;
  /** segundos dentro da cena (at − início da cena) */
  localTime: number;
  /** a camada está no ar nesse instante (visível e dentro da sua janela) */
  active: boolean;
  /** a caixa no quadro, em px (já com pais, câmera e projeção 3D) */
  box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number; cx: number; cy: number };
  /** fração da caixa que está dentro do quadro (0 a 1) */
  inside: number;
  opacity: number;
  /** graus, na tela (pais e câmera incluídos) */
  rotation: number;
  color?: string;
  font?: { family: string; weight: number; size: number; screenSize: number; measured: boolean };
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * The layer (id or name) in the scene that holds film time `at`. Throws (pt-BR) when the layer is in other scenes only
 * ("está nas cenas 1, 3"), when it does not exist (with a "você quis dizer"), or when it only lives inside a composition.
 */
export function measureLayer(project: Project, q: { layer: string; at: number }): LayerMeasure {
  const si = sceneIndexAt(project, q.at);
  const scene = project.scenes[si];
  const match = (l: Layer) => l.id === q.layer || l.name === q.layer;
  const layer = scene.layers.find((l) => l.id === q.layer) ?? scene.layers.find(match);
  if (!layer) {
    const where = project.scenes.flatMap((s, i) => (s.layers.some(match) ? [i + 1] : []));
    if (where.length)
      throw new Error(`"${q.layer}" não está na cena ${si + 1} em ${q.at.toFixed(2)}s; está ${where.length > 1 ? 'nas cenas' : 'na cena'} ${where.join(', ')}`);
    if ((project.comps ?? []).some((c) => c.layers.some(match)))
      throw new Error(`"${q.layer}" é uma camada dentro de composição: meça a camada comp que a desenha`);
    const all = project.scenes.flatMap((s) => s.layers);
    const names = [...all.map((l) => l.name), ...all.map((l) => l.id)].filter(Boolean); // nomes primeiro: é o que a pessoa digita
    throw new Error(`camada "${q.layer}" não existe${didYouMean(q.layer, names)}`);
  }

  const lt = layerLocalTime(scene, layer, q.at);
  const { rect, matrix, opacity } = measureGeometry(project, layer, lt, scene);
  const { width: fw, height: fh } = project.settings;
  const w = rect.x1 - rect.x0;
  const h = rect.y1 - rect.y0;
  const area = w * h;
  const overlap = Math.max(0, Math.min(rect.x1, fw) - Math.max(rect.x0, 0)) * Math.max(0, Math.min(rect.y1, fh) - Math.max(rect.y0, 0));
  const cx = (rect.x0 + rect.x1) / 2;
  const cy = (rect.y0 + rect.y1) / 2;
  const inside = area > 1e-9 ? overlap / area : cx >= 0 && cx <= fw && cy >= 0 && cy <= fh ? 1 : 0;

  const m: LayerMeasure = {
    scene: si,
    sceneName: scene.name,
    layerId: layer.id,
    layerName: layer.name || layer.id,
    type: layer.type,
    at: q.at,
    localTime: r2(q.at - scene.start),
    active: isLayerActive(layer, lt),
    box: { x0: r1(rect.x0), y0: r1(rect.y0), x1: r1(rect.x1), y1: r1(rect.y1), w: r1(w), h: r1(h), cx: r1(cx), cy: r1(cy) },
    inside: r2(inside),
    opacity: r2(opacity),
    rotation: r1((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI),
  };

  // the evaluated props at that time (animated color, size…): the same ones the box was measured from
  const ev = evaluatedLayer(layer, lt, { scene });
  const props = ev.props as Record<string, unknown>;
  if (typeof props.color === 'string') m.color = props.color;
  if (ev.type === 'text') {
    const family = cleanFontFamily(ev.props.fontFamily);
    m.font = {
      family,
      weight: ev.props.fontWeight,
      size: r1(ev.props.fontSize),
      screenSize: r1(ev.props.fontSize * Math.hypot(matrix[2], matrix[3])),
      measured: !!bundledFamily(family),
    };
  }
  return m;
}

/** `"Título" (text) em 1.00s · cena 1 "Abre" +1.00 · caixa 340.0,880.0 → 740.0,1040.0 (400.0×160.0) · 100% no quadro · opacidade 1 · cor #ffffff · Inter 700 100 px (na tela 200 px)` */
export function formatMeasure(m: LayerMeasure): string {
  const b = m.box;
  const parts = [
    `"${m.layerName}" (${m.type}) em ${m.at.toFixed(2)}s`,
    `cena ${m.scene + 1} "${m.sceneName}" +${m.localTime.toFixed(2)}`,
    `caixa ${b.x0.toFixed(1)},${b.y0.toFixed(1)} → ${b.x1.toFixed(1)},${b.y1.toFixed(1)} (${b.w.toFixed(1)}×${b.h.toFixed(1)})`,
    `${Math.round(m.inside * 100)}% no quadro`,
    `opacidade ${m.opacity}`,
  ];
  if (!m.active) parts.splice(1, 0, 'fora do ar nesse instante');
  if (m.color) parts.push(`cor ${m.color}`);
  if (m.font) {
    const f = m.font;
    parts.push(`${f.family} ${f.weight} ${f.size} px (na tela ${f.screenSize} px)${f.measured ? '' : ' (estimada)'}`);
  }
  return parts.join(' · ');
}
