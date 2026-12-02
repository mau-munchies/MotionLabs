import type { Layer, Project } from './schema';
import { EPS, sceneIndexAt } from './project';

/**
 * Frames of the export that come out identical to the one before, decided by construction (no pixels): a frame is
 * repeated only when nothing the scene draws can change between the previous frame's time (and what its samples look
 * at: parent lag, motion blur shutter) and this frame's. The rule is a closed list of what is known to stay still;
 * anything else — an unknown layer type, an expression, a text animator, a video — counts as "changes its whole life".
 * Conservative on purpose: when in doubt a frame is "changing". The output of `renderFrame` depends only on
 * (project, time), so frames with no change inside the window are byte-identical.
 */

type Interval = [number, number];

/** Layer types whose picture only changes through keyframes, the motion path or their borders. */
const STILL_TYPES = new Set(['text', 'shape', 'image', 'null', 'camera', 'vector']);

/** A non-empty array `keys` or a `{ type: 'wiggle' }` item at any depth: path keys and vector wiggles move by time. */
function hasTimeDriven(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(hasTimeDriven);
  if (v === null || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  if (o.type === 'wiggle') return true;
  for (const [k, child] of Object.entries(o)) {
    if (k === 'keys' && Array.isArray(child) && child.length > 0) return true;
    if (hasTimeDriven(child)) return true;
  }
  return false;
}

function animatedImage(project: Project, layer: Layer, animatedAssets?: ReadonlySet<string>): boolean {
  if (layer.type !== 'image') return false;
  if (animatedAssets?.has(layer.props.assetId)) return true;
  const asset = project.assets.find((a) => a.id === layer.props.assetId);
  if (!asset) return true; // unknown file: cannot tell
  return /\.gif$/i.test(asset.relativePath) || /\.gif$/i.test(asset.originalName);
}

/** True when the layer may change at any moment of its life (so it blocks every frame it is alive in). */
function changesAllLife(project: Project, layer: Layer, animatedAssets?: ReadonlySet<string>): boolean {
  if (!STILL_TYPES.has(layer.type)) return true;
  if (layer.expressions && Object.keys(layer.expressions).length > 0) return true;
  if (layer.type === 'text' && layer.props.animator) return true;
  if (layer.effects?.some((e) => e.type === 'echo' || e.type === 'glitch')) return true;
  if (hasTimeDriven(layer.props) || hasTimeDriven(layer.masks) || hasTimeDriven(layer.effects)) return true;
  return animatedImage(project, layer, animatedAssets);
}

/**
 * What a layer depends on besides itself, through the parent chain and the track matte source (both are sampled by
 * the engine even outside the dependency's own life): whether something there changes all its life, and how far back
 * in time it is sampled (parent lags add up along the chain).
 */
interface Dependence { animated: boolean; lag: number }

function dependences(project: Project, sceneIdx: number, animatedAssets?: ReadonlySet<string>): Map<Layer, Dependence> {
  const layers = project.scenes[sceneIdx].layers;
  const byId = (id: string | null | undefined) => (id ? layers.find((l) => l.id === id) : undefined);
  const memo = new Map<Layer, Dependence>();
  const visit = (L: Layer, stack: Layer[]): Dependence => {
    const known = memo.get(L);
    if (known) return known;
    if (stack.includes(L) || stack.length > 16) return { animated: true, lag: 0 }; // loop or too deep: cannot tell
    const here = [...stack, L];
    let animated = changesAllLife(project, L, animatedAssets);
    let lag = 0;
    const parent = byId(L.parent);
    if (parent && parent !== L) {
      const d = visit(parent, here);
      animated ||= d.animated;
      lag = (L.lag ?? 0) + d.lag;
    } else lag = L.lag ?? 0;
    const src = byId(L.matte?.layer);
    if (src && src !== L) {
      const d = visit(src, here);
      animated ||= d.animated;
      lag = Math.max(lag, d.lag);
    }
    const dep = { animated, lag };
    // only a settled answer (no loop cut it short) is worth remembering for other callers
    if (stack.length === 0) memo.set(L, dep);
    return dep;
  };
  for (const L of layers) visit(L, []);
  return memo;
}

/** Time spans (absolute seconds) in which something of the scene may change; every layer counts, visible or not. */
function changeIntervals(project: Project, sceneIdx: number, deps: Map<Layer, Dependence>): Interval[] {
  const scene = project.scenes[sceneIdx];
  const out: Interval[] = [];
  const add = (c: number, d: number) => out.push(Number.isFinite(c) && Number.isFinite(d) ? [c, d] : [-Infinity, Infinity]);
  for (const L of scene.layers) {
    const b = scene.start + L.start;
    const end = b + L.duration;
    add(b, b);
    add(end, end);
    for (const track of Object.values(L.keyframes)) {
      if (track.length < 2) continue;
      const times = track.map((k) => k.time);
      add(b + Math.min(...times), b + Math.max(...times));
    }
    const pts = L.motionPath?.points;
    if (pts && pts.length >= 2) {
      const times = pts.map((p) => p.time);
      add(b + Math.min(...times), b + Math.max(...times));
    }
    // a parent or matte source that changes all its life keeps changing the dependent after the source's own end
    if (deps.get(L)?.animated !== false) add(b, end);
  }
  return out;
}

/** Does the settings, a layer or a camera ask for motion blur in this scene? */
function sceneBlurs(project: Project, sceneIdx: number): boolean {
  if (project.settings.autoMotionBlur) return true;
  return project.scenes[sceneIdx].layers.some((L) => L.motionBlur === true || (L.type === 'camera' && !!L.props.motionBlur));
}

/**
 * Inclusive index ranges `[from, to]` (`from >= 1`) of frames identical to the previous one. Frame `i` is drawn at
 * `i / fps`; the total is `max(1, round(durationSec × fps))`, as in the render page.
 */
export function staticFrameRuns(
  project: Project,
  /** image assets known to animate (animated webp/APNG/SVG...): their layers change all their life */
  animated?: ReadonlySet<string> | { animatedAssets?: ReadonlySet<string> },
): [number, number][] {
  const animatedAssets = animated instanceof Set ? animated : (animated as { animatedAssets?: ReadonlySet<string> } | undefined)?.animatedAssets;
  const { fps, durationSec, shutterAngle, autoMotionBlur } = project.settings;
  const total = Math.max(1, Math.round(durationSec * fps));
  const shutter = (shutterAngle ?? 180) / 360 / fps;

  const per = project.scenes.map((scene, idx) => {
    const deps = dependences(project, idx, animatedAssets);
    // the engine adds the lags along a parent chain (src/model/parenting.ts): the deepest chain sets how far back it looks
    const lag = [...deps.values()].reduce((m, d) => Math.max(m, d.lag), 0);
    const blur = sceneBlurs(project, idx);
    return {
      intervals: changeIntervals(project, idx, deps),
      // behind the previous frame: parent lag + the shutter. Ahead of this frame (not in the plain rule, but the
      // shutter samples the layer after t too, and auto motion blur looks one frame ahead to decide who is blurred).
      pre: lag + (blur ? shutter : 0),
      post: blur ? shutter + (autoMotionBlur ? 1 / fps : 0) : 0,
    };
  });

  const runs: [number, number][] = [];
  let open: [number, number] | null = null;
  let prevScene = sceneIndexAt(project, 0);
  for (let i = 1; i < total; i++) {
    const t = i / fps;
    const sc = sceneIndexAt(project, t);
    let same = false;
    if (sc === prevScene) {
      const { intervals, pre, post } = per[sc];
      const a = (i - 1) / fps - pre;
      const hi = t + post + EPS;
      same = !intervals.some(([c, d]) => c <= hi && d >= a - EPS);
    }
    prevScene = sc;
    if (!same) continue;
    if (open && open[1] === i - 1) open[1] = i;
    else runs.push((open = [i, i]));
  }
  return runs;
}
