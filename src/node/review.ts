/**
 * One iteration step for agents (`motionlabs review` / MCP project_review): validate + lint (+ pixel lint) + a
 * contact sheet, in ONE engine session and ONE prepared render page — instead of three calls that each start the
 * engine, prepare fonts/images/video frames and render again.
 */
import type { HtmlProps, Layer, Project, Scene } from '../model/schema';
import { evaluatedLayer, numAt, valueAt } from '../model/interpolate';
import type { HtmlLine, HtmlProblem } from '../render/htmlCheck';
import { formatIssues, readProject, resolveProjectDir, validateProject, type ValidationIssue } from './io';
import { analyzeFrameDiffs, boxToFrame, finalizeIssues, formatLint, frameDiffsOnPage, layerRect, lintProject, openPreparedPage, type LintIssue, type LintOptions } from './lint';
import { componentTime, expandComponent, resolveComponent } from '../components/runtime';
import { apply, invert, layerPose, type Mat } from '../render/geometry';
import { evaluateVector } from '../render/vector';
import { flatten, transformPaths } from '../vector';
import fs from 'node:fs';
import path from 'node:path';
import { critique, formatCritique, type Critique } from './critic';
import { resolveVariables } from '../model/variables';
import { parseMotionSpec } from '../model/motionSpec';
import { checkMotionSpec } from './lint';
import { formatLintDelta, formatLintGrouped, lintScope, lintWithMemory, type LintDelta } from './lintMemory';

export interface ReviewOptions {
  /** one frame every N seconds (default: 0.5 s, spread so the sheet has at most ~24 frames) */
  every?: number;
  /** or exact times (s) */
  times?: number[];
  /** thumbnail width in px (default 240) */
  width?: number;
  columns?: number;
  /** also run the pixel lint (frame-to-frame differences of every frame) on the same page */
  pixels?: boolean;
  lint?: LintOptions;
  /** confere o MP4 padrão (`exports/<nome>.mp4`) com o video_check (padrão: sim) */
  video?: boolean;
}

export type CheckState = 'pass' | 'fail' | 'unverified';
/** o que o review conferiu: passou, falhou, ou NÃO rodou (e por quê) — "nenhum problema" só vale para o que rodou */
export interface ReviewCheck {
  name: string;
  state: CheckState;
  detail?: string;
}

export interface ReviewResult {
  dir: string;
  /** validation problems (when present nothing is rendered) */
  invalid: ValidationIssue[];
  issues: LintIssue[];
  sheet?: Buffer;
  times: number[];
  seconds: number;
  /** automatic critic: estimated score per criterion of a blind review + the weakest ones to fix first */
  critique?: Critique;
  /** passou / falhou / não rodou, na ordem: lint, motion-spec, desenho, html, quadro uniforme, pixels, vídeo */
  checks: ReviewCheck[];
  /** o que mudou desde a checagem anterior deste projeto */
  memory?: LintDelta;
}

/**
 * Sheet times: explicit, or every N s (by default 0.5 s, spaced out to at most ~24 frames) PLUS the moments around
 * each scene cut (0.1 s before, 0.15 s after) — transitions are where empty frames, dark rectangles and abrupt exits
 * hide between regular samples (blind reviews of the comparative test, waves 1–4).
 */
export function reviewTimes(project: Pick<Project, 'settings'> & Partial<Pick<Project, 'scenes'>>, o: Pick<ReviewOptions, 'every' | 'times'> = {}): number[] {
  const { durationSec: D, fps } = project.settings;
  const last = D - 1 / fps;
  const snap = (t: number) => Math.min(last, Math.max(0, Math.round(t * fps) / fps));
  if (o.times?.length) return [...new Set(o.times.map(snap))].slice(0, 200);
  const step = o.every && o.every > 0 ? o.every : Math.max(0.5, D / 24);
  const out: number[] = [];
  for (let t = 0; t < D - 1e-9 && out.length < 200; t += step) out.push(snap(t));
  // cuts: only with the default spacing (an explicit `every` asks for a regular sheet)
  if (!(o.every && o.every > 0))
    for (const sc of (project.scenes ?? []).slice(1).slice(0, 12)) out.push(snap(sc.start - 0.1), snap(sc.start + 0.15));
  return [...new Set(out)].sort((a, b) => a - b);
}

