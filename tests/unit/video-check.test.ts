import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { ffmpegAvailable } from '../../server/exporter';
import { createProject } from '../../src/node';
import { analyzeContinuity, checkVideo, formatVideoCheck, type VideoCheckName, type VideoCheckResult, type VideoEvent } from '../../src/node/videoCheck';
import { UNIFORM_SHARE, lumaOf, nearUniform } from '../../src/render/uniform';

const W = 16, H = 9;
const solid = (v: number) => new Uint8Array(W * H).fill(v);
const ramp = (n: number, from = 50) => [...Array(n)].map((_, k) => solid(from + k)); // muda 1 por quadro
const g = (frames: Uint8Array[]) => ({ fps: 10, width: W, height: H, frames });
const only = (ev: VideoEvent[], c: VideoCheckName) => ev.filter((e) => e.check === c);
const mov = (k: number) => Uint8Array.from({ length: W * H }, (_, i) => (i * 7 + k * 3) % 256);

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-vc-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('uniform', () => {
  it('nearUniform', () => {
    expect(nearUniform(solid(16)).share).toBe(1);
    const a = solid(16);
    a.fill(240, 0, 2);
    expect(nearUniform(a).share).toBeCloseTo(142 / 144, 5);
    expect(UNIFORM_SHARE).toBe(0.995);
  });
  it('lumaOf usa os pesos de luminância', () => {
    expect([...lumaOf([255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255])]).toEqual([76, 150, 255]);
  });
});

