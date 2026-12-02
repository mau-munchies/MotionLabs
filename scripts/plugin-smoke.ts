// Teste de fumaça do pacote gerado por `npm run plugin:build`, sem o checkout do motor no caminho.
//   npm run plugin:smoke -- [pasta-do-pacote]        (padrão: ../Motionlabs-plugin)
// Imprime uma linha por etapa, com o tempo, e sai com 1 na primeira falha. A pasta temporária é apagada no fim.
//   A. cópia limpa do pacote em os.tmpdir() (sem node_modules em nenhum ancestral) + `npm ci` como o Claude Code faz;
//   B. sem ferramentas de dev: `help` sem recompilar, e vite/tsx/react não resolvem a partir do pacote; sem node_modules
//      (pasta de marketplace local, sem `npm ci`) o `mcp` explica que falta o `npm ci` e o `doctor` reporta o mesmo item;
//   C. MCP do pacote por stdio: ferramentas, doctor, project_create/write, render_stills, render_video de 2 s;
//   D. sem ffmpeg no PATH: render_video recusa com o comando de instalação e o doctor aponta a falta.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { installHint, layer, project, scene } from '../src/node';
import { mcpToolNames } from './build-plugin';

const ROOT = path.resolve(import.meta.dirname, '..');
const src = path.resolve(process.argv[2] ?? path.join(ROOT, '..', 'Motionlabs-plugin'));
const T0 = Date.now();
const tmp = path.join(fs.realpathSync(os.tmpdir()), `ml-plugin-smoke-${Date.now()}`);
const pkg = path.join(tmp, 'pkg');
const work = path.join(tmp, 'trabalho');
const clients: Client[] = [];
/** stderr de cada servidor MCP que subimos: o pipe precisa ser lido (senão o filho pode travar) e é ele que explica uma falha */
const serverErr: string[] = [];

class Falha extends Error {}
const fail = (msg: string): never => {
  throw new Falha(msg);
};
const check = (ok: unknown, msg: string) => {
  if (!ok) fail(msg);
};
async function step<T>(name: string, fn: () => Promise<T> | T): Promise<{ value: T; sec: number }> {
  const t = Date.now();
  const value = await fn();
  const sec = (Date.now() - t) / 1000;
  console.log(`ok  ${name}  (${sec.toFixed(1)} s)`);
  return { value, sec };
}

/** o ambiente de quem abre o plugin, sem NODE_PATH (e, se pedido, com o PATH trocado) */
function cleanEnv(pathOverride?: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || k.toUpperCase() === 'NODE_PATH') continue;
    if (pathOverride !== undefined && k.toUpperCase() === 'PATH') continue;
    env[k] = v;
  }
  if (pathOverride !== undefined) env.PATH = pathOverride;
  return env;
}

async function connect(env: Record<string, string>): Promise<Client> {
  const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(pkg, 'bin', 'motionlabs.mjs'), 'mcp'], cwd: work, env, stderr: 'pipe' });
  const idx = serverErr.push('') - 1;
  transport.stderr?.on('data', (d: Buffer) => {
    serverErr[idx] = (serverErr[idx] + d.toString('utf8')).slice(-4000);
  });
  const client = new Client({ name: 'plugin-smoke', version: '1.0.0' });
  clients.push(client);
  await client.connect(transport);
  return client;
}

