/**
 * Sound that follows the picture (pure: plans on a project, no I/O).
 *   - planTransitionSfx: a whoosh/swoosh on every scene cut that has a cover transition (big shapes that sweep in at the
 *     end of the outgoing scene) and a click on every cursor click (cursor layers, also inside components and comps).
 *     Times already holding an sfx clip are skipped, so running it again adds nothing.
 *   - planBeatCuts / applyBeatCuts: moves scene cuts onto the beat grid (settings.beat), keeping the video length.
 */
import { componentTime, expandComponent, resolveComponent } from '../components/runtime';
import type { Layer, Project, Scene } from '../model/schema';

export type AutoSfxKind = 'whoosh' | 'swoosh' | 'click' | 'riser' | 'impact';

export interface AutoSfx {
  kind: AutoSfxKind;
  /** project seconds where the sound's loudest moment lands (the clip uses alignPeak) */
  at: number;
  /** seconds of the generated sound */
  duration: number;
  volume: number;
  /** why: "corte cena 2 → 3 (Transição · círculo, 0,45 s)" or "clique em cursor (Cursor)" */
  reason: string;
  /** stable identity of the moment ("cut:2", "click:1:Cursor:0"): the same moment before and after retiming */
  key: string;
}

export interface AutoSfxPlan {
  add: AutoSfx[];
  /** already covered by an existing sfx clip within ±tolerance */
  skipped: AutoSfx[];
}

export interface AutoSfxOptions {
  /** also a soft swoosh on plain cuts (no cover) — default false */
  cuts?: boolean;
  /** clicks of cursors (and of cursors inside components) — default true */
  clicks?: boolean;
  /** seconds: an existing sfx clip this close to a planned time counts as already there (default 0.08) */
  tolerance?: number;
  /**
   * the product reveal (project seconds): a soft impact there (`hit`, default) or a riser that peaks into it
   * (`riser-hit`). It sits on top of a transition whoosh at the same cut; only another impact/riser there counts as done
   */
  reveal?: { at: number; style?: 'hit' | 'riser-hit' };
}

const COVER_NAME = /transi|íris|iris|persiana|porta|faixa|cortina|risco|portal|inunda|relógio|forma|painel|clarão|hiperespa|wipe|cover/i;

/** does this layer look like a transition cover: it sweeps in at the end of the scene and ends at the cut? */
function isCover(l: Layer, scene: Scene, frameArea: number): boolean {
  if (!l.visible || l.type === 'text' || l.type === 'cursor' || l.type === 'null' || l.type === 'camera') return false;
  const end = l.start + l.duration;
  if (Math.abs(end - scene.duration) > 0.06 || l.start < 0.05 || l.start < scene.duration - 1.6) return false;
  const props = (l as { props?: { width?: number; height?: number } }).props ?? {};
  const w = props.width ?? 0;
  const h = props.height ?? 0;
  const s = Math.abs(l.scale * (l.scaleX ?? 1)) * Math.abs(l.scale * (l.scaleY ?? 1));
  // big enough at its own scale (keyframed growth — an iris, a circle — counts at its largest)
  const maxScale = Math.max(1, ...((l.keyframes.scale ?? []).map((k) => (typeof k.value === 'number' ? k.value : 1)) as number[]));
  const area = w * h * Math.max(s, maxScale * maxScale);
  return area >= 0.1 * frameArea || COVER_NAME.test(l.name);
}

/** component time → instance time (inverse of componentTime) */
function instanceTime(mod: { duration: number; protectIn: number; protectOut: number }, L: number, c: number): number {
  const D = mod.duration;
  const a = Math.min(mod.protectIn, D);
  const b = Math.min(mod.protectOut, D - a);
  if (L < a + b + 1e-6 || D - a - b <= 1e-6) return (c * L) / D;
  if (c <= a) return c;
  if (c >= D - b) return L - (D - c);
  return a + ((c - a) * (L - a - b)) / (D - a - b);
}