export async function reviewProject(dirOrFile: string, o: ReviewOptions = {}): Promise<ReviewResult> {
  const started = Date.now();
  const dir = resolveProjectDir(dirOrFile);
  // read raw: a project that does not validate is reported, not thrown
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(`${dir}/project.json`, 'utf8'));
  } catch {
    readProject(dir); // throws the usual readable error (missing / locked / invalid JSON)
  }
  const v = validateProject(raw);
  if (!v.ok) return { dir, invalid: v.issues, issues: [], times: [], seconds: (Date.now() - started) / 1000, checks: [] };
  const project = v.project;
  const issues = lintProject(project, { ...o.lint, dir });
  const staticIssues = [...issues];
  const times = reviewTimes(project, o);
  const page = await openPreparedPage(project, dir);
  let sheet: Buffer;
  // o que o navegador não conseguiu medir (nenhum problema achado ali não quer dizer "sem problema")
  const unmeasured = new Set<string>();
  let hasHtml = false;
  let uniform: { time: number; color: string }[] | undefined;
  let pixelsError: string | undefined;
  try {
    const url = await page.evaluate(
      ({ times, columns, width }) => (window as unknown as { __sheet: (t: number[], c: number, w: number) => Promise<string> }).__sheet(times, columns, width),
      { times, columns: o.columns ?? 6, width: o.width ?? 240 },
    );
    sheet = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    // a layer that threw while drawing shows as a red placeholder on the sheet: report it (QA P2 — review said "no problems")
    const failed = await page.evaluate(() => {
      const w = window as unknown as { __sheetErrors?: () => { id: string; message: string; time: number }[] };
      return w.__sheetErrors ? w.__sheetErrors() : [];
    });
    issues.push(...layerErrorIssues(project, failed));
    uniform = await page.evaluate(() => {
      const w = window as unknown as { __sheetUniform?: () => { time: number; color: string }[] };
      return w.__sheetUniform ? w.__sheetUniform() : undefined;
    });
    if (uniform) issues.push(...uniformIssues(project, uniform));
    // text cut / ellipsized / covered inside html layers: laid out and measured on this page
    // with {{var.x}} resolved: the text measured is the text the video shows
    const samples = htmlSamples(resolveVariables(project));
    if (samples.length) {
      const found = await page.evaluate(
        (items) => (window as unknown as { __htmlOverflow?: (i: unknown) => Promise<{ key: string; problems: HtmlProblem[]; failed?: boolean }[]> }).__htmlOverflow?.(items) ?? [],
        samples.map((s) => ({ key: s.key, props: s.props })),
      );
      issues.push(...htmlOverflowIssues(samples, found));
      markUnmeasured(unmeasured, samples, found);
      hasHtml = true;
    }
    // text of html layers (also inside precomps) cut by the FRAME edge where the layer is placed (camera, zoom, size)
    const placed = htmlFrameSamples(project);
    if (placed.length) {
      const measured = await page.evaluate(
        (items) => (window as unknown as { __htmlOverflow?: (i: unknown) => Promise<{ key: string; lines?: HtmlLine[]; failed?: boolean }[]> }).__htmlOverflow?.(items) ?? [],
        placed.map((x) => ({ key: x.key, props: x.props, lines: true })),
      );
      issues.push(...htmlFrameIssues(project, placed, measured));
      markUnmeasured(unmeasured, placed, measured);
      hasHtml = true;
    }
    if (o.pixels) {
      // uma análise de pixels que lança não derruba a revisão: vira "não rodou" com a mensagem
      try {
        issues.push(...finalizeIssues(analyzeFrameDiffs(await frameDiffsOnPage(page, project, 160), {}), o.lint));
      } catch (e) {
        pixelsError = (e instanceof Error ? e.message : String(e)).split('\n')[0];
      }
    }
  } finally {
    await page.close().catch(() => undefined);
  }
  const finalIssues = finalizeIssues(issues, o.lint);
  const checks = buildChecks({
    project, dir, lint: o.lint, staticIssues: finalizeIssues(staticIssues, o.lint), finalIssues,
    html: hasHtml ? unmeasured.size : undefined, uniform: !!uniform, pixels: o.pixels ? pixelsError ?? true : undefined,
  });
  if (o.video !== false) checks.push(await videoCheckEntry(dir));
  const memory = lintWithMemory(dir, project, finalIssues, lintScope({ rules: o.lint?.rules, pixels: o.pixels }), (p) => finalizeIssues(lintProject(p, { ...o.lint, dir }), o.lint), 'review');
  return { dir, invalid: [], issues: finalIssues, sheet, times, seconds: (Date.now() - started) / 1000, critique: critique(project, finalIssues), checks, memory };
}

/** layers whose html the page could not measure (it threw, or the measurement never came back) */
function markUnmeasured(into: Set<string>, asked: { key: string; path: string }[], got: { key: string; failed?: boolean }[]): void {
  const by = new Map(got.map((g) => [g.key, g]));
  for (const a of asked) if (!by.get(a.key) || by.get(a.key)!.failed) into.add(a.path);
}

