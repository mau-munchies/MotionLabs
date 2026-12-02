/**
 * "O que está na tela?": as camadas visíveis em um instante ou numa janela do filme, com o tempo do FILME e o tempo local
 * da CENA separados (o erro mais comum de quem edita à mão). Puro: só lê o projeto.
 */
import { didYouMean } from './closest';
import { EPS, isLayerActive, layerLocalTime, sceneIndexAt } from './project';
import type { Project } from './schema';

export interface QueryHit {
  scene: number;
  sceneName: string;
  layerId: string;
  layerName: string;
  type: string;
  /** segundos do filme em que a camada entra e sai (cortada pelo fim da cena) */
  filmStart: number;
  filmEnd: number;
  /** segundos dentro da cena em que a camada entra */
  localStart: number;
  /** props com keyframes cujo intervalo [primeiro, último] cruza a janela pedida, em segundos do filme */
  animating: { prop: string; from: number; to: number }[];
  path: string;
}

export interface TimelineQuery {
  at?: number;
  from?: number;
  to?: number;
  layer?: string;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * What is on screen at `at`, or anywhere between `from` and `to` (seconds of the film): one hit per visible layer, scene by
 * scene, back to front, with film time (`filmStart`/`filmEnd`) and scene-local time (`localStart`) apart, and the props whose
 * keyframes cross the window (`animating`, in film seconds). `layer` (id or name) keeps only that layer; an unknown one throws
 * with a "você quis dizer" suggestion. Times rounded to 3 places.
 */
export function timelineQuery(project: Project, q: TimelineQuery): QueryHit[] {
  const a = q.at ?? q.from;
  const b = q.at ?? q.to;
  if (a === undefined || b === undefined) throw new Error('passe at, ou from e to');
  if (b < a) throw new Error(`from (${a}) vem depois de to (${b})`);
  const point = a === b;

  if (q.layer !== undefined) {
    const layers = project.scenes.flatMap((s) => s.layers);
    const all = [...layers.map((l) => l.name), ...layers.map((l) => l.id)].filter(Boolean); // nomes primeiro: é o que a pessoa digita
    if (!all.includes(q.layer)) throw new Error(`camada "${q.layer}" não existe${didYouMean(q.layer, all)}`);
  }

  const hits: QueryHit[] = [];
  const only = point ? [sceneIndexAt(project, a)] : project.scenes.map((_, i) => i);
  for (const i of only) {
    const scene = project.scenes[i];
    if (!scene) continue;
    const sceneEnd = scene.start + scene.duration;
    if (!point && !(scene.start <= b + EPS && sceneEnd > a + EPS)) continue;
    scene.layers.forEach((layer, j) => {
      if (q.layer !== undefined && layer.id !== q.layer && layer.name !== q.layer) return;
      const filmStart = scene.start + layer.start;
      const filmEnd = Math.min(filmStart + layer.duration, sceneEnd);
      const on = point
        ? a < sceneEnd - EPS && isLayerActive(layer, layerLocalTime(scene, layer, a))
        : layer.visible && filmStart <= b + EPS && filmEnd > a + EPS && filmEnd > filmStart + EPS;
      if (!on) return;
      const animating: QueryHit['animating'] = [];
      for (const [prop, keys] of Object.entries(layer.keyframes)) {
        if (!keys || keys.length < 2) continue;
        const from = filmStart + keys[0].time;
        const to = filmStart + keys[keys.length - 1].time;
        if (to > from + EPS && from <= b + EPS && to >= a - EPS) animating.push({ prop, from: r3(from), to: r3(to) });
      }
      hits.push({
        scene: i,
        sceneName: scene.name,
        layerId: layer.id,
        layerName: layer.name || layer.id,
        type: layer.type,
        filmStart: r3(filmStart),
        filmEnd: r3(filmEnd),
        localStart: r3(layer.start),
        animating,
        path: `scenes[${i}].layers[${j}]`,
      });
    });
  }
  return hits;
}

/** The hits as text, one line per layer (`1.200–3.000 s (cena 2 "Abre" +0.200) "Título" text · animando x 1.2–1.8 · scenes[1].layers[3]`), or `nada na tela nesse trecho`. */
export function formatTimelineQuery(hits: QueryHit[], _q?: TimelineQuery): string {
  if (!hits.length) return 'nada na tela nesse trecho';
  return hits
    .map((h) => {
      const anim = h.animating.length ? ` · animando ${h.animating.map((p) => `${p.prop} ${p.from}–${p.to}`).join(', ')}` : '';
      return `${h.filmStart.toFixed(3)}–${h.filmEnd.toFixed(3)} s (cena ${h.scene + 1} "${h.sceneName}" +${h.localStart.toFixed(3)}) "${h.layerName}" ${h.type}${anim} · ${h.path}`;
    })
    .join('\n');
}
