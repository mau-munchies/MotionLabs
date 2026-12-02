// Prévia de uma mudança do agente: o projeto de um ponto do histórico, pronto para desenhar num canvas pequeno.
// Assets que o projeto de hoje já não tem (o agente os apagou depois) não podem quebrar o desenho: viram um retângulo
// cinza do mesmo tamanho com o nome do arquivo por cima. Só para a prévia — nunca é gravado.
import { parseProject, type Asset, type Layer, type Project } from '../model/schema';
import { CONTENT } from './contentDefaults';

const MISSING_COLOR = CONTENT.missingAsset;
/** tamanho do nome do arquivo, como fração da altura do quadro */
const LABEL_SIZE = 0.06;

function stand(layer: Layer, name: string, height: number): Layer[] {
  if (layer.type !== 'image' && layer.type !== 'video') return [layer];
  const { width: w, height: h } = layer.props;
  // o que anima por `props.…` (largura, tempo…) não vale para o retângulo; o resto (posição, escala, opacidade) fica
  const keyframes = Object.fromEntries(Object.entries(layer.keyframes).filter(([path]) => !path.startsWith('props.')));
  const { props: _props, type: _type, ...base } = layer;
  const box = {
    ...base,
    keyframes,
    type: 'shape' as const,
    props: { shape: 'rect' as const, width: w, height: h, color: MISSING_COLOR, cornerRadius: 0, strokeColor: MISSING_COLOR, strokeWidth: 0 },
  };
  const label = {
    ...base,
    id: `${layer.id}~nome`,
    name: `${layer.name} · arquivo`,
    keyframes,
    type: 'text' as const,
    props: { content: name, fontFamily: 'Inter', fontSize: Math.max(8, Math.round(height * LABEL_SIZE)), fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, align: 'center' as const, color: CONTENT.white },
  };
  return [box, label];
}

/**
 * `raw` (o JSON de um ponto do histórico) lido como projeto; `null` se não for legível. Camadas `image`/`video` cujo
 * asset não está em `liveAssetIds` viram um retângulo cinza do mesmo tamanho e posição, com o nome do asset logo acima.
 */
export function previewProject(raw: unknown, liveAssetIds: ReadonlySet<string>): Project | null {
  let project: Project;
  try {
    project = parseProject(raw);
  } catch {
    return null;
  }
  const names = new Map<string, string>(project.assets.map((a: Asset) => [a.id, a.originalName]));
  const fix = (layers: Layer[]): Layer[] =>
    layers.flatMap((l) =>
      (l.type === 'image' || l.type === 'video') && !liveAssetIds.has(l.props.assetId) ? stand(l, names.get(l.props.assetId) ?? l.props.assetId, project.settings.height) : [l],
    );
  return {
    ...project,
    scenes: project.scenes.map((s) => ({ ...s, layers: fix(s.layers) })),
    comps: project.comps.map((c) => ({ ...c, layers: fix(c.layers) })),
  };
}