const N = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** the checks that come from the issues and the page (the video one is async: `videoCheckEntry`) */
function buildChecks(i: {
  project: Project;
  dir: string;
  lint?: LintOptions;
  staticIssues: LintIssue[];
  finalIssues: LintIssue[];
  /** html layers the page could not measure; undefined: the project has no html layer */
  html?: number;
  uniform: boolean;
  /** true: ran; a string: the analysis threw; undefined: not asked */
  pixels?: boolean | string;
}): ReviewCheck[] {
  const out: ReviewCheck[] = [];
  const count = (list: LintIssue[], s: LintIssue['severity']) => list.filter((x) => x.severity === s).length;
  const summary = (list: LintIssue[]) =>
    [count(list, 'error') && N(count(list, 'error'), 'erro', 'erros'), count(list, 'warn') && N(count(list, 'warn'), 'aviso', 'avisos')].filter(Boolean).join(', ');
  // the spec has its own checks (one per item): its warnings do not count twice
  const bad = i.staticIssues.filter((x) => x.severity !== 'info' && !(x.rule === 'motion-spec' && x.severity === 'warn'));
  out.push(bad.length ? { name: 'lint', state: 'fail', detail: summary(bad) } : { name: 'lint', state: 'pass' });
  out.push(...motionSpecChecks(i.project, i.dir, i.lint));
  const drawn = i.finalIssues.filter((x) => x.rule === 'layer-error');
  out.push(drawn.length ? { name: 'desenho', state: 'fail', detail: N(drawn.length, 'camada não foi desenhada', 'camadas não foram desenhadas') } : { name: 'desenho', state: 'pass' });
  if (i.html !== undefined) {
    const found = i.finalIssues.filter((x) => (x.rule === 'html-overflow' || x.rule === 'text-crossfade') && x.severity !== 'info');
    if (found.length) out.push({ name: 'html', state: 'fail', detail: N(found.length, 'problema', 'problemas') });
    else if (i.html) out.push({ name: 'html', state: 'unverified', detail: i.html === 1 ? '1 camada html não pôde ser medida' : `${i.html} camadas html não puderam ser medidas` });
    else out.push({ name: 'html', state: 'pass' });
  }
  if (i.uniform) {
    const holes = i.finalIssues.filter((x) => x.rule === 'uniform-frame' && x.severity !== 'info');
    out.push(holes.length ? { name: 'quadro uniforme', state: 'fail', detail: N(holes.length, 'trecho', 'trechos') } : { name: 'quadro uniforme', state: 'pass' });
  } else out.push({ name: 'quadro uniforme', state: 'unverified', detail: 'a página não mediu os quadros da folha' });
  if (i.pixels !== undefined) {
    if (typeof i.pixels === 'string') out.push({ name: 'pixels', state: 'unverified', detail: i.pixels });
    else {
      const px = i.finalIssues.filter((x) => x.rule.startsWith('pixel-') && x.severity !== 'info');
      out.push(px.length ? { name: 'pixels', state: 'fail', detail: summary(px) } : { name: 'pixels', state: 'pass' });
    }
  }
  return out;
}

/** every item of `motion-spec.json` (or of `lint.spec`) as a check; an unreadable file is one failure */
export function motionSpecChecks(project: Project, dir: string, o?: Pick<LintOptions, 'rules' | 'spec' | 'thresholds'>): ReviewCheck[] {
  if (o?.rules?.['motion-spec'] === false) return [];
  let spec = o?.spec;
  if (spec === undefined) {
    const file = path.join(dir, 'motion-spec.json');
    if (!fs.existsSync(file)) return [];
    const bad = (why: string): ReviewCheck[] => [{ name: 'motion-spec', state: 'fail', detail: `motion-spec.json inválido: ${why}` }];
    let json: unknown;
    try {
      json = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    } catch (e) {
      return bad(`JSON malformado (${e instanceof Error ? e.message : String(e)})`);
    }
    const parsed = parseMotionSpec(json);
    if ('error' in parsed) return bad(parsed.error);
    spec = parsed.spec;
  }
  if (!spec?.checks.length) return [];
  return checkMotionSpec(project, spec, o?.thresholds).map((r) => ({ name: `motion-spec "${r.id}"`, state: r.state, detail: r.detail }));
}

/**
 * Thumbnails of the sheet that came out one flat colour: far from a cut (±0,2 s) and from the start it is a hole or a
 * coverage peak (warn); next to one it is usually the transition's backdrop or a fade-in (info). One issue per colour
 * and place.
 */
export function uniformIssues(project: Project, uniform: { time: number; color: string }[]): LintIssue[] {
  const cuts = project.scenes.map((s) => s.start);
  const groups = new Map<string, { near: boolean; color: string; times: number[] }>();
  for (const u of uniform) {
    const near = cuts.some((c) => Math.abs(u.time - c) <= 0.2 + 1e-9);
    const g = groups.get(`${near}|${u.color}`) ?? { near, color: u.color, times: [] };
    g.times.push(u.time);
    groups.set(`${near}|${u.color}`, g);
  }
  return [...groups.values()].map((g) => {
    const t0 = g.times[0];
    const si = Math.max(0, project.scenes.findLastIndex((s) => s.start <= t0 + 1e-6));
    const shown = g.times.slice(0, 6).map((t) => t.toFixed(2)).join(', ') + (g.times.length > 6 ? ` (+${g.times.length - 6})` : '');
    return {
      rule: 'uniform-frame' as const, severity: g.near ? ('info' as const) : ('warn' as const), path: `scenes[${si}]`, time: t0,
      message: g.near
        ? `quadro quase uniforme (${g.color}) em ${shown} s, junto de um corte ou do início: costuma ser o fundo da transição ou um fade`
        : `quadro quase uniforme (${g.color}) em ${shown} s: buraco ou pico de cobertura?`,
      fix: g.near
        ? 'Confira a tira em volta do corte (render_stills com cuts: true); se o vazio dura mais que a transição, traga conteúdo para esse instante.'
        : 'Confira a folha nesse instante; se for buraco, traga conteúdo (camada, movimento ou fundo) para ele; se for o fundo de propósito, deixe.',
    };
  });
}

