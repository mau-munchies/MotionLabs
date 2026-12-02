import { describe, expect, it } from 'vitest';
import { critique, formatCritique, LINT_CEILING } from '../../src/node/critic';
import { lintProject, finalizeIssues } from '../../src/node/lint';
import { kf, layer, project, scene } from '../../src/sdk';
import type { Project } from '../../src/model/schema';
import type { LintIssue } from '../../src/node/lint';

const W = 1080;
const H = 1920;
const bg = (color: string) => layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color });
const run = (p: Project) => critique(p, finalizeIssues(lintProject(p)));
const crit = (c: ReturnType<typeof critique>, id: string) => c.criteria.find((x) => x.id === id)!;

function video(o: { font?: string; ctaFades?: boolean; chart?: Record<string, unknown>; backgrounds?: string[] } = {}): Project {
  const font = o.font ?? 'Unbounded';
  const mids = (o.backgrounds ?? ['#111111', '#111111', '#111111']).map((c, i) =>
    scene(`Benefício ${i + 1}`, 2, [bg(c), layer.text(`Benefício ${i + 1}`, { x: 540, y: 900, size: 140, font, color: '#FFFFFF', keys: { scale: [kf(0, 0.9), kf(2, 1.05)] } })]),
  );
  const metric = o.chart
    ? [scene('Métrica', 2, [bg('#111111'), layer.procedural('chart.bars', { x: 540, y: 1100, width: 900, height: 800, params: { values: [2, 3, 5], ...o.chart } })])]
    : [];
  const cta = scene('CTA', 2, [
    bg('#111111'),
    layer.text('Baixe grátis', { x: 540, y: 1200, size: 110, font, color: '#FFFFFF', keys: o.ctaFades ? { opacity: [kf(0, 1), kf(1.2, 1), kf(1.4, 0)] } : {} }),
  ]);
  return project({
    name: 'crítico', aspect: '9:16',
    scenes: [scene('Gancho', 2, [bg('#111111'), layer.text('AGENDA\nCAÓTICA', { x: 540, y: 900, size: 170, font, color: '#FFFFFF' })]), ...mids, ...metric, cta],
  });
}

describe('automatic critic (review)', () => {
  it('scores 9 criteria around the base 8 and lists the weakest with a fix', () => {
    const c = run(video({ font: 'Inter', ctaFades: true }));
    expect(c.criteria).toHaveLength(9);
    expect(c.estimate).toBeGreaterThanOrEqual(5);
    expect(c.estimate).toBeLessThanOrEqual(9);
    expect(c.weakest.length).toBeGreaterThan(0);
    expect(c.weakest[0].fix.length).toBeGreaterThan(10);
    expect(formatCritique(c)).toContain('Responda olhando a folha');
  });
  it('a generic display font costs identity; a font with personality does not', () => {
    expect(crit(run(video({ font: 'Inter' })), 'identity').signals.some((s) => /genérica/.test(s.message))).toBe(true);
    expect(crit(run(video({ font: 'Unbounded' })), 'identity').signals.some((s) => /genérica/.test(s.message))).toBe(false);
  });
  it('a call to action that fades out before the end costs the CTA (wave 3)', () => {
    expect(crit(run(video({ ctaFades: true })), 'cta').signals.some((s) => /some/.test(s.message))).toBe(true);
    expect(crit(run(video()), 'cta').signals.some((s) => /some/.test(s.message))).toBe(false);
  });
  it('a chart without a reference costs the metric; baseline + endLabel earns the bonus (wave 4)', () => {
    expect(crit(run(video({ chart: {} })), 'metric').score).toBeLessThan(8);
    const good = crit(run(video({ chart: { baseline: 3, baselineLabel: 'antes', endLabel: '+66%' } })), 'metric');
    expect(good.score).toBe(8.5);
    expect(good.bonus.length).toBe(1);
  });
  it('3 different backgrounds in the middle scenes read as slides (wave 3)', () => {
    const slides = crit(run(video({ backgrounds: ['#F5EFE2', '#6C4CF5', '#111111'] })), 'features');
    expect(slides.signals.some((s) => /slides/.test(s.message))).toBe(true);
  });
  it('v1.1 calibration: the cited defects map to their criterion, and a visible defect keeps the estimate ≤ 8.4', () => {
    const p = video({ chart: { baseline: 3, baselineLabel: 'antes', endLabel: '+66%' } });
    const clean = run(p);
    const issue = (rule: string, severity: 'warn' | 'info' = 'warn') => ({ rule, severity, message: rule, fix: `corrija ${rule}`, time: 10 }) as never;
    for (const [rule, id] of [['static-ending', 'cta'], ['html-overflow', 'hero'], ['small-product', 'hero'], ['text-effect-long', 'polish']] as const) {
      const c = critique(p, [issue(rule)]);
      expect(crit(c, id).signals.some((s) => s.strong)).toBe(true);
      expect(c.estimate).toBeLessThanOrEqual(8.4);
    }
    // the persona rename is info in the lint, but both reviewers cut for it
    expect(crit(critique(p, [issue('name-mismatch', 'info')]), 'brief').signals.length).toBe(1);
    // a ticker bleeding off the edge is on purpose: a weak signal only
    expect(crit(critique(p, [issue('out-of-frame')]), 'hero').signals.every((s) => !s.strong)).toBe(true);
    expect(clean.estimate).toBeGreaterThan(critique(p, [issue('static-ending')]).estimate - 1);
  });
  it('v1.1: verifiable bonuses make 8.5+ reachable, but only without a strong signal', () => {
    const p = video({ chart: { baseline: 3, baselineLabel: 'antes', endLabel: '+66%' } });
    p.settings.hook = { mustShow: ['AGENDA'], by: 1.5 };
    const c = run(p);
    expect(crit(c, 'hook').bonus.length).toBeGreaterThanOrEqual(1);
    expect(crit(c, 'cta').bonus.length).toBe(1);
    // the same video with a cited defect left: capped below the 8.5 line
    const defect = critique(p, [{ rule: 'static-ending', severity: 'warn', message: 'parado', fix: 'mexa', time: 9 } as never]);
    expect(defect.estimate).toBeLessThanOrEqual(8.4);
    expect(crit(defect, 'cta').bonus.length).toBe(0);
    expect(defect.ready).toBe(false);
    // never more than the lint can vouch for (blind round v1.1b: 8.7/8.6 here were 8.0/7.0 for the reviewers)
    expect(c.estimate).toBeLessThanOrEqual(LINT_CEILING);
  });
});

