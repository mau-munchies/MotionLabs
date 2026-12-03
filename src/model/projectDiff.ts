// Diff puro, por camada, entre dois projetos (JSON cru, possivelmente inválido).
// Usado por recusas de conflito e entradas de histórico: diz O QUE mudou, sem render e sem I/O.

export type ChangeKind = 'added' | 'removed' | 'moved' | 'animated' | 'retimed' | 'retyped' | 'recoloured' | 'restyled';

/** Sem `layerId`, a mudança é da cena: `added`, `removed` ou `retimed`. */
export interface LayerChange {
  scene: string;
  /** id da cena (o nome pode se repetir ou mudar); presente sempre que a cena tem `id` */
  sceneId?: string;
  layerId?: string;
  layerName?: string;
  kinds: ChangeKind[];
}

export interface ProjectChanges {
  layers: LayerChange[];
  settings: boolean;
  assets: { added: string[]; removed: string[] };
}

type Rec = Record<string, unknown>;

const KIND_ORDER: ChangeKind[] = ['added', 'removed', 'moved', 'animated', 'retimed', 'retyped', 'recoloured', 'restyled'];
const MOVED = new Set(['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'rotationX', 'rotationY', 'z', 'anchorX', 'anchorY', 'motionPath', 'parent']);
const ANIMATED = new Set(['keyframes', 'expressions', 'presetIn', 'presetOut']);
const RETIMED = new Set(['start', 'duration']);
const COLOUR = /colou?r|fill|stroke|gradient/i;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
const idOf = (r: Rec): string | undefined => (typeof r.id === 'string' ? r.id : undefined);
const nameOf = (r: Rec, fallback = ''): string => (typeof r.name === 'string' ? r.name : fallback);

function classifyField(key: string): ChangeKind {
  if (MOVED.has(key)) return 'moved';
  if (ANIMATED.has(key)) return 'animated';
  if (RETIMED.has(key)) return 'retimed';
  return 'restyled';
}

function classifyProp(key: string): ChangeKind {
  if (key === 'animator') return 'animated';
  if (key === 'content') return 'retyped';
  if (COLOUR.test(key)) return 'recoloured';
  return 'restyled';
}

function changedKeys(a: Rec, b: Rec): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k]));
}

function layerKinds(before: Rec, after: Rec): ChangeKind[] {
  const kinds = new Set<ChangeKind>();
  for (const key of changedKeys(before, after)) {
    if (key === 'id') continue;
    if (key === 'props' && isRec(before.props ?? {}) && isRec(after.props ?? {})) {
      for (const p of changedKeys((before.props ?? {}) as Rec, (after.props ?? {}) as Rec)) kinds.add(classifyProp(p));
    } else kinds.add(classifyField(key));
  }
  return KIND_ORDER.filter((k) => kinds.has(k));
}

function sceneRetimed(before: Rec, after: Rec): boolean {
  return !same(before.start, after.start) || !same(before.duration, after.duration);
}

function assetIds(p: unknown): string[] {
  const out: string[] = [];
  if (isRec(p)) for (const a of list(p.assets)) { const id = idOf(a); if (id !== undefined) out.push(id); }
  return out;
}

export function diffProjects(before: unknown, after: unknown): ProjectChanges {
  const a: Rec = isRec(before) ? before : {};
  const b: Rec = isRec(after) ? after : {};
  const layers: LayerChange[] = [];

  const scenesA = list(a.scenes);
  const scenesB = list(b.scenes);
  const sceneA = new Map<string, Rec>();
  for (const s of scenesA) { const id = idOf(s); if (id !== undefined) sceneA.set(id, s); }
  const idsB = new Set<string>();
  for (const s of scenesB) { const id = idOf(s); if (id !== undefined) idsB.add(id); }

  for (const sb of scenesB) {
    const sid = idOf(sb);
    const sa = sid !== undefined ? sceneA.get(sid) : undefined;
    const scene = nameOf(sb, sid ?? '');
    const sceneId = sid !== undefined ? { sceneId: sid } : {};
    if (!sa) { layers.push({ scene, ...sceneId, kinds: ['added'] }); continue; }
    if (sceneRetimed(sa, sb)) layers.push({ scene, ...sceneId, kinds: ['retimed'] });
    const byId = new Map<string, Rec>();
    for (const l of list(sa.layers)) { const id = idOf(l); if (id !== undefined) byId.set(id, l); }
    const seen = new Set<string>();
    for (const lb of list(sb.layers)) {
      const id = idOf(lb);
      const la = id !== undefined ? byId.get(id) : undefined;
      if (id !== undefined) seen.add(id);
      const entry = (kinds: ChangeKind[]): LayerChange => ({ scene, ...sceneId, ...(id !== undefined ? { layerId: id } : {}), layerName: nameOf(lb), kinds });
      if (!la) { layers.push(entry(['added'])); continue; }
      const kinds = layerKinds(la, lb);
      if (kinds.length) layers.push(entry(kinds));
    }
    for (const [id, la] of byId) {
      if (!seen.has(id)) layers.push({ scene, ...sceneId, layerId: id, layerName: nameOf(la), kinds: ['removed'] });
    }
  }
  for (const sa of scenesA) {
    const sid = idOf(sa);
    if (sid === undefined || !idsB.has(sid)) layers.push({ scene: nameOf(sa, sid ?? ''), ...(sid !== undefined ? { sceneId: sid } : {}), kinds: ['removed'] });
  }

  const idsAssetsA = assetIds(a);
  const idsAssetsB = assetIds(b);
  return {
    layers,
    settings: !same(a.settings, b.settings),
    assets: {
      added: idsAssetsB.filter((id) => !idsAssetsA.includes(id)),
      removed: idsAssetsA.filter((id) => !idsAssetsB.includes(id)),
    },
  };
}

/** o que cada tipo de mudança diz, em linguagem de gente (listagem do agente e aba Agente) */
export const KIND_LABEL: Record<ChangeKind, string> = {
  added: 'adicionada',
  removed: 'removida',
  moved: 'movida',
  animated: 'animada',
  retimed: 'tempo alterado',
  retyped: 'texto alterado',
  recoloured: 'recolorida',
  restyled: 'estilo alterado',
};

function lineOf(c: LayerChange): string {
  const what = c.kinds.map((k) => KIND_LABEL[k]).join(', ');
  if (c.layerId === undefined && c.layerName === undefined) return `cena "${c.scene}": ${what}`;
  const layer = c.layerName ? `"${c.layerName}"` : '';
  const id = c.layerId !== undefined ? `(${c.layerId})` : '';
  return `cena "${c.scene}" · ${[layer, id].filter(Boolean).join(' ')}: ${what}`;
}

export function formatChanges(c: ProjectChanges, max = 12): string {
  const lines = c.layers.slice(0, max).map(lineOf);
  if (c.settings) lines.push('configurações alteradas');
  if (c.assets.added.length) lines.push(`assets adicionados: ${c.assets.added.join(', ')}`);
  if (c.assets.removed.length) lines.push(`assets removidos: ${c.assets.removed.join(', ')}`);
  if (c.layers.length > max) lines.push(`… e mais ${c.layers.length - max}`);
  return lines.length ? lines.join('\n') : 'nada mudou';
}
