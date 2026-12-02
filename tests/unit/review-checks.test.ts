// v1.4 C7: o review diz o que passou, o que falhou e o que NÃO rodou; o lint lembra da chamada anterior.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { formatLint, lintProject } from '../../src/node/lint';
import { snapshotBeforeWrite } from '../../src/node/history';
import { formatLintDelta, lintWithMemory, type LintDelta } from '../../src/node/lintMemory';
import { formatReview, formatChecks, motionSpecChecks, uniformIssues, videoCheckEntry, type ReviewResult } from '../../src/node/review';
import { formatVideoCheckBrief, notRanChecks, type VideoCheckResult } from '../../src/node/videoCheck';
import { writeProject } from '../../src/node';
import { isExportCurrent, renderFingerprint, writeRenderMeta } from '../../src/node/renderMeta';
import { layer, project, scene } from '../../src/sdk';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
function tmp(p = project({ name: 'r', aspect: '9:16', scenes: [scene('Abre', 3, [layer.text('Oi', { id: 'T', x: 540, y: 960, size: 90 })])] })) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-revchk-'));
  dirs.push(root);
  const dir = path.join(root, 'r.motion');
  writeProject(dir, p);
  return dir;
}

describe('formatReview: checagens', () => {
  it('texto de hoje + Checagens no fim', () => {
    const r = { dir: 'x', invalid: [], issues: [], times: [0], seconds: 1.2, checks: [
      { name: 'lint', state: 'pass' }, { name: 'vídeo', state: 'unverified', detail: 'sem MP4: render_video' }] } as ReviewResult;
    const out = formatReview(r);
    expect(out.startsWith(`${formatLint([])}\nrevisão em 1.2 s`)).toBe(true);
    expect(out.split('\n').at(-1)).toBe('Checagens: 1 passou, 0 falharam, 1 não rodou — vídeo (sem MP4: render_video)');
  });

  it('plurais, só as que não rodaram vêm depois do traço, e a memória vem depois das checagens', () => {
    const checks = [
      ...Array.from({ length: 6 }, (_, i) => ({ name: `c${i}`, state: 'pass' as const })),
      { name: 'quadro uniforme', state: 'fail' as const, detail: 'x' },
      { name: 'vídeo', state: 'unverified' as const, detail: 'sem MP4: render_video' },
      { name: 'motion-spec "logo-cedo"', state: 'unverified' as const, detail: 'camada dentro de composição' },
    ];
    expect(formatChecks(checks)).toBe('Checagens: 6 passaram, 1 falhou, 2 não rodaram — vídeo (sem MP4: render_video), motion-spec "logo-cedo" (camada dentro de composição)');
    expect(formatChecks([{ name: 'a', state: 'pass' }])).toBe('Checagens: 1 passou, 0 falharam, 0 não rodaram');
    const memory: LintDelta = { previous: 'none', added: [], unchanged: [], resolved: [], round: null };
    const out = formatReview({ dir: 'x', invalid: [], issues: [], times: [], seconds: 1, checks, memory });
    const lines = out.split('\n');
    expect(lines.slice(-2).join('\n')).toBe(formatLintDelta(memory));
    expect(lines.some((l) => l.startsWith('Checagens: 6 passaram'))).toBe(true);
  });

  it('as que falharam ganham uma linha própria antes das checagens, com o nome da checagem', () => {
    const out = formatReview({ dir: 'x', invalid: [], issues: [], times: [], seconds: 1, checks: [{ name: 'motion-spec "logo-cedo"', state: 'fail', detail: 'entra em 2.10 s' }, { name: 'lint', state: 'fail' }] });
    expect(out).toMatch(/revisão em 1\.0 s\nFalharam: motion-spec "logo-cedo" \(entra em 2\.10 s\), lint\nChecagens: 0 passaram, 2 falharam, 0 não rodaram$/);
  });

  it('inválido não leva checagens', () => {
    const out = formatReview({ dir: 'x', invalid: [{ path: 'a', message: 'b' }] as never, issues: [], times: [], seconds: 1, checks: [] });
    expect(out).not.toContain('Checagens');
  });
});