/** click times (seconds of the given layer list's time) of every visible cursor, recursing into components/comps */
function cursorClicks(project: Project, layers: Layer[], span: number, depth = 0): { t: number; who: string }[] {
  if (depth > 4) return [];
  const out: { t: number; who: string }[] = [];
  for (const l of layers) {
    if (!l.visible) continue;
    if (l.type === 'cursor') {
      for (const c of l.props.clicks) if (c.time >= 0 && c.time <= l.duration) out.push({ t: l.start + c.time, who: l.name });
    } else if (l.type === 'component') {
      const mod = resolveComponent(project, l.props.ref);
      if (!mod) continue;
      let comp;
      try {
        comp = expandComponent(mod, l.props.ref, l.props.params ?? {}, { duration: l.duration });
      } catch {
        continue;
      }
      for (const c of cursorClicks(project, comp.layers, mod.duration, depth + 1)) {
        const t = instanceTime(mod, l.duration, c.t);
        // sanity: the inverse lands where the forward map says
        if (Math.abs(componentTime(mod, l.duration, t) - c.t) > 1e-3 || t < 0 || t > l.duration) continue;
        out.push({ t: l.start + t, who: `${l.name} (${l.props.ref})` });
      }
    } else if (l.type === 'comp') {
      const comp = project.comps.find((c) => c.id === l.props.compId);
      if (!comp || l.keyframes['props.time']?.length) continue;
      const speed = l.props.speed || 1;
      for (const c of cursorClicks(project, comp.layers, comp.duration, depth + 1)) {
        const t = c.t / speed;
        if (t >= 0 && t <= l.duration) out.push({ t: l.start + t, who: `${l.name} › ${c.who}` });
      }
    }
  }
  return out.filter((c) => c.t <= span + 1e-6);
}

const fmt = (v: number) => v.toFixed(2).replace('.', ',');

export function planTransitionSfx(project: Project, o: AutoSfxOptions = {}): AutoSfxPlan {
  const tol = o.tolerance ?? 0.08;
  const want = soundMoments(project, o);
  // one sound per moment, and none where an sfx clip already lands (ours from a previous run, or the author's)
  const sfx = (project.audio ?? []).filter((c) => c.role === 'sfx');
  const existing = sfx.map((c) => c.start);
  // the reveal layers on top of a whoosh: for it, only an earlier impact/riser at that time counts
  const names = new Map(project.assets.map((a) => [a.id, a.originalName]));
  const accents = sfx.filter((c) => /^sfx-(impact|riser)-/.test(names.get(c.assetId) ?? '')).map((c) => c.start);
  const add: AutoSfx[] = [];
  const skipped: AutoSfx[] = [];
  for (const w of want) {
    const accent = w.key.startsWith('reveal:');
    const near = (t: number) => Math.abs(t - w.at) <= tol;
    const taken = accent ? accents.some(near) || add.some((a) => a.key === w.key) : existing.some(near) || add.some((a) => !a.key.startsWith('reveal:') && near(a.at));
    if (taken) skipped.push(w);
    else add.push(w);
  }
  return { add, skipped };
}

/** every moment that wants a sound (cover transitions, cursor clicks), sorted by time, before any de-duplication */
export function soundMoments(project: Project, o: AutoSfxOptions = {}): AutoSfx[] {
  const area = project.settings.width * project.settings.height;
  const want: AutoSfx[] = [];
  for (let i = 1; i < project.scenes.length; i++) {
    const prev = project.scenes[i - 1];
    const cut = project.scenes[i].start;
    const covers = prev.layers.filter((l) => isCover(l, prev, area));
    if (covers.length) {
      const len = prev.duration - Math.min(...covers.map((l) => l.start));
      // the whoosh swells over the cover and peaks on the cut (its peak sits at ~62% of its length)
      const long = len >= 0.35;
      want.push({
        kind: long ? 'whoosh' : 'swoosh', at: round(cut), duration: round(long ? Math.min(1.6, Math.max(0.4, len / 0.62)) : Math.max(0.2, len / 0.55)),
        volume: long ? 0.45 : 0.4, reason: `corte cena ${i} → ${i + 1} (${covers[0].name}${covers.length > 1 ? ` +${covers.length - 1}` : ''}, ${fmt(len)} s)`,
        key: `cut:${i}`,
      });
    } else if (o.cuts) {
      want.push({ kind: 'swoosh', at: round(cut), duration: 0.3, volume: 0.25, reason: `corte seco cena ${i} → ${i + 1}`, key: `cut:${i}` });
    }
  }
  if (o.reveal) {
    const at = round(o.reveal.at);
    const D = project.scenes.reduce((s, c) => s + c.duration, 0);
    if (!(at >= 0 && at <= D)) throw new Error(`reveal: ${o.reveal.at} s fica fora do vídeo (0–${fmt(D)} s)`);
    if (o.reveal.style === 'riser-hit') want.push({ kind: 'riser', at, duration: Math.min(1.6, Math.max(0.5, at)), volume: 0.3, reason: `subida para a revelação em ${fmt(at)} s`, key: 'reveal:riser' });
    want.push({ kind: 'impact', at, duration: 1.2, volume: 0.45, reason: `impacto suave na revelação em ${fmt(at)} s`, key: 'reveal:hit' });
  }
  if (o.clicks !== false) {
    for (const [si, sc] of project.scenes.entries()) {
      const seen = new Map<string, number>();
      for (const c of cursorClicks(project, sc.layers, sc.duration)) {
        const n = seen.get(c.who) ?? 0;
        seen.set(c.who, n + 1);
        want.push({ kind: 'click', at: round(sc.start + c.t), duration: 0.05, volume: 0.55, reason: `clique em ${c.who}`, key: `click:${si}:${c.who}:${n}` });
      }
    }
  }
  return want.sort((a, b) => a.at - b.at);
}

