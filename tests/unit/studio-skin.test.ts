// The skin of Studio v1.5: geometry, shadow and motion tokens (spec §2) and the motion helpers in src/editor/motion.ts.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EASE, cubicBezier, geometricLerp, parseDur, tween } from '../../src/editor/motion';
import { CRUMB_META_MIN, HDR_H, PANEL_GAP, STAGE_MIN, SURFACE_PT, clampTimelineHeight, defaultTimelineHeight, leftWidth, rightWidth, shouldAutoFold, stageWidth, STAGE_BOTTOM_INSET, STAGE_CROWDED, STAGE_NARROW, STAGE_ROW_EXTRA, STAGE_TOP_INSET, TL_KEEP_ABOVE, TL_MIN, TL_STEP } from '../../src/editor/layoutMath';
import { fitPad } from '../../src/editor/viewportStore';
import { loadFolded } from '../../src/editor/leftFold';
import { findConflicts, matchShortcut } from '../../src/editor/shortcuts';
import { textSummary, transformSummary } from '../../src/editor/sectionSummary';

const css = fs.readFileSync(path.resolve('src/editor/styles.css'), 'utf8');
const block = css.slice(0, css.indexOf('\n* {'));
const REDUCED = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root\s*\{([^}]*)\}\s*\}/;
const reduced = block.match(REDUCED);
/** the token block without the reduced-motion override */
const root = block.replace(REDUCED, '');

/** [name, value] of every custom property declared in a piece of CSS (comments dropped, whitespace collapsed) */
function declarations(text: string): [string, string][] {
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...plain.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].replace(/\s+/g, ' ').trim()]);
}
const tokenNames = () => declarations(root).map(([n]) => n);
const tokenValue = (name: string) => declarations(root).find(([n]) => n === name)?.[1];
const reducedRootDecls = () => Object.fromEntries(declarations(reduced?.[1] ?? ''));

// spec §2, copied literally
const SPEC_BLOCK = `
--r-panel: 20px; --r-ctl: 8px; --r-pop: 10px; --r-strip: 14px; --r-pill: 999px;
--hdr-h: 44px; --surface-pt: 14px; --surface-px: 22px; --panel-gap: 14px; --rail-w: 44px; --stage-pad: 14px;
--left-w: clamp(280px, 34vw, 400px); --right-w: clamp(264px, 20vw, 320px);
--tl-bar-h: 40px; --tl-ruler-h: 24px; --tl-row-h: 48px; --tl-lane-h: 28px; --names-w: 232px; --tl-inset: 3px; --tl-band-h: 16px; --tl-clip-r: 8px;
--dur-tip: 100ms; --dur-press: 120ms; --dur-hover: 150ms; --dur-open: 120ms; --dur-close: 90ms; --dur-expand: 160ms;
--dur-pop: 140ms; --dur-dialog: 200ms; --dur-dialog-out: 140ms; --dur-toast: 160ms; --dur-grid: 160ms; --dur-fold: 200ms;
--dur-zoom: 220ms; --dur-clip: 60ms; --dur-bar: 200ms; --dur-rise: 200ms; --dur-glide: 900ms; --dur-leave: 700ms; --stagger: 40ms;
--ease-out: cubic-bezier(.22,1,.36,1); --ease-expo: cubic-bezier(.23,1,.32,1); --ease-drawer: cubic-bezier(.32,.72,0,1);
--ease-io: cubic-bezier(.4,0,.2,1); --ease-in: cubic-bezier(.4,0,1,1); --ease-cubic: cubic-bezier(.33,1,.68,1);
/* sombras (substituem as atuais) */
--shadow-card: 0 1px 2px light-dark(rgb(28 27 34/.06), rgb(0 0 0/.4)), 0 10px 30px light-dark(rgb(28 27 34/.06), rgb(0 0 0/.28));
--shadow-pop: 0 0 0 1px light-dark(rgb(28 27 34/.07), rgb(255 255 255/.1)), 0 2px 4px light-dark(rgb(28 27 34/.06), rgb(0 0 0/.2)), 0 12px 32px -6px light-dark(rgb(28 27 34/.18), rgb(0 0 0/.8));
--shadow-stage: 0 20px 60px light-dark(rgb(12 12 15/.25), rgb(0 0 0/.5));
`;

