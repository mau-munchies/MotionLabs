// doctor: Node, ffmpeg/ffprobe e navegador, com o comando de instalação de cada sistema.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { doctor, formatDoctor, installHint } from '../../src/node/doctor';
import { ffmpegMissingMessage } from '../../server/exporter';
import { buildMcpServer } from '../../mcp/server';

const ok = (stdout: string) => () => ({ status: 0, stdout });
const none = () => ({ status: null, stdout: '' });

describe('doctor', () => {
  it('tudo presente', async () => {
    const r = await doctor({ platform: 'win32', nodeVersion: '22.11.0', run: ok('ffmpeg version 7.1\n'), launchBrowser: async () => 'Chrome' });
    expect(r.ok).toBe(true);
    expect(r.checks.map((c) => c.id)).toEqual(['node', 'ffmpeg', 'ffprobe', 'browser']);
    expect(r.checks.every((c) => c.install === undefined)).toBe(true);
    expect(formatDoctor(r)).toMatch(/Tudo pronto para renderizar\.$/);
    expect(formatDoctor(r)).toContain('ok    ffmpeg ffmpeg version 7.1');
  });

  it('sem ffmpeg no macOS: dica do brew, sem lançar', async () => {
    const r = await doctor({ platform: 'darwin', nodeVersion: '22.11.0', run: none, launchBrowser: async () => 'Chrome' });
    expect(r.ok).toBe(false);
    expect(r.checks.find((c) => c.id === 'ffmpeg')).toMatchObject({ ok: false, install: expect.stringContaining('brew install ffmpeg') });
    expect(formatDoctor(r)).toMatch(/falta ffmpeg → brew install ffmpeg .*\nfalta ffprobe/);
    expect(formatDoctor(r)).toMatch(/rode doctor de novo\.$/);
  });

  it('sem as dependências do pacote: aponta o npm ci na pasta e não testa o navegador', async () => {
    let launched = false;
    const r = await doctor({
      platform: 'linux',
      nodeVersion: '22.11.0',
      run: ok('ffmpeg version 7\n'),
      missingDependencies: () => '/pasta/do/plugin',
      launchBrowser: async () => {
        launched = true;
        return 'Chrome';
      },
    });
    expect(launched).toBe(false);
    expect(r.ok).toBe(false);
    expect(r.checks.map((c) => c.id)).toEqual(['node', 'ffmpeg', 'ffprobe', 'dependencies']);
    expect(formatDoctor(r)).toContain('falta dependencies → rode `npm ci --ignore-scripts` em /pasta/do/plugin');
  });

  it('Node velho e sem navegador no Linux', async () => {
    const r = await doctor({ platform: 'linux', nodeVersion: '20.10.0', run: ok('ffmpeg version 6\n'), launchBrowser: async () => null });
    expect(r.checks.find((c) => c.id === 'node')?.ok).toBe(false);
    expect(r.checks.find((c) => c.id === 'node')?.install).toContain('nvm');
    expect(r.checks.find((c) => c.id === 'browser')?.install).toMatch(/cli\.js" install --with-deps chromium/);
  });

  it('limite do Node e falhas inesperadas não lançam', async () => {
    const t = (v: string) => doctor({ nodeVersion: v, run: ok('x'), launchBrowser: async () => 'Edge' }).then((r) => r.checks[0].ok);
    expect(await t('20.11.0')).toBe(true);
    expect(await t('20.11.1')).toBe(true);
    expect(await t('21.0.0')).toBe(true);
    expect(await t('20.10.9')).toBe(false);
    expect(await t('18.19.0')).toBe(false);
    const r = await doctor({
      run: () => { throw new Error('boom'); },
      launchBrowser: async () => { throw new Error('boom'); },
    });
    expect(r.checks.filter((c) => !c.ok).map((c) => c.id)).toEqual(['ffmpeg', 'ffprobe', 'browser']);
  });

  it('dicas por sistema terminam pedindo para reabrir', () => {
    expect(installHint('node', 'win32')).toMatch(/^winget install OpenJS\.NodeJS\.LTS /);
    expect(installHint('node', 'darwin')).toMatch(/^brew install node /);
    expect(installHint('browser', 'win32')).toContain('winget install Google.Chrome');
    expect(installHint('browser', 'darwin')).toContain('brew install --cask google-chrome');
    for (const id of ['node', 'ffmpeg', 'ffprobe', 'browser'] as const) {
      expect(installHint(id, 'linux')).toMatch(/\(depois feche e reabra o Claude Code ou o terminal\)$/);
    }
  });

  it('mensagem de ffmpeg ausente usa o comando do sistema e aponta o doctor', () => {
    expect(ffmpegMissingMessage('x', 'win32')).toContain('winget install --id Gyan.FFmpeg');
    expect(ffmpegMissingMessage('x', 'darwin')).toContain('brew install ffmpeg');
    expect(ffmpegMissingMessage('x', 'linux')).toMatch(/doctor/);
    expect(ffmpegMissingMessage('x', 'linux')).not.toContain('npm run render');
  });

  it('ferramenta MCP doctor existe e é só leitura', async () => {
    const server = buildMcpServer({});
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'doctor-test', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      const tool = (await client.listTools()).tools.find((t) => t.name === 'doctor');
      expect(tool?.annotations?.readOnlyHint).toBe(true);
      const r = (await client.callTool({ name: 'doctor', arguments: {} })) as { content: { text?: string }[]; structuredContent?: { checks: unknown[] } };
      expect(r.content.map((c) => c.text).join('\n')).toContain('ffmpeg');
      expect(r.structuredContent?.checks).toHaveLength(4);
    } finally {
      await client.close();
    }
  }, 60000);
});