// ---------- cuts on the beat ----------

export interface BeatCut {
  /** the cut between scene `scene` and `scene + 1` (1-based, as the CLI shows) */
  scene: number;
  from: number;
  to: number;
  /** seconds the cut moves (+ later) */
  delta: number;
}

export interface BeatCutPlan {
  grid: { bpm: number; offset: number; step: number };
  cuts: BeatCut[];
  /** scenes whose length changes (1-based), seconds before → after — check reading time on the shortened ones */
  durations: { scene: number; from: number; to: number }[];
  /** every scene with its start/duration after the plan (1-based): the times to use from now on, no need to reread */
  scenes: { scene: number; id: string; name: string; start: number; duration: number; changed: boolean; kept: boolean }[];
  /** the scene (1-based) that absorbs the total change so the video keeps its length: the last one not kept */
  absorb: number;
  /** cuts left alone and why */
  notes: string[];
}

export interface BeatCutOptions {
  /** snap to every `beat` (default), every `half` beat or every `bar` */
  every?: 'beat' | 'half' | 'bar';
  /** never move a cut more than this (s; default: half a step) */
  maxShift?: number;
  /** scenes whose length must not change (reading time): scene ids (or names), or 1-based numbers as the CLI shows them */
  keep?: (string | number)[];
  /**
   * never shorten a scene below the reading time of its longest text (the lint's reading-time: 0.4 s + 0.05 s per
   * letter); the cut goes to the other neighbouring beat instead. Default true — `keep` is for the exceptions
   */
  readingTime?: boolean;
}

/** seconds to read a scene: 0.4 + 0.05 × letters of its longest visible text (the lint's reading-time thresholds) */
export function sceneReadTime(scene: Scene): number {
  let chars = 0;
  for (const l of scene.layers) {
    // hidden or ghost text (opacity < 0.35, as the lint) is not meant to be read
    if (l.type !== 'text' || !l.visible || l.opacity < 0.35) continue;
    chars = Math.max(chars, l.props.content.replace(/\s+/g, '').length);
  }
  return chars ? 0.4 + 0.05 * chars : 0;
}

/** `keep` → 0-based scene indexes; unknown ids/numbers are an error (a typo must not silently protect nothing) */
function keptScenes(scenes: Scene[], keep: (string | number)[] = []): Set<number> {
  const out = new Set<number>();
  for (const k of keep) {
    const byIdOnly = scenes.findIndex((s) => s.id === String(k));
    const byId = byIdOnly >= 0 ? byIdOnly : scenes.findIndex((s) => s.name === String(k));
    const n = typeof k === 'number' ? k : /^\d+$/.test(k) && byId < 0 ? Number(k) : NaN;
    const i = byId >= 0 ? byId : Number.isInteger(n) && n >= 1 && n <= scenes.length ? n - 1 : -1;
    if (i < 0) throw new Error(`keep: cena "${k}" não existe (use o id ou o nome — ${scenes.map((s) => s.id).join(', ')} — ou o número 1–${scenes.length})`);
    out.add(i);
  }
  return out;
}

