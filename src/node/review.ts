/**
 * One iteration step for agents (`motionlabs review` / MCP project_review): validate + lint (+ pixel lint) + a
 * contact sheet, in ONE engine session and ONE prepared render page — instead of three calls that each start the
 * engine, prepare fonts/images/video frames and render again.
 */
import type { HtmlProps, Layer, Project, Scene } from '../model/schema';
import { evaluatedLayer, numAt, valueAt } from '../model/interpolate';
import type { HtmlLine, HtmlProblem } from '../render/htmlCheck';
import { formatIssues, readProject, resolveProjectDir, validateProject, type ValidationIssue } from './io';
import { analyzeFrameDiffs, boxToFrame, finalizeIssues, formatLint, frameDiffsOnPage, lintProject, openPreparedPage, type LintIssue, type LintOptions } from './lint';
import fs from 'node:fs';
import { critique, formatCritique, type Critique } from './critic';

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
  if (!v.ok) return { dir, invalid: v.issues, issues: [], times: [], seconds: (Date.now() - started) / 1000 };
  const project = v.project;
  const issues = lintProject(project, { ...o.lint, dir });
  const times = reviewTimes(project, o);
  const page = await openPreparedPage(project, dir);
  let sheet: Buffer;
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
    // text cut / ellipsized / covered inside html layers: laid out and measured on this page
    const samples = htmlSamples(project);
    if (samples.length) {
      const found = await page.evaluate(
        (items) => (window as unknown as { __htmlOverflow?: (i: unknown) => Promise<{ key: string; problems: HtmlProblem[] }[]> }).__htmlOverflow?.(items) ?? [],
        samples.map((s) => ({ key: s.key, props: s.props })),
      );
      issues.push(...htmlOverflowIssues(samples, found));
    }
    // text of html layers (also inside precomps) cut by the FRAME edge where the layer is placed (camera, zoom, size)
    const placed = htmlFrameSamples(project);
    if (placed.length) {
      const measured = await page.evaluate(
        (items) => (window as unknown as { __htmlOverflow?: (i: unknown) => Promise<{ key: string; lines?: HtmlLine[] }[]> }).__htmlOverflow?.(items) ?? [],
        placed.map((x) => ({ key: x.key, props: x.props, lines: true })),
      );
      issues.push(...htmlFrameIssues(project, placed, measured));
    }
    if (o.pixels) issues.push(...finalizeIssues(analyzeFrameDiffs(await frameDiffsOnPage(page, project, 160), {}), o.lint));
  } finally {
    await page.close().catch(() => undefined);
  }
  const finalIssues = finalizeIssues(issues, o.lint);
  return { dir, invalid: [], issues: finalIssues, sheet, times, seconds: (Date.now() - started) / 1000, critique: critique(project, finalIssues) };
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
    for (const lt of [Math.min(0.6, end * 0.3), end * 0.6, Math.max(0, end - 0.05)]) {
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

/** an html layer as placed in the frame at one moment: its props and how its box maps to frame px */
export interface HtmlFrameSample extends HtmlSample {
  map: (u: number, v: number) => [number, number];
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
          const comp = project.comps?.find((c) => c.id === l.props.compId);
          if (!comp) continue;
          const ev = evaluatedLayer(l, lt, { scene: sc });
          if (ev.type !== 'comp') continue;
          const outer = boxToFrame(project, l, lt, sc);
          if (zooming(outer, boxToFrame(project, l, Math.min(end, lt + 0.1), sc), ev.props.width, ev.props.height)) continue;
          const sx = ev.props.width / comp.width;
          const sy = ev.props.height / comp.height;
          const ct = compTimeAt(l, lt, comp.duration, fps);
          const inner = { id: comp.id, name: comp.name, start: 0, duration: comp.duration, layers: comp.layers } as Scene;
          const ci = project.comps!.indexOf(comp);
          comp.layers.forEach((h, hi) => {
            const ht = ct - h.start;
            if (h.type !== 'html' || !h.visible || ht < 0 || ht >= h.duration || numAt(h, 'opacity', ht, { scene: inner }) < 0.5 || blurred(h, ht, inner)) return;
            const hev = evaluatedLayer(h, ht, { scene: inner });
            if (hev.type !== 'html') return;
            const m = boxToFrame(project, h, ht, inner);
            out.push({
              key: `f${out.length}`, path: `comps[${ci}].layers[${hi}]`, layer: `${h.name} (em "${l.name}")`, time: Math.round((sc.start + l.start + lt) * 100) / 100, props: hev.props,
              map: (u, v) => {
                const [cx, cy] = m(u, v);
                return outer(cx * sx, cy * sy);
              },
            });
          });
        }
      }
    }),
  );
  return out;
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
        rule: 'html-overflow', severity: 'warn', path: s.path, layer: s.layer, time: s.time,
        message: p.kind === 'cut'
          ? `texto "${text}" cortado (${p.where}) dentro da camada html: passa da caixa ou de um elemento com overflow escondido`
          : p.kind === 'ellipsis'
            ? `texto "${text}" truncado com reticências dentro da camada html`
            : `texto "${text}" coberto por outro elemento (${p.where}) dentro da camada html`,
        fix: p.kind === 'covered'
          ? 'Tire o elemento de cima do texto (posição, z-index ou ordem no HTML) ou mova o texto para uma área livre.'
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
export function formatReview(r: ReviewResult, sheetWhere?: string, all = false): string {
  if (r.invalid.length) return `INVÁLIDO — corrija antes de revisar:\n${formatIssues(r.invalid)}`;
  const lines = [formatLint(r.issues, all)];
  if (r.sheet) lines.push(`\nFolha de contato: ${r.times.length} frames (${r.times.map((t) => t.toFixed(2)).join(', ')})${sheetWhere ? `\n${sheetWhere}` : ''}`);
  if (r.critique) lines.push(formatCritique(r.critique));
  lines.push(`revisão em ${r.seconds.toFixed(1)} s`);
  return lines.join('\n');
}
