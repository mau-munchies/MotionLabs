import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { bundleCli } from '../../bin/cli-build.mjs';
import { buildProceduralRunner, shippedRunner } from '../../src/node/proceduralCheck';
import { shippedRenderDir } from '../../src/node/renderBundle';

const BS = String.fromCharCode(92);
const checkoutPaths = () => [process.cwd(), process.cwd().split(BS).join('/'), process.cwd().split(BS).join(BS + BS)];
const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

describe('pacote pré-compilado', () => {
  it('página pronta: env vence, depois dist/render, senão null', () => {
    const root = tmp('ml-pkg-');
    expect(shippedRenderDir(root)).toBeNull();
    fs.mkdirSync(path.join(root, 'dist', 'render'), { recursive: true });
    fs.writeFileSync(path.join(root, 'dist', 'render', 'render.html'), '<html></html>');
    expect(shippedRenderDir(root)).toBe(path.join(root, 'dist', 'render'));
    const other = tmp('ml-env-');
    fs.writeFileSync(path.join(other, 'render.html'), '');
    process.env.MOTIONLABS_RENDER_DIR = other;
    try {
      expect(shippedRenderDir(root)).toBe(other);
    } finally {
      delete process.env.MOTIONLABS_RENDER_DIR;
    }
  });

  it('renderBundle usa a página pronta da env sem compilar nada', async () => {
    const other = tmp('ml-env-');
    fs.writeFileSync(path.join(other, 'render.html'), '');
    // processo isolado: renderBundle guarda a promessa em módulo
    const r = spawnSync(process.execPath, ['--import', 'tsx', '-e', "import('./src/node/renderBundle.ts').then(async (m) => console.log(await m.renderBundle()))"], {
      env: { ...process.env, MOTIONLABS_RENDER_DIR: other }, encoding: 'utf8', cwd: process.cwd(),
    });
    expect(r.stdout.trim()).toBe(other);
  }, 60_000);

  it('runner procedural pronto é usado quando existe', () => {
    const root = tmp('ml-pkg-');
    expect(shippedRunner(root)).toBeNull();
    fs.mkdirSync(path.join(root, 'dist'));
    fs.writeFileSync(path.join(root, 'dist', 'procedural-runner.mjs'), '');
    expect(shippedRunner(root)).toBe(path.join(root, 'dist', 'procedural-runner.mjs'));
    const other = path.join(tmp('ml-env-'), 'r.mjs');
    fs.writeFileSync(other, '');
    process.env.MOTIONLABS_PROC_RUNNER = other;
    try {
      expect(shippedRunner(root)).toBe(other);
    } finally {
      delete process.env.MOTIONLABS_PROC_RUNNER;
    }
  });

  it('runner pré-compilado roda um procedural sem tsx', () => {
    const out = path.join(tmp('ml-run-'), 'procedural-runner.mjs');
    buildProceduralRunner(out);
    expect(fs.existsSync(out)).toBe(true);
    const r = spawnSync(process.execPath, [out], {
      input: JSON.stringify({ code: '({ draw(ctx, a) { ctx.fillRect(0, 0, a.w * a.progress, 10); } })' }), encoding: 'utf8',
    });
    expect(JSON.parse(r.stdout).ok).toBe(true);
  }, 60_000);

  it('bundleCli gera index.mjs sem caminho absoluto deste checkout', async () => {
    const out = tmp('ml-cli-');
    await bundleCli(out);
    const all = fs.readdirSync(out).map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('\n');
    expect(fs.existsSync(path.join(out, 'index.mjs'))).toBe(true);
    for (const p of checkoutPaths()) expect(all).not.toContain(p);
  }, 120_000);

  it('bundleCli com bundleDeps embute tudo menos playwright/vite e não alcança vite no caminho de vídeo', async () => {
    const out = tmp('ml-cli-');
    await bundleCli(out, { bundleDeps: true });
    const files = fs.readdirSync(out).filter((f) => f.endsWith('.mjs'));
    const bare = new Set<string>();
    for (const f of files) {
      const src = fs.readFileSync(path.join(out, f), 'utf8');
      for (const m of src.matchAll(/^\s*(?:import|export)[^;\n]*?from\s*["']([^./"'][^"']*)["']|import\(["']([^./"'][^"']*)["']\)/gm)) bare.add((m[1] ?? m[2]).replace(/^node:/, ''));
    }
    const builtins = new Set(builtinModules.map((b: string) => b.replace(/^node:/, '')));
    const foreign = [...bare].filter((b) => !builtins.has(b) && !builtins.has(b.split('/')[0]));
    expect(foreign.filter((b) => !['playwright', 'playwright-core', 'vite'].includes(b))).toEqual([]);
    expect(foreign).toContain('playwright');
    const all = files.map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('\n');
    // vite (Studio / page build) must stay dynamic: never a static import, only import("vite")
    expect(all).not.toMatch(/^\s*(?:import|export)\b[^;\n]*?\bfrom\s*["']vite["']/m);
    expect(all).not.toMatch(/^\s*import\s*["']vite["']/m);
    expect(all).toMatch(/import\(\s*["']vite["']\s*\)/);
    for (const p of checkoutPaths()) expect(all).not.toContain(p);
  }, 120_000);
});