export function planBeatCuts(project: Project, o: BeatCutOptions = {}): BeatCutPlan {
  const beat = project.settings.beat;
  if (!beat) throw new Error('o projeto não tem settings.beat: gere a trilha (motionlabs audio music) ou grave a grade (motionlabs audio analyze <pasta> --set-beat)');
  const period = 60 / beat.bpm;
  const step = o.every === 'bar' ? period * (beat.beatsPerBar ?? 4) : o.every === 'half' ? period / 2 : period;
  const off = beat.offset ?? 0;
  const max = o.maxShift ?? step / 2;
  const cuts: BeatCut[] = [];
  const notes: string[] = [];
  const scenes = project.scenes;
  const kept = keptScenes(scenes, o.keep);
  const total = scenes.reduce((s, c) => s + c.duration, 0);
  // the scene that absorbs every move so the video keeps its length: the last one not kept; cuts after it stay put
  let a = scenes.length - 1;
  while (a >= 0 && kept.has(a)) a--;
  const absorbName = a === scenes.length - 1 ? 'a última cena' : `a cena ${a + 1}`;
  if (a < 0) notes.push('todas as cenas estão protegidas (keep): nenhum corte pode mudar');
  let shift = 0; // how much earlier cuts already moved everything after them
  // reading time of each scene: a cut never shortens one below it (a scene already under it is never shortened)
  const read = scenes.map((sc) => (o.readingTime === false ? 0 : sceneReadTime(sc)));
  const tooShort = (dur: number, change: number, k: number) => change < -1e-9 && dur + change < read[k] - 1e-9;
  for (let i = 1; i <= a; i++) {
    const from = scenes[i].start + shift;
    const near = off + Math.round((from - off) / step) * step;
    if (Math.abs(near - from) < 1e-3) continue;
    if (kept.has(i - 1)) {
      notes.push(`corte ${i} → ${i + 1} em ${fmt(from)} s: a cena ${i} está protegida (keep), ficou`);
      continue;
    }
    if (Math.abs(near - from) > max + 1e-9) {
      notes.push(`corte ${i} → ${i + 1} em ${fmt(from)} s: a batida mais perto está a ${fmt(Math.abs(near - from))} s (limite ${fmt(max)} s), ficou`);
      continue;
    }
    // the nearest beat first; if it would cut a scene's reading time, the beat on the other side
    const other = near > from ? near - step : near + step;
    let why = '';
    let done = false;
    for (const [k, to] of [near, other].entries()) {
      const delta = to - from;
      // an earlier cut moves this scene's start, not its length: the scene that ends here only changes by `delta`
      const prevDur = scenes[i - 1].duration;
      const restAbsorb = scenes[a].duration - (shift + delta);
      const r = prevDur + delta < 0.5 ? `a cena ${i} ficaria com menos de 0,5 s`
        : restAbsorb < 0.5 ? `${absorbName} ficaria curta demais para compensar`
        : tooShort(prevDur, delta, i - 1) ? `a cena ${i} ficaria com ${fmt(prevDur + delta)} s, abaixo do tempo de leitura (~${fmt(read[i - 1])} s)`
        : tooShort(scenes[a].duration - shift, -delta, a) ? `${absorbName} ficaria com ${fmt(restAbsorb)} s, abaixo do tempo de leitura (~${fmt(read[a])} s)`
        : '';
      if (r) {
        why ||= r;
        continue;
      }
      cuts.push({ scene: i, from: round(from), to: round(to), delta: round(delta) });
      shift += delta;
      if (k === 1) notes.push(`corte ${i} → ${i + 1} foi para a batida ${to > from ? 'seguinte' : 'anterior'} (${fmt(to)} s): na mais perto, ${why}`);
      done = true;
      break;
    }
    if (!done) notes.push(`corte ${i} → ${i + 1} em ${fmt(from)} s: ${why}, ficou`);
  }
  if (cuts.length && Math.abs(shift) >= 1e-3)
    notes.push(`${absorbName} ${shift > 0 ? 'encurta' : 'cresce'} ${fmt(Math.abs(shift))} s para o vídeo continuar com ${fmt(total)} s (a trilha foi feita para essa duração)${a < scenes.length - 1 ? '; as cenas protegidas depois dela mantêm início e duração' : ''}`);
  // each cut changes the scene that ends on it; the absorbing scene takes the sum
  const len = scenes.map((s) => s.duration);
  for (const c of cuts) len[c.scene - 1] += c.delta;
  if (cuts.length) len[a] -= shift;
  const durations = scenes
    .map((s, i) => ({ scene: i + 1, from: round(s.duration), to: round(len[i]) }))
    .filter((d) => Math.abs(d.to - d.from) >= 1e-3);
  let t = 0;
  const table = scenes.map((s, i) => {
    const row = { scene: i + 1, id: s.id, name: s.name, start: round(t), duration: round(len[i]), changed: Math.abs(t - s.start) >= 1e-3 || Math.abs(len[i] - s.duration) >= 1e-3, kept: kept.has(i) };
    t += len[i];
    return row;
  });
  return { grid: { bpm: beat.bpm, offset: off, step: round(step) }, cuts, durations, scenes: table, absorb: Math.max(1, a + 1), notes };
}