/** the exported MP4 (`exports/<nome>.mp4`): absent or older than the project it does not run; else video_check */
export async function videoCheckEntry(dir: string): Promise<ReviewCheck> {
  const name = 'vídeo';
  const rel = `exports/${path.basename(dir).replace(/\.motion$/, '')}.mp4`;
  const file = path.join(dir, rel);
  let mtime: number;
  try {
    mtime = fs.statSync(file).mtimeMs;
  } catch {
    return { name, state: 'unverified', detail: 'sem MP4: render_video' };
  }
  try {
    if (mtime < fs.statSync(path.join(dir, 'project.json')).mtimeMs) return { name, state: 'unverified', detail: `${rel} é mais velho que o projeto: render_video` };
  } catch {
    /* sem project.json legível: o review já teria falhado */
  }
  try {
    const { checkVideo, notRanChecks } = await import('./videoCheck');
    const r = await checkVideo(file, { dir });
    const fixes = r.events.filter((e) => e.tier === 'fix').length;
    const notes = r.events.filter((e) => e.tier === 'note').length;
    if (r.tier === 'fix') return { name, state: 'fail', detail: `${rel}: ${N(fixes, 'item a corrigir', 'itens a corrigir')}${notes ? `, ${N(notes, 'nota', 'notas')}` : ''}; rode video_check para ver` };
    // checagem do video_check que não rodou: passar seria afirmar o que ninguém mediu
    const skipped = notRanChecks(r);
    if (skipped.length) return { name, state: 'unverified', detail: `${rel}: ${N(skipped.length, 'checagem do video_check não rodou', 'checagens do video_check não rodaram')} (${skipped.join(', ')})` };
    return { name, state: 'pass', detail: `${rel}: ${notes ? N(notes, 'nota', 'notas') : 'OK'}` };
  } catch (e) {
    return { name, state: 'unverified', detail: `video_check não rodou (${(e as Error).message.split('\n')[0]})` };
  }
}

/** an html layer's props at one moment, to be measured on the render page */
export interface HtmlSample {
  key: string;
  path: string;
  layer: string;
  /** project time (s) the sample stands for */
  time: number;
  props: HtmlProps;
}

/**
 * Every html layer (scenes and precomps) at three moments of its window — vars change over time (a counter grows,
 * a label swaps), so what fits at the start may not at the end. Identical props are measured once.
 */