describe('tokens da pele', () => {
  it('cada declaração do spec §2 está no bloco de tokens, com o valor exato', () => {
    const spec = declarations(SPEC_BLOCK);
    expect(spec.length).toBeGreaterThan(40);
    for (const [name, value] of spec) expect(tokenValue(name), name).toBe(value);
  });
  it('cada token do spec §2 é declarado uma única vez (um valor antigo não fica por baixo)', () => {
    const names = tokenNames();
    for (const [name] of declarations(SPEC_BLOCK)) expect(names.filter((n) => n === name), name).toHaveLength(1);
  });
  it('aliases e misturas sem cor nova', () => {
    expect(tokenValue('--ctl')).toBe('28px');
    expect(tokenValue('--selection')).toBe('var(--accent)');
    expect(tokenValue('--playhead')).toBe('var(--text)');
    expect(tokenValue('--clip-bg')).toBe('color-mix(in oklab, var(--text) 7%, var(--surface))');
    expect(tokenValue('--clip-band')).toBe('color-mix(in oklab, var(--text) 13%, var(--surface))');
    expect(tokenValue('--row-line')).toBe('color-mix(in oklab, var(--text) 6%, transparent)');
    expect(tokenValue('--tick')).toBe('color-mix(in oklab, var(--text) 10%, transparent)');
    expect(tokenValue('--shadow-drag')).toBe('0 8px 24px light-dark(rgb(28 27 34 / .16), rgb(0 0 0 / .4))');
    for (const [name] of declarations(SPEC_BLOCK)) if (!name.startsWith('--shadow')) expect(tokenValue(name)).not.toMatch(/#|rgb|hsl/);
  });
  it('a pele escura de um trecho só troca color-scheme', () => {
    expect(css).toContain('.scheme-dark { color-scheme: dark; }');
  });
  it('reduced motion zera todo --dur-* e o --stagger', () => {
    const durs = tokenNames().filter((n) => n.startsWith('--dur-') || n === '--stagger');
    expect(durs.length).toBe(19);
    expect(reducedRootDecls()).toEqual(Object.fromEntries(durs.map((n) => [n, '0ms'])));
  });
});

describe('motion.ts', () => {
  it('parseDur', () => {
    expect(parseDur('160ms')).toBe(160);
    expect(parseDur('0.2s')).toBe(200);
    expect(parseDur('x')).toBe(0);
  });
  it('curvas', () => {
    expect(cubicBezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 3);
    for (const e of Object.values(EASE)) {
      expect(e(0)).toBeCloseTo(0, 5);
      expect(e(1)).toBeCloseTo(1, 5);
    }
    expect(EASE.out(0.5)).toBeGreaterThan(0.8);
  });
  it('geometricLerp', () => {
    expect(geometricLerp(80, 320, 0.5)).toBeCloseTo(160, 6);
    expect(geometricLerp(80, 320, 1)).toBe(320);
  });
  it('tween com 0 ms termina na hora, sem rAF', () => {
    const seen: number[] = [];
    let done = 0;
    tween({ from: 1, to: 5, ms: 0, ease: EASE.out, onFrame: (v) => seen.push(v), onDone: () => done++ });
    expect(seen).toEqual([5]);
    expect(done).toBe(1);
  });
  it('tween com ms inválido (NaN) também termina na hora', () => {
    const seen: number[] = [];
    tween({ from: 1, to: 5, ms: Number.NaN, ease: EASE.out, onFrame: (v) => seen.push(v) });
    expect(seen).toEqual([5]);
  });
});

describe('casca', () => {
  it('colunas', () => {
    expect([leftWidth(1600), leftWidth(1000), leftWidth(800)]).toEqual([400, 340, 280]);
    expect([rightWidth(1600), rightWidth(1100)]).toEqual([320, 264]);
    expect(stageWidth(1600, false)).toBe(808);
    expect(stageWidth(1600, true)).toBe(1164);
  });
  it('recolhe sozinha só quando o palco ficaria com menos de 200 px (e nunca no celular)', () => {
    expect(shouldAutoFold(815)).toBe(true);
    expect(shouldAutoFold(816)).toBe(false);
    expect(shouldAutoFold(760)).toBe(false);
  });
  it('loadFolded: só "1" recolhe; lixo, vazio e storage bloqueado abrem', () => {
    expect(loadFolded(() => '1')).toBe(true);
    for (const v of ['0', 'x', '', null]) expect(loadFolded(() => v)).toBe(false);
    expect(loadFolded(() => { throw new Error('blocked'); })).toBe(false);
  });
  it('Ctrl+\\ é fold-left, sem conflito', () => {
    expect(matchShortcut({ key: '\\', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })?.id).toBe('fold-left');
    expect(findConflicts({}, 'fold-left', 'Ctrl+\\')).toEqual([]);
  });
  it('nenhum rótulo de tecla escrito à mão nos .tsx', () => {
    const dir = path.resolve('src/editor');
    const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'));
    const hits = (re: RegExp) => files.flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').flatMap((l, i) => (re.test(l) ? [`${f}:${i + 1} ${l.trim().slice(0, 100)}`] : [])));
    expect(hits(/shortcut="[^"]+"/)).toEqual([]);
    expect(hits(/<kbd>[^<{]+<\/kbd>/)).toEqual([]);
    expect(hits(/\bshortcut:\s*['"`]/)).toEqual([]);
    expect(hits(/\bsc\(['"`]/)).toEqual([]);
  });
});

describe('palco (D3)', () => {
  it('o respiro do "Ajustar" deixa o quadro entre a doca e o player', () => {
    expect(fitPad(false)).toEqual({ l: 24, t: 44, r: 24, b: 76 });
    expect(fitPad(true)).toEqual({ l: 44, t: 64, r: 24, b: 76 });
  });
  it('palco apertado (migalha e zoom numa 2a linha): o quadro desce 38 px, o resto igual', () => {
    expect(fitPad(false, true)).toEqual({ l: 24, t: 82, r: 24, b: 76 });
    expect(fitPad(true, true)).toEqual({ l: 44, t: 102, r: 24, b: 76 });
    expect(STAGE_ROW_EXTRA).toBe(38);
  });
  it('celular: nada flutua sobre o quadro, só uma margem pequena', () => {
    expect(fitPad(false, false, true)).toEqual({ l: 12, t: 12, r: 12, b: 12 });
    expect(fitPad(true, true, true)).toEqual({ l: 32, t: 32, r: 12, b: 12 });
  });
  it('as medidas do palco', () => {
    expect([STAGE_TOP_INSET, STAGE_BOTTOM_INSET, STAGE_NARROW, CRUMB_META_MIN, STAGE_CROWDED]).toEqual([44, 76, 560, 960, 790]);
  });
});

describe('abas e Inspector (D4)', () => {
  it('resumo da seção fechada: posição e rotação inteiras, fonte e tamanho', () => {
    expect(transformSummary({ x: 540, y: 1510, rotation: 0 })).toBe('540, 1510 · 0°');
    expect(transformSummary({ x: 12.6, y: -3.2, rotation: -45.4 })).toBe('13, -3 · -45°');
    expect(textSummary('Inter', 64)).toBe('Inter · 64');
  });
  it('o resumo nunca mostra "-0"', () => {
    expect(transformSummary({ x: -0.2, y: 0, rotation: -0.4 })).toBe('0, 0 · 0°');
  });
});

describe('linha do tempo (D5)', () => {
  it('altura inicial: 40 % da janela abaixo do cabeçalho, mínimo 160', () => {
    expect([defaultTimelineHeight(950), defaultTimelineHeight(500), defaultTimelineHeight(1440)]).toEqual([305, 160, 501]);
  });
  it('o palco nunca fica com menos de 200 px: teto H − 286, piso 160', () => {
    expect([clampTimelineHeight(1000, 950), clampTimelineHeight(50, 950), clampTimelineHeight(300, 400)]).toEqual([664, 160, 160]);
    expect([TL_MIN, TL_KEEP_ABOVE, TL_STEP]).toEqual([160, 286, 16]);
  });
  it('a conta do teto: cabeçalho + margens + respiros + palco mínimo', () => {
    expect(TL_KEEP_ABOVE).toBe(HDR_H + SURFACE_PT + STAGE_MIN + PANEL_GAP + PANEL_GAP);
  });
  it('o CSS não guarda as medidas antigas (barra de 47, linhas de 34, nomes de 240)', () => {
    expect(css).not.toMatch(/min-height:\s*47px/);
    expect(css).not.toMatch(/\.tl-row\.layer\s*\{\s*height:\s*34px/);
    expect(css).not.toMatch(/--names-w:\s*240px/);
  });
});

// ---- D7: micro-movimento (spec §4) ----

/** every stylesheet of the editor, in order (agent.css included) */
const allCss = fs.readdirSync(path.resolve('src/editor'), { recursive: true }).map(String).filter((f) => f.endsWith('.css')).sort().map((f) => fs.readFileSync(path.resolve('src/editor', f), 'utf8')).join('\n');
const plainCss = allCss.replace(/\/\*[\s\S]*?\*\//g, '');
/** [selector list, body] of every rule with no nested block (rules inside @media and the @keyframes steps come out too) */
const rules = [...plainCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: splitSelectors(m[1].trim()), body: m[2].replace(/\s+/g, ' ').trim() }));
/** splits on the commas outside parentheses (":has(a, b)") */
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0, at = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++;
    else if (list[i] === ')') depth--;
    else if (list[i] === ',' && depth === 0) { out.push(list.slice(at, i).trim().replace(/\s+/g, ' ')); at = i + 1; }
  }
  out.push(list.slice(at).trim().replace(/\s+/g, ' '));
  return out;
}
/** the body of the first rule whose selector (one of a comma list) is exactly `sel` */
const ruleBody = (sel: string) => rules.find((r) => r.selectors.includes(sel))?.body ?? '';
/** the blocks that `@media (prefers-reduced-motion: reduce)` opens, as rules */
const reducedRules = [...plainCss.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].flatMap((m) => [...m[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((r) => ({ selectors: splitSelectors(r[1].trim()), body: r[2] })));
/** a selector the reduced-motion block names itself (the catch-all "*" does not count: each loop has to say so) */
const stillWhenReduced = (sel: string) => reducedRules.some((r) => r.selectors.includes(sel) && /animation:\s*none/.test(r.body));

describe('micro-movimento (D7)', () => {
  // [selector as it is in the code, a piece of its body]
  const MOTION: [selector: string, mustContain: string][] = [
    ['button', 'var(--dur-hover)'], ['button:active:not(:disabled)', 'scale(.96)'], ['.sel-box', 'opacity var(--dur-open) var(--ease-out)'],
    ['.strip', 'rise-in var(--dur-bar) var(--ease-expo)'], ['.strip > *', 'calc(var(--i) * var(--stagger))'],
    ['.layer-bar::after', 'opacity var(--dur-clip) var(--ease-out)'], ['.agent-group > summary::before', 'transform var(--dur-hover) var(--ease-out)'], ['.layer-bar .edge::before', 'opacity var(--dur-open)'],
    ['.clip-hoverbar', 'var(--dur-close) var(--ease-in)'], ['.layer-bar:hover > .clip-hoverbar', 'var(--dur-bar) var(--ease-expo)'],
    ['.tl-gap .plus', 'scale(.6)'], ['.seam-badge .ui-icon-button:hover:not(:disabled)', 'scale(1.12)'],
    ['.pbar .scrub .track', 'transform var(--dur-hover)'], ['.crumb .comp-crumb', 'crumb-in 180ms var(--ease-drawer)'],
    ['.agent-cursor', 'transform var(--dur-glide) var(--ease-out)'], ['.agent-cursor.leaving', 'opacity var(--dur-leave)'],
    ['.ar-live::after', 'ping 1.4s cubic-bezier(0, 0, .2, 1) infinite'], ['.ar-phase[data-open="true"] .ar-phase-label', 'shine 1.8s linear infinite'],
    ['.ar-change.enter', 'rise-in var(--dur-rise) var(--ease-expo)'], ['.ar-change.enter', 'calc(var(--i) * var(--stagger))'],
    ['.ar-preview', 'pop-in var(--dur-pop) var(--ease-out)'], ['.layer-bar.arriving::before', 'march 1.5s linear'],
  ];
  it.each(MOTION)('%s: %s', (sel, text) => {
    expect(ruleBody(sel), sel).toContain(text);
  });
  it('o botão-ícone e o botão de ação usam o raio do controle; a pílula é de 999', () => {
    expect(ruleBody('.ui-icon-button')).toContain('width: 28px');
    expect(ruleBody('.ui-button')).toContain('var(--r-ctl)');
    expect(ruleBody('.ui-button.ui-pill')).toContain('var(--r-pill)');
  });
  it('a faixa sai por uma cópia de 90 ms ease-in; o pino "fazendo" e a fase ativa são animações próprias', () => {
    expect(ruleBody('.strip.ui-ghost[data-state="closing"]')).toContain('var(--dur-close) var(--ease-in)');
    expect(plainCss).toMatch(/@keyframes ping\b/);
    expect(plainCss).toMatch(/@keyframes shine\b/);
    expect(plainCss).toMatch(/@keyframes march\b/);
  });
  it('todo laço de animação diz "animation: none" no bloco de reduced motion', () => {
    for (const sel of ['.ar-live::after', '.agent-status .pulse::after', '.ar-phase[data-open="true"] .ar-phase-label', '.layer-bar.arriving', '.layer-bar.arriving::before', '.annot .pin-work .a-shape.sent']) expect(stillWhenReduced(sel), sel).toBe(true);
  });
  it('nada no CSS anima a agulha nem o quadro durante a reprodução', () => {
    for (const sel of ['.playhead', '.playhead-seg', '.stage', '.pbar .scrub .played']) {
      expect(ruleBody(sel), `${sel} existe`).not.toBe('');
      expect(ruleBody(sel), sel).not.toMatch(/transition|animation/);
    }
  });
});

// ---- D8: fixes carried to the QA task ----

describe('correções da QA (D8)', () => {
  it('as regras da barra de busca do player não vazam para o rótulo do NumberField (.field-label.scrub)', () => {
    const scrubSelectors = rules.flatMap((r) => r.selectors).filter((s) => /\.scrub\b/.test(s) && !/^\d+%$|^from$|^to$/.test(s));
    expect(scrubSelectors.length).toBeGreaterThan(5);
    for (const sel of scrubSelectors) expect(sel.startsWith('.pbar ') || sel === '.field-label.scrub', sel).toBe(true);
  });
});

// ---- D8: reduced-motion audit ----

const keyframeNames = [...plainCss.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
/** the keyframes a rule body runs (animation / animation-name), by name */
const animatesWith = (body: string) => [...body.matchAll(/animation(?:-name)?\s*:\s*([^;]+)/g)].flatMap((m) => m[1].split(/[\s,]+/)).filter((w) => keyframeNames.includes(w));
/**
 * Every rule that runs the loop `name` — a keyframe called `name`, `*-name` or `name-*` (pin-pulse is the pin's pulse); for a loop
 * with no keyframes of its own (the arriving clip's glow), the rules of its class that animate — says "animation: none" for each
 * of its selectors in a reduced-motion block. False when no rule runs it (a renamed loop must not pass by having no rules).
 */
function reducedBlocksDisable(name: string): boolean {
  const named = (k: string) => k === name || k.endsWith(`-${name}`) || k.startsWith(`${name}-`);
  let running = rules.filter((r) => animatesWith(r.body).some(named));
  if (!running.length && !keyframeNames.some(named)) running = rules.filter((r) => animatesWith(r.body).length && r.selectors.some((s) => s.includes(`.${name.split('-')[0]}`)));
  return running.length > 0 && running.every((r) => r.selectors.every(stillWhenReduced));
}

describe('auditoria de reduced motion (D8)', () => {
  it('todo loop tem animation: none com reduced motion', () => {
    for (const name of ['pulse', 'ping', 'shine', 'march', 'arriving-glow']) expect(reducedBlocksDisable(name), name).toBe(true);
  });
  it('nenhuma animação infinita fica de fora do bloco de reduced motion', () => {
    const loops = rules.filter((r) => /animation:[^;]*\binfinite\b/.test(r.body));
    expect(loops.length).toBeGreaterThan(2);
    for (const r of loops) for (const sel of r.selectors) expect(stillWhenReduced(sel), sel).toBe(true);
  });
  it('a regra que zera tudo continua (animation e transition: none)', () => {
    expect(reducedRules.some((r) => r.selectors.includes('*') && /animation:\s*none !important/.test(r.body) && /transition:\s*none !important/.test(r.body))).toBe(true);
  });
});