describe('analyzeContinuity', () => {
  it('pop de 1 quadro fora de corte = fix; degrau no corte não é evento', () => {
    const f = ramp(30);
    f[15] = solid(200);
    expect(only(analyzeContinuity(g(f)), 'salto')).toEqual([expect.objectContaining({ tier: 'fix', at: 1.5 })]);
    const step = ramp(30).map((x, k) => (k >= 15 ? solid(150 + k) : x));
    expect(only(analyzeContinuity(g(step), { cuts: [1.5] }), 'salto')).toEqual([]);
    expect(only(analyzeContinuity(g(step)), 'salto')).toEqual([expect.objectContaining({ tier: 'note', at: 1.5 })]);
  });

  it('congelado > 1,5 s no meio = fix com início e fim', () => {
    const f = [...[...Array(10)].map((_, k) => mov(k)), ...Array(20).fill(mov(10)), ...[...Array(10)].map((_, k) => mov(11 + k))];
    expect(only(analyzeContinuity(g(f)), 'congelado')).toEqual([expect.objectContaining({ tier: 'fix', at: 1, end: 3 })]);
  });

  it('congelado tocando o fim: note até 3,5 s, fix acima', () => {
    const tail = (n: number) => [...[...Array(10)].map((_, k) => mov(k)), ...Array(n).fill(mov(10))];
    expect(only(analyzeContinuity(g(tail(20))), 'congelado')).toEqual([expect.objectContaining({ tier: 'note' })]);
    expect(only(analyzeContinuity(g(tail(40))), 'congelado')).toEqual([expect.objectContaining({ tier: 'fix' })]);
    expect(only(analyzeContinuity(g(tail(12))), 'congelado')).toEqual([]);
  });

  it('vazio: >= 0,3 s é fix, menos é note, e não sai também como congelado', () => {
    const f = [...[...Array(10)].map((_, k) => mov(k)), ...Array(5).fill(solid(0)), ...[...Array(10)].map((_, k) => mov(20 + k)), ...Array(2).fill(solid(0)), ...[...Array(10)].map((_, k) => mov(40 + k))];
    const ev = analyzeContinuity(g(f));
    expect(only(ev, 'vazio')).toEqual([expect.objectContaining({ tier: 'fix', at: 1, end: 1.5 }), expect.objectContaining({ tier: 'note', at: 2.5 })]);
    expect(only(ev, 'congelado')).toEqual([]);
  });

  it('nada-novo: janela de 2,5 s quase parada que ainda mexe um pouco', () => {
    // 1 nível a cada 12 quadros: muda (d consecutivo >= 0,5 só nos degraus) mas nunca passa de 3 em 2,5 s
    const tex = (level: number) => Uint8Array.from({ length: W * H }, (_, i) => ((i * 5) % 100) + level);
    const f = [...Array(60)].map((_, k) => tex(100 + Math.floor(k / 12)));
    const ev = only(analyzeContinuity(g(f)), 'nada-novo');
    expect(ev.length).toBeGreaterThan(0);
    expect(ev.every((e) => e.tier === 'note' || e.tier === 'fix')).toBe(true);
    // movimento claro: nada
    expect(only(analyzeContinuity(g([...Array(60)].map((_, k) => mov(k)))), 'nada-novo')).toEqual([]);
  });

  it('jitter: 3 saltos em 0,5 s viram um evento fix', () => {
    const f = ramp(40);
    for (const k of [10, 13, 16]) f[k] = solid(220);
    const ev = analyzeContinuity({ ...g(f), fps: 20 }); // 0,5 s = 10 quadros: os três pops (10, 13, 16) cabem
    expect(only(ev, 'jitter')).toEqual([expect.objectContaining({ tier: 'fix', at: 0.5 })]);
    expect(only(ev, 'salto')).toEqual([]);
  });

  it('flicker em fundo parado', () => {
    const frame = (k: number, bg: number) => {
      const a = solid(bg);
      for (let y = 2; y < 6; y++) for (let x = 0; x < 4; x++) a[y * W + ((x + k) % W)] = 250;
      return a;
    };
    const f = [...Array(40)].map((_, k) => frame(k, k === 20 ? 106 : 100)); // +6 só no fundo: abaixo do limiar de salto
    expect(only(analyzeContinuity(g(f)), 'flicker')).toEqual([expect.objectContaining({ at: 2 })]);
  });

  it('cortes: 3 ou mais, todos secos = note; com uma transição suave não', () => {
    const f = [...ramp(10, 20), ...ramp(10, 120), ...ramp(10, 40), ...ramp(10, 200)];
    const ev = analyzeContinuity(g(f), { cuts: [1, 2, 3] });
    expect(only(ev, 'cortes')).toEqual([expect.objectContaining({ tier: 'note' })]);
    expect(only(ev, 'salto')).toEqual([]);
    const soft = [...ramp(10, 20), ...[...Array(10)].map((_, k) => solid(30 + k * 2)), ...ramp(10, 60), ...ramp(10, 80)];
    expect(only(analyzeContinuity(g(soft), { cuts: [1, 2, 3] }), 'cortes')).toEqual([]);
  });

  it('start desloca o tempo dos eventos', () => {
    const f = ramp(30);
    f[15] = solid(200);
    expect(only(analyzeContinuity(g(f), { start: 10 }), 'salto')[0].at).toBe(11.5);
  });
});

const ff = ffmpegAvailable().ok;

describe('formatVideoCheck', () => {
  const base: VideoCheckResult = { file: 'v.mp4', duration: 8, frames: 240, seconds: 1.9, tier: 'ok', events: [], ran: ['salto', 'flicker', 'loudness'], skipped: [] };
  it('ok, com o som medido', () => {
    const t = formatVideoCheck({ ...base, loudness: { lufs: -14.1, truePeak: -1.6 } });
    expect(t).toBe('video_check: OK · 8.0 s, 240 quadros em 1.9 s\nok: salto, flicker, loudness (-14.1 LUFS · pico -1.6 dBTP)');
  });
  it('fix, nota e o que não rodou', () => {
    const events: VideoEvent[] = [
      { check: 'congelado', tier: 'fix', at: 3.2, end: 5, message: 'imagem parada por 1.8 s', fix: 'mexa' },
      { check: 'vazio', tier: 'fix', at: 6, end: 6.5, message: 'x', fix: 'y' },
      { check: 'salto', tier: 'note', at: 1, message: 'z', fix: 'w' },
    ];
    const t = formatVideoCheck({ ...base, tier: 'fix', events, ran: ['salto', 'vazio', 'congelado', 'flicker'], skipped: [{ check: 'cortes', why: 'sem o projeto não sei onde ficam os cortes' }] });
    expect(t).toMatch(/^video_check: FIX · 2 a corrigir, 1 nota · 8\.0 s, 240 quadros em 1\.9 s\n/);
    expect(t).toContain('fix   3.20–5.00s  congelado  imagem parada por 1.8 s → mexa');
    expect(t).toContain('ok: flicker');
    expect(t).toContain('não rodaram: cortes (sem o projeto não sei onde ficam os cortes)');
  });
});