export function htmlSamples(project: Project): HtmlSample[] {
  const out: HtmlSample[] = [];
  const seen = new Set<string>();
  const add = (l: Layer, sc: Scene, path: string, base: number) => {
    if (l.type !== 'html') return;
    const end = Math.max(0, Math.min(l.duration, sc.duration - l.start));
    // and the middle of every change of a var (a crossfade between two states is half-way there)
    const mids = Object.entries(l.keyframes)
      .filter(([k]) => k.startsWith('props.vars.'))
      .flatMap(([, kfs]) => kfs.slice(1).map((k, i) => (kfs[i].time + k.time) / 2))
      .filter((t) => t > 0 && t < end);
    for (const lt of [Math.min(0.6, end * 0.3), end * 0.6, Math.max(0, end - 0.05), ...new Set(mids)]) {
      const ev = evaluatedLayer(l, lt, { scene: sc });
      if (ev.type !== 'html') continue;
      const props = ev.props;
      const sig = `${l.id}|${JSON.stringify(props)}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({ key: `${out.length}`, path, layer: l.name, time: Math.round((base + l.start + lt) * 100) / 100, props });
    }
  };
  project.scenes.forEach((sc, si) => sc.layers.forEach((l, li) => add(l, sc, `scenes[${si}].layers[${li}]`, sc.start)));
  (project.comps ?? []).forEach((c, ci) => {
    // a precomp shows up where a scene draws it: its first use gives the time
    const use = project.scenes.find((sc) => sc.layers.some((l) => (l.type === 'comp' && l.props.compId === c.id) || (l.type === 'component' && Object.values(l.props.params ?? {}).includes(c.id))));
    const inner = { id: c.id, name: c.name, start: 0, duration: c.duration, layers: c.layers } as Scene;
    c.layers.forEach((l, li) => add(l, inner, `comps[${ci}].layers[${li}]`, use?.start ?? 0));
  });
  return out.slice(0, 120);
}

type Pt = (u: number, v: number) => [number, number];
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** a device screen a component draws a precomp in (phone-frame / phone-hand `screenComp`), in the screen layer's box */
export interface ScreenClip {
  /** the html box (u, v) → the screen layer's box */
  at: Pt;
  /** the screen's visible area (its mask) and the radius of its corners */
  clip: Box & { radius: number };
  /** what the component draws over the screen (camera notch, thumb), in the screen layer's box; a vector by its filled shapes */
  over: { name: string; rect: Box; polys?: [number, number][][] }[];
  /** the component instance, for the message */
  host: string;
}

/** an html layer as placed in the frame at one moment: its props and how its box maps to frame px */
export interface HtmlFrameSample extends HtmlSample {
  map: Pt;
  screen?: ScreenClip;
}

/** comp time of a comp layer at its local time (as the render: remap wins, else speed; loop or clamp) */
function compTimeAt(l: Extract<Layer, { type: 'comp' }>, lt: number, duration: number, fps: number): number {
  const remap = (l.keyframes['props.time']?.length ?? 0) > 0 || !!l.expressions?.['props.time'];
  const ct = remap ? Number(valueAt(l, 'props.time', lt)) : lt * l.props.speed;
  return l.props.loop ? ((ct % duration) + duration) % duration : Math.min(Math.max(0, ct), duration - 1 / fps);
}

/**
 * Every html layer of a scene, and of a precomp a scene draws (a `comp` layer), every ~0.5 s of its window while it is
 * visible — with the map from its box to the frame. Moments in a fast zoom (the box scaling > 5% in 0.1 s: a dive into
 * the screen) are skipped: the text crosses the frame there on purpose.
 */
export function htmlFrameSamples(project: Project): HtmlFrameSample[] {
  const { fps } = project.settings;
  const out: HtmlFrameSample[] = [];
  const width = (m: (u: number, v: number) => [number, number], w: number) => Math.hypot(m(w, 0)[0] - m(0, 0)[0], m(w, 0)[1] - m(0, 0)[1]);
  // in motion: zooming (> 5% scale in 0.1 s) or travelling (the box centre moves > 2% of the frame in 0.1 s) — an
  // entrance from off-frame or a camera move crosses the edge on purpose
  const reach = 0.02 * Math.max(project.settings.width, project.settings.height);
  const zooming = (a: (u: number, v: number) => [number, number], b: (u: number, v: number) => [number, number], w: number, h = w) => {
    if (Math.abs(width(b, w) / Math.max(1e-6, width(a, w)) - 1) > 0.05) return true;
    const [ax, ay] = a(w / 2, h / 2);
    const [bx, by] = b(w / 2, h / 2);
    return Math.hypot(bx - ax, by - ay) > reach;
  };
  // a blurred layer is a backdrop (depth of field): its text is not meant to be read
  const blurred = (l: Layer, lt: number, sc: Scene) =>
    (l.effects ?? []).some((e, i) => !e.hidden && e.type === 'blur' && numAt(l, `effects.${e.name || i}.radius`, lt, { scene: sc }) > 2);
  project.scenes.forEach((sc, si) =>
    sc.layers.forEach((l, li) => {
      const end = Math.max(0, Math.min(l.duration, sc.duration - l.start));
      for (let lt = Math.min(0.15, end / 2); lt < end - 0.02 && out.length < 200; lt += 0.5) {
        if (!l.visible || numAt(l, 'opacity', lt, { scene: sc }) < 0.5 || blurred(l, lt, sc)) continue;
        if (l.type === 'html') {
          const ev = evaluatedLayer(l, lt, { scene: sc });
          if (ev.type !== 'html') continue;
          const map = boxToFrame(project, l, lt, sc);
          if (zooming(map, boxToFrame(project, l, Math.min(end, lt + 0.1), sc), ev.props.width, ev.props.height)) continue;
          out.push({ key: `f${out.length}`, path: `scenes[${si}].layers[${li}]`, layer: l.name, time: Math.round((sc.start + l.start + lt) * 100) / 100, props: ev.props, map });
        } else if (l.type === 'comp') {
          const ev = evaluatedLayer(l, lt, { scene: sc });
          if (ev.type !== 'comp') continue;
          const outer = boxToFrame(project, l, lt, sc);
          if (zooming(outer, boxToFrame(project, l, Math.min(end, lt + 0.1), sc), ev.props.width, ev.props.height)) continue;
          compHtml(l, lt, ev.props, outer, sc.start + l.start + lt, l.name);
        } else if (l.type === 'component') {
          // a device screen: the precomp a component draws (phone-frame / phone-hand `screenComp`), cut to its mask
          const mod = resolveComponent(project, l.props.ref);
          if (!mod) continue;
          let cc;
          try {
            cc = expandComponent(mod, l.props.ref, l.props.params as Record<string, unknown>, { duration: l.duration });
          } catch {
            continue;
          }
          const screens = cc.layers.filter((x): x is Extract<Layer, { type: 'comp' }> => x.type === 'comp' && !!project.comps?.some((c) => c.id === x.props.compId));
          if (!screens.length) continue;
          const ev = evaluatedLayer(l, lt, { scene: sc });
          if (ev.type !== 'component') continue;
          const box = boxToFrame(project, l, lt, sc);
          const box2 = boxToFrame(project, l, Math.min(end, lt + 0.1), sc);
          if (zooming(box, box2, ev.props.width, ev.props.height)) continue;
          const kx = ev.props.width / cc.width;
          const ky = ev.props.height / cc.height;
          const toFrame = (b: Pt): Pt => (x, y) => b(x * kx, y * ky);
          const cin = { id: cc.id, name: cc.name, start: 0, duration: cc.duration, layers: cc.layers } as Scene;
          const c = componentTime(mod, l.duration, lt);
          const c2 = componentTime(mod, l.duration, Math.min(end, lt + 0.1));
          for (const s of screens) {
            const st = c - s.start;
            if (!s.visible || st < 0 || st >= s.duration || numAt(s, 'opacity', st, { scene: cin }) < 0.5) continue;
            const sev = evaluatedLayer(s, st, { scene: cin });
            if (sev.type !== 'comp') continue;
            const sm = boxToFrame(project, s, st, cin);
            const sm2 = boxToFrame(project, s, Math.min(s.duration - 1e-3, c2 - s.start), cin);
            // the device rising in or dropping out: the screen crosses things on purpose
            if (zooming((u, v) => toFrame(box)(...sm(u, v)), (u, v) => toFrame(box2)(...sm2(u, v)), sev.props.width, sev.props.height)) continue;
            // component space → the screen layer's box (the device's pose is shared by the screen and what covers it)
            const o = sm(0, 0);
            const ex = sm(1, 0);
            const ey = sm(0, 1);
            const back = invert([ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0], o[1]] as Mat);
            const w = sev.props.width;
            const h = sev.props.height;
            // the visible area: its first rect mask (centred on the layer position), else the whole box
            const mk = s.masks?.find((q) => !q.hidden && q.shape === 'rect' && q.mode === 'add' && !q.inverted);
            const clip = mk
              ? { x0: s.anchorX * w + mk.x - mk.width / 2, y0: s.anchorY * h + mk.y - mk.height / 2, x1: s.anchorX * w + mk.x + mk.width / 2, y1: s.anchorY * h + mk.y + mk.height / 2, radius: mk.roundness }
              : { x0: 0, y0: 0, x1: w, y1: h, radius: 0 };
            const over: ScreenClip['over'] = [];
            for (const x of cc.layers.slice(cc.layers.indexOf(s) + 1)) {
              const xt = c - x.start;
              if (!x.visible || x.type === 'null' || x.type === 'camera' || xt < 0 || xt >= x.duration || numAt(x, 'opacity', xt, { scene: cin }) < 0.5) continue;
              const r = layerRect(x, xt, cin);
              const pts = [apply(back, r.x0, r.y0), apply(back, r.x1, r.y0), apply(back, r.x1, r.y1), apply(back, r.x0, r.y1)];
              // a hand is not its box (a thumb tilted over the screen): its filled shapes, in the screen's box
              let polys: [number, number][][] | undefined;
              if (x.type === 'vector') {
                const pose = layerPose(x, xt, { scene: cin }).matrix;
                polys = evaluateVector(x.props.items, xt).draws
                  .filter((d) => d.paint.type === 'fill' && d.opacity * (d.paint.opacity ?? 1) >= 0.5)
                  .flatMap((d) => transformPaths(d.paths, d.matrix).map((bp) => flatten(bp, { maxStep: 8 }).map(([px, py]) => apply(back, ...apply(pose, px, py)))));
              }
              over.push({ name: x.name, rect: { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) }, polys });
            }
            compHtml(s, st, sev.props, (x, y) => toFrame(box)(...sm(x, y)), sc.start + l.start + lt, `${l.name}: ${s.name}`, { clip, over, host: l.name });
          }
        }
      }
    }),
  );
  return out;

  /**
   * The html layers of the precomp a comp layer shows at its local time `lt`: `outer` maps the comp layer's box to the
   * frame (the precomp is drawn stretched into it); `screen`, when it is a device screen inside a component.
   */
  function compHtml(l: Extract<Layer, { type: 'comp' }>, lt: number, props: { width: number; height: number }, outer: Pt, time: number, where: string, screen?: Omit<ScreenClip, 'at'>) {
    const comp = project.comps?.find((c) => c.id === l.props.compId);
    if (!comp) return;
    const sx = props.width / comp.width;
    const sy = props.height / comp.height;
    const ct = compTimeAt(l, lt, comp.duration, fps);
    const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
    const ci = project.comps!.indexOf(comp);
    comp.layers.forEach((h, hi) => {
      const ht = ct - h.start;
      if (h.type !== 'html' || !h.visible || ht < 0 || ht >= h.duration || numAt(h, 'opacity', ht, { scene: inner }) < 0.5 || blurred(h, ht, inner)) return;
      const hev = evaluatedLayer(h, ht, { scene: inner });
      if (hev.type !== 'html') return;
      const m = boxToFrame(project, h, ht, inner);
      const at: Pt = (u, v) => {
        const [cx, cy] = m(u, v);
        return [cx * sx, cy * sy];
      };
      out.push({
        key: `f${out.length}`, path: `comps[${ci}].layers[${hi}]`, layer: `${h.name} (em "${where}")`, time: Math.round(time * 100) / 100, props: hev.props,
        map: (u, v) => outer(...at(u, v)),
        ...(screen ? { screen: { ...screen, at } } : {}),
      });
    });
  }
}

/** visible text lines placed in the frame → cut by the frame edge (warn) or outside the 5% safe area (info) */
export function htmlFrameIssues(project: Project, samples: HtmlFrameSample[], measured: { key: string; lines?: HtmlLine[] }[]): LintIssue[] {
  const { width: W, height: H } = project.settings;
  const mx = 0.05 * W;
  const my = 0.05 * H;
  const byKey = new Map(samples.map((s) => [s.key, s]));
  // a cut must persist: the same text, in the same layer, cut in 2 samples or more (≥ ~0.5 s at rest)
  const hits = new Map<string, { n: number; issue: LintIssue }>();
  for (const f of measured) {
    const s = byKey.get(f.key);
    if (!s) continue;
    for (const line of f.lines ?? []) {
      const pts = [s.map(line.x, line.y), s.map(line.x + line.w, line.y), s.map(line.x + line.w, line.y + line.h), s.map(line.x, line.y + line.h)];
      const x0 = Math.min(...pts.map((p) => p[0]));
      const x1 = Math.max(...pts.map((p) => p[0]));
      const y0 = Math.min(...pts.map((p) => p[1]));
      const y1 = Math.max(...pts.map((p) => p[1]));
      if (x1 <= 0 || y1 <= 0 || x0 >= W || y0 >= H) continue; // wholly off-frame: not seen, not cut
      const onScreen = s.screen ? screenProblem(s.screen, line) : '';
      if (onScreen) {
        const id = `${s.path}|${s.layer}|${line.text}|tela`;
        const hit = hits.get(id);
        if (hit) hit.n++;
        else {
          const text = line.text.length > 40 ? `${line.text.slice(0, 39)}…` : line.text;
          hits.set(id, { n: 1, issue: {
            rule: 'html-overflow', severity: 'warn', path: s.path, layer: s.layer, time: s.time,
            message: `texto "${text}" na tela de "${s.screen!.host}" ${onScreen} em ${s.time.toFixed(2)}s`,
            fix: 'Afaste o texto das bordas da tela na comp (margem de ~40 px; nos cantos, ~80 px) e da área do que fica por cima dela (a câmera no topo, o polegar no phone-hand) — ou recolha o polegar (thumb: 0).',
          } });
        }
      }
      const side = y0 < -1 ? 'topo' : y1 > H + 1 ? 'base' : x0 < -1 ? 'esquerda' : x1 > W + 1 ? 'direita' : '';
      const safe = side ? '' : y0 < my ? 'topo' : y1 > H - my ? 'base' : x0 < mx ? 'esquerda' : x1 > W - mx ? 'direita' : '';
      if (!side && !safe) continue;
      const id = `${s.path}|${s.layer}|${line.text}|${side ? 'cut' : 'safe'}`;
      const hit = hits.get(id);
      if (hit) {
        hit.n++;
        continue;
      }
      const text = line.text.length > 40 ? `${line.text.slice(0, 39)}…` : line.text;
      hits.set(id, { n: 1, issue: {
        rule: 'html-overflow', severity: side ? 'warn' : 'info', path: s.path, layer: s.layer, time: s.time,
        message: side
          ? `texto "${text}" da camada html cortado pela borda do quadro (${side}) em ${s.time.toFixed(2)}s: a tela/comp passa do quadro nesse instante`
          : `texto "${text}" da camada html fora da área segura (${safe}, margem de 5%) em ${s.time.toFixed(2)}s`,
        fix: 'Reposicione ou reduza a camada/comp (ou o enquadramento da câmera) para o texto ficar inteiro dentro do quadro com margem — ou mova o texto no HTML.',
      } });
    }
  }
  return [...hits.values()].filter((h) => h.n >= 2).map((h) => h.issue);
}

/**
 * A text line inside a device screen (in the html box) → what hides part of it: the screen's edge, its rounded corner,
 * or something the component draws over it ('' when it reads whole). Lines wholly outside the screen are not seen.
 */
function screenProblem(sc: ScreenClip, line: HtmlLine): string {
  const pts = [sc.at(line.x, line.y), sc.at(line.x + line.w, line.y), sc.at(line.x + line.w, line.y + line.h), sc.at(line.x, line.y + line.h)];
  const b = { x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) };
  const c = sc.clip;
  if (b.x1 <= c.x0 || b.y1 <= c.y0 || b.x0 >= c.x1 || b.y0 >= c.y1) return '';
  if (b.x0 < c.x0 - 1 || b.y0 < c.y0 - 1 || b.x1 > c.x1 + 1 || b.y1 > c.y1 + 1) return 'cortado pela borda da tela';
  // a rounded corner: the line's corner point lies outside the corner's circle
  const r = Math.min(c.radius, (c.x1 - c.x0) / 2, (c.y1 - c.y0) / 2);
  if (r > 0)
    for (const [px, py, cx, cy, sx, sy] of [[b.x0, b.y0, c.x0 + r, c.y0 + r, -1, -1], [b.x1, b.y0, c.x1 - r, c.y0 + r, 1, -1], [b.x1, b.y1, c.x1 - r, c.y1 - r, 1, 1], [b.x0, b.y1, c.x0 + r, c.y1 - r, -1, 1]])
      if ((px - cx) * sx > 0 && (py - cy) * sy > 0 && Math.hypot(px - cx, py - cy) > r + 1) return 'cortado pelo canto arredondado da tela';
  const area = (b.x1 - b.x0) * (b.y1 - b.y0);
  for (const o of sc.over) {
    const ov = Math.max(0, Math.min(b.x1, o.rect.x1) - Math.max(b.x0, o.rect.x0)) * Math.max(0, Math.min(b.y1, o.rect.y1) - Math.max(b.y0, o.rect.y0));
    if (area <= 0 || ov < 0.25 * area) continue;
    if (!o.polys) return `coberto por "${o.name}"`;
    // a vector: the share of a 7 × 3 grid over the line that falls in its filled shapes
    let hit = 0;
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 3; j++) {
        const px = b.x0 + ((i + 0.5) / 7) * (b.x1 - b.x0);
        const py = b.y0 + ((j + 0.5) / 3) * (b.y1 - b.y0);
        if (o.polys.some((poly) => inside(poly, px, py))) hit++;
      }
    if (hit / 21 >= 0.25) return `coberto por "${o.name}"`;
  }
  return '';
}

/** even-odd point in polygon */
function inside(poly: [number, number][], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** measured problems → `html-overflow` issues (one per layer and text) */
export function htmlOverflowIssues(samples: HtmlSample[], found: { key: string; problems: HtmlProblem[] }[]): LintIssue[] {
  const byKey = new Map(samples.map((s) => [s.key, s]));
  const seen = new Set<string>();
  const out: LintIssue[] = [];
  for (const f of found) {
    const s = byKey.get(f.key);
    if (!s) continue;
    for (const p of f.problems) {
      const id = `${s.path}|${p.text}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const text = p.text.length > 40 ? `${p.text.slice(0, 39)}…` : p.text;
      out.push({
        severity: 'warn', path: s.path, layer: s.layer, time: s.time,
        message: p.kind === 'ghost'
          ? `textos "${text}" e "${(p.where ?? '').slice(0, 40)}" aparecem um sobre o outro, os dois meio transparentes, na camada html em ${s.time.toFixed(2)}s: o crossfade lê como texto fantasma`
          : p.kind === 'cut'
          ? `texto "${text}" cortado (${p.where}) dentro da camada html: passa da caixa ou de um elemento com overflow escondido`
          : p.kind === 'ellipsis'
            ? `texto "${text}" truncado com reticências dentro da camada html`
            : `texto "${text}" coberto por outro elemento (${p.where}) dentro da camada html`,
        rule: p.kind === 'ghost' ? 'text-crossfade' : 'html-overflow',
        fix: p.kind === 'ghost'
          ? 'Troque o crossfade no lugar por uma troca rápida (≤ 0,15 s) ou por um movimento (o estado novo entra deslizando e o antigo sai), sem fundir os dois textos.'
          : p.kind === 'covered'
          ? 'Tire o elemento de cima do texto (posição, z-index ou ordem no HTML) ou mova o texto para uma área livre. Sobreposição de propósito (cards empilhados)? Marque o grupo com data-ml-overlap (ou a classe ml-allow-overlap).'
          : 'Dê espaço ao texto no CSS (largura/altura maiores, fonte menor, quebra de linha) ou encurte o texto; confira a folha.',
      });
    }
  }
  return out;
}