describe('quadro uniforme', () => {
  const p = project({ name: 'u', aspect: '9:16', scenes: [scene('a', 2, []), scene('b', 2, [])] });
  it('longe de um corte (e do início) é warn; perto, info; uma por cor e lugar', () => {
    const out = uniformIssues(p, [
      { time: 0.5, color: '#0f1115' }, { time: 0.75, color: '#0f1115' }, { time: 2.1, color: '#0f1115' }, { time: 3.5, color: '#ffffff' }, { time: 0, color: '#000000' },
    ]);
    const by = (t: string) => out.find((i) => i.message.includes(t))!;
    expect(out.every((i) => i.rule === 'uniform-frame')).toBe(true);
    expect(by('0.50, 0.75').severity).toBe('warn');
    expect(by('0.50, 0.75')).toMatchObject({ path: 'scenes[0]', time: 0.5 });
    expect(by('2.10').severity).toBe('info');
    expect(by('#ffffff')).toMatchObject({ severity: 'warn', path: 'scenes[1]' });
    expect(by('#000000').severity).toBe('info'); // o primeiro quadro: fade-in do fundo
    expect(out).toHaveLength(4);
  });
  it('a regra existe na lista de regras', async () => {
    const { LINT_RULES } = await import('../../src/node/lint');
    expect(LINT_RULES).toContain('uniform-frame');
  });
});

describe('motion-spec nas checagens', () => {
  it('um item por checagem, com o estado de checkMotionSpec; arquivo inválido vira uma falha', () => {
    const dir = tmp();
    const base = project({ name: 'r', aspect: '9:16', scenes: [scene('Abre', 3, [layer.text('Oi', { id: 'T', name: 'Titulo', x: 540, y: 960, size: 90 })])] });
    const p = { ...base, comps: [{ id: 'c1', name: 'Tela', width: 100, height: 100, duration: 2, layers: [layer.rect({ id: 'dentro', name: 'Dentro', width: 10, height: 10, color: '#fff' })] }] } as never;
    fs.writeFileSync(path.join(dir, 'motion-spec.json'), JSON.stringify({ checks: [{ id: 'cedo', appearsBy: { layer: 'Titulo', t: 2 } }, { id: 'nada', appearsBy: { layer: 'Dentro', t: 1 } }] }));
    const r = motionSpecChecks(p, dir);
    expect(r.map((c) => c.name)).toEqual(['motion-spec "cedo"', 'motion-spec "nada"']);
    expect(r[0].state).toBe('pass');
    expect(r[1].state).toBe('unverified');
    fs.writeFileSync(path.join(dir, 'motion-spec.json'), '{ nope');
    expect(motionSpecChecks(p, dir)).toEqual([expect.objectContaining({ name: 'motion-spec', state: 'fail' })]);
    fs.rmSync(path.join(dir, 'motion-spec.json'));
    expect(motionSpecChecks(p, dir)).toEqual([]);
    expect(motionSpecChecks(p, dir, { rules: { 'motion-spec': false } })).toEqual([]);
  });
});

describe('vídeo nas checagens', () => {
  it('sem MP4: não rodou; MP4 mais velho que o projeto: não rodou', async () => {
    const dir = tmp();
    expect(await videoCheckEntry(dir)).toEqual({ name: 'vídeo', state: 'unverified', detail: 'sem MP4: render_video' });
    const mp4 = path.join(dir, 'exports', 'r.mp4');
    fs.mkdirSync(path.dirname(mp4), { recursive: true });
    fs.writeFileSync(mp4, 'x');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(mp4, old, old);
    const e = await videoCheckEntry(dir);
    expect(e).toMatchObject({ name: 'vídeo', state: 'unverified' });
    expect(e.detail).toBe('exports/r.mp4 é mais velho que o projeto: render_video');
  });
});