describe('video_check (MCP)', () => {
  async function connect() {
    const server = buildMcpServer();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'vc-test', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
      return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
    };
    return { call, close: () => client.close() };
  }

  it('sem dir nem file: Recusado (invalid)', async () => {
    const { call, close } = await connect();
    try {
      const r = await call('video_check', {});
      expect(r.isError).toBe(true);
      expect(r.text).toContain('Recusado (invalid)');
      expect(r.text).toContain('passe dir ou file');
    } finally {
      await close();
    }
  });

  it('MP4 ausente: Recusado (not_found) com a dica de render_video', async () => {
    const root = tmp();
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'p' });
    const { call, close } = await connect();
    try {
      const r = await call('video_check', { dir });
      expect(r.text).toContain('Recusado (not_found)');
      expect(r.text).toContain('rode render_video antes');
    } finally {
      await close();
    }
  });

  it.skipIf(!ff)('lê o MP4 padrão de <dir>/exports e roda os cortes', async () => {
    const root = tmp();
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'p' });
    fs.mkdirSync(path.join(dir, 'exports'));
    const file = path.join(dir, 'exports', 'p.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file]);
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(file, future, future);
    const { call, close } = await connect();
    try {
      const r = await call('video_check', { dir });
      expect(r.text).toMatch(/^video_check: /);
      expect(r.text).toContain('cortes');
      expect(r.text).toContain('não tem som');
    } finally {
      await close();
    }
  });
});

describe('checkVideo (ffmpeg)', () => {
  it.skipIf(!ff)('MP4 real: 2 s pretos viram vazio; som medido; cortes sem projeto não rodam', async () => {
    const file = path.join(tmp(), 'v.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=1', '-f', 'lavfi', '-i', 'color=c=black:size=320x180:rate=30:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-filter_complex', '[0:v][1:v]concat=n=2:v=1[v]', '-map', '[v]', '-map', '2:a',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
    const r = await checkVideo(file);
    const vazio = r.events.find((e) => e.check === 'vazio')!;
    expect([vazio.tier, Math.round(vazio.at * 10) / 10]).toEqual(['fix', 1]);
    expect(r.ran).toContain('loudness');
    expect(r.skipped).toEqual([expect.objectContaining({ check: 'cortes' })]);
    expect(r.loudness?.lufs).not.toBeNull();
    expect(formatVideoCheck(r)).toMatch(/^video_check: FIX · /);
  });

  it.skipIf(!ff)('sem som: loudness e av-offset não rodam; start/end recortam', async () => {
    const file = path.join(tmp(), 'mudo.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file]);
    const r = await checkVideo(file, { start: 1, end: 3 });
    expect(r.frames).toBe(60);
    expect(r.skipped.map((s) => s.check).sort()).toEqual(['av-offset', 'cortes', 'loudness']);
    expect(r.skipped.find((s) => s.check === 'loudness')!.why).toBe('o arquivo não tem som');
  });

  it.skipIf(!ff)('MP4 mais velho que o project.json: skipped atual e tier no mínimo note', async () => {
    const root = tmp();
    const dir = path.join(root, 'p.motion');
    createProject(dir, { name: 'p' });
    const file = path.join(root, 'v.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file]);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(file, old, old);
    const r = await checkVideo(file, { dir });
    expect(r.skipped).toContainEqual({ check: 'atual', why: 'o MP4 é mais velho que o project.json: rode render_video' });
    expect(r.tier).not.toBe('ok');
    expect(r.ran).toContain('cortes');
  });

  it.skipIf(!ff)('vídeo longo sem start/end é recusado', async () => {
    const file = path.join(tmp(), 'long.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:size=64x36:rate=5:duration=130', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file]);
    await expect(checkVideo(file)).rejects.toThrow('vídeo longo: passe start e end (até 120 s por chamada)');
  });
});