type Result = Awaited<ReturnType<Client['callTool']>>;
const textOf = (r: Result) => ((r.content as { type: string; text?: string }[]) ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n');
async function call(c: Client, name: string, args: Record<string, unknown>): Promise<Result> {
  return c.callTool({ name, arguments: args }, undefined, { timeout: 180_000 });
}
async function callOk(c: Client, name: string, args: Record<string, unknown>): Promise<Result> {
  const r = await call(c, name, args);
  if (r.isError) fail(`${name} deu erro: ${textOf(r)}`);
  return r;
}

async function main() {
  check(fs.existsSync(path.join(src, 'bin', 'motionlabs.mjs')), `não achei o pacote em ${src}: rode npm run plugin:build -- --out <pasta> antes`);
  console.log(`pacote: ${src}\ntemporário: ${tmp}`);

  // ---------- A. cópia limpa + npm ci ----------
  await step('A1 copia o pacote (sem .git) para a pasta temporária', () => {
    for (let d = path.dirname(pkg); ; d = path.dirname(d)) {
      if (fs.existsSync(path.join(d, 'node_modules'))) fail(`a pasta temporária tem node_modules num ancestral (${d}): o teste não prova nada assim`);
      if (path.dirname(d) === d) break;
    }
    fs.mkdirSync(work, { recursive: true });
    fs.cpSync(src, pkg, { recursive: true, filter: (p) => !['.git', 'node_modules'].includes(path.basename(p)) });
  });
  const ci = await step('A2 npm ci --ignore-scripts', () => {
    // no Windows o npm é um .cmd (só roda por shell); o npm-cli.js que vem junto do node dispensa o shell
    const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const [cmd, pre] = fs.existsSync(npmCli) ? [process.execPath, [npmCli]] : ['npm', []];
    const r = spawnSync(cmd, [...pre, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: pkg, encoding: 'utf8', shell: cmd === 'npm' && process.platform === 'win32' });
    if (r.status !== 0) fail(`npm ci falhou (código ${r.status}):\n${r.stdout}\n${r.stderr}`);
  });
  if (ci.sec > 60) fail(`npm ci levou ${ci.sec.toFixed(1)} s (> 60 s)`);
  if (ci.sec > 40) console.log(`aviso: npm ci levou ${ci.sec.toFixed(1)} s (> 40 s)`);

  // ---------- B. sem ferramentas de dev ----------
  await step('B1 sem src/ nem vite/tsx/react', () => {
    check(!fs.existsSync(path.join(pkg, 'src')), 'o pacote tem src/');
    const req = createRequire(path.join(pkg, 'package.json'));
    for (const m of ['vite', 'tsx', 'react']) {
      let achou = false;
      try {
        req.resolve(m);
        achou = true;
      } catch {
        /* esperado */
      }
      if (achou) fail(`${m} resolve a partir do pacote`);
    }
  });
  await step('B2 motionlabs help sem recompilar', () => {
    const r = spawnSync(process.execPath, [path.join(pkg, 'bin', 'motionlabs.mjs'), 'help'], { cwd: work, encoding: 'utf8', env: cleanEnv() });
    check(r.status === 0, `help saiu com ${r.status}: ${r.stderr}`);
    check(!/recompilando/i.test(r.stderr), `help recompilou: ${r.stderr}`);
    check(/motionlabs/i.test(r.stdout), 'help não imprimiu o uso');
  });

  await step('B3 --help sem node_modules nenhum (nem o playwright)', () => {
    const bare = path.join(tmp, 'sem-modulos');
    fs.cpSync(pkg, bare, { recursive: true, filter: (p) => path.basename(p) !== 'node_modules' });
    const r = spawnSync(process.execPath, [path.join(bare, 'bin', 'motionlabs.mjs'), '--help'], { cwd: work, encoding: 'utf8', env: cleanEnv() });
    check(r.status === 0, `--help sem node_modules saiu com ${r.status}: ${r.stderr}`);
    check(/motionlabs/i.test(r.stdout), 'help não imprimiu o uso');
    fs.rmSync(bare, { recursive: true, force: true });
  });

  await step('B4 sem node_modules: mcp e doctor dizem para rodar npm ci', () => {
    const bare = path.join(tmp, 'sem-dependencias');
    fs.cpSync(pkg, bare, { recursive: true, filter: (p) => path.basename(p) !== 'node_modules' });
    const run = (cmd: string) => spawnSync(process.execPath, [path.join(bare, 'bin', 'motionlabs.mjs'), cmd], { cwd: work, encoding: 'utf8', env: cleanEnv(), timeout: 60_000 });
    const mcp = run('mcp');
    check(mcp.status === 1, `mcp sem dependências saiu com ${mcp.status} (esperado 1): ${mcp.stderr}`);
    check(/faltam as dependências do plugin: rode `npm ci --ignore-scripts` em /.test(mcp.stderr) && mcp.stderr.includes(bare), `mensagem do mcp sem o npm ci e a pasta:\n${mcp.stderr}`);
    check(!/Cannot find package/.test(mcp.stderr), `o mcp ainda mostra o erro obscuro:\n${mcp.stderr}`);
    const doc = run('doctor');
    check(doc.status === 1, `doctor sem dependências saiu com ${doc.status} (esperado 1):\n${doc.stdout}${doc.stderr}`);
    check(/falta dependencies → rode `npm ci --ignore-scripts` em /.test(doc.stdout) && doc.stdout.includes(bare), `doctor sem o item de dependências:\n${doc.stdout}${doc.stderr}`);
    fs.rmSync(bare, { recursive: true, force: true });
  });

  // ---------- C. MCP do pacote ----------
  const dir = path.join(work, 'fumaca.motion');
  const mp4 = path.join(work, 'fumaca.mp4');
  let render = 0;
  const c = await connect(cleanEnv());
  await step('C1 listTools = mcpToolNames() (doctor incluído)', async () => {
    const got = (await c.listTools()).tools.map((t) => t.name).sort();
    const want = (await mcpToolNames()).sort();
    check(want.includes('doctor'), 'mcpToolNames() não tem doctor');
    check(JSON.stringify(got) === JSON.stringify(want), `ferramentas diferentes.\n  faltam: ${want.filter((x) => !got.includes(x)).join(', ')}\n  sobram: ${got.filter((x) => !want.includes(x)).join(', ')}`);
  });
  await step('C2 doctor lista ffmpeg', async () => {
    const t = textOf(await callOk(c, 'doctor', {}));
    check(/ffmpeg/.test(t), `doctor sem ffmpeg: ${t}`);
    check(/^ok\s+browser/m.test(t), `doctor não achou navegador:\n${t}`);
  });
  await step('C3 project_create 16:9 · 2 s', async () => {
    await callOk(c, 'project_create', { dir, aspect: '16:9', duration: 2 });
    check(fs.existsSync(path.join(dir, 'project.json')), 'project.json não foi criado');
  });
  await step('C4 project_write (camada de texto do SDK)', async () => {
    const p = project({
      name: 'Fumaça do plugin',
      aspect: '16:9',
      background: '#0f1115',
      scenes: [scene('Abertura', 2, [layer.text('Olá, plugin', { name: 'Título', x: 960, y: 540, size: 140, weight: 800, color: '#F5EFE2' })])],
    });
    await callOk(c, 'project_write', { dir, project: JSON.parse(JSON.stringify(p)) });
  });
  await step('C5 render_stills { times: [0, 1] } devolve PNG', async () => {
    const r = await callOk(c, 'render_stills', { dir, times: [0, 1] });
    const img = (r.content as { type: string; mimeType?: string; data?: string }[]).find((x) => x.type === 'image');
    check(img && img.mimeType === 'image/png' && (img.data ?? '').length > 500, `sem imagem PNG: ${textOf(r)}`);
  });
  render = (
    await step('C6 render_video 2 s → MP4', async () => {
      await callOk(c, 'render_video', { dir, out: mp4 });
      check(fs.existsSync(mp4) && fs.statSync(mp4).size > 1000, 'o MP4 não existe ou está vazio');
      const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], { encoding: 'utf8' });
      const dur = parseFloat(r.stdout.trim());
      check(Math.abs(dur - 2) <= 0.1, `duração do MP4 = ${r.stdout.trim()} (esperado 2 ± 0,1; ${r.stderr})`);
    })
  ).sec;
  console.log(`    ${mp4} (${(fs.statSync(mp4).size / 1024).toFixed(0)} KB)`);
  await c.close();

  // ---------- D. sem ffmpeg ----------
  const bare = await connect(cleanEnv(path.dirname(process.execPath)));
  await step('D1 sem ffmpeg no PATH: render_video recusa com o comando', async () => {
    const r = await call(bare, 'render_video', { dir, out: path.join(work, 'sem-ffmpeg.mp4') });
    const t = textOf(r);
    check(r.isError, `render_video não deu erro sem ffmpeg: ${t}`);
    check(t.includes(installHint('ffmpeg')), `a mensagem não traz installHint('ffmpeg'):\n${t}`);
    check(/doctor/.test(t), `a mensagem não aponta o doctor:\n${t}`);
  });
  await step('D2 doctor diz "falta ffmpeg"', async () => {
    const t = textOf(await callOk(bare, 'doctor', {}));
    check(/falta ffmpeg/.test(t), `doctor sem "falta ffmpeg":\n${t}`);
  });
  await bare.close();

  console.log(`\nFumaça ok em ${((Date.now() - T0) / 1000).toFixed(1)} s · npm ci ${ci.sec.toFixed(1)} s · render ${render.toFixed(1)} s`);
}

let code = 0;
try {
  await main();
} catch (e) {
  console.error(`\nFALHOU: ${e instanceof Error ? e.message : e}`);
  const err = serverErr.map((t) => t.trim()).filter(Boolean).join('\n---\n');
  if (err) console.error(`\nstderr do servidor MCP:\n${err}`);
  code = 1;
} finally {
  for (const c of clients) await c.close().catch(() => undefined);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
process.exit(code);