describe('um só critério de "export em dia"', () => {
  it('regravar o project.json com o mesmo conteúdo: o review não pede render_video e o render_video diz que já estava renderizado', async () => {
    const dir = tmp();
    const out = path.join(dir, 'exports', 'r.mp4');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, 'x');
    const opts = { format: 'mp4' as const, transparent: false, draft: false };
    writeRenderMeta(dir, {
      out, status: 'done', fingerprint: renderFingerprint(dir, opts), opts, width: 2, height: 2, fps: 30, durationSec: 1, frames: 30,
      startedAt: Date.now(), finishedAt: Date.now(), seconds: 1, bytes: 1,
    });
    // o arquivo do projeto ganha data nova, o conteúdo é o mesmo
    const file = path.join(dir, 'project.json');
    fs.writeFileSync(file, fs.readFileSync(file));
    const future = new Date(Date.now() + 60_000);
    fs.utimesSync(file, future, future);
    expect(isExportCurrent(dir, out)).toBe(true);
    const e = await videoCheckEntry(dir);
    expect(e.detail ?? '').not.toContain('mais velho');
    const server = buildMcpServer();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 't', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      const r = (await client.callTool({ name: 'render_video', arguments: { dir, out } })) as { content: { text?: string }[] };
      expect(r.content.map((c) => c.text ?? '').join(' ')).toContain('Já estava renderizado e atualizado');
    } finally {
      await client.close();
    }
  });

  it('o projeto de fato mudou: desatualizado; sem meta, vale a data do arquivo', () => {
    const dir = tmp();
    const out = path.join(dir, 'exports', 'r.mp4');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, 'x');
    expect(isExportCurrent(dir, path.join(dir, 'exports', 'nada.mp4'))).toBe(false);
    // sem meta: o MP4 é mais novo que o project.json
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, 'project.json'), past, past);
    expect(isExportCurrent(dir, out)).toBe(true);
    fs.utimesSync(out, past, past);
    const older = new Date(Date.now() - 120_000);
    fs.utimesSync(out, older, older);
    expect(isExportCurrent(dir, out)).toBe(false);
    // com meta, a data não conta: só a impressão digital
    const opts = { format: 'mp4' as const, transparent: false, draft: false };
    writeRenderMeta(dir, {
      out, status: 'done', fingerprint: renderFingerprint(dir, opts), opts, width: 2, height: 2, fps: 30, durationSec: 1, frames: 30,
      startedAt: Date.now(), finishedAt: Date.now(), seconds: 1, bytes: 1,
    });
    expect(isExportCurrent(dir, out)).toBe(true);
    writeProject(dir, project({ name: 'r', aspect: '9:16', scenes: [scene('Outra', 4, [layer.text('Tchau', { id: 'T', x: 540, y: 960, size: 90 })])] }));
    expect(isExportCurrent(dir, out)).toBe(false);
  });
});

describe('render_video: linha curta do video_check', () => {
  const base: VideoCheckResult = { file: 'a.mp4', duration: 8, frames: 240, seconds: 1.9, tier: 'ok', events: [], ran: ['salto'], skipped: [] };
  const ev = (tier: 'note' | 'fix', n: number) => ({ check: 'salto' as const, tier, at: n, message: `m${n}`, fix: `f${n}` });
  it('só veredito, contagem e até 3 fix; as notas só em número', () => {
    const events = [ev('fix', 1), ev('fix', 2), ev('fix', 3), ev('fix', 4), ...Array.from({ length: 9 }, (_, i) => ev('note', 10 + i))];
    const t = formatVideoCheckBrief({ ...base, tier: 'fix', events });
    const lines = t.split('\n');
    expect(lines[0]).toMatch(/^video_check: FIX · 4 a corrigir, 9 notas · 8\.0 s/);
    expect(lines.filter((l) => l.startsWith('fix'))).toHaveLength(3);
    expect(t).not.toContain('m10');
    expect(t).toContain('+1 a corrigir');
    expect(lines.at(-1)).toBe('9 notas: rode video_check para ver');
  });
  it('vídeo bom: uma linha (e a de notas)', () => {
    expect(formatVideoCheckBrief(base)).toBe('video_check: OK · 8.0 s, 240 quadros em 1.9 s');
    const t = formatVideoCheckBrief({ ...base, tier: 'note', events: [ev('note', 1)] });
    expect(t.split('\n')).toEqual([expect.stringMatching(/^video_check: NOTE · 1 nota · /), '1 nota: rode video_check para ver']);
  });
});