/** Draw failures seen on the sheet → `layer-error` issues with the layer's path (top-level layers; nested ones by id). */
export function layerErrorIssues(project: Project, failed: { id: string; message: string; time: number }[]): LintIssue[] {
  return failed.map((f) => {
    let path = `layer ${f.id}`;
    let name: string | undefined;
    project.scenes.forEach((sc, si) =>
      sc.layers.forEach((l, li) => {
        if (l.id === f.id) {
          path = `scenes[${si}].layers[${li}]`;
          name = l.name;
        }
      }),
    );
    const message = f.message.replace(/^render: /, '');
    return {
      rule: 'layer-error' as const, severity: 'error' as const, path, layer: name, time: Math.round(f.time * 100) / 100,
      message: `a camada não foi desenhada (a folha mostra uma placa vermelha no lugar): ${message}`,
      fix: 'Corrija a causa (procedural: rode project_validate / teste a função nesse tempo; asset: confira o arquivo) — o MP4 sairia com a placa.',
    };
  });
}

/** Issues first (worst first, with times), then where the sheet is — the text both the CLI and MCP print. */
export function formatReview(r: ReviewResult, sheetWhere?: string, all = false, group?: Project): string {
  if (r.invalid.length) return `INVÁLIDO — corrija antes de revisar:\n${formatIssues(r.invalid)}`;
  const lines = [group ? formatLintGrouped(group, r.issues, r.memory ?? null, all) : formatLint(r.issues, all)];
  if (r.sheet) lines.push(`\nFolha de contato: ${r.times.length} frames (${r.times.map((t) => t.toFixed(2)).join(', ')})${sheetWhere ? `\n${sheetWhere}` : ''}`);
  if (r.critique) lines.push(formatCritique(r.critique));
  lines.push(`revisão em ${r.seconds.toFixed(1)} s`);
  // o que o texto de hoje não dizia: o que rodou, o que não, e o que mudou desde a última checagem
  const failed = (r.checks ?? []).filter((c) => c.state === 'fail');
  if (failed.length) lines.push(`Falharam: ${failed.map((c) => (c.detail ? `${c.name} (${c.detail})` : c.name)).join(', ')}`);
  if (r.checks?.length) lines.push(formatChecks(r.checks));
  if (r.memory) lines.push(formatLintDelta(r.memory));
  return lines.join('\n');
}

/** `Checagens: 6 passaram, 1 falhou, 2 não rodaram — vídeo (sem MP4: render_video), …` (só as que não rodaram vêm depois do traço) */
export function formatChecks(checks: ReviewCheck[]): string {
  const n = (s: CheckState) => checks.filter((c) => c.state === s).length;
  const [p, f, u] = [n('pass'), n('fail'), n('unverified')];
  const head = `Checagens: ${p} ${p === 1 ? 'passou' : 'passaram'}, ${f} ${f === 1 ? 'falhou' : 'falharam'}, ${u} ${u === 1 ? 'não rodou' : 'não rodaram'}`;
  const not = checks.filter((c) => c.state === 'unverified').map((c) => (c.detail ? `${c.name} (${c.detail})` : c.name));
  return not.length ? `${head} — ${not.join(', ')}` : head;
}