/**
 * Applies a plan (mutates the project): the scene before each cut gets longer/shorter; in it, layers that end at the
 * cut follow it — covers and late entrances move, layers that span the scene stretch (their keyframes in the last
 * 0.6 s move with the cut, so exits stay on it). The absorbing scene (`plan.absorb`: the last one not kept) takes the
 * total change; sfx clips after a cut move with it, and those after the absorbing scene stay where they were. Scene starts are recomputed by the caller (writeProject normalizes).
 */
export function applyBeatCuts(project: Project, plan: BeatCutPlan): void {
  if (!plan.cuts.length) return;
  // the sound moments before the change: an sfx clip sitting on one follows that moment to its new time
  const before = soundMoments(project, { cuts: true });
  const sfx = (project.audio ?? []).filter((c) => c.role === 'sfx');
  const onMoment = new Map(sfx.map((clip) => [clip, before.find((m) => Math.abs(m.at - clip.start) <= 0.08)?.key]));
  const absorb = project.scenes[(plan.absorb ?? project.scenes.length) - 1];
  // clips after the absorbing scene (kept scenes) end where they were: they get the moves back at the end
  const absorbEnd = absorb.start + absorb.duration;
  const tail = new Set(sfx.filter((clip) => !onMoment.get(clip) && clip.start >= absorbEnd - 0.08));
  let moved = 0;
  for (const c of plan.cuts) {
    retimeEnd(project.scenes[c.scene - 1], c.delta);
    moved += c.delta;
    // other sfx clips at or after this cut move with the picture
    for (const clip of sfx) if (!onMoment.get(clip) && clip.start >= c.from - 0.08) clip.start = Math.max(0, round(clip.start + c.delta));
  }
  retimeEnd(absorb, -moved);
  for (const clip of tail) clip.start = Math.max(0, round(clip.start - moved));
  let t = 0;
  for (const sc of project.scenes) {
    sc.start = round(t);
    t += sc.duration;
  }
  // a stretched component moves its own clicks: re-read every moment and put each sound back on it
  const after = new Map(soundMoments(project, { cuts: true }).map((m) => [m.key, m.at]));
  for (const clip of sfx) {
    const key = onMoment.get(clip);
    const at = key ? after.get(key) : undefined;
    if (at !== undefined) clip.start = at;
  }
}

function retimeEnd(sc: Scene, delta: number): void {
  const old = sc.duration;
  const end = old + delta;
  for (const l of sc.layers) {
    const lEnd = l.start + l.duration;
    if (Math.abs(lEnd - old) > 0.06) {
      // ends before the cut: untouched (unless the scene now ends before it)
      if (lEnd > end) l.duration = Math.max(0.01, end - l.start);
      continue;
    }
    if (l.start >= old - 1.6 && l.start > 0.05) {
      // a cover or a late entrance tied to the cut: the whole layer moves with it
      l.start = Math.max(0, round(l.start + delta));
      continue;
    }
    // spans the scene: stretch, and the exit keyframes (last 0.6 s) move with the cut
    l.duration = Math.max(0.01, round(l.duration + delta));
    for (const list of Object.values(l.keyframes)) for (const k of list ?? []) if (k.time >= old - l.start - 0.6) k.time = Math.max(0, round(k.time + delta));
  }
  sc.duration = round(end);
}

const round = (v: number) => Math.round(v * 1000) / 1000;