describe('project_lint (MCP): memória e agrupamento', () => {
  async function setup() {
    const server = buildMcpServer();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'review-checks', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[] };
      return { text: r.content.map((c) => c.text ?? '').join('\n') };
    };
    return { call, dir: tmp(project({ name: 'r', aspect: '9:16', scenes: [scene('Abre', 3, [layer.text('Oi', { id: 'T', x: 540, y: 960, size: 20 })])] })) };
  }
  it('começa com o texto de hoje e lembra da chamada anterior', async () => {
    const { call, dir } = await setup();
    const first = (await call('project_lint', { dir })).text;
    expect(first).toContain('Primeira checagem deste projeto');
    expect(first).toMatch(/^\d+ erros|^Nenhum problema/);
    const again = (await call('project_lint', { dir })).text;
    expect(again).toMatch(/Desde a última checagem: 0 novos, \d+ inalterados, 0 resolvidos/);
    const grouped = (await call('project_lint', { dir, group: true })).text;
    expect(grouped).toContain('Desde a última checagem');
    expect(grouped).toMatch(/tiny-text ×1/);
    expect((await call('project_lint', { dir, rules: { pacing: false } })).text).toContain('Regras/pixels diferentes');
  });
});

describe('memória do lint separada por ferramenta', () => {
  const renderOnly = (rule: 'html-overflow' | 'uniform-frame' | 'layer-error') =>
    ({ rule, severity: 'warn', path: 'scenes[0]', time: 1, message: `só com render ${rule}`, fix: 'x' }) as never;
  const base = () => project({ name: 'm', aspect: '9:16', scenes: [scene('Abre', 3, [layer.text('Oi', { id: 'T', x: 540, y: 960, size: 20 })])] });
  const lint = (p: ReturnType<typeof base>) => lintProject(p).filter((i) => i.rule === 'tiny-text');

  it('lint → review → lint: sem RESOLVED e sem "novos" de mentira', () => {
    const p = base();
    const dir = tmp(p);
    const first = lintWithMemory(dir, p, lint(p), 's', lint, 'lint');
    expect(first.previous).toBe('none');
    // o review vê regras que só existem com render; tem o próprio arquivo
    const rev = lintWithMemory(dir, p, [...lint(p), renderOnly('html-overflow'), renderOnly('uniform-frame')], 's', lint, 'review');
    expect(rev.previous).toBe('none');
    const again = lintWithMemory(dir, p, lint(p), 's', lint, 'lint');
    expect(again.previous).toBe('ok');
    expect([again.added.length, again.resolved.length]).toEqual([0, 0]);
    expect(again.unchanged.length).toBe(1);
    const rev2 = lintWithMemory(dir, p, [...lint(p), renderOnly('html-overflow')], 's', lint, 'review');
    expect(rev2.resolved.map((r) => r.rule)).toEqual(['uniform-frame']); // o que o PRÓPRIO review parou de ver
    expect(fs.existsSync(path.join(dir, '.motionlabs', 'review-last.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, '.motionlabs', 'lint-last.json'))).toBe(true);
  });

  it('a rodada só conta o lint estático: regra de render não vira "novo"', () => {
    const clean = base();
    (clean.scenes[0].layers[0].props as { fontSize: number }).fontSize = 90;
    const dir = tmp(clean);
    snapshotBeforeWrite(dir, 'project_write');
    writeProject(dir, base());
    const d = lintWithMemory(dir, base(), [...lint(base()), renderOnly('layer-error'), renderOnly('html-overflow')], 's', lint, 'review');
    expect(d.round).toEqual({ added: 1, before: 0 });
  });
});

describe('vídeo: checagens que não rodaram', () => {
  it('notRanChecks ignora "sem som" e conta a loudness que o ffmpeg não mediu', () => {
    expect(notRanChecks({ skipped: [{ check: 'loudness', why: 'o arquivo não tem som' }, { check: 'av-offset', why: 'o arquivo não tem som' }] })).toEqual([]);
    expect(notRanChecks({ skipped: [{ check: 'cortes', why: 'sem o projeto' }], loudness: { lufs: null, truePeak: null } })).toEqual(['cortes', 'loudness']);
  });
  it('a linha curta do render_video diz quantas checagens não rodaram', () => {
    const base: VideoCheckResult = { file: 'a.mp4', duration: 8, frames: 240, seconds: 1.9, tier: 'ok', events: [], ran: ['salto'], skipped: [{ check: 'cortes', why: 'sem o projeto' }] };
    expect(formatVideoCheckBrief(base).split('\n').at(-1)).toBe('1 checagem não rodou: rode video_check para ver');
    expect(formatVideoCheckBrief({ ...base, skipped: [{ check: 'loudness', why: 'o arquivo não tem som' }] })).not.toContain('não rodou');
  });
});
