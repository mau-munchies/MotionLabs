/**
 * One iteration step for agents (`motionlabs review` / MCP project_review): validate + lint (+ pixel lint) + a
 * contact sheet, in ONE engine session and ONE prepared render page — instead of three calls that each start the
 * engine, prepare fonts/images/video frames and render again.
 */
import type { Project } from '../model/schema';
import { formatIssues, readProject, resolveProjectDir, validateProject, type ValidationIssue } from './io';
import { analyzeFrameDiffs, finalizeIssues, formatLint, frameDiffsOnPage, lintProject, openPreparedPage, type LintIssue, type LintOptions } from './lint';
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
    if (o.pixels) issues.push(...finalizeIssues(analyzeFrameDiffs(await frameDiffsOnPage(page, project, 160), {}), o.lint));
  } finally {
    await page.close().catch(() => undefined);
  }
  const finalIssues = finalizeIssues(issues, o.lint);
  return { dir, invalid: [], issues: finalIssues, sheet, times, seconds: (Date.now() - started) / 1000, critique: critique(project, finalIssues) };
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