describe('critic priorities (P0/P1/P2)', () => {
  const issue = (rule: string, severity: 'error' | 'warn' | 'info', time = 1) =>
    ({ rule, severity, path: 'scenes[0]', time, message: rule, fix: `corrija ${rule}` }) as LintIssue;

  it('P0/P1/P2 sem mudar a nota', () => {
    const p = video();
    const issues = [issue('layer-error', 'error'), issue('tiny-text', 'warn', 2), issue('tween-pace', 'info', 3)];
    const c = critique(p, issues);
    expect(c.priorities.filter((x) => ['layer-error', 'tiny-text', 'tween-pace'].includes(x.source)).map((x) => [x.level, x.source]))
      .toEqual([['P0', 'layer-error'], ['P1', 'tiny-text'], ['P2', 'tween-pace']]);
    const text = formatCritique(c);
    const head = text.slice(0, text.indexOf('\nPrioridades: '));
    expect(head.split('\n').at(-1)).toMatch(/^  \d+\. /); // o bloco de hoje termina nas perguntas numeradas
    expect(text).toMatch(/\nPrioridades: P0 bloqueia \d+ · P1 melhora \d+ · P2 polimento \d+/);
  });

  it('a nota e o texto de hoje não mudam; motion-spec/uniform-frame em warn bloqueiam', () => {
    const p = video();
    const base = critique(p, []);
    const withIssues = critique(p, [issue('motion-spec', 'warn', 2.1), issue('uniform-frame', 'warn', 3), issue('dead-zone', 'warn', 4), issue('dead-zone', 'info', 5)]);
    expect(withIssues.estimate).toBe(base.estimate);
    expect(withIssues.priorities.filter((x) => x.source === 'motion-spec' || x.source === 'uniform-frame').map((x) => x.level)).toEqual(['P0', 'P0']);
    // warn de dead-zone é P1 e o info é P2 (níveis diferentes: os dois ficam)
    expect(withIssues.priorities.filter((x) => x.source === 'dead-zone').map((x) => x.level)).toEqual(['P1', 'P2']);
    expect(formatCritique(withIssues)).toContain('  P0 2.10s motion-spec: motion-spec → corrija motion-spec');
  });

  it('sem repetição por nível + fix, ordem P0 → P2 e por tempo, e (+N) quando passa do limite', () => {
    const p = video();
    const many = Array.from({ length: 8 }, (_, i) => ({ ...issue('layer-error', 'error', 8 - i), fix: `corrija ${i}` }) as LintIssue);
    const c = critique(p, [...many, issue('layer-error', 'error', 20), ...many.slice(0, 1)]);
    const p0 = c.priorities.filter((x) => x.level === 'P0' && x.source === 'layer-error');
    expect(new Set(p0.map((x) => x.fix)).size).toBe(p0.length);
    expect(p0.map((x) => x.time)).toEqual([...p0.map((x) => x.time)].sort((a, b) => (a ?? 0) - (b ?? 0)));
    expect(formatCritique(c)).toMatch(/\n {2}\(\+\d+\)/);
  });
});

describe('critic priorities: repeated fix keeps the earliest', () => {
  it('mesmo nível + fix: fica o item de menor tempo', () => {
    const mk = (time: number) => ({ rule: 'tiny-text', severity: 'warn', path: 'scenes[0]', time, message: `em ${time}`, fix: 'mesmo fix' }) as LintIssue;
    const c = critique(video(), [mk(5), mk(2), mk(9)]);
    const own = c.priorities.filter((x) => x.source === 'tiny-text');
    expect(own.map((x) => x.time)).toEqual([2]);
  });
});
