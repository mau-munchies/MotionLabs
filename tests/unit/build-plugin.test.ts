// Pacote do plugin: reescrita dos agentes, varredura de nomes/caminhos proibidos e geração completa.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_MARKER, FORBIDDEN_WORDS, applyRewrites, assertSafeOut, buildPlugin, gitHistoryWarning, mcpToolNames, rewriteAgentTools, scanForbidden, wordHits } from '../../scripts/build-plugin';

const sha = (w: string) => createHash('sha256').update(w).digest('hex');
const hashOfFiles = (files: string[]) => files.map((f) => `${f}:${sha(fs.readFileSync(f, 'utf8'))}`);

describe('build-plugin', () => {
  it('reescreve tools e recusa ferramenta inexistente', () => {
    const md = '---\nname: x\ntools: Read, mcp__motionlabs__motion_guide\n---\nuse mcp__motionlabs__motion_guide';
    expect(rewriteAgentTools(md, new Set(['motion_guide']))).toBe(
      '---\nname: x\ntools: Read, mcp__plugin_motionlabs_motionlabs__motion_guide\n---\nuse mcp__plugin_motionlabs_motionlabs__motion_guide',
    );
    expect(() => rewriteAgentTools('tools: mcp__motionlabs__nao_existe', new Set(['motion_guide']))).toThrow(/ferramenta inexistente: nao_existe/);
  });

  it('regra de texto precisa casar uma vez', () => {
    expect(() => applyRewrites('a.md', 'abc', [['zzz', '']])).toThrow(/a\.md/);
    expect(() => applyRewrites('a.md', 'aa', [['a', 'b']])).toThrow(/a\.md/);
    expect(() => applyRewrites('a.md', 'aa', [[/a/, 'b']])).toThrow(/a\.md/);
    expect(applyRewrites('a.md', 'x contra W e Y, z', [[/ contra W e \w+(?=,)/, ''], ['z', '$&']])).toBe('x, $&');
  });

  it('wordHits compara hash de palavra, de par vizinho e de prefixo', () => {
    const words = [{ sha256: sha('zebrafoca') }, { sha256: sha('lont'), prefixLen: 4 }];
    expect(wordHits('ok Zébra  foca', words)).toEqual([0]);
    expect(wordHits('Lontrabank', words)).toEqual([1]);
    expect(wordHits('tudo certo, nada aqui', words)).toEqual([]);
  });

  it('acha nomes (por hash) e caminhos da máquina, ignora node_modules', () => {
    const words = [{ sha256: sha('zebrafoca') }, { sha256: sha('lont'), prefixLen: 4 }]; // palavras de mentira
    expect(FORBIDDEN_WORDS).toHaveLength(5);
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-scan-'));
    try {
      fs.writeFileSync(path.join(d, 'a.md'), 'ok\nfeito para a ZEBRA foca\nLontrabank\n');
      fs.writeFileSync(path.join(d, 'b.mjs'), 'const p = "D:\\Motionlabs\\x"; const r = {a:/x/};');
      fs.mkdirSync(path.join(d, 'node_modules'));
      fs.writeFileSync(path.join(d, 'node_modules', 'c.md'), 'zebra foca');
      const hits = scanForbidden(d, words);
      expect(hits.map((h) => [path.basename(h.file), h.line])).toEqual([['a.md', 2], ['a.md', 3], ['b.mjs', 1]]);
      // nomes não aparecem no resultado; caminhos mostram o trecho
      expect(hits[0].match).toBe('nome proibido');
      expect(hits[2].match).toMatch(/D:/);
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('gera o pacote completo (sem a página de render)', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-plugin-'));
    try {
      fs.mkdirSync(path.join(out, '.git'));
      fs.writeFileSync(path.join(out, '.git', 'HEAD'), 'x');
      fs.writeFileSync(path.join(out, 'velho.txt'), 'x');
      fs.writeFileSync(path.join(out, BUILD_MARKER), 'x');
      const r = await buildPlugin({ out, skipRender: true });
      const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      expect([r.version, fs.existsSync(path.join(out, '.git', 'HEAD')), fs.existsSync(path.join(out, 'velho.txt'))]).toEqual([pkg.version, true, false]);
      for (const f of ['src', 'tests', 'projects', 'examples', 'server', 'mcp', 'cli']) expect(fs.existsSync(path.join(out, f))).toBe(false);
      const json = (...p: string[]) => JSON.parse(fs.readFileSync(path.join(out, ...p), 'utf8'));
      expect(json('.claude-plugin', 'plugin.json')).toMatchObject({ name: 'motionlabs', version: pkg.version });
      expect(json('.claude-plugin', 'marketplace.json')).toMatchObject({
        name: 'motionlabs',
        owner: { name: expect.any(String) },
        metadata: { description: expect.any(String) },
        plugins: [{ name: 'motionlabs', source: './' }],
      });
      expect(json('.mcp.json').mcpServers.motionlabs.args).toEqual(['${CLAUDE_PLUGIN_ROOT}/bin/motionlabs.mjs', 'mcp']);
      const lock = json('package-lock.json');
      expect([lock.version, lock.packages[''].version, json('package.json').version]).toEqual([pkg.version, pkg.version, pkg.version]);
      expect(Object.keys(json('package.json').dependencies)).toEqual(['playwright']);
      for (const f of ['dist/procedural-runner.mjs', 'dist/cli/index.mjs', 'docs/AGENT_GUIDE.md', 'docs/guide/projeto.md', 'skills/motionlabs-video/SKILL.md', '.gitignore', 'README.md'])
        expect(fs.existsSync(path.join(out, f)), f).toBe(true);
      expect(fs.existsSync(path.join(out, 'dist', 'render'))).toBe(false);
      expect(fs.readFileSync(path.join(out, 'README.md'), 'utf8')).not.toContain('{{version}}');
      const known = new Set(await mcpToolNames());
      expect(known.has('doctor')).toBe(true);
      for (const a of ['motionlabs-diretor', 'motionlabs-montador', 'motionlabs-critico']) {
        const md = fs.readFileSync(path.join(out, 'agents', `${a}.md`), 'utf8');
        expect(md).not.toMatch(/mcp__motionlabs__|npx motionlabs|motionlabs run/);
        for (const [, t] of md.matchAll(/mcp__plugin_motionlabs_motionlabs__(\w+)/g)) expect(known.has(t)).toBe(true);
      }
      expect(fs.readFileSync(path.join(out, 'bin', 'motionlabs.mjs'), 'utf8')).not.toMatch(/tsx|cli-fingerprint|cli-build/);
      expect(fs.existsSync(path.join(out, BUILD_MARKER))).toBe(true);
      // a marca do build nunca vai para o repositório do pacote
      expect(fs.readFileSync(path.join(out, '.gitignore'), 'utf8').split(/[\s]+/)).toContain(BUILD_MARKER);
      // o plugin não tem Studio: ninguém vê um cartão de ask_user; a pergunta é feita na conversa
      for (const f of ['skills/motionlabs-video/SKILL.md', 'agents/motionlabs-montador.md']) {
        const md = fs.readFileSync(path.join(out, f), 'utf8');
        expect(md, f).not.toMatch(/(vai ao usuário por|→) `ask_user`/);
        expect(md, f).toContain('na conversa');
      }
      expect(scanForbidden(out)).toEqual([]);
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  }, 180_000);

  it('gitHistoryWarning: avisa só quando o .git do pacote já tem commits', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-gitwarn-'));
    try {
      expect(gitHistoryWarning(base)).toBeNull();
      execFileSync('git', ['init', '-q', base]);
      expect(gitHistoryWarning(base)).toBeNull();
      fs.writeFileSync(path.join(base, 'a.txt'), 'x');
      execFileSync('git', ['-C', base, 'add', 'a.txt']);
      execFileSync('git', ['-C', base, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x']);
      expect(gitHistoryWarning(base)).toMatch(/já tem 1 commit/);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('os originais não mudam', async () => {
    const files = ['agents/motionlabs-diretor.md', 'agents/motionlabs-critico.md', 'agents/motionlabs-montador.md', 'skills/motionlabs-video/SKILL.md', 'plugin/launcher.mjs'].map((f) => path.resolve(f));
    const before = hashOfFiles(files);
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-plugin-'));
    try {
      await buildPlugin({ out, skipRender: true });
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
    expect(hashOfFiles(files)).toEqual(before);
  }, 180_000);

  it('assertSafeOut: vazia, nova ou com a marca passam; pasta com conteúdo alheio, o repositório e quem o contém são recusados', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-safe-'));
    try {
      const mk = (name: string, files: string[] = []) => {
        const d = path.join(base, name);
        fs.mkdirSync(d);
        for (const f of files) fs.writeFileSync(path.join(d, f), 'x');
        return d;
      };
      expect(() => assertSafeOut(path.join(base, 'nova'))).not.toThrow();
      expect(() => assertSafeOut(mk('vazia'))).not.toThrow();
      expect(() => assertSafeOut(mk('so-git', []))).not.toThrow();
      expect(() => assertSafeOut(mk('marcada', [BUILD_MARKER, 'velho.txt']))).not.toThrow();
      const alheia = mk('alheia', ['minha-tese.docx']);
      expect(() => assertSafeOut(alheia)).toThrow(/recuso limpar .*alheia.*Nada foi apagado/);
      expect(fs.readdirSync(alheia)).toEqual(['minha-tese.docx']);
      // o "repositório" é uma pasta temporária: nada de real corre risco
      const repo = mk('repo', ['a.txt']);
      expect(() => assertSafeOut(repo, repo)).toThrow(/recuso/);
      expect(() => assertSafeOut(base, repo)).toThrow(/recuso/);
      expect(() => assertSafeOut(path.join(repo, 'dentro'), repo)).toThrow(/recuso/);
      expect(() => assertSafeOut(path.parse(base).root, repo)).toThrow(/recuso/);
      expect(fs.existsSync(path.join(repo, 'a.txt'))).toBe(true);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('buildPlugin recusa pasta alheia sem apagar nada', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-alheia-'));
    try {
      fs.writeFileSync(path.join(out, 'meu.txt'), 'x');
      await expect(buildPlugin({ out, skipRender: true })).rejects.toThrow(/Nada foi apagado/);
      expect(fs.readdirSync(out)).toEqual(['meu.txt']);
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });
});
